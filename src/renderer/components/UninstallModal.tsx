import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { formatBytesLocalized, formatMessage } from "../../shared/i18n.js";
import type { InstalledApp, UninstallOutcome } from "../../shared/types.js";
import { useI18n } from "../i18n/I18nContext.js";

interface UninstallModalProps {
  target: { app: InstalledApp; mode: "quiet" | "interactive" } | null;
  onClose: () => void;
  onFreedBytes: (bytes: number) => void;
  onFinished: () => Promise<void>;
}

export function UninstallModal({
  target,
  onClose,
  onFreedBytes,
  onFinished,
}: UninstallModalProps) {
  const { lang, t } = useI18n();
  const [phase, setPhase] = useState<"confirm" | "running" | "result">("confirm");
  const [outcome, setOutcome] = useState<UninstallOutcome | null>(null);
  const [selectedLeftovers, setSelectedLeftovers] = useState<Set<string>>(new Set());
  const [trashing, setTrashing] = useState(false);

  useEffect(() => {
    setPhase("confirm");
    setOutcome(null);
    setSelectedLeftovers(new Set());
    setTrashing(false);
  }, [target?.app.id, target?.mode]);

  if (!target) return null;
  const { app, mode } = target;

  async function startUninstall(chosenMode: "quiet" | "interactive") {
    setPhase("running");
    try {
      const res = await window.cleanbox.apps.uninstall(app, chosenMode);
      setOutcome(res);
      if (res.freedByUninstallerBytes > 0) {
        onFreedBytes(res.freedByUninstallerBytes);
      }
      setSelectedLeftovers(new Set(res.leftovers.map((l) => l.path)));
      setPhase("result");
    } catch (err) {
      setOutcome({
        ok: false,
        appId: app.id,
        appName: app.name,
        mode: chosenMode,
        exitCode: null,
        message: err instanceof Error ? err.message : String(err),
        leftovers: [],
        freedByUninstallerBytes: 0,
      });
      setPhase("result");
    }
  }

  async function handleTrashAndFinish() {
    if (selectedLeftovers.size > 0) {
      setTrashing(true);
      try {
        const res = await window.cleanbox.system.trashPaths(
          Array.from(selectedLeftovers),
        );
        if (res.freedBytes > 0) {
          onFreedBytes(res.freedBytes);
        }
      } finally {
        setTrashing(false);
      }
    }
    await onFinished();
    onClose();
  }

  async function handleFinishWithoutTrash() {
    await onFinished();
    onClose();
  }

  const totalSelectedLeftoverBytes = (outcome?.leftovers ?? [])
    .filter((l) => selectedLeftovers.has(l.path))
    .reduce((sum, l) => sum + l.sizeBytes, 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-100 truncate">
            {formatMessage(t.uninstallModal.title, { name: app.name })}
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
              {app.safetyLevel === "system" && (
                <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-700 text-rose-200 flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{t.uninstallModal.warningSystem}</span>
                </div>
              )}
              {app.safetyLevel === "caution" && (
                <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-700 text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>{t.uninstallModal.warningCaution}</span>
                </div>
              )}
              <p className="text-slate-300 leading-relaxed">
                {t.uninstallModal.body}
              </p>
              {app.totalSizeBytes !== null && (
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex justify-between">
                  <span className="text-slate-400">{t.details.totalSize}</span>
                  <span className="font-semibold text-sky-400 tabular-nums">
                    {formatBytesLocalized(app.totalSizeBytes, lang)}
                  </span>
                </div>
              )}
            </>
          )}

          {phase === "running" && (
            <div className="py-6 flex flex-col items-center text-center gap-3">
              <Loader2 className="w-8 h-8 text-sky-400 animate-spin" />
              <p className="text-slate-200">{t.uninstallModal.running}</p>
            </div>
          )}

          {phase === "result" && outcome && (
            <div className="space-y-3">
              <div
                className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                  outcome.ok
                    ? "bg-emerald-950/40 border-emerald-800 text-emerald-200"
                    : "bg-amber-950/40 border-amber-800 text-amber-200"
                }`}
              >
                {outcome.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-medium">
                    {outcome.ok
                      ? t.uninstallModal.doneOk
                      : formatMessage(t.uninstallModal.doneWarn, {
                          code: outcome.exitCode ?? "?",
                        })}
                  </div>
                  {!outcome.ok && outcome.message && (
                    <div className="text-[11px] opacity-85 mt-1">{outcome.message}</div>
                  )}
                </div>
              </div>

              {outcome.leftovers.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-slate-300 font-medium">
                    {formatMessage(t.uninstallModal.leftoversFound, {
                      count: outcome.leftovers.length,
                      size: formatBytesLocalized(totalSelectedLeftoverBytes, lang),
                    })}
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {outcome.leftovers.map((item) => (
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
                <p className="text-slate-400">{t.uninstallModal.noLeftovers}</p>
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
              {app.canQuietUninstall && mode !== "quiet" && (
                <button
                  type="button"
                  onClick={() => startUninstall("quiet")}
                  className="px-3.5 py-2 rounded-lg border border-rose-700/70 bg-rose-950/60 hover:bg-rose-900/60 text-rose-200 font-medium cursor-pointer"
                >
                  {t.uninstallModal.confirmQuietBtn}
                </button>
              )}
              <button
                type="button"
                onClick={() => startUninstall(mode)}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {mode === "quiet"
                  ? t.uninstallModal.confirmQuietBtn
                  : t.uninstallModal.confirmBtn}
              </button>
            </>
          )}

          {phase === "result" && outcome && (
            <>
              {outcome.leftovers.length > 0 && selectedLeftovers.size > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={handleFinishWithoutTrash}
                    className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-300 cursor-pointer"
                  >
                    {t.uninstallModal.keepLeftoversBtn}
                  </button>
                  <button
                    type="button"
                    disabled={trashing}
                    onClick={handleTrashAndFinish}
                    className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {formatMessage(t.uninstallModal.trashLeftoversBtn, {
                      size: formatBytesLocalized(totalSelectedLeftoverBytes, lang),
                    })}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleFinishWithoutTrash}
                  className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold cursor-pointer"
                >
                  {t.app.close}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
