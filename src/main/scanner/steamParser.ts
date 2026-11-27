import fs from "node:fs";
import path from "node:path";

export interface SteamGameManifest {
  appId: string;
  name: string;
  installDir: string;
  sizeOnDiskBytes: number | null;
  lastUpdatedIso: string | null;
}

/**
 * Extracts Steam library root folders from Valve's libraryfolders.vdf text format.
 */
export function parseSteamLibraryFoldersVdf(content: string): string[] {
  const roots: string[] = [];
  const seen = new Set<string>();
  const regex = /"path"\s+"([^"]+)"/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const unescaped = match[1].replace(/\\\\/g, "\\").trim();
    if (!unescaped) continue;
    const key = unescaped.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    roots.push(unescaped);
  }
  return roots;
}

/**
 * Extracts key metadata from a Steam appmanifest_<appid>.acf file.
 */
export function parseSteamAppManifestAcf(
  content: string,
  libraryRoot: string,
): SteamGameManifest | null {
  const readKey = (key: string): string | null => {
    const m = content.match(new RegExp(`"${key}"\\s+"([^"]*)"`, "i"));
    return m ? m[1].trim() : null;
  };

  const appId = readKey("appid");
  const name = readKey("name");
  const installDirName = readKey("installdir");
  if (!appId || !name || !installDirName) return null;

  const sizeRaw = readKey("SizeOnDisk");
  const sizeNum = sizeRaw ? Number(sizeRaw) : NaN;
  const sizeOnDiskBytes = Number.isFinite(sizeNum) && sizeNum > 0 ? sizeNum : null;

  const updatedRaw = readKey("LastUpdated");
  const updatedSec = updatedRaw ? Number(updatedRaw) : NaN;
  const lastUpdatedIso =
    Number.isFinite(updatedSec) && updatedSec > 0
      ? new Date(updatedSec * 1000).toISOString()
      : null;

  const installDir = path.win32.join(libraryRoot, "steamapps", "common", installDirName);

  return {
    appId,
    name,
    installDir,
    sizeOnDiskBytes,
    lastUpdatedIso,
  };
}

/**
 * Discovers all locally installed Steam games across configured Steam libraries.
 */
export async function discoverSteamGames(
  steamRootHint: string | null,
): Promise<SteamGameManifest[]> {
  const candidateRoots = [
    steamRootHint,
    "C:\\Program Files (x86)\\Steam",
    "C:\\Program Files\\Steam",
  ].filter((p): p is string => Boolean(p && p.trim()));

  let activeSteamRoot: string | null = null;
  for (const candidate of candidateRoots) {
    const vdfPath = path.win32.join(candidate, "steamapps", "libraryfolders.vdf");
    if (fs.existsSync(vdfPath)) {
      activeSteamRoot = candidate;
      break;
    }
  }

  if (!activeSteamRoot) return [];

  const libraries = new Set<string>([activeSteamRoot]);
  try {
    const vdfContent = await fs.promises.readFile(
      path.win32.join(activeSteamRoot, "steamapps", "libraryfolders.vdf"),
      "utf8",
    );
    for (const lib of parseSteamLibraryFoldersVdf(vdfContent)) {
      libraries.add(lib);
    }
  } catch {
    // Keep activeSteamRoot only
  }

  const games: SteamGameManifest[] = [];
  const seenAppIds = new Set<string>();

  for (const lib of libraries) {
    const steamappsDir = path.win32.join(lib, "steamapps");
    let entries: string[] = [];
    try {
      entries = await fs.promises.readdir(steamappsDir);
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!/^appmanifest_\d+\.acf$/i.test(entry)) continue;
      try {
        const acfText = await fs.promises.readFile(
          path.win32.join(steamappsDir, entry),
          "utf8",
        );
        const parsed = parseSteamAppManifestAcf(acfText, lib);
        if (!parsed || seenAppIds.has(parsed.appId)) continue;
        if (!fs.existsSync(parsed.installDir)) continue;
        seenAppIds.add(parsed.appId);
        games.push(parsed);
      } catch {
        // Skip unreadable manifest
      }
    }
  }

  return games;
}
