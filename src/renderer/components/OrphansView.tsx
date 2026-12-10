import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  EyeOff,
  FolderOpen,
  HardDrive,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { formatBytesLocalized, formatMessage } from "../../shared/i18n.js";
import type { OrphanCategory, OrphanFolder } from "../../shared/types.js";
import { useI18n } from "../i18n/I18nContext.js";

interface OrphansViewProps {
  orphans: OrphanFolder[];
  onTrashOrphan: (folder: OrphanFolder) => Promise<void>;
  onBatchTrashOrphans: (folders: OrphanFolder[]) => Promise<void>;
  onIgnoreOrphan: (folder: OrphanFolder) => Promise<void>;
  onOpenConfig: () => void;
}

const CATEGORY_ORDER: OrphanCategory[] = [
  "appdata_local",
  "appdata_roaming",
  "programdata",
  "program_files",
  "game_library",
  "custom",
];

function categoryBadgeClass(cat: OrphanCategory): string {
  switch (cat) {
    case "appdata_local":
    case "appdata_roaming":
      return "bg-violet-950/70 border-violet-700/80 text-violet-200";
    case "programdata":
      return "bg-amber-950/70 border-amber-700/80 text-amber-200";
    case "game_library":
      return "bg-emerald-950/70 border-emerald-700/80 text-emerald-200";
    case "custom":
      return "bg-cyan-950/70 border-cyan-700/80 text-cyan-200";
    case "program_files":
      return "bg-slate-800 border-slate-700 text-slate-200";
  }
}

