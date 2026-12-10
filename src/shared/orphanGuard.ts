import path from "node:path";
import {
  AMBIGUOUS_FOLDER_TOKENS,
  extractExecutablePath,
  isGenericSystemDir,
  normalizeMatchToken,
  normalizeWinPath,
} from "./appClassifier.js";
import type {
  OrphanCategory,
  OrphanConfidence,
  OrphanReasonKey,
} from "./types.js";

export const RECENT_ACTIVITY_WINDOW_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export const IGNORED_PROGRAM_ORPHAN_NAMES = new Set([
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

/**
 * Strict OS, Windows infrastructure, password-vault, and developer-toolchain directories
 * inside AppData\Local, AppData\Roaming, or ProgramData that must NEVER be proposed
 * for cleanup as "orphan software".
 */
export const PROTECTED_DATA_DIR_NAMES = new Set([
  ...IGNORED_PROGRAM_ORPHAN_NAMES,
  "programs",
  "packages",
  "temp",
  "tmp",
  "cache",
  "caches",
  "crashdumps",
  "d3dscache",
  "connecteddevicesplatform",
  "comms",
  "credentials",
  "cryptneturlcache",
  "diagnostics",
  "elevateddiagnostics",
  "fontconfig",
  "history",
  "iconcache",
  "identities",
  "licensing",
  "low",
  "microsoft shared",
  "microsoft credentials",
  "microsoft_corporation",
  "network",
  "notifications",
  "ole",
  "package cache",
  "peerdist",
  "placeholders",
  "protected",
  "publisher",
  "publishers",
  "search",
  "service",
  "services",
  "speech",
  "squirreltemp",
  "system",
  "systemcert",
  "systemcertificates",
  "temporary internet files",
  "toast",
  "updates",
  "usoprivate",
  "usoshared",
  "virtualstore",
  "wininet",
  "wpdshext",
  "windowsapps",
  "windows powershell",
  "windows defender",
  "assembly",
  "regid.1991-06.com.microsoft",
  // Core WebView / Chromium / Electron shared runtimes
  "cef",
  "ebwebview",
  "webview2",
  "electron",
  // Sensitive credential vaults & developer SSH/GPG keys
  "ssh",
  "gnupg",
  "gpg",
  "1password",
  "bitwarden",
  "keepass",
  "keepassxc",
  // CleanBox & IA For EveryOne family (avoid deleting own cache/vaults)
  "ia-for-everyone-cleanbox",
  "ia-for-everyone-keybox",
  "ia-for-everyone-sortbox",
  "ia-for-everyone-shortbox",
  "ai-for-everyone-cleanbox",
  "ai-for-everyone-keybox",
  "ai-for-everyone-sortbox",
  "ai-for-everyone-shortbox",
  "cleanbox",
  "keybox",
  "sortbox",
  "shortbox",
  "antigravity",
  "gemini",
  // Core dev caches / SDK infrastructure (handled cleanly or sensitive configs)
  "npm",
  "npm-cache",
  "yarn",
  "pnpm",
  "pip",
  "uv",
  "python",
  "node",
  "nvm",
  "cargo",
  "rustup",
  "go",
  "gradle",
  "maven",
  "android",
  "docker",
  "wsl",
  "git",
  "github",
  "programs",
]);

const PROTECTED_DATA_PREFIXES = ["windows", "microsoft.", "regid.", "."];

const GENERIC_EXE_NAMES = new Set([
  "unins000",
  "uninstall",
  "uninst",
  "setup",
  "install",
  "installer",
  "msiexec",
  "update",
  "updater",
  "launcher",
  "helper",
  "client",
  "app",
]);

export interface AppFingerprintInput {
  name: string;
  publisher?: string | null;
  installLocation?: string | null;
  uninstallString?: string | null;
  quietUninstallString?: string | null;
  displayIcon?: string | null;
  appxName?: string | null;
  appxFamilyName?: string | null;
  matchedDataDirs?: string[];
  startupCommand?: string | null;
}

export interface InstalledAppFingerprints {
  claimedPaths: Set<string>;
  claimedTokens: Set<string>;
  protectedVendorTokens: Set<string>;
}

export function stripCorporateSuffix(publisher: string): string {
  return publisher
    .replace(
      /\b(inc\.?|incorporated|llc|l\.l\.c\.?|ltd\.?|limited|corp\.?|corporation|gmbh|s\.a\.r\.l\.?|sarl|s\.a\.s\.?|sas|s\.a\.?|b\.v\.?|co\.?|pty|foundation|technologies|software|interactive|entertainment)\b/gi,
      " ",
    )
    .replace(/[,.;]+/g, " ")
    .trim();
}

function addTokenIfSafe(target: Set<string>, raw: string | null | undefined): void {
  if (!raw) return;
  const tok = normalizeMatchToken(raw);
  if (tok.length >= 4 && !AMBIGUOUS_FOLDER_TOKENS.has(tok)) {
    target.add(tok);
  }
}

function addPathSegmentsToTokens(
  target: Set<string>,
  fullPath: string | null | undefined,
  extraProtectedDirs: string[],
): void {
  if (!fullPath) return;
  let current = fullPath.trim().replace(/^["']|["']$/g, "").replace(/[\\/]+$/, "");
  for (let depth = 0; depth < 6 && current.length > 3; depth += 1) {
    if (isGenericSystemDir(current, extraProtectedDirs)) break;
    const base = path.win32.basename(current);
    addTokenIfSafe(target, base);
    const parent = path.win32.dirname(current);
    if (!parent || parent === current) break;
    current = parent;
  }
}

/**
 * Builds an exhaustive fingerprint index of every currently installed app, sub-component,
 * runtime, Store package, and game so AppData/ProgramData orphan detection never flags
 * folders belonging to active software.
 */
export function buildInstalledAppFingerprints(
  inputs: AppFingerprintInput[],
  extraProtectedDirs: string[] = [],
): InstalledAppFingerprints {
  const claimedPaths = new Set<string>();
  const claimedTokens = new Set<string>();
  const protectedVendorTokens = new Set<string>();

  for (const item of inputs) {
    addTokenIfSafe(claimedTokens, item.name);

    const trimmedNameWords = item.name
      .replace(/\([^)]*\)/g, " ")
      .replace(/\b\d+(?:\.\d+)*\b/g, " ")
      .trim();
    addTokenIfSafe(claimedTokens, trimmedNameWords);

    if (item.publisher) {
      addTokenIfSafe(protectedVendorTokens, item.publisher);
      const strippedPub = stripCorporateSuffix(item.publisher);
      addTokenIfSafe(protectedVendorTokens, strippedPub);
      const pubFirstWord = strippedPub.split(/\s+/)[0] || "";
      if (pubFirstWord.length >= 4) {
        addTokenIfSafe(protectedVendorTokens, pubFirstWord);
      }
    }

    if (item.appxName) {
      addTokenIfSafe(claimedTokens, item.appxName);
      const parts = item.appxName.split(".");
      if (parts.length > 1) {
        addTokenIfSafe(claimedTokens, parts.slice(1).join(""));
      }
    }

    if (item.appxFamilyName) {
      addTokenIfSafe(claimedTokens, item.appxFamilyName);
    }

    if (item.installLocation) {
      const norm = normalizeWinPath(item.installLocation);
      claimedPaths.add(norm);
      const parent = normalizeWinPath(path.win32.dirname(item.installLocation));
      if (!isGenericSystemDir(parent, extraProtectedDirs)) {
        claimedPaths.add(parent);
      }
      addPathSegmentsToTokens(claimedTokens, item.installLocation, extraProtectedDirs);
    }

    for (const d of item.matchedDataDirs ?? []) {
      claimedPaths.add(normalizeWinPath(d));
      addTokenIfSafe(claimedTokens, path.win32.basename(d));
    }

    for (const cmd of [
      item.quietUninstallString,
      item.uninstallString,
      item.displayIcon,
      item.startupCommand,
    ]) {
      const exePath = extractExecutablePath(cmd);
      if (!exePath) continue;
      if (/\\windows\\installer/i.test(exePath)) continue;
      const base = path.win32
        .basename(exePath, path.win32.extname(exePath))
        .toLowerCase();
      if (base.length >= 4 && !GENERIC_EXE_NAMES.has(base)) {
        addTokenIfSafe(claimedTokens, base);
      }
      addPathSegmentsToTokens(
        claimedTokens,
        path.win32.dirname(exePath),
        extraProtectedDirs,
      );
    }
  }

  return { claimedPaths, claimedTokens, protectedVendorTokens };
}

export function isPathExcluded(targetPath: string, excludedPaths: string[]): boolean {
  const normTarget = normalizeWinPath(targetPath);
  if (!normTarget) return false;
  for (const raw of excludedPaths) {
    const normEx = normalizeWinPath(raw);
    if (!normEx) continue;
    if (normTarget === normEx || normTarget.startsWith(`${normEx}\\`)) {
      return true;
    }
  }
  return false;
}

export function isFolderRecentlyActive(
  lastModifiedMs: number,
  nowMs = Date.now(),
): boolean {
  if (!lastModifiedMs || lastModifiedMs <= 0) return false;
  return nowMs - lastModifiedMs <= RECENT_ACTIVITY_WINDOW_MS;
}

function matchesAnyToken(folderToken: string, tokenSet: Set<string>): boolean {
  if (tokenSet.has(folderToken)) return true;
  if (folderToken.length < 5) return false;
  for (const candidate of tokenSet) {
    if (candidate.length < 5) continue;
    if (candidate.startsWith(folderToken) || folderToken.startsWith(candidate)) {
      return true;
    }
  }
  return false;
}

export function reasonKeyForCategory(category: OrphanCategory): OrphanReasonKey {
  switch (category) {
    case "program_files":
      return "unlisted_program";
    case "game_library":
      return "unlisted_game";
    case "appdata_local":
      return "orphan_appdata_local";
    case "appdata_roaming":
      return "orphan_appdata_roaming";
    case "programdata":
      return "orphan_programdata";
    case "custom":
      return "custom_folder";
  }
}

export function evaluateOrphanCandidatePath(params: {
  name: string;
  fullPath: string;
  category: OrphanCategory;
  fingerprints: InstalledAppFingerprints;
  excludedPaths: string[];
  extraProtectedDirs?: string[];
}): { allowed: boolean } {
  const { name, fullPath, category, fingerprints, excludedPaths, extraProtectedDirs = [] } =
    params;

  const lowerName = name.trim().toLowerCase();
  if (!lowerName) return { allowed: false };
  if (isPathExcluded(fullPath, excludedPaths)) return { allowed: false };

  const normPath = normalizeWinPath(fullPath);
  if (!normPath || isGenericSystemDir(fullPath, extraProtectedDirs)) {
    return { allowed: false };
  }

  if (fingerprints.claimedPaths.has(normPath)) {
    return { allowed: false };
  }

  for (const claimed of fingerprints.claimedPaths) {
    if (claimed.startsWith(`${normPath}\\`)) {
      return { allowed: false };
    }
  }

  const isDataScope =
    category === "appdata_local" ||
    category === "appdata_roaming" ||
    category === "programdata";

  if (isDataScope) {
    if (PROTECTED_DATA_DIR_NAMES.has(lowerName)) return { allowed: false };
    if (PROTECTED_DATA_PREFIXES.some((p) => lowerName.startsWith(p))) {
      return { allowed: false };
    }

    const folderToken = normalizeMatchToken(name);
    if (folderToken.length < 4 || AMBIGUOUS_FOLDER_TOKENS.has(folderToken)) {
      return { allowed: false };
    }

    if (
      matchesAnyToken(folderToken, fingerprints.claimedTokens) ||
      matchesAnyToken(folderToken, fingerprints.protectedVendorTokens)
    ) {
      return { allowed: false };
    }
  } else {
    if (IGNORED_PROGRAM_ORPHAN_NAMES.has(lowerName)) return { allowed: false };
    if (lowerName.startsWith("windows") || lowerName.startsWith(".")) {
      return { allowed: false };
    }
  }

  return { allowed: true };
}

export function classifyOrphanConfidence(
  category: OrphanCategory,
  recentlyActive: boolean,
): OrphanConfidence {
  if (recentlyActive) return "review";
  if (
    category === "appdata_local" ||
    category === "appdata_roaming" ||
    category === "programdata"
  ) {
    return "review";
  }
  return "high";
}
