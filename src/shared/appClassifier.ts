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
  if (!norm || norm.length <= 3) return true; // e.g., "c:\" or "d:\"
  if (GENERIC_DIRS.has(norm)) return true;

  for (const extra of extraProtectedDirs) {
    if (!extra) continue;
    const normExtra = normalizeWinPath(extra);
    if (norm === normExtra) return true;
  }

  // Also reject immediate user profile folder like C:\Users\kevin
  if (/^[a-z]:\\users\\[^\\]+$/i.test(norm)) return true;
  // Reject ProgramData/AppData roots
  if (/^[a-z]:\\users\\[^\\]+\\appdata(\\(local|locallow|roaming))?$/i.test(norm)) {
    return true;
  }
  // Reject Windows subdirectories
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

  // Strip trailing icon resource index such as ",0" or ",-101"
  trimmed = trimmed.replace(/,\s*-?\d+\s*$/, "").trim();

  // Quoted path: "C:\Program Files\App\unins000.exe" /SILENT
  if (trimmed.startsWith('"')) {
    const endQuote = trimmed.indexOf('"', 1);
    if (endQuote > 1) {
      return trimmed.slice(1, endQuote).trim();
    }
  }

  // Unquoted path containing .exe / .ico / .msi / .bat / .cmd
  const extMatch = trimmed.match(/^([a-zA-Z]:\\[^<>:"|?*]+?\.(?:exe|ico|bat|cmd|msi))(?:\s|$)/i);
  if (extMatch) {
    return extMatch[1].trim();
  }

  // Fallback: raw path without arguments if it exists as a drive-rooted path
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
    // Avoid temp/uninstaller wrappers directly in Windows\Installer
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

const AMBIGUOUS_FOLDER_TOKENS = new Set([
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
    // Allow prefix match when both tokens are sufficiently specific (e.g. "krita" vs "kritafoundation")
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

  // Publisher match only when the app name shares words and publisher isn't generic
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
