import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import {
  classifyAppSafety,
  extractDriveLetter,
  extractMsiProductCode,
  filterSharedVendorDataDirs,
  isGenericSystemDir,
  isSafeFolderMatch,
  normalizeWinPath,
  parseWindowsInstallDate,
  resolveCandidateInstallDirs,
} from "../../shared/appClassifier.js";
import type {
  AppSource,
  DriveInfo,
  InstalledApp,
  InstallLocationSource,
  OrphanFolder,
  ScanProgressEvent,
  ScanSummary,
  SizeAccuracy,
} from "../../shared/types.js";
import {
  listImmediateSubdirs,
  measureDirectoriesBatch,
  type DirectoryWalkStats,
} from "./sizeWalker.js";
import { discoverSteamGames } from "./steamParser.js";

const execFileAsync = promisify(execFile);

interface RawRegistryEntry {
  RegistryPath?: string | null;
  DisplayName?: string | null;
  DisplayVersion?: string | null;
  Publisher?: string | null;
  InstallDate?: string | null;
  EstimatedSize?: number | null;
  InstallLocation?: string | null;
  InnoAppPath?: string | null;
  UninstallString?: string | null;
  QuietUninstallString?: string | null;
  DisplayIcon?: string | null;
  SystemComponent?: number | null;
  ParentKeyName?: string | null;
  WindowsInstaller?: number | null;
}

interface RawAppxEntry {
  Name?: string | null;
  PackageFullName?: string | null;
  PackageFamilyName?: string | null;
  Publisher?: string | null;
  Version?: string | null;
  InstallLocation?: string | null;
  NonRemovable?: boolean | null;
}

interface RawDriveEntry {
  DeviceID?: string | null;
  Size?: number | null;
  FreeSpace?: number | null;
}

interface RawWindowsInventory {
  registry?: RawRegistryEntry[];
  appx?: RawAppxEntry[];
  drives?: RawDriveEntry[];
  steamPath?: string | null;
}

const ORPHAN_MIN_SIZE_BYTES = 25 * 1024 * 1024; // 25 MiB

const IGNORED_ORPHAN_DIR_NAMES = new Set([
  "common files",
  "windowsapps",
  "windows defender",
  "windows defender advanced threat protection",
  "windows mail",
  "windows media player",
  "windows multimedia platform",
  "windows nt",
  "windows photo viewer",
  "windows portable devices",
  "windows security",
  "windows sidebar",
  "windowsupdate",
  "windowspowershell",
  "internet explorer",
  "modifiablewindowsapps",
  "uninstall information",
  "reference assemblies",
  "msbuild",
  "dotnet",
  "microsoft.net",
  "microsoft",
  "microsoft update health tools",
  "packagemanagement",
  "powershell",
  "application verifier",
]);

function makeAppId(seed: string): string {
  return crypto.createHash("sha1").update(seed).digest("hex").slice(0, 16);
}