export function OrphansView({
  orphans,
  onTrashOrphan,
  onBatchTrashOrphans,
  onIgnoreOrphan,
  onOpenConfig,
}: OrphansViewProps) {
  const { lang, locale, t } = useI18n();
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | OrphanCategory>("all");
  const [hideRecent, setHideRecent] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const categoryStats = useMemo(() => {
    const map = new Map<OrphanCategory, { count: number; bytes: number }>();
    for (const o of orphans) {
      const prev = map.get(o.category) ?? { count: 0, bytes: 0 };
      map.set(o.category, {
        count: prev.count + 1,
        bytes: prev.bytes + o.sizeBytes,
      });
    }
    return map;
  }, [orphans]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orphans.filter((o) => {
      if (categoryFilter !== "all" && o.category !== categoryFilter) return false;
      if (hideRecent && o.recentlyActive) return false;
      if (q) {
        const hay = `${o.name} ${o.path} ${o.parentLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orphans, search, categoryFilter, hideRecent]);

  const selectedFolders = useMemo(
    () => orphans.filter((o) => selectedIds.has(o.id)),
    [orphans, selectedIds],
  );

  const selectedBytes = useMemo(
    () => selectedFolders.reduce((sum, o) => sum + o.sizeBytes, 0),
    [selectedFolders],
  );

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((o) => selectedIds.has(o.id));

  const toggleOne = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const toggleAllVisible = (checked: boolean) => {
    const next = new Set(selectedIds);
    if (checked) {
      for (const o of filtered) next.add(o.id);
    } else {
      for (const o of filtered) next.delete(o.id);
    }
    setSelectedIds(next);
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">{t.orphans.title}</h2>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
            {t.orphans.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenConfig}
          className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-sky-300 text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          {t.orphans.configureBtn}
        </button>
      </div>

      {/* Filters */}
      {orphans.length > 0 && (
        <div className="space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.orphans.searchPlaceholder}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-500 outline-none text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer select-none px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800">
              <input
                type="checkbox"
                checked={hideRecent}
                onChange={(e) => setHideRecent(e.target.checked)}
                className="accent-amber-400"
              />
              <span>{t.orphans.hideRecentToggle}</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                categoryFilter === "all"
                  ? "bg-sky-500 border-sky-400 text-slate-950 font-semibold"
                  : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700"
              }`}
            >
              {t.orphans.allCategories} ({orphans.length})
            </button>

            {CATEGORY_ORDER.map((cat) => {
              const stat = categoryStats.get(cat);
              if (!stat || stat.count === 0) return null;
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(active ? "all" : cat)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] inline-flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? "bg-sky-500 border-sky-400 text-slate-950 font-semibold"
                      : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  <span>{t.orphans.categories[cat]}</span>
                  <span className="tabular-nums opacity-80">
                    {stat.count} · {formatBytesLocalized(stat.bytes, lang)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Batch Toolbar */}
      {filtered.length > 0 && (
        <div className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              aria-label={t.orphans.selectVisibleAria}
              checked={allVisibleSelected}
              onChange={(e) => toggleAllVisible(e.target.checked)}
              className="accent-rose-500"
            />
            <span>{t.orphans.selectVisibleAria}</span>
          </label>

          {selectedFolders.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-300 font-medium tabular-nums">
                {formatMessage(t.orphans.selectedSummary, {
                  count: selectedFolders.length,
                  size: formatBytesLocalized(selectedBytes, lang),
                })}
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="px-2.5 py-1 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-300 cursor-pointer"
              >
                {t.orphans.clearSelectionBtn}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onBatchTrashOrphans(selectedFolders);
                  setSelectedIds(new Set());
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {formatMessage(t.orphans.trashSelectedBtn, {
                  size: formatBytesLocalized(selectedBytes, lang),
                })}
              </button>
            </div>
          )}
        </div>
      )}

      {orphans.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400 bg-slate-950 border border-slate-800 rounded-xl">
          {t.orphans.empty}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400 bg-slate-950 border border-slate-800 rounded-xl">
          {t.orphans.emptyFiltered}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((folder) => {
            const checked = selectedIds.has(folder.id);
            return (
              <div
                key={folder.id}
                className={`p-3.5 rounded-xl bg-slate-950 border transition-colors flex flex-wrap items-center justify-between gap-3 ${
                  checked
                    ? "border-rose-600/80"
                    : "border-slate-800 hover:border-slate-700"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOne(folder.id)}
                    className="mt-1 accent-rose-500 shrink-0 cursor-pointer"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-slate-100">
                        {folder.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 text-sky-300 text-[11px] font-medium inline-flex items-center gap-1">
                        <HardDrive className="w-3 h-3" />
                        {folder.drive}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${categoryBadgeClass(
                          folder.category,
                        )}`}
                      >
                        {t.orphans.categories[folder.category]}
                      </span>
                      {folder.confidence === "review" ? (
                        <span className="px-2 py-0.5 rounded-md bg-amber-950/60 border border-amber-700/70 text-amber-300 text-[10px] font-medium inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" />
                          {t.orphans.confidenceReview}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-950/60 border border-emerald-800/70 text-emerald-300 text-[10px] font-medium inline-flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          {t.orphans.confidenceHigh}
                        </span>
                      )}
                      {folder.recentlyActive && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-950/60 border border-rose-800/70 text-rose-300 text-[10px] font-medium">
                          {t.orphans.recentBadge}
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-400 mt-1">
                      {t.orphans.reasons[folder.reasonKey]}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                      {folder.path}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-3">
                      <span>
                        {formatMessage(t.orphans.filesCount, {
                          count: folder.fileCount.toLocaleString(locale),
                        })}
                      </span>
                      {folder.lastModifiedIso && (
                        <span>
                          {new Date(folder.lastModifiedIso).toLocaleDateString(locale)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="text-sm font-semibold text-amber-300 tabular-nums mr-1">
                    {formatBytesLocalized(folder.sizeBytes, lang)}
                  </span>
                  <button
                    type="button"
                    onClick={() => window.cleanbox.system.openFolder(folder.path)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                    {t.orphans.openFolder}
                  </button>
                  <button
                    type="button"
                    onClick={() => onIgnoreOrphan(folder)}
                    title={t.orphans.ignoreBtn}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                    {t.orphans.ignoreBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => onTrashOrphan(folder)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.orphans.moveToTrash}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
