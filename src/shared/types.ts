export type AppSource = "win32" | "msi" | "store" | "steam";

export type SizeAccuracy = "measured" | "recovered" | "estimated" | "unknown";

export type SafetyLevel = "safe" | "caution" | "system";

export type InstallLocationSource =
  | "registry_install_location"
  | "inno_app_path"
  | "uninstall_string"
  | "display_icon"
  | "steam_manifest"
  | "program_files_match"
  | "appx_location";

export interface LeftoverCandidate {
  path: string;
  kind: "install_dir" | "appdata_roaming" | "appdata_local" | "programdata";
  sizeBytes: number;
  exists: boolean;
}

export interface InstalledApp {
  id: string;
  name: string;
  publisher: string;
  version: string;
  source: AppSource;
  drive: string | null;
  installLocation: string | null;
  installLocationSource: InstallLocationSource | null;
  uninstallString: string | null;
  quietUninstallString: string | null;
  appxFullName: string | null;
  appxFamilyName: string | null;
  registryKeyPath: string | null;
  installDate: string | null;
  lastActivityIso: string | null;
  reportedSizeBytes: number | null;
  diskSizeBytes: number | null;
  appDataSizeBytes: number;
  totalSizeBytes: number | null;
  sizeAccuracy: SizeAccuracy;
  safetyLevel: SafetyLevel;
  safetyNoteKey: string | null;
  isSystemComponent: boolean;
  canQuietUninstall: boolean;
  canUninstall: boolean;
  matchedDataDirs: string[];
  hasDetailsRecovered: boolean;
}

export interface DriveInfo {
  drive: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  appCount: number;
  measuredAppsBytes: number;
}

export interface OrphanFolder {
  id: string;
  name: string;
  path: string;
  drive: string;
  parentLabel: string;
  sizeBytes: number;
  fileCount: number;
  lastModifiedIso: string | null;
}

export interface ScanProgressEvent {
  phase: "registry" | "store" | "steam" | "sizing" | "orphans" | "done" | "error";
  current: number;
  total: number;
  message: string;
}

export interface ScanSummary {
  apps: InstalledApp[];
  orphans: OrphanFolder[];
  drives: DriveInfo[];
  scannedAtIso: string;
  durationMs: number;
  recoveredSizeCount: number;
  totalMeasuredBytes: number;
}

export interface UninstallOutcome {
  ok: boolean;
  appId: string;
  appName: string;
  mode: "quiet" | "interactive" | "store" | "steam";
  exitCode: number | null;
  message: string;
  leftovers: LeftoverCandidate[];
}

export interface CleanupOutcome {
  trashed: string[];
  failed: Array<{ path: string; error: string }>;
  freedBytes: number;
}
