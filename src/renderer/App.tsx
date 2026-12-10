import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Clock,
  FolderSearch,
  HardDrive,
  Languages,
  Layers,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import {
  formatBytesLocalized,
  formatMessage,
  SUPPORTED_LANGUAGES,
  type AppLanguage,
} from "../shared/i18n.js";
import { createDefaultScanOptions } from "../shared/scanOptions.js";
import type {
  InstalledApp,
  OrphanFolder,
  ScanOptions,
  ScanProgressEvent,
  ScanSummary,
} from "../shared/types.js";
import { AppDetailsModal } from "./components/AppDetailsModal.js";
import { AppsTableView } from "./components/AppsTableView.js";
import { BatchUninstallModal } from "./components/BatchUninstallModal.js";
import { OrphansView } from "./components/OrphansView.js";
import { PrivacyView } from "./components/PrivacyView.js";
import { ScanConfigView } from "./components/ScanConfigView.js";
import { UninstallModal } from "./components/UninstallModal.js";
import { useI18n } from "./i18n/I18nContext.js";

type TabId = "apps" | "orphans" | "scanConfig" | "privacy";

export default function App() {
  const { lang, locale, t, setLang } = useI18n();
  const [tab, setTab] = useState<TabId>("apps");
  const [summary, setSummary] = useState<ScanSummary | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgressEvent | null>(null);
  const [selectedDrive, setSelectedDrive] = useState<string>("all");
  const [inspectedApp, setInspectedApp] = useState<InstalledApp | null>(null);
  const [uninstallTarget, setUninstallTarget] = useState<{
    app: InstalledApp;
    mode: "quiet" | "interactive";
  } | null>(null);
  const [batchApps, setBatchApps] = useState<InstalledApp[] | null>(null);
  const [freedBytesSession, setFreedBytesSession] = useState(0);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmOrphans, setConfirmOrphans] = useState<OrphanFolder[] | null>(null);
  const [scanOptions, setScanOptions] = useState<ScanOptions>(() =>
    createDefaultScanOptions(),
  );

  const addFreedBytes = useCallback((bytes: number) => {
    if (bytes > 0) {
      setFreedBytesSession((prev) => prev + bytes);
    }
  }, []);

  const handleChangeOptions = useCallback((next: ScanOptions) => {
    setScanOptions(next);
    window.cleanbox.scanner.saveOptions(next).catch(() => {});
  }, []);

  const runScanWith = useCallback(
    async (optsToUse?: ScanOptions) => {
      setScanning(true);
      setBannerError(null);
      try {
        const result = await window.cleanbox.scanner.scan(optsToUse ?? scanOptions);
        setSummary(result);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : String(err));
      } finally {
        setScanning(false);
      }
    },
    [scanOptions],
  );

  const runScan = useCallback(() => runScanWith(), [runScanWith]);

  useEffect(() => {
    const unsub = window.cleanbox.scanner.onProgress((ev) => {
      setProgress(ev);
    });

    Promise.all([
      window.cleanbox.scanner.getOptions().catch(() => createDefaultScanOptions()),
      window.cleanbox.scanner.getCached().catch(() => null),
    ]).then(([loadedOpts, cached]) => {
      setScanOptions(loadedOpts);
      if (cached) {
        setSummary(cached);
      } else {
        runScanWith(loadedOpts).catch(() => {});
      }
    });

    return () => {
      unsub();
    };
    // Initial boot load runs once; subsequent scans use runScanWith
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const apps = summary?.apps ?? [];
  const orphans = summary?.orphans ?? [];
  const drives = summary?.drives ?? [];

  const availableDrives = drives.map((d) => d.drive);
  const totalOrphanBytes = orphans.reduce((sum, o) => sum + o.sizeBytes, 0);

  async function handleConfirmTrashOrphans(folders: OrphanFolder[]) {
    setConfirmOrphans(null);
    try {
      const res = await window.cleanbox.system.trashPaths(folders.map((f) => f.path));
      addFreedBytes(res.freedBytes);
      await runScan();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleIgnoreOrphan(folder: OrphanFolder) {
    const next: ScanOptions = {
      ...scanOptions,
      excludedPaths: [...scanOptions.excludedPaths, folder.path],
    };
    const saved = await window.cleanbox.scanner.saveOptions(next);
    setScanOptions(saved);
    setSummary((prev) =>
      prev
        ? {
            ...prev,
            orphans: prev.orphans.filter((o) => o.id !== folder.id),
          }
        : prev,
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-3 sm:p-4 lg:p-6 pb-24 lg:pb-6">
      <div className="max-w-[1440px] mx-auto space-y-4">
        {/* Top Header */}
        <header className="bg-slate-900 border border-slate-800 rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="./icon.png"
              alt={t.app.title}
              className="w-11 h-11 rounded-xl shadow-md object-cover shrink-0"
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-semibold tracking-tight">
                  {t.app.title}
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-800/80 text-emerald-300 text-[11px] font-medium inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  {t.app.localBadge}
                </span>
                {freedBytesSession > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-sky-950/70 border border-sky-700/80 text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1 tabular-nums">
                    <Sparkles className="w-3 h-3" />
                    {formatMessage(t.app.freedHeaderBadge, {
                      size: formatBytesLocalized(freedBytesSession, lang),
                    })}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap text-xs text-slate-400 mt-0.5">
                <span>{t.app.subtitle}</span>
                {summary?.scannedAtIso && (
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    · <Clock className="w-3 h-3 text-sky-400" />
                    {formatMessage(t.app.lastScanAt, {
                      date: new Date(summary.scannedAtIso).toLocaleString(locale, {
                        dateStyle: "short",
                        timeStyle: "short",
                      }),
                    })}
                    {summary.fromCache ? ` (${t.app.cachedTag})` : ""}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2">
              <Languages className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <select
                aria-label={t.app.languageAria}
                value={lang}
                onChange={(e) => setLang(e.target.value as AppLanguage)}
                className="bg-slate-950 text-slate-200 outline-none cursor-pointer"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setTab("scanConfig")}
              className={`text-xs px-3 py-2 rounded-lg border font-medium flex items-center gap-1.5 cursor-pointer ${
                tab === "scanConfig"
                  ? "bg-sky-950 border-sky-500 text-sky-200"
                  : "bg-slate-950 border-slate-700 hover:bg-slate-800 text-slate-200"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
              {t.app.configureBtn}
            </button>

            <button
              type="button"
              disabled={scanning}
              onClick={runScan}
              className="text-xs px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? "animate-spin" : ""}`} />
              {scanning ? t.app.scanningBtn : t.app.scanBtn}
            </button>
          </div>
        </header>

        {bannerError && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-700 text-rose-200 text-xs flex justify-between items-center">
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="underline cursor-pointer"
            >
              {t.app.close}
            </button>
          </div>
        )}

        {scanning && progress && (
          <div className="bg-slate-900 border border-sky-800/70 rounded-2xl p-3.5 space-y-2">
            <div className="flex justify-between text-xs text-sky-300">
              <span>{progress.message}</span>
              <span className="tabular-nums">{progress.current}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-950 overflow-hidden">
              <div
                className="h-full bg-sky-500 transition-all duration-200"
                style={{ width: `${Math.min(100, Math.max(5, progress.current))}%` }}
              />
            </div>
          </div>
        )}

        {/* Main Body */}
        <div className="flex flex-col lg:flex-row items-start gap-4">
          {/* Sidebar */}
          <aside className="w-full lg:w-64 xl:w-72 shrink-0 space-y-4">
            <nav className="hidden lg:block bg-slate-900 border border-slate-800 rounded-2xl p-2 space-y-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setTab("apps")}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between cursor-pointer ${
                  tab === "apps"
                    ? "bg-sky-500 text-slate-950 font-semibold"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Layers className="w-4 h-4" />
                  {t.tabs.apps}
                </span>
                <span className="tabular-nums opacity-80">{apps.length}</span>
              </button>

              <button
                type="button"
                onClick={() => setTab("orphans")}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between cursor-pointer ${
                  tab === "orphans"
                    ? "bg-sky-500 text-slate-950 font-semibold"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <span className="flex items-center gap-2">
                  <FolderSearch className="w-4 h-4" />
                  {t.tabs.orphans}
                </span>
                {orphans.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 font-bold tabular-nums">
                    {orphans.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setTab("scanConfig")}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between cursor-pointer ${
                  tab === "scanConfig"
                    ? "bg-sky-500 text-slate-950 font-semibold"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4" />
                  {t.tabs.scanConfig}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTab("privacy")}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between cursor-pointer ${
                  tab === "privacy"
                    ? "bg-sky-500 text-slate-950 font-semibold"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4" />
                  {t.tabs.privacy}
                </span>
                <span className="text-emerald-400 font-bold">100%</span>
              </button>
            </nav>

            {/* PC Overview */}
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {t.stats.title}
                </h2>
                {summary && (
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {(summary.durationMs / 1000).toFixed(1)}s
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-400">{t.stats.appsCount}</div>
                  <div className="text-base font-semibold tabular-nums mt-0.5">
                    {apps.length.toLocaleString(locale)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-400">{t.stats.totalSize}</div>
                  <div className="text-base font-semibold tabular-nums mt-0.5 text-sky-400">
                    {summary
                      ? formatBytesLocalized(summary.totalMeasuredBytes, lang)
                      : "—"}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-400">{t.stats.recoveredCount}</div>
                  <div className="text-base font-semibold tabular-nums mt-0.5 text-emerald-400">
                    {summary ? summary.recoveredSizeCount.toLocaleString(locale) : "—"}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {t.stats.recoveredHint}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-400">{t.stats.orphansSize}</div>
                  <div className="text-base font-semibold tabular-nums mt-0.5 text-amber-300">
                    {summary ? formatBytesLocalized(totalOrphanBytes, lang) : "—"}
                  </div>
                </div>
                <div className="col-span-2 p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-800/70 flex items-center justify-between">
                  <span className="text-emerald-200">{t.stats.freedSession}</span>
                  <span className="text-sm font-bold text-emerald-400 tabular-nums">
                    {formatBytesLocalized(freedBytesSession, lang)}
                  </span>
                </div>
              </div>
            </section>

            {/* Drives card */}
            {drives.length > 0 && (
              <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {t.stats.drivesTitle}
                </h2>
                <div className="space-y-2">
                  {drives.map((d) => {
                    const pct =
                      d.totalBytes > 0
                        ? Math.round((d.usedBytes / d.totalBytes) * 100)
                        : 0;
                    const active = selectedDrive === d.drive && tab === "apps";
                    return (
                      <button
                        key={d.drive}
                        type="button"
                        onClick={() => {
                          setSelectedDrive(active ? "all" : d.drive);
                          setTab("apps");
                        }}
                        className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                          active
                            ? "bg-sky-950/50 border-sky-600"
                            : "bg-slate-950 border-slate-800 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-100 inline-flex items-center gap-1.5">
                            <HardDrive className="w-3.5 h-3.5 text-sky-400" />
                            {d.drive}
                          </span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {formatMessage(t.stats.driveFree, {
                              free: formatBytesLocalized(d.freeBytes, lang),
                              total: formatBytesLocalized(d.totalBytes, lang),
                            })}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full ${
                              pct >= 88
                                ? "bg-rose-500"
                                : pct >= 75
                                  ? "bg-amber-400"
                                  : "bg-sky-500"
                            }`}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {formatMessage(t.stats.driveApps, {
                            count: d.appCount,
                            size: formatBytesLocalized(d.measuredAppsBytes, lang),
                          })}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </aside>

          {/* Main Tab Content */}
          <main className="w-full flex-1 min-w-0">
            {tab === "apps" && (
              <AppsTableView
                apps={apps}
                scanning={scanning}
                selectedDrive={selectedDrive}
                onChangeDrive={setSelectedDrive}
                availableDrives={availableDrives}
                onInspectApp={setInspectedApp}
                onUninstallApp={(app, mode) => setUninstallTarget({ app, mode })}
                onBatchUninstall={(selected) => setBatchApps(selected)}
              />
            )}
            {tab === "orphans" && (
              <OrphansView
                orphans={orphans}
                onTrashOrphan={async (folder) => setConfirmOrphans([folder])}
                onBatchTrashOrphans={async (folders) => setConfirmOrphans(folders)}
                onIgnoreOrphan={handleIgnoreOrphan}
                onOpenConfig={() => setTab("scanConfig")}
              />
            )}
            {tab === "scanConfig" && (
              <ScanConfigView
                options={scanOptions}
                availableDrives={availableDrives}
                scanning={scanning}
                onChangeOptions={handleChangeOptions}
                onRunScan={() => {
                  setTab(scanOptions.preset === "orphans_focus" ? "orphans" : "apps");
                  runScan().catch(() => {});
                }}
              />
            )}
            {tab === "privacy" && <PrivacyView />}
          </main>
        </div>
      </div>

      <AppDetailsModal
        app={inspectedApp}
        onClose={() => setInspectedApp(null)}
        onUninstall={(app, mode) => {
          setInspectedApp(null);
          setUninstallTarget({ app, mode });
        }}
        onFreedBytes={addFreedBytes}
        onLeftoversCleaned={runScan}
      />

      <UninstallModal
        target={uninstallTarget}
        onClose={() => setUninstallTarget(null)}
        onFreedBytes={addFreedBytes}
        onFinished={runScan}
      />

      <BatchUninstallModal
        apps={batchApps}
        onClose={() => setBatchApps(null)}
        onFreedBytes={addFreedBytes}
        onFinished={runScan}
      />

      {confirmOrphans && confirmOrphans.length > 0 && (() => {
        const totalConfirmBytes = confirmOrphans.reduce((sum, f) => sum + f.sizeBytes, 0);
        const cautionCount = confirmOrphans.filter(
          (f) => f.confidence === "review" || f.recentlyActive,
        ).length;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl text-xs">
              <p className="text-sm font-semibold text-slate-100">
                {confirmOrphans.length === 1
                  ? formatMessage(t.orphans.confirmTrash, {
                      name: confirmOrphans[0].name,
                      size: formatBytesLocalized(confirmOrphans[0].sizeBytes, lang),
                    })
                  : formatMessage(t.orphans.confirmBatchTrash, {
                      count: confirmOrphans.length,
                      size: formatBytesLocalized(totalConfirmBytes, lang),
                    })}
              </p>

              {cautionCount > 0 && (
                <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-700/80 text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {confirmOrphans.length === 1
                      ? t.orphans.appDataCaution
                      : formatMessage(t.orphans.appDataBatchCaution, {
                          count: cautionCount,
                        })}
                  </span>
                </div>
              )}

              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {confirmOrphans.map((folder) => (
                  <div
                    key={folder.id}
                    className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-300 break-all flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{folder.path}</span>
                    <span className="text-amber-300 shrink-0">
                      {formatBytesLocalized(folder.sizeBytes, lang)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmOrphans(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200 cursor-pointer"
                >
                  {t.uninstallModal.cancelBtn}
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmTrashOrphans(confirmOrphans)}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                >
                  {t.orphans.moveToTrash}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-4 text-[11px] font-medium">
        <button
          type="button"
          onClick={() => setTab("apps")}
          className={`py-2.5 flex flex-col items-center gap-1 cursor-pointer ${
            tab === "apps" ? "text-sky-400 font-semibold" : "text-slate-400"
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>{t.tabs.mobileApps}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("orphans")}
          className={`py-2.5 flex flex-col items-center gap-1 cursor-pointer ${
            tab === "orphans" ? "text-sky-400 font-semibold" : "text-slate-400"
          }`}
        >
          <FolderSearch className="w-4 h-4" />
          <span>{t.tabs.mobileOrphans}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("scanConfig")}
          className={`py-2.5 flex flex-col items-center gap-1 cursor-pointer ${
            tab === "scanConfig" ? "text-sky-400 font-semibold" : "text-slate-400"
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>{t.tabs.mobileScanConfig}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("privacy")}
          className={`py-2.5 flex flex-col items-center gap-1 cursor-pointer ${
            tab === "privacy" ? "text-sky-400 font-semibold" : "text-slate-400"
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{t.tabs.mobilePrivacy}</span>
        </button>
      </nav>
    </div>
  );
}
