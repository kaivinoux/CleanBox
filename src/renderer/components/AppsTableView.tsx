import React, { useMemo, useState } from "react";
import {
  FolderOpen,
  HardDrive,
  Info,
  Search,
  Sparkles,
  Trash2,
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
}: AppsTableViewProps) {
  const { lang, locale, t } = useI18n();
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [onlyRecovered, setOnlyRecovered] = useState(false);
  const [onlySafe, setOnlySafe] = useState(false);
  const [showSystem, setShowSystem] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>("size_desc");

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = apps.filter((app) => {
      if (!showSystem && app.isSystemComponent) return false;
      if (selectedDrive !== "all" && app.drive !== selectedDrive) return false;
      if (sourceFilter !== "all" && app.source !== sourceFilter) return false;
      if (onlyRecovered && app.sizeAccuracy !== "recovered") return false;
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
      // activity_oldest: known oldest activity first, unknown last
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
    onlySafe,
    showSystem,
    sortBy,
    locale,
  ]);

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

      {/* App rows */}
      {filteredApps.length === 0 ? (
        <div className="p-8 text-center rounded-xl bg-slate-950 border border-slate-800 space-y-1">
          <div className="text-xs font-medium text-slate-200">
            {scanning ? t.table.scanningBanner : t.table.emptyTitle}
          </div>
          {!scanning && <p className="text-xs text-slate-400">{t.table.emptyBody}</p>}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-3 font-medium">{t.table.app}</th>
                <th className="py-2.5 px-2 font-medium hidden sm:table-cell">{t.table.source}</th>
                <th className="py-2.5 px-2 font-medium hidden md:table-cell">{t.table.drive}</th>
                <th className="py-2.5 px-2 font-medium text-right">{t.table.size}</th>
                <th className="py-2.5 px-2 font-medium hidden xl:table-cell">{t.table.activity}</th>
                <th className="py-2.5 px-2 font-medium hidden lg:table-cell">{t.table.safety}</th>
                <th className="py-2.5 pl-2 font-medium text-right">{t.table.actions}</th>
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

                return (
                  <tr
                    key={app.id}
                    className="hover:bg-slate-950/70 transition-colors"
                  >
                    <td className="py-2.5 pr-3 max-w-[280px]">
                      <button
                        type="button"
                        onClick={() => onInspectApp(app)}
                        className="text-left group cursor-pointer w-full"
                      >
                        <div className="font-semibold text-slate-100 group-hover:text-sky-400 truncate">
                          {app.name}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {app.publisher || t.table.unknownPublisher}
                          {app.version ? ` · v${app.version}` : ""}
                        </div>
                        {app.installLocation && (
                          <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                            {app.installLocation}
                          </div>
                        )}
                      </button>
                    </td>

                    <td className="py-2.5 px-2 hidden sm:table-cell">
                      <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300 text-[11px]">
                        {sourceBadgeLabel(app.source)}
                      </span>
                    </td>

                    <td className="py-2.5 px-2 hidden md:table-cell">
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
                        <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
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

                    <td className="py-2.5 px-2 hidden xl:table-cell text-slate-400 tabular-nums whitespace-nowrap">
                      {app.lastActivityIso
                        ? new Date(app.lastActivityIso).toLocaleDateString(locale)
                        : app.installDate
                          ? new Date(app.installDate).toLocaleDateString(locale)
                          : "—"}
                    </td>

                    <td className="py-2.5 px-2 hidden lg:table-cell whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] ${safetyStyle}`}
                      >
                        {t.safety[app.safetyLevel]}
                      </span>
                    </td>

                    <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {app.installLocation && (
                          <button
                            type="button"
                            title={t.table.openFolder}
                            onClick={() =>
                              window.cleanbox.system.openFolder(app.installLocation!)
                            }
                            className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                          </button>
                        )}
                        <button
                          type="button"
                          title={t.table.detailsBtn}
                          onClick={() => onInspectApp(app)}
                          className="p-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 cursor-pointer"
                        >
                          <Info className="w-3.5 h-3.5 text-slate-300" />
                        </button>
                        {app.canUninstall && (
                          <button
                            type="button"
                            onClick={() => onUninstallApp(app, "interactive")}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{t.table.uninstallBtn}</span>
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
