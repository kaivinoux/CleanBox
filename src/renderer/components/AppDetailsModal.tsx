import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FolderOpen,
  HardDrive,
  Info,
  Search,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { formatBytesLocalized, formatMessage } from "../../shared/i18n.js";
import type { InstalledApp, LeftoverCandidate } from "../../shared/types.js";
import { useI18n } from "../i18n/I18nContext.js";

interface AppDetailsModalProps {
  app: InstalledApp | null;
  onClose: () => void;
  onUninstall: (app: InstalledApp, mode: "quiet" | "interactive") => void;
  onFreedBytes: (bytes: number) => void;
  onLeftoversCleaned: () => Promise<void>;
}

export function AppDetailsModal({
  app,
  onClose,
  onUninstall,
  onFreedBytes,
  onLeftoversCleaned,
}: AppDetailsModalProps) {
  const { lang, locale, t } = useI18n();
  const [leftovers, setLeftovers] = useState<LeftoverCandidate[] | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [checkingLeftovers, setCheckingLeftovers] = useState(false);
  const [cleaningLeftovers, setCleaningLeftovers] = useState(false);
  const [copiedReg, setCopiedReg] = useState(false);

  useEffect(() => {
    setLeftovers(null);
    setSelectedPaths(new Set());
    setCopiedReg(false);
  }, [app?.id]);

  if (!app) return null;

  const noteText =
    app.safetyNoteKey && app.safetyNoteKey in t.notes
      ? t.notes[app.safetyNoteKey as keyof typeof t.notes]
      : null;

  const locationMethod =
    app.installLocationSource && app.installLocationSource in t.locationSources
      ? t.locationSources[app.installLocationSource]
      : t.details.none;

  async function handleCheckLeftovers() {
    if (!app) return;
    setCheckingLeftovers(true);
    try {
      const items = await window.cleanbox.apps.findLeftovers(app);
      setLeftovers(items);
      setSelectedPaths(new Set(items.map((i) => i.path)));
    } finally {
      setCheckingLeftovers(false);
    }
  }

  async function handleTrashSelected() {
    if (selectedPaths.size === 0) return;
    setCleaningLeftovers(true);
    try {
      const res = await window.cleanbox.system.trashPaths(Array.from(selectedPaths));
      if (res.freedBytes > 0) {
        onFreedBytes(res.freedBytes);
      }
      await handleCheckLeftovers();
      await onLeftoversCleaned();
    } finally {
      setCleaningLeftovers(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-100 truncate">
              {app.name}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {app.publisher || t.table.unknownPublisher}
              {app.version ? ` · v${app.version}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {noteText && (
            <div
              className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                app.safetyLevel === "system"
                  ? "bg-rose-950/40 border-rose-800/70 text-rose-200"
                  : "bg-amber-950/40 border-amber-800/70 text-amber-200"
              }`}
            >
              {app.safetyLevel === "system" ? (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              )}
              <span>{noteText}</span>
            </div>
          )}

          {app.isSharedInstallDir && (
            <div className="p-3 rounded-xl border bg-sky-950/40 border-sky-800/70 text-sky-200 flex items-start gap-2.5">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
              <span>
                {formatMessage(t.details.sharedDirWarning, {
                  count: app.sharedWithCount,
                })}
              </span>
            </div>
          )}

          {/* Size breakdown grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-slate-400">{t.details.totalSize}</div>
              <div className="text-sm font-semibold text-sky-400 mt-1 tabular-nums">
                {formatBytesLocalized(app.totalSizeBytes, lang)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-slate-400">{t.details.measuredDisk}</div>
              <div className="text-sm font-semibold text-slate-100 mt-1 tabular-nums">
                {formatBytesLocalized(app.diskSizeBytes, lang)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-slate-400">{t.details.measuredData}</div>
              <div className="text-sm font-semibold text-slate-100 mt-1 tabular-nums">
                {formatBytesLocalized(app.appDataSizeBytes, lang)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-slate-400">{t.details.reportedSize}</div>
              <div className="text-sm font-semibold text-slate-400 mt-1 tabular-nums">
                {formatBytesLocalized(app.reportedSizeBytes, lang)}
              </div>
            </div>
          </div>

          {/* Metadata rows */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl divide-y divide-slate-800/70">
            <div className="px-3.5 py-2.5 flex justify-between gap-4">
              <span className="text-slate-400 shrink-0">{t.details.drive}</span>
              <span className="text-slate-200 font-medium inline-flex items-center gap-1">
                <HardDrive className="w-3.5 h-3.5 text-sky-400" />
                {app.drive || t.details.none}
              </span>
            </div>
            <div className="px-3.5 py-2.5 flex justify-between gap-4">
              <span className="text-slate-400 shrink-0">{t.details.startupLabel}</span>
              <span className="text-right">
                {app.runsAtStartup ? (
                  <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                    <Zap className="w-3.5 h-3.5" />
                    {t.details.startupYes}
                  </span>
                ) : (
                  <span className="text-slate-400">{t.details.startupNo}</span>
                )}
              </span>
            </div>
            {app.runsAtStartup && app.startupCommand && (
              <div className="px-3.5 py-2.5 flex justify-between gap-4">
                <span className="text-slate-400 shrink-0">Startup</span>
                <span className="text-amber-200/90 font-mono text-[11px] break-all text-right">
                  {app.startupCommand}
                </span>
              </div>
            )}
            <div className="px-3.5 py-2.5 flex justify-between gap-4">
              <span className="text-slate-400 shrink-0">{t.details.installDir}</span>
              <span className="text-slate-200 font-mono text-[11px] break-all text-right">
                {app.installLocation || t.details.none}
              </span>
            </div>
            <div className="px-3.5 py-2.5 flex justify-between gap-4">
              <span className="text-slate-400 shrink-0">{t.details.pathSource}</span>
              <span className="text-emerald-300 text-right">{locationMethod}</span>
            </div>
            <div className="px-3.5 py-2.5 flex justify-between gap-4">
              <span className="text-slate-400 shrink-0">{t.details.installDate}</span>
              <span className="text-slate-200 tabular-nums">
                {app.installDate
                  ? new Date(app.installDate).toLocaleDateString(locale)
                  : t.details.none}
              </span>
            </div>
            <div className="px-3.5 py-2.5 flex justify-between gap-4">
              <span className="text-slate-400 shrink-0">{t.details.lastActivity}</span>
              <span className="text-slate-200 tabular-nums">
                {app.lastActivityIso
                  ? new Date(app.lastActivityIso).toLocaleDateString(locale)
                  : t.details.none}
              </span>
            </div>
            <div className="px-3.5 py-2.5 flex justify-between gap-4">
              <span className="text-slate-400 shrink-0">{t.details.uninstallCmd}</span>
              <span className="text-slate-300 font-mono text-[11px] break-all text-right">
                {app.quietUninstallString || app.uninstallString || app.appxFullName || t.details.none}
              </span>
            </div>
            {app.registryKeyPath && (
              <div className="px-3.5 py-2.5 flex justify-between items-center gap-4">
                <span className="text-slate-400 shrink-0">{t.details.registryKey}</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-slate-400 font-mono text-[11px] truncate">
                    {app.registryKeyPath}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await window.cleanbox.system.copyText(app.registryKeyPath || "");
                      setCopiedReg(true);
                      setTimeout(() => setCopiedReg(false), 1800);
                    }}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedReg ? (
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {app.matchedDataDirs.length > 0 && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
              <div className="text-slate-400 font-medium">{t.details.matchedDataDirs}</div>
              <div className="space-y-1.5">
                {app.matchedDataDirs.map((dir) => (
                  <div
                    key={dir}
                    className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300"
                  >
                    <span className="truncate">{dir}</span>
                    <button
                      type="button"
                      onClick={() => window.cleanbox.system.openFolder(dir)}
                      className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0 cursor-pointer"
                    >
                      <FolderOpen className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Leftover check section */}
          {leftovers !== null && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <div className="font-medium text-slate-200">{t.details.leftoversTitle}</div>
              {leftovers.length === 0 ? (
                <p className="text-slate-400">{t.details.noLeftovers}</p>
              ) : (
                <div className="space-y-2">
                  {leftovers.map((item) => {
                    const checked = selectedPaths.has(item.path);
                    return (
                      <label
                        key={item.path}
                        className="flex items-center justify-between gap-3 p-2 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = new Set(selectedPaths);
                              if (e.target.checked) next.add(item.path);
                              else next.delete(item.path);
                              setSelectedPaths(next);
                            }}
                            className="accent-sky-500"
                          />
                          <span className="font-mono text-[11px] text-slate-200 truncate">
                            {item.path}
                          </span>
                        </div>
                        <span className="text-slate-300 tabular-nums shrink-0">
                          {formatBytesLocalized(item.sizeBytes, lang)}
                        </span>
                      </label>
                    );
                  })}
                  <button
                    type="button"
                    disabled={selectedPaths.size === 0 || cleaningLeftovers}
                    onClick={handleTrashSelected}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.details.trashSelectedBtn}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-900/95 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {app.installLocation && (
              <button
                type="button"
                onClick={() => window.cleanbox.system.openFolder(app.installLocation!)}
                className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                {t.details.openFolderBtn}
              </button>
            )}
            <button
              type="button"
              disabled={checkingLeftovers}
              onClick={handleCheckLeftovers}
              className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-amber-400" />
              {t.details.checkLeftoversBtn}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {app.canQuietUninstall && (
              <button
                type="button"
                onClick={() => onUninstall(app, "quiet")}
                className="px-3 py-2 rounded-lg border border-rose-700/70 bg-rose-950/50 hover:bg-rose-900/60 text-rose-200 font-medium cursor-pointer"
              >
                {t.details.uninstallQuietBtn}
              </button>
            )}
            {app.canUninstall && (
              <button
                type="button"
                onClick={() => onUninstall(app, "interactive")}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.details.uninstallInteractiveBtn}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