function encodePowerShellScript(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

function cleanPublisher(raw: string | null | undefined): string {
  if (!raw) return "";
  const cnMatch = raw.match(/CN=([^,]+)/i);
  if (cnMatch && raw.includes("=")) {
    return cnMatch[1].trim();
  }
  return raw.trim();
}

function formatAppxDisplayName(name: string): string {
  const parts = name.split(".");
  const core = parts.length > 1 ? parts.slice(1).join(" ") : name;
  return core
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function buildInventoryScript(): string {
  return `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'

$regPaths = @(
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)

$regItems = @()
foreach ($rp in $regPaths) {
  $items = Get-ItemProperty -Path $rp
  foreach ($item in $items) {
    if ([string]::IsNullOrWhiteSpace($item.DisplayName)) { continue }
    $regItems += [PSCustomObject]@{
      RegistryPath         = [string]$item.PSPath
      DisplayName          = [string]$item.DisplayName
      DisplayVersion       = [string]$item.DisplayVersion
      Publisher            = [string]$item.Publisher
      InstallDate          = [string]$item.InstallDate
      EstimatedSize        = $item.EstimatedSize
      InstallLocation      = [string]$item.InstallLocation
      InnoAppPath          = [string]$item.'Inno Setup: App Path'
      UninstallString      = [string]$item.UninstallString
      QuietUninstallString = [string]$item.QuietUninstallString
      DisplayIcon          = [string]$item.DisplayIcon
      SystemComponent      = $item.SystemComponent
      ParentKeyName        = [string]$item.ParentKeyName
      WindowsInstaller     = $item.WindowsInstaller
    }
  }
}

$appxItems = @()
$pkgs = Get-AppxPackage | Where-Object { -not $_.IsFramework -and -not $_.IsResourcePackage }
foreach ($pkg in $pkgs) {
  $appxItems += [PSCustomObject]@{
    Name              = [string]$pkg.Name
    PackageFullName   = [string]$pkg.PackageFullName
    PackageFamilyName = [string]$pkg.PackageFamilyName
    Publisher         = [string]$pkg.Publisher
    Version           = [string]$pkg.Version
    InstallLocation   = [string]$pkg.InstallLocation
    NonRemovable      = [bool]$pkg.NonRemovable
  }
}

$drives = @()
foreach ($d in [System.IO.DriveInfo]::GetDrives()) {
  if ($d.DriveType -eq [System.IO.DriveType]::Fixed -and $d.IsReady) {
    $drives += [PSCustomObject]@{
      DeviceID  = $d.Name.TrimEnd('\\').ToUpper()
      Size      = [int64]$d.TotalSize
      FreeSpace = [int64]$d.AvailableFreeSpace
    }
  }
}

$steamReg = Get-ItemProperty -Path 'HKCU:\\Software\\Valve\\Steam'
if (-not $steamReg.SteamPath) {
  $steamReg = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam'
}

[PSCustomObject]@{
  registry  = $regItems
  appx      = $appxItems
  drives    = $drives
  steamPath = [string]$steamReg.SteamPath
} | ConvertTo-Json -Depth 4 -Compress
`.trim();
}

async function fetchWindowsInventory(): Promise<RawWindowsInventory> {
  const encoded = encodePowerShellScript(buildInventoryScript());
  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
    {
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
    },
  );
  const trimmed = stdout.trim();
  if (!trimmed) return {};
  return JSON.parse(trimmed) as RawWindowsInventory;
}

function getEnvDirs() {
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const localAppData = process.env.LOCALAPPDATA || "";
  const roamingAppData = process.env.APPDATA || "";
  const programData = process.env.ProgramData || "C:\\ProgramData";
  const localPrograms = localAppData ? path.win32.join(localAppData, "Programs") : "";

  return {
    programFiles,
    programFilesX86,
    localAppData,
    roamingAppData,
    programData,
    localPrograms,
  };
}

/**
 * Performs a full 100% local scan of Windows applications, Store packages, Steam games,
 * real folder sizes, linked AppData folders, drives, and unlisted heavy folders.
 */
export async function scanWindowsPc(
  onProgress?: (ev: ScanProgressEvent) => void,
): Promise<ScanSummary> {
  const startedAt = Date.now();
  const envDirs = getEnvDirs();
  const extraProtectedDirs = [
    envDirs.programFiles,
    envDirs.programFilesX86,
    envDirs.localAppData,
    envDirs.roamingAppData,
    envDirs.programData,
    envDirs.localPrograms,
  ].filter(Boolean);

  onProgress?.({
    phase: "registry",
    current: 5,
    total: 100,
    message: "Reading Windows Registry, Microsoft Store, and drives...",
  });

  const inventory = await fetchWindowsInventory();
  const rawReg = Array.isArray(inventory.registry) ? inventory.registry : [];
  const rawAppx = Array.isArray(inventory.appx) ? inventory.appx : [];
  const rawDrives = Array.isArray(inventory.drives) ? inventory.drives : [];

  onProgress?.({
    phase: "steam",
    current: 20,
    total: 100,
    message: "Checking local Steam libraries & pre-indexing program folders...",
  });

  const [
    steamGames,
    pfSubdirs,
    pf86Subdirs,
    localProgSubdirs,
    roamingSubdirs,
    localSubdirs,
    progDataSubdirs,
  ] = await Promise.all([
    discoverSteamGames(inventory.steamPath || null),
    listImmediateSubdirs(envDirs.programFiles),
    listImmediateSubdirs(envDirs.programFilesX86),
    envDirs.localPrograms ? listImmediateSubdirs(envDirs.localPrograms) : Promise.resolve([]),
    envDirs.roamingAppData ? listImmediateSubdirs(envDirs.roamingAppData) : Promise.resolve([]),
    envDirs.localAppData ? listImmediateSubdirs(envDirs.localAppData) : Promise.resolve([]),
    listImmediateSubdirs(envDirs.programData),
  ]);

  const steamById = new Map(steamGames.map((g) => [g.appId, g]));
  const matchedSteamIds = new Set<string>();
  const programDirPool = [...pfSubdirs, ...pf86Subdirs, ...localProgSubdirs];

  interface PendingApp {
    id: string;
    name: string;
    publisher: string;
    version: string;
    source: AppSource;
    installLocation: string | null;
    installLocationSource: InstallLocationSource | null;
    uninstallString: string | null;
    quietUninstallString: string | null;
    appxFullName: string | null;
    appxFamilyName: string | null;
    registryKeyPath: string | null;
    installDate: string | null;
    reportedSizeBytes: number | null;
    steamLastUpdatedIso: string | null;
    isSystemComponent: boolean;
    nonRemovableStore: boolean;
    matchedDataDirs: string[];
  }

  const pendingApps: PendingApp[] = [];
  const seenRegKeys = new Set<string>();

  for (const entry of rawReg) {
    const name = (entry.DisplayName || "").trim();
    if (!name) continue;
    if (entry.ParentKeyName && entry.ParentKeyName.trim().length > 0) continue;

    const version = (entry.DisplayVersion || "").trim();
    const publisher = cleanPublisher(entry.Publisher);
    const uninstallString = (entry.UninstallString || "").trim() || null;
    const quietUninstallString = (entry.QuietUninstallString || "").trim() || null;
    const isSystemComponent = entry.SystemComponent === 1;

    const dedupeKey = `${name.toLowerCase()}::${version.toLowerCase()}::${(uninstallString || "").toLowerCase()}`;
    if (seenRegKeys.has(dedupeKey)) continue;
    seenRegKeys.add(dedupeKey);

    let source: AppSource =
      entry.WindowsInstaller === 1 || extractMsiProductCode(uninstallString)
        ? "msi"
        : "win32";

    let installLocation: string | null = null;
    let installLocationSource: InstallLocationSource | null = null;
    let steamLastUpdatedIso: string | null = null;
    let reportedSizeBytes =
      typeof entry.EstimatedSize === "number" && entry.EstimatedSize > 0
        ? entry.EstimatedSize * 1024
        : null;

    const steamMatch = uninstallString?.match(/steam:\/\/uninstall\/(\d+)/i);
    if (steamMatch) {
      source = "steam";
      const game = steamById.get(steamMatch[1]);
      if (game) {
        matchedSteamIds.add(game.appId);
        installLocation = game.installDir;
        installLocationSource = "steam_manifest";
        steamLastUpdatedIso = game.lastUpdatedIso;
        if (!reportedSizeBytes && game.sizeOnDiskBytes) {
          reportedSizeBytes = game.sizeOnDiskBytes;
        }
      }
    }

    if (!installLocation) {
      const candidates = resolveCandidateInstallDirs({
        installLocation: entry.InstallLocation,
        innoAppPath: entry.InnoAppPath,
        quietUninstallString,
        uninstallString,
        displayIcon: entry.DisplayIcon,
        extraProtectedDirs,
      });
      for (const candidate of candidates) {
        if (fs.existsSync(candidate.dir)) {
          installLocation = candidate.dir;
          installLocationSource = candidate.source;
          break;
        }
      }
    }

    if (!installLocation) {
      const matchDir = programDirPool.find((d) =>
        isSafeFolderMatch(name, publisher, d.name),
      );
      if (matchDir && !isGenericSystemDir(matchDir.path, extraProtectedDirs)) {
        installLocation = matchDir.path;
        installLocationSource = "program_files_match";
      }
    }

    const matchedDataDirs: string[] = [];
    const seenData = new Set<string>();
    for (const dirEntry of [...roamingSubdirs, ...localSubdirs, ...progDataSubdirs]) {
      if (dirEntry.name.toLowerCase() === "programs") continue;
      if (!isSafeFolderMatch(name, publisher, dirEntry.name, false)) continue;
      const norm = normalizeWinPath(dirEntry.path);
      if (seenData.has(norm)) continue;
      if (installLocation && normalizeWinPath(installLocation) === norm) continue;
      seenData.add(norm);
      matchedDataDirs.push(dirEntry.path);
    }

    const regPathClean = entry.RegistryPath
      ? entry.RegistryPath.replace(/^Microsoft\.PowerShell\.Core\\Registry::/i, "")
      : null;

    pendingApps.push({
      id: makeAppId(`${source}::${regPathClean || name}::${version}`),
      name,
      publisher,
      version,
      source,
      installLocation,
      installLocationSource,
      uninstallString,
      quietUninstallString,
      appxFullName: null,
      appxFamilyName: null,
      registryKeyPath: regPathClean,
      installDate: parseWindowsInstallDate(entry.InstallDate),
      reportedSizeBytes,
      steamLastUpdatedIso,
      isSystemComponent,
      nonRemovableStore: false,
      matchedDataDirs,
    });
  }

  for (const game of steamGames) {
    if (matchedSteamIds.has(game.appId)) continue;
    pendingApps.push({
      id: makeAppId(`steam::${game.appId}`),
      name: game.name,
      publisher: "Steam",
      version: "",
      source: "steam",
      installLocation: game.installDir,
      installLocationSource: "steam_manifest",
      uninstallString: `steam://uninstall/${game.appId}`,
      quietUninstallString: null,
      appxFullName: null,
      appxFamilyName: null,
      registryKeyPath: null,
      installDate: null,
      reportedSizeBytes: game.sizeOnDiskBytes,
      steamLastUpdatedIso: game.lastUpdatedIso,
      isSystemComponent: false,
      nonRemovableStore: false,
      matchedDataDirs: [],
    });
  }

  const seenAppx = new Set<string>();
  for (const pkg of rawAppx) {
    const pkgFull = (pkg.PackageFullName || "").trim();
    const pkgName = (pkg.Name || "").trim();
    if (!pkgFull || !pkgName || seenAppx.has(pkgFull)) continue;
    seenAppx.add(pkgFull);

    const displayName = formatAppxDisplayName(pkgName) || pkgName;
    const publisher = cleanPublisher(pkg.Publisher);
    const installLoc = (pkg.InstallLocation || "").trim() || null;
    const family = (pkg.PackageFamilyName || "").trim() || null;

    const matchedDataDirs: string[] = [];
    if (family && envDirs.localAppData) {
      const pkgDataDir = path.win32.join(envDirs.localAppData, "Packages", family);
      if (fs.existsSync(pkgDataDir)) {
        matchedDataDirs.push(pkgDataDir);
      }
    }

    pendingApps.push({
      id: makeAppId(`store::${pkgFull}`),
      name: displayName,
      publisher,
      version: (pkg.Version || "").trim(),
      source: "store",
      installLocation: installLoc,
      installLocationSource: installLoc ? "appx_location" : null,
      uninstallString: null,
      quietUninstallString: null,
      appxFullName: pkgFull,
      appxFamilyName: family,
      registryKeyPath: null,
      installDate: null,
      reportedSizeBytes: null,
      steamLastUpdatedIso: null,
      isSystemComponent: Boolean(pkg.NonRemovable),
      nonRemovableStore: Boolean(pkg.NonRemovable),
      matchedDataDirs,
    });
  }

  filterSharedVendorDataDirs(pendingApps);

  // Collect all unique directories to walk for apps + orphan candidates
  const claimedPaths = new Set<string>();
  const appDirsToWalk: string[] = [];
  const seenAppWalkDirs = new Set<string>();

  const queueAppWalkDir = (dir: string | null) => {
    if (!dir) return;
    // Skip C:\Program Files\WindowsApps\* from deep walk when protected by TrustedInstaller;
    // user data inside AppData\Local\Packages is still measured.
    if (/\\windowsapps\\/i.test(dir)) return;
    const norm = normalizeWinPath(dir);
    if (seenAppWalkDirs.has(norm)) return;
    seenAppWalkDirs.add(norm);
    appDirsToWalk.push(dir);
  };

  for (const item of pendingApps) {
    if (item.installLocation) {
      queueAppWalkDir(item.installLocation);
      const norm = normalizeWinPath(item.installLocation);
      claimedPaths.add(norm);
      const parent = normalizeWinPath(path.win32.dirname(item.installLocation));
      if (!isGenericSystemDir(parent, extraProtectedDirs)) {
        claimedPaths.add(parent);
      }
    }
    for (const d of item.matchedDataDirs) {
      queueAppWalkDir(d);
      claimedPaths.add(normalizeWinPath(d));
    }
  }

  const orphanSearchRoots: Array<{ dir: string; label: string }> = [
    { dir: envDirs.programFiles, label: "Program Files" },
    { dir: envDirs.programFilesX86, label: "Program Files (x86)" },
  ];
  if (envDirs.localPrograms) {
    orphanSearchRoots.push({
      dir: envDirs.localPrograms,
      label: "AppData\\Local\\Programs",
    });
  }

  for (const d of rawDrives) {
    const dev = (d.DeviceID || "").toUpperCase();
    if (!dev || dev === "C:") continue;
    for (const sub of ["Games", "Jeux", "Program Files", "Apps"]) {
      const candidate = `${dev}\\${sub}`;
      if (fs.existsSync(candidate)) {
        orphanSearchRoots.push({ dir: candidate, label: `${dev}\\${sub}` });
      }
    }
  }

  const candidateOrphans: Array<{ name: string; path: string; label: string }> = [];
  const seenOrphanPaths = new Set<string>();

  for (const root of orphanSearchRoots) {
    const subdirs = await listImmediateSubdirs(root.dir);
    for (const sub of subdirs) {
      const lowerName = sub.name.toLowerCase();
      if (IGNORED_ORPHAN_DIR_NAMES.has(lowerName)) continue;
      if (lowerName.startsWith("windows")) continue;
      const norm = normalizeWinPath(sub.path);
      if (claimedPaths.has(norm) || seenOrphanPaths.has(norm)) continue;
      const hasClaimedChild = Array.from(claimedPaths).some((claimed) =>
        claimed.startsWith(`${norm}\\`),
      );
      if (hasClaimedChild) continue;
      seenOrphanPaths.add(norm);
      candidateOrphans.push({ name: sub.name, path: sub.path, label: root.label });
    }
  }

  const allDirsToMeasure = Array.from(
    new Set([...appDirsToWalk, ...candidateOrphans.map((o) => o.path)]),
  );

  onProgress?.({
    phase: "sizing",
    current: 30,
    total: 100,
    message: `Measuring real disk size across ${allDirsToMeasure.length} folders...`,
  });

  const walkResults = await measureDirectoriesBatch(
    allDirsToMeasure,
    (done, total) => {
      const pct = 30 + Math.round((done / Math.max(1, total)) * 65);
      onProgress?.({
        phase: "sizing",
        current: pct,
        total: 100,
        message: `Measured ${done} / ${total} folders...`,
      });
    },
  );

  const getStats = (dir: string): DirectoryWalkStats | undefined =>
    walkResults.get(dir.toLowerCase());

  // Compute total size of Steam game folders nested inside Steam client directory
  // so the Steam client row doesn't double-count individually listed Steam games.
  const steamGamesByRoot = new Map<string, number>();
  for (const g of steamGames) {
    const gStats = getStats(g.installDir);
    const gSize = gStats?.accessible && gStats.sizeBytes > 0 ? gStats.sizeBytes : 0;
    if (gSize === 0) continue;
    const normGame = normalizeWinPath(g.installDir);
    for (const item of pendingApps) {
      if (item.source === "steam" || !item.installLocation) continue;
      if (item.name.toLowerCase() !== "steam") continue;
      const normClient = normalizeWinPath(item.installLocation);
      if (normGame.startsWith(`${normClient}\\`)) {
        steamGamesByRoot.set(normClient, (steamGamesByRoot.get(normClient) ?? 0) + gSize);
      }
    }
  }

  const apps: InstalledApp[] = pendingApps.map((item) => {
    const diskStats = item.installLocation ? getStats(item.installLocation) : undefined;

    let appDataSizeBytes = 0;
    let latestActivityMs = diskStats?.lastModifiedMs ?? 0;

    for (const dataDir of item.matchedDataDirs) {
      const dataStats = getStats(dataDir);
      if (dataStats?.accessible) {
        appDataSizeBytes += dataStats.sizeBytes;
        if (dataStats.lastModifiedMs > latestActivityMs) {
          latestActivityMs = dataStats.lastModifiedMs;
        }
      }
    }

    let rawDiskSize =
      diskStats && diskStats.accessible && diskStats.sizeBytes > 0
        ? diskStats.sizeBytes
        : null;

    if (rawDiskSize !== null && item.installLocation && item.name.toLowerCase() === "steam") {
      const nestedGamesBytes = steamGamesByRoot.get(normalizeWinPath(item.installLocation)) ?? 0;
      if (nestedGamesBytes > 0 && rawDiskSize > nestedGamesBytes) {
        rawDiskSize -= nestedGamesBytes;
      }
    }

    const diskSizeBytes = rawDiskSize;

    let sizeAccuracy: SizeAccuracy = "unknown";
    let totalSizeBytes: number | null = null;

    if (diskSizeBytes !== null) {
      totalSizeBytes = diskSizeBytes + appDataSizeBytes;
      sizeAccuracy = item.reportedSizeBytes === null ? "recovered" : "measured";
    } else if (appDataSizeBytes > 0 && item.reportedSizeBytes === null) {
      totalSizeBytes = appDataSizeBytes;
      sizeAccuracy = "recovered";
    } else if (item.reportedSizeBytes !== null) {
      totalSizeBytes = item.reportedSizeBytes + appDataSizeBytes;
      sizeAccuracy = "estimated";
    }

    const drive =
      extractDriveLetter(item.installLocation) ||
      extractDriveLetter(item.uninstallString) ||
      extractDriveLetter(item.matchedDataDirs[0]) ||
      null;

    const { safetyLevel, safetyNoteKey } = classifyAppSafety(
      item.name,
      item.publisher,
      item.isSystemComponent,
      item.source,
      item.nonRemovableStore,
    );

    const canUninstall =
      item.source === "store"
        ? !item.nonRemovableStore && Boolean(item.appxFullName)
        : Boolean(item.quietUninstallString || item.uninstallString);

    const canQuietUninstall =
      item.source === "store"
        ? canUninstall
        : Boolean(
            item.quietUninstallString || extractMsiProductCode(item.uninstallString),
          );

    const lastActivityIso =
      latestActivityMs > 0
        ? new Date(latestActivityMs).toISOString()
        : item.steamLastUpdatedIso;

    const hasDetailsRecovered =
      (item.reportedSizeBytes === null && totalSizeBytes !== null) ||
      (item.installLocation !== null &&
        item.installLocationSource !== "registry_install_location" &&
        item.installLocationSource !== "appx_location");

    return {
      id: item.id,
      name: item.name,
      publisher: item.publisher,
      version: item.version,
      source: item.source,
      drive,
      installLocation: item.installLocation,
      installLocationSource: item.installLocationSource,
      uninstallString: item.uninstallString,
      quietUninstallString: item.quietUninstallString,
      appxFullName: item.appxFullName,
      appxFamilyName: item.appxFamilyName,
      registryKeyPath: item.registryKeyPath,
      installDate: parseWindowsInstallDate(item.installDate),
      lastActivityIso,
      reportedSizeBytes: item.reportedSizeBytes,
      diskSizeBytes,
      appDataSizeBytes,
      totalSizeBytes,
      sizeAccuracy,
      safetyLevel,
      safetyNoteKey,
      isSystemComponent: item.isSystemComponent,
      canQuietUninstall,
      canUninstall,
      matchedDataDirs: item.matchedDataDirs,
      hasDetailsRecovered,
    };
  });

  onProgress?.({
    phase: "orphans",
    current: 96,
    total: 100,
    message: "Finalizing unlisted heavy folders & drive summary...",
  });

  const orphans: OrphanFolder[] = [];
  for (const cand of candidateOrphans) {
    const st = getStats(cand.path);
    if (!st?.accessible || st.sizeBytes < ORPHAN_MIN_SIZE_BYTES) continue;
    orphans.push({
      id: makeAppId(`orphan::${normalizeWinPath(cand.path)}`),
      name: cand.name,
      path: cand.path,
      drive: extractDriveLetter(cand.path) || "C:",
      parentLabel: cand.label,
      sizeBytes: st.sizeBytes,
      fileCount: st.fileCount,
      lastModifiedIso: st.lastModifiedMs > 0 ? new Date(st.lastModifiedMs).toISOString() : null,
    });
  }
  orphans.sort((a, b) => b.sizeBytes - a.sizeBytes);

  // Sort apps largest first by default
  apps.sort((a, b) => (b.totalSizeBytes ?? -1) - (a.totalSizeBytes ?? -1));

  // Avoid double-counting shared/identical or nested install locations in totals
  const sortedInstallLocations = apps
    .map((a) => (a.installLocation ? normalizeWinPath(a.installLocation) : null))
    .filter((p): p is string => Boolean(p));

  const seenCountedInstallDirs = new Set<string>();
  const driveMeasuredMap = new Map<string, number>();
  const driveAppCountMap = new Map<string, number>();
  let totalMeasuredBytes = 0;

  for (const app of apps) {
    if (app.drive) {
      driveAppCountMap.set(app.drive, (driveAppCountMap.get(app.drive) ?? 0) + 1);
    }
    if (app.totalSizeBytes === null) continue;
    const norm = app.installLocation ? normalizeWinPath(app.installLocation) : null;
    const containsChildApp =
      norm !== null &&
      !steamGamesByRoot.has(norm) &&
      sortedInstallLocations.some(
        (other) => other !== norm && other.startsWith(`${norm}\\`),
      );
    if (containsChildApp) continue;

    let contribution = app.totalSizeBytes;
    if (norm !== null) {
      if (seenCountedInstallDirs.has(norm)) {
        // Shared parent install dir (e.g., multiple Adobe apps pointing to C:\Program Files\Adobe)
        // only add unique AppData size once we already counted the shared install dir.
        contribution = app.appDataSizeBytes;
      } else {
        seenCountedInstallDirs.add(norm);
      }
    }

    totalMeasuredBytes += contribution;
    if (app.drive) {
      driveMeasuredMap.set(
        app.drive,
        (driveMeasuredMap.get(app.drive) ?? 0) + contribution,
      );
    }
  }

  const drives: DriveInfo[] = [];
  for (const d of rawDrives) {
    const drive = (d.DeviceID || "").toUpperCase();
    if (!drive) continue;
    let totalBytes = Number(d.Size) || 0;
    let freeBytes = Number(d.FreeSpace) || 0;
    if (totalBytes === 0) {
      try {
        const st = await fs.promises.statfs(`${drive}\\`);
        totalBytes = st.bsize * st.blocks;
        freeBytes = st.bsize * st.bavail;
      } catch {
        // Leave 0 if unavailable
      }
    }
    drives.push({
      drive,
      totalBytes,
      freeBytes,
      usedBytes: Math.max(0, totalBytes - freeBytes),
      appCount: driveAppCountMap.get(drive) ?? 0,
      measuredAppsBytes: driveMeasuredMap.get(drive) ?? 0,
    });
  }
  drives.sort((a, b) => a.drive.localeCompare(b.drive));

  const recoveredSizeCount = apps.filter((a) => a.sizeAccuracy === "recovered").length;

  onProgress?.({
    phase: "done",
    current: 100,
    total: 100,
    message: "Scan completed.",
  });

  return {
    apps,
    orphans,
    drives,
    scannedAtIso: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    recoveredSizeCount,
    totalMeasuredBytes,
  };
}
