import React, { useState } from "react";
import {
  CheckSquare,
  FolderPlus,
  HardDrive,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  applyScanPreset,
  createDefaultScanOptions,
  isValidCustomOrphanDir,
  normalizeScanOptions,
  ORPHAN_MIN_SIZE_CHOICES_MB,
} from "../../shared/scanOptions.js";
import type { ScanOptions, ScanPresetId } from "../../shared/types.js";
import { useI18n } from "../i18n/I18nContext.js";

interface ScanConfigViewProps {
  options: ScanOptions;
  availableDrives: string[];
  scanning: boolean;
  onChangeOptions: (next: ScanOptions) => void;
  onRunScan: () => void;
}

export function ScanConfigView({
  options,
  availableDrives,
  scanning,
  onChangeOptions,
  onRunScan,
}: ScanConfigViewProps) {
  const { lang, t } = useI18n();
  const [customDirError, setCustomDirError] = useState<string | null>(null);

  const update = (mutator: (draft: ScanOptions) => ScanOptions) => {
    setCustomDirError(null);
    const updated = mutator(structuredClone(options));
    onChangeOptions(normalizeScanOptions(updated));
  };

  const selectPreset = (preset: Exclude<ScanPresetId, "custom">) => {
    setCustomDirError(null);
    onChangeOptions(applyScanPreset(preset, options));
  };

  const toggleDrive = (drive: string) => {
    update((draft) => {
      const upper = drive.toUpperCase();
      const set = new Set(draft.drives.map((d) => d.toUpperCase()));
      if (set.has(upper)) {
        set.delete(upper);
      } else {
        set.add(upper);
      }
      const drivesList = availableDrives.length > 0 ? availableDrives : ["C:"];
      // Selecting every drive equals "all drives" ([])
      if (set.size === 0 || set.size >= drivesList.length) {
        draft.drives = [];
      } else {
        draft.drives = Array.from(set);
      }
      return draft;
    });
  };

  const handleAddCustomDir = async () => {
    setCustomDirError(null);
    const picked = await window.cleanbox.system.pickFolder();
    if (!picked) return;
    if (!isValidCustomOrphanDir(picked)) {
      setCustomDirError(t.scanConfig.customDirInvalid);
      return;
    }
    update((draft) => {
      draft.orphanScopes.customDirs = [...draft.orphanScopes.customDirs, picked];
      return draft;
    });
  };

  const launcherEntries: Array<{
    key: keyof ScanOptions["sources"]["launchers"];
    label: string;
  }> = [
    { key: "steam", label: "Steam" },
    { key: "epic", label: "Epic Games / UE" },
    { key: "riot", label: "Riot Games" },
    { key: "gog", label: "GOG Galaxy" },
    { key: "ubisoft", label: "Ubisoft Connect" },
  ];

  const driveChoices = availableDrives.length > 0 ? availableDrives : ["C:"];
  const unitLabel = lang === "en" ? "MB" : "Mo";

  return (
    <div className="space-y-4">
      {/* Header + Presets */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <SlidersHorizontal className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                {t.scanConfig.title}
              </h2>
              {options.preset === "custom" && (
                <span className="px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-700/80 text-amber-300 text-[11px] font-medium">
                  {t.scanConfig.presets.customBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              {t.scanConfig.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCustomDirError(null);
                onChangeOptions(createDefaultScanOptions());
              }}
              className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.scanConfig.resetBtn}
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={onRunScan}
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {t.scanConfig.runNowBtn}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t.scanConfig.presetsTitle}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: "full",
                  title: t.scanConfig.presets.fullTitle,
                  desc: t.scanConfig.presets.fullDesc,
                  icon: Sparkles,
                },
                {
                  id: "orphans_focus",
                  title: t.scanConfig.presets.orphansTitle,
                  desc: t.scanConfig.presets.orphansDesc,
                  icon: Zap,
                },
                {
                  id: "quick_apps",
                  title: t.scanConfig.presets.quickTitle,
                  desc: t.scanConfig.presets.quickDesc,
                  icon: CheckSquare,
                },
              ] as const
            ).map((preset) => {
              const Icon = preset.icon;
              const active = options.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectPreset(preset.id)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer space-y-1 ${
                    active
                      ? "bg-sky-950/60 border-sky-500"
                      : "bg-slate-950 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <Icon
                      className={`w-3.5 h-3.5 ${
                        active ? "text-sky-400" : "text-slate-400"
                      }`}
                    />
                    {preset.title}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {preset.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Two-Column CCleaner-style Checklist */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Column 1: Sources & Drives */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              {t.scanConfig.sourcesTitle}
            </h3>
            <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
              {t.scanConfig.sourcesDesc}
            </p>
          </div>

          <div className="space-y-2.5 text-xs">
            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={options.sources.registryApps}
                onChange={(e) =>
                  update((draft) => {
                    draft.sources.registryApps = e.target.checked;
                    return draft;
                  })
                }
                className="mt-0.5 accent-sky-500"
              />
              <div>
                <div className="font-medium text-slate-100">
                  {t.scanConfig.registryAppsLabel}
                </div>
                <div className="text-[11px] text-slate-400">
                  {t.scanConfig.registryAppsHint}
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={options.sources.storeApps}
                onChange={(e) =>
                  update((draft) => {
                    draft.sources.storeApps = e.target.checked;
                    return draft;
                  })
                }
                className="mt-0.5 accent-sky-500"
              />
              <div>
                <div className="font-medium text-slate-100">
                  {t.scanConfig.storeAppsLabel}
                </div>
                <div className="text-[11px] text-slate-400">
                  {t.scanConfig.storeAppsHint}
                </div>
              </div>
            </label>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="font-medium text-slate-100">
                {t.scanConfig.launchersLabel}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {launcherEntries.map((item) => (
                  <label
                    key={item.key}
                    className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={options.sources.launchers[item.key]}
                      onChange={(e) =>
                        update((draft) => {
                          draft.sources.launchers[item.key] = e.target.checked;
                          return draft;
                        })
                      }
                      className="accent-sky-500"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={options.includeStartupCheck}
                onChange={(e) =>
                  update((draft) => {
                    draft.includeStartupCheck = e.target.checked;
                    return draft;
                  })
                }
                className="mt-0.5 accent-amber-400"
              />
              <div>
                <div className="font-medium text-slate-100">
                  {t.scanConfig.includeStartupLabel}
                </div>
                <div className="text-[11px] text-slate-400">
                  {t.scanConfig.includeStartupHint}
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={options.measureAppSizes}
                onChange={(e) =>
                  update((draft) => {
                    draft.measureAppSizes = e.target.checked;
                    return draft;
                  })
                }
                className="mt-0.5 accent-emerald-500"
              />
              <div>
                <div className="font-medium text-slate-100">
                  {t.scanConfig.measureSizesLabel}
                </div>
                <div className="text-[11px] text-slate-400">
                  {t.scanConfig.measureSizesHint}
                </div>
              </div>
            </label>
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.scanConfig.drivesTitle}
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  update((draft) => {
                    draft.drives = [];
                    return draft;
                  })
                }
                className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                  options.drives.length === 0
                    ? "bg-sky-500 border-sky-400 text-slate-950 font-semibold"
                    : "bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {t.scanConfig.allDrivesBtn}
              </button>
              {driveChoices.map((d) => {
                const selected = options.drives.includes(d.toUpperCase());
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDrive(d)}
                    className={`px-3 py-1.5 rounded-lg border inline-flex items-center gap-1.5 cursor-pointer ${
                      selected
                        ? "bg-sky-950 border-sky-500 text-sky-200 font-semibold"
                        : "bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <HardDrive className="w-3.5 h-3.5 text-sky-400" />
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Column 2: Orphan & AppData/ProgramData Scopes */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              {t.scanConfig.orphansTitle}
            </h3>
            <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
              {t.scanConfig.orphansDesc}
            </p>
          </div>

          <div className="space-y-2.5 text-xs">
            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={options.orphanScopes.programFiles}
                onChange={(e) =>
                  update((draft) => {
                    draft.orphanScopes.programFiles = e.target.checked;
                    return draft;
                  })
                }
                className="mt-0.5 accent-amber-400"
              />
              <div>
                <div className="font-medium text-slate-100">
                  {t.scanConfig.scopeProgramFiles}
                </div>
                <div className="text-[11px] text-slate-400">
                  {t.scanConfig.scopeProgramFilesHint}
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700">
              <input
                type="checkbox"
                checked={options.orphanScopes.gameLibraries}
                onChange={(e) =>
                  update((draft) => {
                    draft.orphanScopes.gameLibraries = e.target.checked;
                    return draft;
                  })
                }
                className="mt-0.5 accent-amber-400"
              />
              <div>
                <div className="font-medium text-slate-100">
                  {t.scanConfig.scopeGames}
                </div>
                <div className="text-[11px] text-slate-400">
                  {t.scanConfig.scopeGamesHint}
                </div>
              </div>
            </label>

            {(
              [
                {
                  key: "appDataLocal",
                  label: t.scanConfig.scopeAppDataLocal,
                  hint: t.scanConfig.scopeAppDataLocalHint,
                },
                {
                  key: "appDataRoaming",
                  label: t.scanConfig.scopeAppDataRoaming,
                  hint: t.scanConfig.scopeAppDataRoamingHint,
                },
                {
                  key: "programData",
                  label: t.scanConfig.scopeProgramData,
                  hint: t.scanConfig.scopeProgramDataHint,
                },
              ] as const
            ).map((scope) => (
              <label
                key={scope.key}
                className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700"
              >
                <input
                  type="checkbox"
                  checked={options.orphanScopes[scope.key]}
                  onChange={(e) =>
                    update((draft) => {
                      draft.orphanScopes[scope.key] = e.target.checked;
                      return draft;
                    })
                  }
                  className="mt-0.5 accent-amber-400"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-slate-100">{scope.label}</span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-800/80 text-emerald-300 text-[10px] font-medium inline-flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" />
                      {t.scanConfig.guardBadge}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{scope.hint}</div>
                </div>
              </label>
            ))}
          </div>

          {/* Minimum threshold */}
          <div className="space-y-2 pt-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {t.scanConfig.minSizeLabel}
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {ORPHAN_MIN_SIZE_CHOICES_MB.map((mb) => {
                const active = options.orphanMinSizeMb === mb;
                return (
                  <button
                    key={mb}
                    type="button"
                    onClick={() =>
                      update((draft) => {
                        draft.orphanMinSizeMb = mb;
                        return draft;
                      })
                    }
                    className={`px-2.5 py-1.5 rounded-lg border tabular-nums cursor-pointer ${
                      active
                        ? "bg-amber-400 border-amber-300 text-slate-950 font-semibold"
                        : "bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    &ge; {mb} {unitLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom folders */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {t.scanConfig.customDirsTitle}
                </div>
                <div className="text-[11px] text-slate-500">
                  {t.scanConfig.customDirsHint}
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddCustomDir}
                className="px-2.5 py-1.5 rounded-lg border border-sky-700 bg-sky-950/60 hover:bg-sky-900/70 text-sky-200 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                {t.scanConfig.addCustomDirBtn}
              </button>
            </div>

            {customDirError && (
              <div className="p-2 rounded-lg bg-rose-950/50 border border-rose-800 text-rose-200 text-[11px]">
                {customDirError}
              </div>
            )}

            {options.orphanScopes.customDirs.length === 0 ? (
              <div className="text-[11px] text-slate-500 italic">
                {t.scanConfig.noCustomDirs}
              </div>
            ) : (
              <div className="space-y-1.5">
                {options.orphanScopes.customDirs.map((dir) => (
                  <div
                    key={dir}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="font-mono text-slate-200 truncate">{dir}</span>
                    <button
                      type="button"
                      onClick={() =>
                        update((draft) => {
                          draft.orphanScopes.customDirs =
                            draft.orphanScopes.customDirs.filter((d) => d !== dir);
                          return draft;
                        })
                      }
                      className="text-rose-400 hover:text-rose-300 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      {t.scanConfig.removeBtn}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Exclusions / Allowlist */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              {t.scanConfig.exclusionsTitle}
            </h3>
            <p className="text-[11px] text-slate-400">{t.scanConfig.exclusionsHint}</p>
          </div>
          <button
            type="button"
            disabled={scanning}
            onClick={onRunScan}
            className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {t.scanConfig.runNowBtn}
          </button>
        </div>

        {options.excludedPaths.length === 0 ? (
          <div className="text-[11px] text-slate-500 italic">
            {t.scanConfig.noExclusions}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {options.excludedPaths.map((p) => (
              <div
                key={p}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-[11px]"
              >
                <span className="font-mono text-slate-300 truncate">{p}</span>
                <button
                  type="button"
                  onClick={() =>
                    update((draft) => {
                      draft.excludedPaths = draft.excludedPaths.filter((x) => x !== p);
                      return draft;
                    })
                  }
                  className="text-sky-400 hover:text-sky-300 font-medium shrink-0 cursor-pointer"
                >
                  {t.scanConfig.restoreBtn}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
