import path from "node:path";
import type {
  AppSource,
  InstallLocationSource,
  SafetyLevel,
} from "./types.js";

const GENERIC_DIRS = new Set([
  "c:",
  "c:\\",
  "c:\\windows",
  "c:\\windows\\system32",
  "c:\\windows\\syswow64",
  "c:\\windows\\installer",
  "c:\\program files",
  "c:\\program files (x86)",
  "c:\\program files\\common files",
  "c:\\program files (x86)\\common files",
  "c:\\program files\\windowsapps",
  "c:\\programdata",
  "c:\\users",
]);

const PROTECTED_SYSTEM_PREFIXES = [
  "\\windows\\",
  "\\windowsapps\\",
  "\\system volume information",
  "\\$recycle.bin",
];

const IGNORED_UNINSTALL_EXES = new Set([
  "msiexec.exe",
  "cmd.exe",
  "rundll32.exe",
  "powershell.exe",
  "pwsh.exe",
  "wscript.exe",
  "cscript.exe",
  "regsvr32.exe",
  "explorer.exe",
  "control.exe",
]);

export interface StartupEntry {
  name: string;
  command: string;
  exePath: string | null;
  source: string;
}

/**
 * Normalizes a Windows path for comparisons (lowercase, no trailing slash except drive root).
 */
