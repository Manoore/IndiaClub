import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { apiClient } from "../api/client";
import { useToast } from "../hooks/use-toast";

const box = "w-full px-2.5 py-2 border border-stone-300 rounded-md text-sm bg-white outline-none focus:border-[#8B1A1A]";
const COLS = [["free_regular", "Free regular ads"], ["regular_price", "Regular price"], ["regular_renewal", "Regular renewal"],
  ["free_enhanced", "Free enhanced ads"], ["enhanced_price", "Enhanced price"], ["enhanced_renewal", "Enhanced renewal"]];

// Classifieds > Pricing: what each account type gets free and pays
export default function ClassifiedPricing() {
  const { toast } = useToast();
  const [p, setP] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { apiClient.get("/admin/classifieds/pricing").then((r) => setP(r.data)).catch(() => setError("Couldn't load the prices. Please refresh the page.")); }, []);
  if (!p) return error ? <p role="alert">{error}</p> : <Loader2 className="w-6 h-6 animate-spin text-[#8B1A1A]" />;
  const setType = (key, k, v) => setP({ ...p, types: p.types.map((t) => (t.key === key ? { ...t, [k]: v } : t)) });
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
    try {
      const r = await apiClient.put("/admin/classifieds/pricing", {
        period_months: Number(p.period_months), allowance_period: p.allowance_period, feature_price: Number(p.feature_price), feature_days: Number(p.feature_days),
        types: Object.fromEntries(p.types.map((t) => [t.key, Object.fromEntries(COLS.map(([k]) => [k, k.startsWith("free_") ? Number(t[k] || 0) : num(t[k])]))])),
      });
      setP(r.data);
      toast({ title: "Prices saved", description: "They apply to purchases from now on." });
    } catch (err) { setError(err.response?.data?.detail || "Please check the numbers and try again."); } finally { setBusy(false); }
  };
  const per = Number(p.period_months) === 1 ? "month" : `${p.period_months} months`;
  return (
    <form onSubmit={save} data-testid="classified-pricing">
      <p className="text-sm text-stone-600 mb-5 max-w-3xl">Members get their free ads and price automatically when they post. Changes affect new purchases only: ads already bought keep their price and time. Leave a price empty to not sell that ad to that account type. An enhanced ad has a photo, description, website and member offer.</p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <label className="text-sm font-medium">Prices below are per<select value={p.period_months} onChange={(e) => setP({ ...p, period_months: e.target.value })} className={`${box} mt-1`} data-testid="pricing-period">{[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m === 1 ? "1 month" : `${m} months`}</option>)}</select></label>
        <label className="text-sm font-medium">Free ads count<select value={p.allowance_period} onChange={(e) => setP({ ...p, allowance_period: e.target.value })} className={`${box} mt-1`} data-testid="pricing-allowance"><option value="current">At the same time (a sold ad frees its place)</option><option value="year">Per 12 months (a sold ad stays counted)</option></select></label>
        <label className="text-sm font-medium">Featured place ($)<input type="number" min="1" step="0.01" required value={p.feature_price} onChange={(e) => setP({ ...p, feature_price: e.target.value })} className={`${box} mt-1`} /></label>
        <label className="text-sm font-medium">Featured for (days)<input type="number" min="1" max="365" required value={p.feature_days} onChange={(e) => setP({ ...p, feature_days: e.target.value })} className={`${box} mt-1`} /></label>
      </div>
      <div className="overflow-x-auto bg-white border border-stone-200 rounded-xl">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-stone-50 text-left text-stone-600"><tr><th className="px-4 py-3 font-medium">Account</th>{COLS.map(([k, l]) => <th key={k} className="px-2 py-3 font-medium">{l}{k.startsWith("free_") ? "" : <span className="block text-xs font-normal">$ per {per}</span>}</th>)}</tr></thead>
          <tbody>{p.types.map((t) => (
            <tr key={t.key} className="border-t border-stone-200"><th scope="row" className="px-4 py-2 text-left font-medium whitespace-nowrap">{t.name}</th>
              {COLS.map(([k, l]) => <td key={k} className="px-2 py-2"><input type="number" min={k.startsWith("free_") ? 0 : 1} max={k.startsWith("free_") ? 20 : 1000} step={k.startsWith("free_") ? 1 : 0.01} placeholder={k.startsWith("free_") ? "0" : k.endsWith("renewal") ? "same" : "not sold"} value={t[k] ?? ""} onChange={(e) => setType(t.key, k, e.target.value)} aria-label={`${t.name}: ${l}`} className={box} data-testid={`price-${t.key}-${k}`} /></td>)}
            </tr>))}</tbody>
        </table>
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-rose-700">{error}</p>}
      <button disabled={busy} className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 bg-[#8B1A1A] text-white rounded-md text-sm font-medium disabled:opacity-60" data-testid="pricing-save">{busy && <Loader2 className="w-4 h-4 animate-spin" />}Save prices</button>
    </form>
  );
}
