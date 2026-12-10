import { isGenericSystemDir, normalizeWinPath } from "./appClassifier.js";
import type { ScanOptions, ScanPresetId } from "./types.js";

export const ORPHAN_MIN_SIZE_CHOICES_MB = [5, 10, 25, 50, 100, 250] as const;

export function createDefaultScanOptions(): ScanOptions {
  return {
    preset: "full",
    sources: {
      registryApps: true,
      storeApps: true,
      launchers: {
        steam: true,
        epic: true,
        riot: true,
        gog: true,
        ubisoft: true,
      },
    },
    includeStartupCheck: true,
    measureAppSizes: true,
    drives: [],
    orphanScopes: {
      programFiles: true,
      gameLibraries: true,
      appDataLocal: true,
      appDataRoaming: true,
      programData: true,
      customDirs: [],
    },
    orphanMinSizeMb: 25,
    excludedPaths: [],
  };
}

export function applyScanPreset(
  preset: Exclude<ScanPresetId, "custom">,
  current?: ScanOptions,
): ScanOptions {
  const base = createDefaultScanOptions();
  const preservedCustomDirs = current?.orphanScopes.customDirs ?? [];
  const preservedExcluded = current?.excludedPaths ?? [];
  const preservedDrives = current?.drives ?? [];
  const preservedMinMb = current?.orphanMinSizeMb ?? base.orphanMinSizeMb;

  if (preset === "orphans_focus") {
    return {
      ...base,
      preset: "orphans_focus",
      measureAppSizes: false,
      drives: preservedDrives,
      orphanScopes: {
        ...base.orphanScopes,
        customDirs: [...preservedCustomDirs],
      },
      orphanMinSizeMb: preservedMinMb,
      excludedPaths: [...preservedExcluded],
    };
  }

  if (preset === "quick_apps") {
    return {
      ...base,
      preset: "quick_apps",
      measureAppSizes: true,
      drives: preservedDrives,
      orphanScopes: {
        programFiles: false,
        gameLibraries: false,
        appDataLocal: false,
        appDataRoaming: false,
        programData: false,
        customDirs: [...preservedCustomDirs],
      },
      orphanMinSizeMb: preservedMinMb,
      excludedPaths: [...preservedExcluded],
    };
  }

  return {
    ...base,
    preset: "full",
    drives: preservedDrives,
    orphanScopes: {
      ...base.orphanScopes,
      customDirs: [...preservedCustomDirs],
    },
    orphanMinSizeMb: preservedMinMb,
    excludedPaths: [...preservedExcluded],
  };
}

export function inferPresetFromOptions(options: ScanOptions): ScanPresetId {
  const allSourcesOn =
    options.sources.registryApps &&
    options.sources.storeApps &&
    options.sources.launchers.steam &&
    options.sources.launchers.epic &&
    options.sources.launchers.riot &&
    options.sources.launchers.gog &&
    options.sources.launchers.ubisoft &&
    options.includeStartupCheck;

  if (!allSourcesOn) return "custom";

  const allStandardOrphansOn =
    options.orphanScopes.programFiles &&
    options.orphanScopes.gameLibraries &&
    options.orphanScopes.appDataLocal &&
    options.orphanScopes.appDataRoaming &&
    options.orphanScopes.programData;

  const allStandardOrphansOff =
    !options.orphanScopes.programFiles &&
    !options.orphanScopes.gameLibraries &&
    !options.orphanScopes.appDataLocal &&
    !options.orphanScopes.appDataRoaming &&
    !options.orphanScopes.programData;

  if (options.measureAppSizes && allStandardOrphansOn) return "full";
  if (!options.measureAppSizes && allStandardOrphansOn) return "orphans_focus";
  if (options.measureAppSizes && allStandardOrphansOff) return "quick_apps";
  return "custom";
}

