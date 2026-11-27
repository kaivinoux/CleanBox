import fs from "node:fs";
import path from "node:path";

export interface EpicGameManifest {
  installationGuid: string;
  displayName: string;
  appName: string;
  catalogNamespace: string;
  catalogItemId: string;
  installLocation: string;
  appVersion: string;
  installSizeBytes: number | null;
  uninstallUri: string | null;
}

export interface RiotGameManifest {
  id: string;
  displayName: string;
  installLocation: string;
  clientExePath: string;
}

/**
 * Parses an Epic Games Launcher .item JSON manifest.
 * Skips add-on/plugin entries linked to a HostInstallationGuid to avoid clutter.
 */
export function parseEpicManifestItem(rawJson: string): EpicGameManifest | null {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    return null;
  }

  const hostGuid = String(data.HostInstallationGuid || "").trim();
  if (hostGuid) {
    return null;
  }

  const displayName = String(data.DisplayName || "").trim();
  const installLocation = String(data.InstallLocation || "").trim().replace(/\//g, "\\");
  const appName = String(data.AppName || "").trim();
  const catalogNamespace = String(data.CatalogNamespace || "").trim();
  const catalogItemId = String(data.CatalogItemId || "").trim();
  const installationGuid = String(data.InstallationGuid || appName || displayName).trim();

  if (!displayName || !installLocation) return null;

  const sizeNum = Number(data.InstallSize);
  const installSizeBytes = Number.isFinite(sizeNum) && sizeNum > 0 ? sizeNum : null;

  const uninstallUri =
    catalogNamespace && catalogItemId && appName
      ? `com.epicgames.launcher://apps/${encodeURIComponent(catalogNamespace)}%3A${encodeURIComponent(catalogItemId)}%3A${encodeURIComponent(appName)}?action=uninstall`
      : null;

  return {
    installationGuid,
    displayName,
    appName,
    catalogNamespace,
    catalogItemId,
    installLocation,
    appVersion: String(data.AppVersionString || "").trim(),
    installSizeBytes,
    uninstallUri,
  };
}

/**
 * Discovers installed Epic Games / Unreal Engine entries from local ProgramData manifests.
 */
export async function discoverEpicGames(
  programDataDir = process.env.ProgramData || "C:\\ProgramData",
): Promise<EpicGameManifest[]> {
  const manifestsDir = path.win32.join(
    programDataDir,
    "Epic",
    "EpicGamesLauncher",
    "Data",
    "Manifests",
  );
  if (!fs.existsSync(manifestsDir)) return [];

  let files: string[] = [];
  try {
    files = await fs.promises.readdir(manifestsDir);
  } catch {
    return [];
  }

  const games: EpicGameManifest[] = [];
  const seen = new Set<string>();

  for (const file of files) {
    if (!file.toLowerCase().endsWith(".item")) continue;
    try {
      const content = await fs.promises.readFile(
        path.win32.join(manifestsDir, file),
        "utf8",
      );
      const parsed = parseEpicManifestItem(content);
      if (!parsed || !fs.existsSync(parsed.installLocation)) continue;
      const key = parsed.installLocation.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      games.push(parsed);
    } catch {
      // Ignore unreadable manifest
    }
  }

  return games;
}

/**
 * Parses Riot Games RiotClientInstalls.json to recover installed Riot titles.
 */
export function parseRiotClientInstallsJson(rawJson: string): RiotGameManifest[] {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    return [];
  }

  const associated = data.associated_client;
  if (!associated || typeof associated !== "object") return [];

  const games: RiotGameManifest[] = [];
  for (const [rawDir, rawClientExe] of Object.entries(associated)) {
    const cleanDir = rawDir.replace(/\//g, "\\").replace(/\\+$/, "").trim();
    const clientExePath = String(rawClientExe || "").replace(/\//g, "\\").trim();
    if (!cleanDir) continue;
    const folderName = path.win32.basename(cleanDir);
    if (!folderName) continue;
    games.push({
      id: folderName.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
      displayName: folderName,
      installLocation: cleanDir,
      clientExePath,
    });
  }
  return games;
}

/**
 * Discovers locally installed Riot Games titles from ProgramData\Riot Games.
 */
export async function discoverRiotGames(
  programDataDir = process.env.ProgramData || "C:\\ProgramData",
): Promise<RiotGameManifest[]> {
  const riotInstallsPath = path.win32.join(
    programDataDir,
    "Riot Games",
    "RiotClientInstalls.json",
  );
  if (!fs.existsSync(riotInstallsPath)) return [];

  try {
    const raw = await fs.promises.readFile(riotInstallsPath, "utf8");
    return parseRiotClientInstallsJson(raw).filter((g) =>
      fs.existsSync(g.installLocation),
    );
  } catch {
    return [];
  }
}