export function normalizeWinPath(rawPath: string): string {
  const cleaned = rawPath.trim().replace(/^["']|["']$/g, "").replace(/\//g, "\\");
  const withoutTrailing = cleaned.replace(/\\+$/, "");
  if (/^[a-zA-Z]:$/.test(withoutTrailing)) {
    return `${withoutTrailing.toLowerCase()}\\`;
  }
  return withoutTrailing.toLowerCase();
}

/**
 * Extracts uppercase drive letter with colon (e.g., "C:") from a Windows path.
 */
export function extractDriveLetter(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  const match = rawPath.trim().replace(/^["']/, "").match(/^([a-zA-Z]):(?:\\|\/|$)/);
  return match ? `${match[1].toUpperCase()}:` : null;
}

/**
 * Formats Windows Registry InstallDate ("YYYYMMDD") or ISO string into "YYYY-MM-DD".
 */
export function parseWindowsInstallDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();
  const yyyymmdd = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (yyyymmdd) {
    const year = Number(yyyymmdd[1]);
    const month = Number(yyyymmdd[2]);
    const day = Number(yyyymmdd[3]);
    if (year >= 1995 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${yyyymmdd[1]}-${yyyymmdd[2]}-${yyyymmdd[3]}`;
    }
  }
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
}

/**
 * Checks whether a path points to a broad OS root/parent directory that must NEVER
 * be measured as a single app or deleted.
 */
export function isGenericSystemDir(
  dirPath: string | null | undefined,
  extraProtectedDirs: string[] = [],
): boolean {
  if (!dirPath) return true;
  const norm = normalizeWinPath(dirPath);
  if (!norm || norm.length <= 3) return true;
  if (GENERIC_DIRS.has(norm)) return true;

  for (const extra of extraProtectedDirs) {
    if (!extra) continue;
    const normExtra = normalizeWinPath(extra);
    if (norm === normExtra) return true;
  }

  if (/^[a-z]:\\users\\[^\\]+$/i.test(norm)) return true;
  if (/^[a-z]:\\users\\[^\\]+\\appdata(\\(local|locallow|roaming))?$/i.test(norm)) {
    return true;
  }
  for (const prefix of PROTECTED_SYSTEM_PREFIXES) {
    if (norm.includes(prefix)) return true;
  }
  if (/^[a-z]:\\windows$/i.test(norm)) return true;

  return false;
}

/**
 * Extracts an executable or icon file path from a Windows command line or DisplayIcon string.
 */
export function extractExecutablePath(command: string | null | undefined): string | null {
  if (!command) return null;
  let trimmed = command.trim();
  if (!trimmed) return null;

  trimmed = trimmed.replace(/,\s*-?\d+\s*$/, "").trim();

  if (trimmed.startsWith('"')) {
    const endQuote = trimmed.indexOf('"', 1);
    if (endQuote > 1) {
      return trimmed.slice(1, endQuote).trim();
    }
  }

  const extMatch = trimmed.match(/^([a-zA-Z]:\\[^<>:"|?*]+?\.(?:exe|ico|bat|cmd|msi))(?:\s|$)/i);
  if (extMatch) {
    return extMatch[1].trim();
  }

  if (/^[a-zA-Z]:\\/.test(trimmed) && !trimmed.includes(" --") && !trimmed.includes(" /")) {
    return trimmed;
  }

  return null;
}

/**
 * Splits a command string into executable + argument array safely.
 */
export function splitCommandLine(command: string): { file: string; args: string[] } | null {
  const trimmed = command.trim();
  if (!trimmed) return null;

  const tokens: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && /\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) {
    tokens.push(current);
  }

  if (tokens.length === 0) return null;
  return { file: tokens[0], args: tokens.slice(1) };
}

/**
 * Parses an MSI product GUID like {12345678-1234-1234-1234-1234567890AB} from UninstallString.
 */
export function extractMsiProductCode(uninstallString: string | null | undefined): string | null {
  if (!uninstallString) return null;
  if (!/msiexec/i.test(uninstallString)) return null;
  const match = uninstallString.match(/(\{[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}\})/);
  return match ? match[1] : null;
}

/**
 * Resolves the most likely install directory from Registry/Appx metadata without touching disk yet.
 */
export function resolveCandidateInstallDirs(input: {
  installLocation?: string | null;
  innoAppPath?: string | null;
  quietUninstallString?: string | null;
  uninstallString?: string | null;
  displayIcon?: string | null;
  extraProtectedDirs?: string[];
}): Array<{ dir: string; source: InstallLocationSource }> {
  const candidates: Array<{ dir: string; source: InstallLocationSource }> = [];
  const seen = new Set<string>();

  const pushDir = (dir: string | null | undefined, source: InstallLocationSource) => {
    if (!dir) return;
    const cleaned = dir.trim().replace(/^["']|["']$/g, "").replace(/[\\/]+$/, "");
    if (!cleaned || isGenericSystemDir(cleaned, input.extraProtectedDirs)) return;
    const norm = normalizeWinPath(cleaned);
    if (seen.has(norm)) return;
    seen.add(norm);
    candidates.push({ dir: cleaned, source });
  };

  pushDir(input.installLocation, "registry_install_location");
  pushDir(input.innoAppPath, "inno_app_path");

  for (const cmd of [input.quietUninstallString, input.uninstallString]) {
    const exePath = extractExecutablePath(cmd);
    if (!exePath) continue;
    const baseName = path.win32.basename(exePath).toLowerCase();
    if (IGNORED_UNINSTALL_EXES.has(baseName)) continue;
    const parent = path.win32.dirname(exePath);
    if (/\\windows\\installer/i.test(parent)) continue;
    pushDir(parent, "uninstall_string");
  }

  const iconExe = extractExecutablePath(input.displayIcon);
  if (iconExe) {
    const baseName = path.win32.basename(iconExe).toLowerCase();
    if (!IGNORED_UNINSTALL_EXES.has(baseName)) {
      const parent = path.win32.dirname(iconExe);
      if (!/\\windows\\installer/i.test(parent)) {
        pushDir(parent, "display_icon");
      }
    }
  }

  return candidates;
}

/**
 * Normalizes an app or folder name for safe matching across Program Files and AppData.
 */
export function normalizeMatchToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(x64|x86|64-bit|32-bit|win64|win32|setup|installer)\b/gi, " ")
    .replace(/\bv?\d+(?:\.\d+)+\b/g, " ")
    .replace(/[^a-z0-9]/g, "");
}

export const AMBIGUOUS_FOLDER_TOKENS = new Set([
  "app",
  "apps",
  "application",
  "common",
  "data",
  "default",
  "desktop",
  "doc",
  "docs",
  "files",
  "game",
  "games",
  "local",
  "microsoft",
  "program",
  "programs",
  "roaming",
  "shared",
  "software",
  "system",
  "temp",
  "test",
  "tool",
  "tools",
  "update",
  "updater",
  "user",
  "windows",
]);

/**
 * Checks whether a folder name in AppData/ProgramData/Program Files confidently belongs
 * to a given application without risky false positives.
 */
export function isSafeFolderMatch(
  appName: string,
  publisher: string,
  folderName: string,
  allowPublisherFallback = true,
): boolean {
  const folderToken = normalizeMatchToken(folderName);
  if (folderToken.length < 4 || AMBIGUOUS_FOLDER_TOKENS.has(folderToken)) {
    return false;
  }

  const appToken = normalizeMatchToken(appName);
  if (appToken.length >= 4 && !AMBIGUOUS_FOLDER_TOKENS.has(appToken)) {
    if (folderToken === appToken) return true;
    if (
      Math.min(folderToken.length, appToken.length) >= 5 &&
      (appToken.startsWith(folderToken) || folderToken.startsWith(appToken))
    ) {
      return true;
    }
  }

  if (!allowPublisherFallback) {
    return false;
  }

  const pubToken = normalizeMatchToken(publisher);
  if (
    pubToken.length >= 6 &&
    !AMBIGUOUS_FOLDER_TOKENS.has(pubToken) &&
    folderToken === pubToken &&
    appToken.includes(pubToken.slice(0, 5))
  ) {
    return true;
  }

  return false;
}

/**
 * Removes ambiguous shared vendor data folders (e.g., "NVIDIA" or "Adobe" in AppData/ProgramData)
 * when multiple distinct apps match the same parent vendor folder, preventing inflated sizes
 * and accidental deletion of shared vendor caches when uninstalling a single sub-component.
 */
export function filterSharedVendorDataDirs<
  T extends { name: string; matchedDataDirs: string[] },
>(items: T[]): void {
  const claimCounts = new Map<string, number>();
  for (const item of items) {
    for (const dir of item.matchedDataDirs) {
      const norm = normalizeWinPath(dir);
      claimCounts.set(norm, (claimCounts.get(norm) ?? 0) + 1);
    }
  }

  for (const item of items) {
    const appToken = normalizeMatchToken(item.name);
    item.matchedDataDirs = item.matchedDataDirs.filter((dir) => {
      const count = claimCounts.get(normalizeWinPath(dir)) ?? 0;
      if (count <= 1) return true;
      const folderToken = normalizeMatchToken(path.win32.basename(dir));
      return folderToken === appToken;
    });
  }
}

/**
 * Marks applications that share an identical install directory (e.g. Adobe Creative Cloud apps
 * pointing to C:\Program Files\Adobe).
 */
export function markSharedInstallDirs<
  T extends {
    installLocation: string | null;
    isSharedInstallDir: boolean;
    sharedWithCount: number;
  },
>(items: T[]): void {
  const dirCounts = new Map<string, number>();
  for (const item of items) {
    if (!item.installLocation) continue;
    const norm = normalizeWinPath(item.installLocation);
    dirCounts.set(norm, (dirCounts.get(norm) ?? 0) + 1);
  }

  for (const item of items) {
    if (!item.installLocation) {
      item.isSharedInstallDir = false;
      item.sharedWithCount = 1;
      continue;
    }
    const count = dirCounts.get(normalizeWinPath(item.installLocation)) ?? 1;
    item.sharedWithCount = count;
    item.isSharedInstallDir = count > 1;
  }
}

/**
 * Finds whether any Windows Startup entry belongs to a given installed app.
 */
export function matchStartupEntryToApp(
  app: {
    name: string;
    publisher: string;
    installLocation: string | null;
    isSharedInstallDir?: boolean;
  },
  startupEntries: StartupEntry[],
): StartupEntry | null {
  const appInstallNorm = app.installLocation ? normalizeWinPath(app.installLocation) : null;
  const appToken = normalizeMatchToken(app.name);

  // 1. Exact path containment match (unless the install dir is shared by unrelated sibling apps)
  if (appInstallNorm && !app.isSharedInstallDir) {
    for (const entry of startupEntries) {
      if (!entry.exePath) continue;
      const exeNorm = normalizeWinPath(entry.exePath);
      if (exeNorm.startsWith(`${appInstallNorm}\\`)) {
        return entry;
      }
    }
  }

  // 2. Match by startup entry display name / exe name against app name
  for (const entry of startupEntries) {
    const entryNameToken = normalizeMatchToken(entry.name);
    if (
      entryNameToken.length >= 4 &&
      appToken.length >= 4 &&
      !AMBIGUOUS_FOLDER_TOKENS.has(entryNameToken) &&
      (entryNameToken === appToken ||
        (Math.min(entryNameToken.length, appToken.length) >= 6 &&
          (appToken.startsWith(entryNameToken) || entryNameToken.startsWith(appToken))))
    ) {
      return entry;
    }

    if (entry.exePath && appInstallNorm && app.isSharedInstallDir) {
      // For shared install directories, check if startup entry name matches app name specifically
      const exeBase = normalizeMatchToken(
        path.win32.basename(entry.exePath, path.win32.extname(entry.exePath)),
      );
      if (exeBase.length >= 5 && appToken.includes(exeBase)) {
        return entry;
      }
    }
  }

  return null;
}

/**
 * Classifies registry uninstall entries from known game launchers into specific AppSource tags.
 */
export function detectLauncherSourceFromRegistry(
  name: string,
  publisher: string,
  uninstallString: string | null,
  installLocation: string | null,
): AppSource | null {
  const cmd = (uninstallString || "").toLowerCase();
  const loc = (installLocation || "").toLowerCase();
  const pub = publisher.toLowerCase();
  const n = name.toLowerCase();

  if (cmd.includes("steam://uninstall/")) return "steam";
  if (cmd.includes("com.epicgames.launcher://") || loc.includes("\\epic games\\")) {
    if (!n.includes("epic games launcher") && !n.includes("epic online services")) {
      return "epic";
    }
  }
  if (cmd.includes("riotclientservices.exe") || loc.includes("\\riot games\\")) {
    if (!n.includes("riot client") && !n.includes("riot vanguard")) {
      return "riot";
    }
  }
  if (cmd.includes("galaxyclient") || loc.includes("\\gog galaxy\\games\\")) return "gog";
  if (cmd.includes("uplay://") || cmd.includes("upc://") || loc.includes("\\ubisoft game launcher\\games\\")) {
    return "ubisoft";
  }
  if (pub.includes("electronic arts") || loc.includes("\\ea games\\")) {
    if (!n.includes("ea app")) return "ea";
  }
  if (cmd.includes("battle.net") || (pub.includes("blizzard") && !n.includes("battle.net"))) {
    return "battlenet";
  }
  return null;
}

const SYSTEM_PATTERNS: Array<{ re: RegExp; noteKey: string }> = [
  { re: /visual c\+\+.*(redistributable|runtime)/i, noteKey: "note_vcredist" },
  { re: /microsoft \.net (runtime|desktop runtime|sdk|core|framework)/i, noteKey: "note_dotnet" },
  { re: /microsoft edge webview2/i, noteKey: "note_webview2" },
  { re: /windows (driver|software development kit|sdk|app runtime)/i, noteKey: "note_windows_sdk" },
  { re: /\b(vulkan|directx|openal|physx)\b/i, noteKey: "note_graphics_runtime" },
  { re: /\b(driver|pilote|realtek|chipset|intel\(r\)|amd software|nvidia graphics|geforce experience|cuda)\b/i, noteKey: "note_driver" },
  { re: /^microsoft\.windows|^windows\./i, noteKey: "note_windows_core" },
];

const CAUTION_PATTERNS: Array<{ re: RegExp; noteKey: string }> = [
  { re: /\b(git|node\.js|python|java|jdk|jre|docker|wsl|powershell|android studio)\b/i, noteKey: "note_dev_tool" },
  { re: /\b(antivirus|defender|vpn|firewall|bonjour)\b/i, noteKey: "note_security_net" },
  { re: /^microsoft (edge|onedrive|teams|office|365)/i, noteKey: "note_ms_suite" },
];

/**
 * Classifies whether uninstalling an application is generally safe, requires caution,
 * or touches an underlying system/runtime dependency.
 */
export function classifyAppSafety(
  name: string,
  publisher: string,
  isSystemComponent: boolean,
  source: AppSource,
  nonRemovableStore = false,
): { safetyLevel: SafetyLevel; safetyNoteKey: string | null } {
  if (nonRemovableStore || isSystemComponent) {
    return { safetyLevel: "system", safetyNoteKey: "note_system_component" };
  }

  for (const p of SYSTEM_PATTERNS) {
    if (p.re.test(name)) {
      return { safetyLevel: "system", safetyNoteKey: p.noteKey };
    }
  }

  for (const p of CAUTION_PATTERNS) {
    if (p.re.test(name)) {
      return { safetyLevel: "caution", safetyNoteKey: p.noteKey };
    }
  }

  if (source === "store" && /microsoft/i.test(publisher) && /windows|xbox|store|extensions|codec/i.test(name)) {
    return { safetyLevel: "caution", safetyNoteKey: "note_store_builtin" };
  }

  return { safetyLevel: "safe", safetyNoteKey: null };
}
