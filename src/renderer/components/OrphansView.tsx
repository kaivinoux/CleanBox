import React from "react";
import { FolderOpen, HardDrive, Trash2 } from "lucide-react";
import { formatBytesLocalized, formatMessage } from "../../shared/i18n.js";
import type { OrphanFolder } from "../../shared/types.js";
import { useI18n } from "../i18n/I18nContext.js";

interface OrphansViewProps {
  orphans: OrphanFolder[];
  onTrashOrphan: (folder: OrphanFolder) => Promise<void>;
}

export function OrphansView({ orphans, onTrashOrphan }: OrphansViewProps) {
  const { lang, locale, t } = useI18n();

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-100">{t.orphans.title}</h2>
        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
          {t.orphans.subtitle}
        </p>
      </div>

      {orphans.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-400 bg-slate-950 border border-slate-800 rounded-xl">
          {t.orphans.empty}
        </div>
      ) : (
        <div className="space-y-2">
          {orphans.map((folder) => (
            <div
              key={folder.id}
              className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-slate-100">
                    {folder.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-800 text-sky-300 text-[11px] font-medium inline-flex items-center gap-1">
                    <HardDrive className="w-3 h-3" />
                    {folder.drive}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {folder.parentLabel}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-400 truncate mt-1">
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

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="text-sm font-semibold text-amber-300 tabular-nums">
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
                  onClick={() => onTrashOrphan(folder)}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t.orphans.moveToTrash}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
