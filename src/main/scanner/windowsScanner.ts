import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import {
  classifyAppSafety,
  detectLauncherSourceFromRegistry,
  extractDriveLetter,
  extractExecutablePath,
  extractMsiProductCode,
  filterSharedVendorDataDirs,
  isGenericSystemDir,
  isSafeFolderMatch,
  markSharedInstallDirs,
  matchStartupEntryToApp,
  normalizeWinPath,
  parseWindowsInstallDate,
  resolveCandidateInstallDirs,
  type StartupEntry,
} from "../../shared/appClassifier.js";
import {
  type AppFingerprintInput,
  buildInstalledAppFingerprints,
  classifyOrphanConfidence,
  evaluateOrphanCandidatePath,
  isFolderRecentlyActive,
  reasonKeyForCategory,
} from "../../shared/orphanGuard.js";
import { normalizeScanOptions } from "../../shared/scanOptions.js";
import type {
  AppSource,
  DriveInfo,
  InstalledApp,
  InstallLocationSource,
  OrphanCategory,
  OrphanFolder,
  ScanOptions,
  ScanProgressEvent,
  ScanSummary,
  SizeAccuracy,
} from "../../shared/types.js";
import { discoverEpicGames, discoverRiotGames } from "./launcherScanner.js";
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

interface RawStartupItem {
  Name?: string | null;
  Command?: string | null;
  Source?: string | null;
}

interface RawGogEntry {
  gameID?: string | null;
  gameName?: string | null;
  path?: string | null;
  uninstallCommand?: string | null;
}

interface RawUbisoftEntry {
  InstallDir?: string | null;
  PSChildName?: string | null;
}

interface RawWindowsInventory {
  registry?: RawRegistryEntry[];
  appx?: RawAppxEntry[];
  drives?: RawDriveEntry[];
  startup?: RawStartupItem[];
  gog?: RawGogEntry[];
  ubisoft?: RawUbisoftEntry[];
  steamPath?: string | null;
}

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

$disabledStartup = @{}
foreach ($apPath in @(
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run',
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run'
)) {
  $apItem = Get-ItemProperty -Path $apPath
  if ($apItem) {
    foreach ($prop in $apItem.PSObject.Properties) {
      if ($prop.Name -match '^PS(Path|ParentPath|ChildName|Drive|Provider)$') { continue }
      $bytes = $prop.Value -as [byte[]]
      if ($bytes -and $bytes.Length -gt 0 -and ($bytes[0] % 2 -eq 1)) {
        $disabledStartup[$prop.Name.ToLower()] = $true
      }
    }
  }
}

