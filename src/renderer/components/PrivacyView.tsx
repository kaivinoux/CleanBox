import React from "react";
import { ShieldCheck } from "lucide-react";
import { useI18n } from "../i18n/I18nContext.js";

export function PrivacyView() {
  const { t } = useI18n();

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-800/70 text-emerald-400">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-slate-100">{t.privacy.title}</h2>
          <p className="text-xs text-slate-400 mt-0.5">{t.privacy.subtitle}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {t.privacy.points.map((pt) => (
          <div
            key={pt.title}
            className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5"
          >
            <div className="text-xs font-semibold text-emerald-300">{pt.title}</div>
            <p className="text-xs text-slate-300 leading-relaxed">{pt.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
