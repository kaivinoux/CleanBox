import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { formatBytesLocalized, formatMessage } from "../../shared/i18n.js";
import type {
  InstalledApp,
  LeftoverCandidate,
  UninstallOutcome,
} from "../../shared/types.js";
import { useI18n } from "../i18n/I18nContext.js";

interface BatchUninstallModalProps {
  apps: InstalledApp[] | null;
  onClose: () => void;
  onFreedBytes: (bytes: number) => void;
  onFinished: () => Promise<void>;
}

export function BatchUninstallModal({
  apps,
  onClose,
  onFreedBytes,
  onFinished,
}: BatchUninstallModalProps) {
  const { lang, t } = useI18n();
  const [phase, setPhase] = useState<"confirm" | "running" | "result">("confirm");
  const [preferQuiet, setPreferQuiet] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [outcomes, setOutcomes] = useState<UninstallOutcome[]>([]);
  const [leftovers, setLeftovers] = useState<LeftoverCandidate[]>([]);
  const [selectedLeftovers, setSelectedLeftovers] = useState<Set<string>>(new Set());
  const [trashing, setTrashing] = useState(false);

  useEffect(() => {
    setPhase("confirm");
    setCurrentIndex(0);
    setOutcomes([]);
    setLeftovers([]);
    setSelectedLeftovers(new Set());
    setTrashing(false);
  }, [apps]);

  if (!apps || apps.length === 0) return null;

  const cautionOrSystemCount = apps.filter((a) => a.safetyLevel !== "safe").length;

  async function runBatch() {
    if (!apps) return;
    setPhase("running");
    const results: UninstallOutcome[] = [];
    const leftoverMap = new Map<string, LeftoverCandidate>();
    let freedNow = 0;

    for (let i = 0; i < apps.length; i += 1) {
      setCurrentIndex(i);
      const item = apps[i];
      const mode: "quiet" | "interactive" =
        preferQuiet && item.canQuietUninstall ? "quiet" : "interactive";

      try {
        const res = await window.cleanbox.apps.uninstall(item, mode);
        results.push(res);
        setOutcomes([...results]);
        if (res.freedByUninstallerBytes > 0) {
          freedNow += res.freedByUninstallerBytes;
        }
        for (const l of res.leftovers) {
          const key = l.path.toLowerCase();
          if (!leftoverMap.has(key)) {
            leftoverMap.set(key, l);
          }
        }
      } catch (err) {
        results.push({
          ok: false,
          appId: item.id,
          appName: item.name,
          mode,
          exitCode: null,
          message: err instanceof Error ? err.message : String(err),
          leftovers: [],
          freedByUninstallerBytes: 0,
        });
        setOutcomes([...results]);
      }
    }

    if (freedNow > 0) {
      onFreedBytes(freedNow);
    }

    const mergedLeftovers = Array.from(leftoverMap.values());
    setLeftovers(mergedLeftovers);
    setSelectedLeftovers(new Set(mergedLeftovers.map((l) => l.path)));
    setPhase("result");
  }

  async function handleFinish(trashLeftovers: boolean) {
    if (trashLeftovers && selectedLeftovers.size > 0) {
      setTrashing(true);
      try {
        const clean = await window.cleanbox.system.trashPaths(
          Array.from(selectedLeftovers),
        );
        if (clean.freedBytes > 0) {
          onFreedBytes(clean.freedBytes);
        }
      } finally {
        setTrashing(false);
      }
    }
    await onFinished();
    onClose();
  }

  const okCount = outcomes.filter((o) => o.ok).length;
  const failedCount = outcomes.length - okCount;
  const freedTotal = outcomes.reduce((s, o) => s + o.freedByUninstallerBytes, 0);
  const selectedLeftoverBytes = leftovers
    .filter((l) => selectedLeftovers.has(l.path))
    .reduce((s, l) => s + l.sizeBytes, 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-100">
            {formatMessage(t.batch.modalTitle, { count: apps.length })}
          </h2>
          {phase !== "running" && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4 text-xs">
          {phase === "confirm" && (
            <>
              {cautionOrSystemCount > 0 && (
                <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-700 text-amber-200 flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {formatMessage(t.batch.warningSystemIncluded, {
                      count: cautionOrSystemCount,
                    })}
                  </span>
                </div>
              )}

              <div className="max-h-52 overflow-y-auto space-y-1.5">
                {apps.map((app) => (
                  <div
                    key={app.id}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">{app.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {app.publisher || t.table.unknownPublisher}
                      </div>
                    </div>
                    <span className="text-slate-300 tabular-nums shrink-0">
                      {formatBytesLocalized(app.totalSizeBytes, lang)}
                    </span>
                  </div>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferQuiet}
                  onChange={(e) => setPreferQuiet(e.target.checked)}
                  className="accent-sky-500"
                />
                <span>{t.batch.quietToggle}</span>
              </label>
            </>
          )}

          {phase === "running" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 text-sky-300 font-medium">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>
                  {formatMessage(t.batch.runningStep, {
                    current: currentIndex + 1,
                    total: apps.length,
                    name: apps[currentIndex]?.name || "",
                  })}
                </span>
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {outcomes.map((o) => (
                  <div
                    key={o.appId}
                    className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <span className="truncate text-slate-200">{o.appName}</span>
                    {o.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {phase === "result" && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800 text-emerald-200 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  {formatMessage(t.batch.doneSummary, {
                    ok: okCount,
                    failed: failedCount,
                    freed: formatBytesLocalized(freedTotal, lang),
                  })}
                </span>
              </div>

              {leftovers.length > 0 ? (
                <div className="space-y-2">
                  <div className="font-medium text-slate-200">
                    {formatMessage(t.batch.allLeftoversTitle, {
                      size: formatBytesLocalized(selectedLeftoverBytes, lang),
                    })}
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1.5">
                    {leftovers.map((item) => (
                      <label
                        key={item.path}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={selectedLeftovers.has(item.path)}
                            onChange={(e) => {
                              const next = new Set(selectedLeftovers);
                              if (e.target.checked) next.add(item.path);
                              else next.delete(item.path);
                              setSelectedLeftovers(next);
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
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-slate-400">{t.batch.noLeftovers}</p>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-900 flex justify-end gap-2 text-xs">
          {phase === "confirm" && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200 cursor-pointer"
              >
                {t.uninstallModal.cancelBtn}
              </button>
              <button
                type="button"
                onClick={runBatch}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {formatMessage(t.batch.startBtn, { count: apps.length })}
              </button>
            </>
          )}

          {phase === "result" && (
            <>
              {leftovers.length > 0 && selectedLeftovers.size > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleFinish(false)}
                    className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 cursor-pointer"
                  >
                    {t.batch.finishBtn}
                  </button>
                  <button
                    type="button"
                    disabled={trashing}
                    onClick={() => handleFinish(true)}
                    className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {formatMessage(t.batch.trashAllLeftoversBtn, {
                      size: formatBytesLocalized(selectedLeftoverBytes, lang),
                    })}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleFinish(false)}
                  className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold cursor-pointer"
                >
                  {t.batch.finishBtn}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