$startupItems = @()
$runSpecs = @(
  @{ Path = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'; Label = 'HKCU Run' },
  @{ Path = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run'; Label = 'HKLM Run' },
  @{ Path = 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'; Label = 'HKLM Run32' }
)
foreach ($spec in $runSpecs) {
  $runObj = Get-ItemProperty -Path $spec.Path
  if ($runObj) {
    foreach ($prop in $runObj.PSObject.Properties) {
      if ($prop.Name -match '^PS(Path|ParentPath|ChildName|Drive|Provider)$') { continue }
      if ($disabledStartup.ContainsKey($prop.Name.ToLower())) { continue }
      $val = [string]$prop.Value
      if ([string]::IsNullOrWhiteSpace($val)) { continue }
      $startupItems += [PSCustomObject]@{
        Name    = [string]$prop.Name
        Command = $val
        Source  = $spec.Label
      }
    }
  }
}

$wsh = $null
foreach ($startupDir in @(
  [Environment]::GetFolderPath('Startup'),
  [Environment]::GetFolderPath('CommonStartup')
)) {
  if ($startupDir -and (Test-Path -LiteralPath $startupDir)) {
    $files = Get-ChildItem -LiteralPath $startupDir -File
    foreach ($f in $files) {
      if ($f.Name -ieq 'desktop.ini') { continue }
      if ($disabledStartup.ContainsKey($f.Name.ToLower())) { continue }
      $cmd = $f.FullName
      if ($f.Extension -ieq '.lnk') {
        if (-not $wsh) { $wsh = New-Object -ComObject WScript.Shell }
        $sc = $wsh.CreateShortcut($f.FullName)
        if ($sc -and $sc.TargetPath) { $cmd = $sc.TargetPath }
      }
      $startupItems += [PSCustomObject]@{
        Name    = [System.IO.Path]::GetFileNameWithoutExtension($f.Name)
        Command = [string]$cmd
        Source  = 'Startup Folder'
      }
    }
  }
}

$gogItems = @()
foreach ($g in (Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\*')) {
  if ($g.gameName -and $g.path) {
    $gogItems += [PSCustomObject]@{
      gameID           = [string]$g.gameID
      gameName         = [string]$g.gameName
      path             = [string]$g.path
      uninstallCommand = [string]$g.uninstallCommand
    }
  }
}

$ubisoftItems = @()
foreach ($u in (Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs\\*')) {
  if ($u.InstallDir) {
    $ubisoftItems += [PSCustomObject]@{
      InstallDir  = [string]$u.InstallDir
      PSChildName = [string]$u.PSChildName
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
  startup   = $startupItems
  gog       = $gogItems
  ubisoft   = $ubisoftItems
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
 * Performs a full 100% local scan of Windows applications, Store packages, game launchers
 * (Steam, Epic Games, Riot, GOG, Ubisoft), startup entries, shared folders, and disk sizes,
 * honoring user-selected ScanOptions and applying strict AppData/ProgramData guardrails.
 */
export async function scanWindowsPc(
  onProgress?: (ev: ScanProgressEvent) => void,
  providedOptions?: ScanOptions,
): Promise<ScanSummary> {
  const startedAt = Date.now();
  const options = normalizeScanOptions(providedOptions);
  const selectedDrivesSet = new Set(options.drives.map((d) => d.toUpperCase()));
  const envDirs = getEnvDirs();
  const extraProtectedDirs = [
    envDirs.programFiles,
    envDirs.programFilesX86,
    envDirs.localAppData,
    envDirs.roamingAppData,
    envDirs.programData,
    envDirs.localPrograms,
  ].filter(Boolean);

  const isSourceEnabled = (source: AppSource): boolean => {
    switch (source) {
      case "store":
        return options.sources.storeApps;
      case "steam":
        return options.sources.launchers.steam;
      case "epic":
        return options.sources.launchers.epic;
      case "riot":
        return options.sources.launchers.riot;
      case "gog":
        return options.sources.launchers.gog;
      case "ubisoft":
        return options.sources.launchers.ubisoft;
      case "win32":
      case "msi":
      case "ea":
      case "battlenet":
        return options.sources.registryApps;
    }
  };

  const matchesDriveFilter = (drive: string | null): boolean => {
    if (selectedDrivesSet.size === 0) return true;
    if (!drive) return selectedDrivesSet.has("C:");
    return selectedDrivesSet.has(drive.toUpperCase());
  };

  onProgress?.({
    phase: "registry",
    current: 5,
    total: 100,
    message: "Reading Windows Registry, Microsoft Store, startup items, and drives...",
  });

  const inventory = await fetchWindowsInventory();
  const rawReg = Array.isArray(inventory.registry) ? inventory.registry : [];
  const rawAppx = Array.isArray(inventory.appx) ? inventory.appx : [];
  const rawDrives = Array.isArray(inventory.drives) ? inventory.drives : [];
  const rawStartup = Array.isArray(inventory.startup) ? inventory.startup : [];
  const rawGog = Array.isArray(inventory.gog) ? inventory.gog : [];
  const rawUbisoft = Array.isArray(inventory.ubisoft) ? inventory.ubisoft : [];

  const startupEntries: StartupEntry[] = options.includeStartupCheck
    ? rawStartup
        .filter((s) => s.Name && s.Command)
        .map((s) => ({
          name: String(s.Name).trim(),
          command: String(s.Command).trim(),
          exePath: extractExecutablePath(String(s.Command)),
          source: String(s.Source || "Run"),
        }))
    : [];

  const allStartupFingerprints: AppFingerprintInput[] = rawStartup
    .filter((s) => s.Name && s.Command)
    .map((s) => ({
      name: String(s.Name).trim(),
      startupCommand: String(s.Command).trim(),
    }));

  onProgress?.({
    phase: "steam",
    current: 20,
    total: 100,
    message: "Checking local game launchers (Steam, Epic Games, Riot)...",
  });

  const [
    steamGames,
    epicGames,
    riotGames,
    pfSubdirs,
    pf86Subdirs,
    localProgSubdirs,
    roamingSubdirs,
    localSubdirs,
    progDataSubdirs,
  ] = await Promise.all([
    discoverSteamGames(inventory.steamPath || null),
    discoverEpicGames(envDirs.programData),
    discoverRiotGames(envDirs.programData),
    listImmediateSubdirs(envDirs.programFiles),
    listImmediateSubdirs(envDirs.programFilesX86),
    envDirs.localPrograms ? listImmediateSubdirs(envDirs.localPrograms) : Promise.resolve([]),
    envDirs.roamingAppData ? listImmediateSubdirs(envDirs.roamingAppData) : Promise.resolve([]),
    envDirs.localAppData ? listImmediateSubdirs(envDirs.localAppData) : Promise.resolve([]),
    listImmediateSubdirs(envDirs.programData),
  ]);

  const steamById = new Map(steamGames.map((g) => [g.appId, g]));
  const matchedSteamIds = new Set<string>();
  const matchedInstallDirs = new Set<string>();
  const programDirPool = [...pfSubdirs, ...pf86Subdirs, ...localProgSubdirs];

  interface PendingApp {
    id: string;
    name: string;
    publisher: string;
    version: string;
    source: AppSource;
    installLocation: string | null;
    installLocationSource: InstallLocationSource | null;
    isSharedInstallDir: boolean;
    sharedWithCount: number;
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
  const fingerprintInputs: AppFingerprintInput[] = [...allStartupFingerprints];

  for (const entry of rawReg) {
    const name = (entry.DisplayName || "").trim();
    if (!name) continue;
    const publisherRaw = cleanPublisher(entry.Publisher);
    const uninstallRaw = (entry.UninstallString || "").trim() || null;
    const quietUninstallRaw = (entry.QuietUninstallString || "").trim() || null;

    fingerprintInputs.push({
      name,
      publisher: publisherRaw,
      installLocation: (entry.InstallLocation || entry.InnoAppPath || "").trim() || null,
      uninstallString: uninstallRaw,
      quietUninstallString: quietUninstallRaw,
      displayIcon: (entry.DisplayIcon || "").trim() || null,
    });

    if (entry.ParentKeyName && entry.ParentKeyName.trim().length > 0) continue;

    const version = (entry.DisplayVersion || "").trim();
    const publisher = publisherRaw;
    const uninstallString = uninstallRaw;
    const quietUninstallString = quietUninstallRaw;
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

    const detectedLauncher = detectLauncherSourceFromRegistry(
      name,
      publisher,
      uninstallString,
      installLocation,
    );
    if (detectedLauncher) {
      source = detectedLauncher;
    }

    if (installLocation) {
      matchedInstallDirs.add(normalizeWinPath(installLocation));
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
      isSharedInstallDir: false,
      sharedWithCount: 1,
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

  // Steam titles missing from Windows Uninstall Registry
  for (const game of steamGames) {
    if (matchedSteamIds.has(game.appId)) continue;
    matchedInstallDirs.add(normalizeWinPath(game.installDir));
    pendingApps.push({
      id: makeAppId(`steam::${game.appId}`),
      name: game.name,
      publisher: "Steam",
      version: "",
      source: "steam",
      installLocation: game.installDir,
      installLocationSource: "steam_manifest",
      isSharedInstallDir: false,
      sharedWithCount: 1,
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

  // Epic Games & Unreal Engine titles from local ProgramData manifests
  for (const epic of epicGames) {
    const normLoc = normalizeWinPath(epic.installLocation);
    if (matchedInstallDirs.has(normLoc)) continue;
    matchedInstallDirs.add(normLoc);
    pendingApps.push({
      id: makeAppId(`epic::${epic.installationGuid}`),
      name: epic.displayName,
      publisher: "Epic Games",
      version: epic.appVersion,
      source: "epic",
      installLocation: epic.installLocation,
      installLocationSource: "epic_manifest",
      isSharedInstallDir: false,
      sharedWithCount: 1,
      uninstallString: epic.uninstallUri,
      quietUninstallString: null,
      appxFullName: null,
      appxFamilyName: null,
      registryKeyPath: null,
      installDate: null,
      reportedSizeBytes: epic.installSizeBytes,
      steamLastUpdatedIso: null,
      isSystemComponent: false,
      nonRemovableStore: false,
      matchedDataDirs: [],
    });
  }

  // Riot Games titles from local RiotClientInstalls.json
  for (const riot of riotGames) {
    const normLoc = normalizeWinPath(riot.installLocation);
    if (matchedInstallDirs.has(normLoc)) continue;
    matchedInstallDirs.add(normLoc);
    pendingApps.push({
      id: makeAppId(`riot::${riot.id}`),
      name: riot.displayName,
      publisher: "Riot Games",
      version: "",
      source: "riot",
      installLocation: riot.installLocation,
      installLocationSource: "riot_manifest",
      isSharedInstallDir: false,
      sharedWithCount: 1,
      uninstallString: riot.clientExePath
        ? `"${riot.clientExePath}" --uninstall-product=${riot.id} --uninstall-patchline=live`
        : null,
      quietUninstallString: null,
      appxFullName: null,
      appxFamilyName: null,
      registryKeyPath: null,
      installDate: null,
      reportedSizeBytes: null,
      steamLastUpdatedIso: null,
      isSystemComponent: false,
      nonRemovableStore: false,
      matchedDataDirs: [],
    });
  }

  // GOG Galaxy titles from Registry
  for (const gog of rawGog) {
    const gPath = (gog.path || "").trim().replace(/\\+$/, "");
    const gName = (gog.gameName || "").trim();
    if (!gPath || !gName || !fs.existsSync(gPath)) continue;
    const normLoc = normalizeWinPath(gPath);
    if (matchedInstallDirs.has(normLoc)) continue;
    matchedInstallDirs.add(normLoc);
    pendingApps.push({
      id: makeAppId(`gog::${gog.gameID || gName}`),
      name: gName,
      publisher: "GOG.com",
      version: "",
      source: "gog",
      installLocation: gPath,
      installLocationSource: "launcher_registry",
      isSharedInstallDir: false,
      sharedWithCount: 1,
      uninstallString: (gog.uninstallCommand || "").trim() || null,
      quietUninstallString: null,
      appxFullName: null,
      appxFamilyName: null,
      registryKeyPath: null,
      installDate: null,
      reportedSizeBytes: null,
      steamLastUpdatedIso: null,
      isSystemComponent: false,
      nonRemovableStore: false,
      matchedDataDirs: [],
    });
  }

  // Ubisoft Connect titles from Registry
  for (const ubi of rawUbisoft) {
    const uPath = (ubi.InstallDir || "").trim().replace(/\//g, "\\").replace(/\\+$/, "");
    if (!uPath || !fs.existsSync(uPath)) continue;
    const normLoc = normalizeWinPath(uPath);
    if (matchedInstallDirs.has(normLoc)) continue;
    matchedInstallDirs.add(normLoc);
    const uName = path.win32.basename(uPath);
    pendingApps.push({
      id: makeAppId(`ubisoft::${ubi.PSChildName || uName}`),
      name: uName,
      publisher: "Ubisoft",
      version: "",
      source: "ubisoft",
      installLocation: uPath,
      installLocationSource: "launcher_registry",
      isSharedInstallDir: false,
      sharedWithCount: 1,
      uninstallString: ubi.PSChildName ? `uplay://uninstall/${ubi.PSChildName}` : null,
      quietUninstallString: null,
      appxFullName: null,
      appxFamilyName: null,
      registryKeyPath: null,
      installDate: null,
      reportedSizeBytes: null,
      steamLastUpdatedIso: null,
      isSystemComponent: false,
      nonRemovableStore: false,
      matchedDataDirs: [],
    });
  }

  // Microsoft Store / Appx packages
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
      isSharedInstallDir: false,
      sharedWithCount: 1,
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

  // Register all matched data dirs & app fingerprints BEFORE filterSharedVendorDataDirs drops vendor roots
  for (const item of pendingApps) {
    fingerprintInputs.push({
      name: item.name,
      publisher: item.publisher,
      installLocation: item.installLocation,
      uninstallString: item.uninstallString,
      quietUninstallString: item.quietUninstallString,
      appxFamilyName: item.appxFamilyName,
      matchedDataDirs: item.matchedDataDirs,
    });
  }
  for (const pkg of rawAppx) {
    const pkgName = (pkg.Name || "").trim();
    if (!pkgName) continue;
    fingerprintInputs.push({
      name: formatAppxDisplayName(pkgName) || pkgName,
      publisher: cleanPublisher(pkg.Publisher),
      installLocation: (pkg.InstallLocation || "").trim() || null,
      appxName: pkgName,
      appxFamilyName: (pkg.PackageFamilyName || "").trim() || null,
    });
  }

  filterSharedVendorDataDirs(pendingApps);
  markSharedInstallDirs(pendingApps);

  const visiblePendingApps = pendingApps.filter((item) => {
    if (!isSourceEnabled(item.source)) return false;
    const appDrive =
      extractDriveLetter(item.installLocation) ||
      extractDriveLetter(item.uninstallString) ||
      extractDriveLetter(item.matchedDataDirs[0]) ||
      null;
    return matchesDriveFilter(appDrive);
  });

  const fingerprints = buildInstalledAppFingerprints(
    fingerprintInputs,
    extraProtectedDirs,
  );

  const appDirsToWalk: string[] = [];
  const seenAppWalkDirs = new Set<string>();

  const queueAppWalkDir = (dir: string | null) => {
    if (!dir || !options.measureAppSizes) return;
    if (/\\windowsapps\\/i.test(dir)) return;
    const norm = normalizeWinPath(dir);
    if (seenAppWalkDirs.has(norm)) return;
    seenAppWalkDirs.add(norm);
    appDirsToWalk.push(dir);
  };

  for (const item of visiblePendingApps) {
    if (item.installLocation) {
      queueAppWalkDir(item.installLocation);
    }
    for (const d of item.matchedDataDirs) {
      queueAppWalkDir(d);
    }
  }

  const orphanSearchRoots: Array<{
    dir: string;
    label: string;
    category: OrphanCategory;
  }> = [];
  const seenRootDirs = new Set<string>();

  const addOrphanRoot = (
    dir: string | null | undefined,
    label: string,
    category: OrphanCategory,
  ) => {
    if (!dir) return;
    const norm = normalizeWinPath(dir);
    if (!norm || seenRootDirs.has(norm)) return;
    const rootDrive = extractDriveLetter(dir) || "C:";
    if (!matchesDriveFilter(rootDrive)) return;
    seenRootDirs.add(norm);
    orphanSearchRoots.push({ dir, label, category });
  };

  if (options.orphanScopes.programFiles) {
    addOrphanRoot(envDirs.programFiles, "Program Files", "program_files");
    addOrphanRoot(envDirs.programFilesX86, "Program Files (x86)", "program_files");
    addOrphanRoot(envDirs.localPrograms, "AppData\\Local\\Programs", "program_files");
  }

  if (options.orphanScopes.gameLibraries) {
    for (const d of rawDrives) {
      const dev = (d.DeviceID || "").toUpperCase();
      if (!dev || dev === "C:") continue;
      for (const sub of ["Games", "Jeux", "Program Files", "Apps"]) {
        const candidate = `${dev}\\${sub}`;
        if (fs.existsSync(candidate)) {
          addOrphanRoot(candidate, `${dev}\\${sub}`, "game_library");
        }
      }
    }
  }

  if (options.orphanScopes.appDataLocal) {
    addOrphanRoot(envDirs.localAppData, "AppData\\Local", "appdata_local");
  }

  if (options.orphanScopes.appDataRoaming) {
    addOrphanRoot(envDirs.roamingAppData, "AppData\\Roaming", "appdata_roaming");
  }

  if (options.orphanScopes.programData) {
    addOrphanRoot(envDirs.programData, "ProgramData", "programdata");
  }

  for (const customDir of options.orphanScopes.customDirs) {
    if (isGenericSystemDir(customDir, extraProtectedDirs)) continue;
    if (!fs.existsSync(customDir)) continue;
    addOrphanRoot(customDir, customDir, "custom");
  }

  const cachedSubdirLists = new Map<string, Array<{ name: string; path: string }>>([
    [normalizeWinPath(envDirs.programFiles), pfSubdirs],
    [normalizeWinPath(envDirs.programFilesX86), pf86Subdirs],
    [normalizeWinPath(envDirs.programData), progDataSubdirs],
  ]);
  if (envDirs.localPrograms) {
    cachedSubdirLists.set(normalizeWinPath(envDirs.localPrograms), localProgSubdirs);
  }
  if (envDirs.roamingAppData) {
    cachedSubdirLists.set(normalizeWinPath(envDirs.roamingAppData), roamingSubdirs);
  }
  if (envDirs.localAppData) {
    cachedSubdirLists.set(normalizeWinPath(envDirs.localAppData), localSubdirs);
  }

  const candidateOrphans: Array<{
    name: string;
    path: string;
    label: string;
    category: OrphanCategory;
  }> = [];
  const seenOrphanPaths = new Set<string>();

  for (const root of orphanSearchRoots) {
    const normRoot = normalizeWinPath(root.dir);
    const subdirs =
      cachedSubdirLists.get(normRoot) ?? (await listImmediateSubdirs(root.dir));
    for (const sub of subdirs) {
      const norm = normalizeWinPath(sub.path);
      if (seenOrphanPaths.has(norm)) continue;
      const verdict = evaluateOrphanCandidatePath({
        name: sub.name,
        fullPath: sub.path,
        category: root.category,
        fingerprints,
        excludedPaths: options.excludedPaths,
        extraProtectedDirs,
      });
      if (!verdict.allowed) continue;
      seenOrphanPaths.add(norm);
      candidateOrphans.push({
        name: sub.name,
        path: sub.path,
        label: root.label,
        category: root.category,
      });
    }
  }

  const allDirsToMeasure = Array.from(
    new Set([...appDirsToWalk, ...candidateOrphans.map((o) => o.path)]),
  );

  let walkResults = new Map<string, DirectoryWalkStats>();
  if (allDirsToMeasure.length > 0) {
    onProgress?.({
      phase: "sizing",
      current: 30,
      total: 100,
      message: `Measuring real disk size across ${allDirsToMeasure.length} folders...`,
    });

    walkResults = await measureDirectoriesBatch(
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
  }

  const getStats = (dir: string): DirectoryWalkStats | undefined =>
    walkResults.get(dir.toLowerCase());

  const steamGamesByRoot = new Map<string, number>();
  for (const g of steamGames) {
    const gStats = getStats(g.installDir);
    const gSize = gStats?.accessible && gStats.sizeBytes > 0 ? gStats.sizeBytes : 0;
    if (gSize === 0) continue;
    const normGame = normalizeWinPath(g.installDir);
    for (const item of visiblePendingApps) {
      if (item.source === "steam" || !item.installLocation) continue;
      if (item.name.toLowerCase() !== "steam") continue;
      const normClient = normalizeWinPath(item.installLocation);
      if (normGame.startsWith(`${normClient}\\`)) {
        steamGamesByRoot.set(normClient, (steamGamesByRoot.get(normClient) ?? 0) + gSize);
      }
    }
  }

  const apps: InstalledApp[] = visiblePendingApps.map((item) => {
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

    const startupMatch = matchStartupEntryToApp(item, startupEntries);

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
      isSharedInstallDir: item.isSharedInstallDir,
      sharedWithCount: item.sharedWithCount,
      runsAtStartup: startupMatch !== null,
      startupCommand: startupMatch ? startupMatch.command : null,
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

  const minOrphanBytes = Math.max(1, options.orphanMinSizeMb) * 1024 * 1024;
  const nowMs = Date.now();
  const orphans: OrphanFolder[] = [];
  for (const cand of candidateOrphans) {
    const st = getStats(cand.path);
    if (!st?.accessible || st.sizeBytes < minOrphanBytes) continue;
    const recentlyActive = isFolderRecentlyActive(st.lastModifiedMs, nowMs);
    orphans.push({
      id: makeAppId(`orphan::${normalizeWinPath(cand.path)}`),
      name: cand.name,
      path: cand.path,
      drive: extractDriveLetter(cand.path) || "C:",
      parentLabel: cand.label,
      category: cand.category,
      confidence: classifyOrphanConfidence(cand.category, recentlyActive),
      recentlyActive,
      reasonKey: reasonKeyForCategory(cand.category),
      sizeBytes: st.sizeBytes,
      fileCount: st.fileCount,
      lastModifiedIso: st.lastModifiedMs > 0 ? new Date(st.lastModifiedMs).toISOString() : null,
    });
  }
  orphans.sort((a, b) => b.sizeBytes - a.sizeBytes);

  apps.sort((a, b) => (b.totalSizeBytes ?? -1) - (a.totalSizeBytes ?? -1));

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
    fromCache: false,
    appliedOptions: options,
  };
}