export function isValidCustomOrphanDir(
  dirPath: string,
  extraProtectedDirs: string[] = [],
): boolean {
  const cleaned = dirPath.trim().replace(/^["']|["']$/g, "").replace(/[\\/]+$/, "");
  if (!cleaned) return false;
  if (!/^[a-zA-Z]:\\/.test(cleaned)) return false;
  return !isGenericSystemDir(cleaned, extraProtectedDirs);
}

function dedupeWinPaths(paths: string[], filterProtected: boolean): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of paths) {
    if (typeof raw !== "string") continue;
    const cleaned = raw.trim().replace(/^["']|["']$/g, "").replace(/[\\/]+$/, "");
    if (!cleaned) continue;
    if (filterProtected && !isValidCustomOrphanDir(cleaned)) continue;
    const norm = normalizeWinPath(cleaned);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(cleaned);
  }
  return out;
}

export function normalizeScanOptions(raw: unknown): ScanOptions {
  const defaults = createDefaultScanOptions();
  if (!raw || typeof raw !== "object") {
    return defaults;
  }

  const obj = raw as Partial<ScanOptions>;
  const rawSources = (obj.sources ?? {}) as Partial<ScanOptions["sources"]>;
  const rawLaunchers = (rawSources.launchers ?? {}) as Partial<
    ScanOptions["sources"]["launchers"]
  >;
  const rawOrphans = (obj.orphanScopes ?? {}) as Partial<ScanOptions["orphanScopes"]>;

  const rawDrives = Array.isArray(obj.drives) ? obj.drives : [];
  const drives = Array.from(
    new Set(
      rawDrives
        .filter((d): d is string => typeof d === "string")
        .map((d) => d.trim().toUpperCase().replace(/\\+$/, ""))
        .filter((d) => /^[A-Z]:$/.test(d)),
    ),
  );

  const minMbRaw = Number(obj.orphanMinSizeMb);
  const orphanMinSizeMb =
    Number.isFinite(minMbRaw) && minMbRaw >= 1 && minMbRaw <= 10_000
      ? Math.round(minMbRaw)
      : defaults.orphanMinSizeMb;

  const normalized: ScanOptions = {
    preset: "custom",
    sources: {
      registryApps: rawSources.registryApps ?? defaults.sources.registryApps,
      storeApps: rawSources.storeApps ?? defaults.sources.storeApps,
      launchers: {
        steam: rawLaunchers.steam ?? defaults.sources.launchers.steam,
        epic: rawLaunchers.epic ?? defaults.sources.launchers.epic,
        riot: rawLaunchers.riot ?? defaults.sources.launchers.riot,
        gog: rawLaunchers.gog ?? defaults.sources.launchers.gog,
        ubisoft: rawLaunchers.ubisoft ?? defaults.sources.launchers.ubisoft,
      },
    },
    includeStartupCheck:
      typeof obj.includeStartupCheck === "boolean"
        ? obj.includeStartupCheck
        : defaults.includeStartupCheck,
    measureAppSizes:
      typeof obj.measureAppSizes === "boolean"
        ? obj.measureAppSizes
        : defaults.measureAppSizes,
    drives,
    orphanScopes: {
      programFiles: rawOrphans.programFiles ?? defaults.orphanScopes.programFiles,
      gameLibraries: rawOrphans.gameLibraries ?? defaults.orphanScopes.gameLibraries,
      appDataLocal: rawOrphans.appDataLocal ?? defaults.orphanScopes.appDataLocal,
      appDataRoaming: rawOrphans.appDataRoaming ?? defaults.orphanScopes.appDataRoaming,
      programData: rawOrphans.programData ?? defaults.orphanScopes.programData,
      customDirs: dedupeWinPaths(
        Array.isArray(rawOrphans.customDirs) ? rawOrphans.customDirs : [],
        true,
      ),
    },
    orphanMinSizeMb,
    excludedPaths: dedupeWinPaths(
      Array.isArray(obj.excludedPaths) ? obj.excludedPaths : [],
      false,
    ),
  };

  normalized.preset = inferPresetFromOptions(normalized);
  return normalized;
}
