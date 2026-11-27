import React, { useMemo, useState } from "react";
import {
  FolderOpen,
  HardDrive,
  Info,
  Layers,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { formatBytesLocalized, formatMessage } from "../../shared/i18n.js";
import type { AppSource, InstalledApp } from "../../shared/types.js";
import { useI18n } from "../i18n/I18nContext.js";

export type SortMode = "size_desc" | "name_asc" | "date_desc" | "activity_oldest";

interface AppsTableViewProps {
  apps: InstalledApp[];
  scanning: boolean;
  selectedDrive: string;
  onChangeDrive: (drive: string) => void;
  availableDrives: string[];
  onInspectApp: (app: InstalledApp) => void;
  onUninstallApp: (app: InstalledApp, mode: "quiet" | "interactive") => void;
  onBatchUninstall: (apps: InstalledApp[]) => void;
}

function sourceBadgeLabel(source: AppSource): string {
  switch (source) {
    case "win32":
      return "Win32";
    case "msi":
      return "MSI";
    case "store":
      return "Store";
    case "steam":
      return "Steam";
    case "epic":
      return "Epic";
    case "riot":
      return "Riot";
    case "gog":
      return "GOG";
    case "ubisoft":
      return "Ubisoft";
    case "ea":
      return "EA";
    case "battlenet":
      return "Battle.net";
  }
}

export function AppsTableView({
  apps,
  scanning,
  selectedDrive,
  onChangeDrive,
  availableDrives,
  onInspectApp,
  onUninstallApp,
  onBatchUninstall,
}: AppsTableViewProps) {
  const { lang, locale, t } = useI18n();
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [onlyRecovered, setOnlyRecovered] = useState(false);
  const [onlyStartup, setOnlyStartup] = useState(false);
  const [onlySafe, setOnlySafe] = useState(false);
  const [showSystem, setShowSystem] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>("size_desc");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = apps.filter((app) => {
      if (!showSystem && app.isSystemComponent) return false;
      if (selectedDrive !== "all" && app.drive !== selectedDrive) return false;
      if (sourceFilter !== "all" && app.source !== sourceFilter) return false;
      if (onlyRecovered && app.sizeAccuracy !== "recovered") return false;
      if (onlyStartup && !app.runsAtStartup) return false;
      if (onlySafe && app.safetyLevel !== "safe") return false;

      if (q) {
        const hay = [
          app.name,
          app.publisher,
          app.installLocation || "",
          app.drive || "",
          app.version,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "size_desc") {
        return (b.totalSizeBytes ?? -1) - (a.totalSizeBytes ?? -1);
      }
      if (sortBy === "name_asc") {
        return a.name.localeCompare(b.name, locale);
      }
      if (sortBy === "date_desc") {
        const da = a.installDate || "";
        const db = b.installDate || "";
        return db.localeCompare(da);
      }
      const ta = a.lastActivityIso ? Date.parse(a.lastActivityIso) : Number.MAX_SAFE_INTEGER;
      const tb = b.lastActivityIso ? Date.parse(b.lastActivityIso) : Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });

    return sorted;
  }, [
    apps,
    search,
    selectedDrive,
    sourceFilter,
    onlyRecovered,
    onlyStartup,
    onlySafe,
    showSystem,
    sortBy,
    locale,
  ]);

  const selectableVisible = useMemo(
    () => filteredApps.filter((a) => a.canUninstall),
    [filteredApps],
  );

  const selectedApps = useMemo(
    () => apps.filter((a) => selectedIds.has(a.id) && a.canUninstall),
    [apps, selectedIds],
  );

  const selectedTotalBytes = useMemo(
    () => selectedApps.reduce((sum, a) => sum + (a.totalSizeBytes ?? 0), 0),
    [selectedApps],
  );

  const allVisibleSelected =
    selectableVisible.length > 0 &&
    selectableVisible.every((a) => selectedIds.has(a.id));

  function toggleOne(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  }

  function toggleAllVisible(checked: boolean) {
    const next = new Set(selectedIds);
    if (checked) {
      for (const a of selectableVisible) next.add(a.id);
    } else {
      for (const a of selectableVisible) next.delete(a.id);
    }
    setSelectedIds(next);
  }

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Filter Controls */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.filters.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-500 outline-none text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <select
            value={selectedDrive}
            onChange={(e) => onChangeDrive(e.target.value)}
            className="md:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 outline-none text-slate-200 cursor-pointer"
          >
            <option value="all">{t.filters.allDrives}</option>
            {availableDrives.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="md:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 outline-none text-slate-200 cursor-pointer"
          >
            <option value="all">{t.filters.allSources}</option>
            <option value="win32">{t.filters.sourceWin32}</option>
            <option value="msi">{t.filters.sourceMsi}</option>
            <option value="store">{t.filters.sourceStore}</option>
            <option value="steam">{t.filters.sourceSteam}</option>
            <option value="epic">{t.filters.sourceEpic}</option>
            <option value="riot">{t.filters.sourceRiot}</option>
            <option value="gog">{t.filters.sourceGog}</option>
            <option value="ubisoft">{t.filters.sourceUbisoft}</option>
            <option value="ea">{t.filters.sourceEa}</option>
            <option value="battlenet">{t.filters.sourceBattlenet}</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
            aria-label={t.filters.sortBy}
            className="md:col-span-3 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 outline-none text-slate-200 cursor-pointer"
          >
            <option value="size_desc">{t.filters.sortSizeDesc}</option>
            <option value="name_asc">{t.filters.sortNameAsc}</option>
            <option value="date_desc">{t.filters.sortDateDesc}</option>
            <option value="activity_oldest">{t.filters.sortActivityOldest}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyRecovered}
              onChange={(e) => setOnlyRecovered(e.target.checked)}
              className="accent-emerald-500"
            />
            <span className="inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              {t.filters.onlyRecovered}
            </span>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyStartup}
              onChange={(e) => setOnlyStartup(e.target.checked)}
              className="accent-amber-400"
            />
            <span className="inline-flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              {t.filters.onlyStartup}
            </span>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlySafe}
              onChange={(e) => setOnlySafe(e.target.checked)}
              className="accent-sky-500"
            />
            <span>{t.filters.onlySafe}</span>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showSystem}
              onChange={(e) => setShowSystem(e.target.checked)}
              className="accent-sky-500"
            />
            <span>{t.filters.showSystem}</span>
          </label>

          <span className="ml-auto text-slate-400 tabular-nums">
            {filteredApps.length} / {apps.length}
          </span>
        </div>
      </div>

      {/* Batch Action Bar */}
      {selectedApps.length > 0 && (
        <div className="p-3 rounded-xl bg-rose-950/35 border border-rose-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-rose-100 tabular-nums">
            {formatMessage(t.batch.selectedSummary, {
              count: selectedApps.length,
              size: formatBytesLocalized(selectedTotalBytes, lang),
            })}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200 cursor-pointer"
            >
              {t.batch.clearSelectionBtn}
            </button>
            <button
              type="button"
              onClick={() => {
                onBatchUninstall(selectedApps);
                setSelectedIds(new Set());
              }}
              className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {formatMessage(t.batch.uninstallSelectedBtn, {
                count: selectedApps.length,
              })}
            </button>
          </div>
        </div>
      )}

      {/* App rows */}
      {filteredApps.length === 0 ? (
        <div className="p-8 text-center rounded-xl bg-slate-950 border border-slate-800 space-y-1">
          <div className="text-xs font-medium text-slate-200">
            {scanning ? t.table.scanningBanner : t.table.emptyTitle}
          </div>
          {!scanning && <p className="text-xs text-slate-400">{t.table.emptyBody}</p>}
        </div>
      ) : (
        <div className="w-full">
          <table className="w-full table-fixed text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-2 w-8">
                  <input
                    type="checkbox"
                    aria-label={t.batch.selectVisibleAria}
                    checked={allVisibleSelected}
                    onChange={(e) => toggleAllVisible(e.target.checked)}
                    className="accent-sky-500 cursor-pointer"
                  />
                </th>
                <th className="py-2.5 pr-3 font-medium">{t.table.app}</th>
                <th className="py-2.5 px-2 font-medium w-20 hidden sm:table-cell">{t.table.source}</th>
                <th className="py-2.5 px-2 font-medium w-16 hidden md:table-cell">{t.table.drive}</th>
                <th className="py-2.5 px-2 font-medium w-40 text-right">{t.table.size}</th>
                <th className="py-2.5 px-2 font-medium w-32 hidden lg:table-cell">{t.table.safety}</th>
                <th className="py-2.5 pl-2 font-medium w-48 text-right">{t.table.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredApps.map((app) => {
                const safetyStyle =
                  app.safetyLevel === "system"
                    ? "bg-rose-950/60 text-rose-300 border-rose-800/70"
                    : app.safetyLevel === "caution"
                      ? "bg-amber-950/60 text-amber-300 border-amber-800/70"
                      : "bg-emerald-950/50 text-emerald-300 border-emerald-800/70";

                const sizeBadge =
                  app.sizeAccuracy === "recovered"
                    ? {
                        label: t.table.sizeRecoveredBadge,
                        cls: "bg-emerald-950/70 text-emerald-300 border-emerald-800/80",
                      }
                    : app.sizeAccuracy === "measured"
                      ? {
                          label: t.table.sizeMeasuredBadge,
                          cls: "bg-sky-950/60 text-sky-300 border-sky-800/70",
                        }
                      : app.sizeAccuracy === "estimated"
                        ? {
                            label: t.table.sizeEstimatedBadge,
                            cls: "bg-slate-800 text-slate-300 border-slate-700",
                          }
                        : {
                            label: t.table.sizeUnknownBadge,
                            cls: "bg-slate-900 text-slate-500 border-slate-800",
                          };

                const dateLabel = app.lastActivityIso
                  ? new Date(app.lastActivityIso).toLocaleDateString(locale)
                  : app.installDate
                    ? new Date(app.installDate).toLocaleDateString(locale)
                    : null;

                return (
                  <tr
                    key={app.id}
                    className="hover:bg-slate-950/70 transition-colors"
                  >
                    <td className="py-2.5 pr-2 align-middle">
                      {app.canUninstall && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(app.id)}
                          onChange={() => toggleOne(app.id)}
                          className="accent-sky-500 cursor-pointer"
                        />
                      )}
                    </td>

                    <td className="py-2.5 pr-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => onInspectApp(app)}
                        className="text-left group cursor-pointer w-full min-w-0 block"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-slate-100 group-hover:text-sky-400 truncate">
                            {app.name}
                          </span>
                          {app.runsAtStartup && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-800/80 text-amber-300 text-[10px] font-medium inline-flex items-center gap-0.5 shrink-0">
                              <Zap className="w-2.5 h-2.5" />
                              {t.table.startupBadge}
                            </span>
                          )}
                          {app.isSharedInstallDir && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-950/60 border border-sky-800/80 text-sky-300 text-[10px] font-medium inline-flex items-center gap-0.5 shrink-0">
                              <Layers className="w-2.5 h-2.5" />
                              {formatMessage(t.table.sharedDirBadge, {
                                count: app.sharedWithCount,
                              })}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {app.publisher || t.table.unknownPublisher}
                          {app.version ? ` · v${app.version}` : ""}
                          {dateLabel ? ` · ${dateLabel}` : ""}
                        </div>
                        {app.installLocation && (
                          <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                            {app.installLocation}
                          </div>
                        )}
                      </button>
                    </td>

                    <td className="py-2.5 px-2 hidden sm:table-cell whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300 text-[11px]">
                        {sourceBadgeLabel(app.source)}
                      </span>
                    </td>

                    <td className="py-2.5 px-2 hidden md:table-cell whitespace-nowrap">
                      {app.drive ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-sky-300 font-medium">
                          <HardDrive className="w-3 h-3" />
                          {app.drive}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>

                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] ${sizeBadge.cls}`}
                        >
                          {sizeBadge.label}
                        </span>
                        <span className="font-semibold text-slate-100 tabular-nums">
                          {formatBytesLocalized(app.totalSizeBytes, lang)}
                        </span>
                      </div>
                      {app.appDataSizeBytes > 0 && (
                        <div className="text-[10px] text-slate-400 tabular-nums mt-0.5 truncate">
                          {formatMessage(t.table.diskBreakdown, {
                            disk: formatBytesLocalized(
                              app.diskSizeBytes ?? app.reportedSizeBytes,
                              lang,
                            ),
                            data: formatBytesLocalized(app.appDataSizeBytes, lang),
                          })}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-2 hidden lg:table-cell whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] ${safetyStyle}`}
                      >
                        {t.safety[app.safetyLevel]}
                      </span>
                    </td>

                    <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {app.installLocation && (
                          <button
                            type="button"
                            title={t.table.openFolder}
                            onClick={() =>
                              window.cleanbox.system.openFolder(app.installLocation!)
                            }
                            className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 shrink-0 cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                          </button>
                        )}
                        <button
                          type="button"
                          title={t.table.detailsBtn}
                          onClick={() => onInspectApp(app)}
                          className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 shrink-0 cursor-pointer"
                        >
                          <Info className="w-3.5 h-3.5 text-slate-300" />
                        </button>
                        {app.canUninstall && (
                          <button
                            type="button"
                            onClick={() => onUninstallApp(app, "interactive")}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{t.table.uninstallBtn}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
