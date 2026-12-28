import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Clock, Eye, Loader2, MessageCircle, Phone, Plus, Tag } from "lucide-react";
import { apiClient } from "../api/client";
import { useToast } from "../hooks/use-toast";
import { startCardPayment } from "./PaymentMethodPicker";
import { btn, listingPath, longDate, Modal, useClassifiedOptions, utc } from "./ClassifiedParts";
import { ask } from "./AskDialog";

const STATE = {
  draft: ["Draft", "bg-stone-100 text-stone-700"], awaiting_payment: ["Payment needed", "bg-amber-100 text-amber-900"],
  pending: ["In review", "bg-sky-100 text-sky-900"], live: ["Live", "bg-emerald-100 text-emerald-900"],
  featured: ["Live · Featured", "bg-[#E9C77B] text-[#3A2606]"], expired: ["Expired", "bg-stone-200 text-stone-800"],
  closed: ["Sold / filled", "bg-stone-100 text-stone-700"], rejected: ["Not approved", "bg-rose-100 text-rose-900"], removed: ["Removed", "bg-rose-100 text-rose-900"],
};
const DAY = 86400000;
const soon = (c) => ["live", "featured"].includes(c.state) && c.expires_at && utc(c.expires_at) - Date.now() < 3 * DAY;
const link = "text-sm font-semibold text-[#7A1C1C] underline underline-offset-2 min-h-[32px] disabled:opacity-50";

function ExtrasDialog({ c, me, options, onClose }) {
  const { toast } = useToast();
  const [feature, setFeature] = useState(false);
  const [months, setMonths] = useState(c.state === "expired" ? options.months[0] : 0);
  const [busy, setBusy] = useState(false);
  const p = options.prices;
  const rate = c.format === "rich" ? me.prices.rich_renewal : me.prices.single_renewal;
  const cost = (m) => Math.round((rate || 0) * m / me.period_months * 100) / 100;
  const isFeatured = c.feature_credit > 0 || (c.featured_until && utc(c.featured_until) > new Date());
  const total = (feature ? p.feature : 0) + cost(months);
  const pay = async () => {
    setBusy(true);
    try {
      const r = await apiClient.post(`/members/me/classifieds/${c.id}/extras`, { feature, months });
      await startCardPayment("classified", r.data.order.id);
    } catch (e) {
      toast({ title: "Couldn't start the payment", description: e.response?.data?.detail || "Please try again.", variant: "destructive" });
      setBusy(false);
    }
  };
  return (
    <Modal title={c.extra ? "Add time or feature" : "Feature this listing"} onClose={onClose} testid="extras-dialog">
      <p className="font-medium mb-4">{c.title}</p>
      {!isFeatured && c.state !== "expired" && (
        <label className="flex gap-3 text-[15px] cursor-pointer"><input type="checkbox" checked={feature} onChange={(e) => setFeature(e.target.checked)} className="mt-1 accent-[#7A1C1C]" data-testid="extras-feature" />
          <span><strong className="font-semibold">Featured strip</strong> · ${p.feature} for {p.feature_days} days<span className="block text-[13px] text-stone-600">Starts {options.next_feature_start ? longDate(options.next_feature_start) : "today"}.</span></span></label>
      )}
      {c.extra && rate != null && (
        <div className="mt-4"><p className="text-[15px] font-semibold mb-2">Add months · ${rate} per {me.period_months === 1 ? "month" : `${me.period_months} months`}</p>
          <div className="flex flex-wrap gap-2">{options.months.map((m) => (
            <button key={m} type="button" aria-pressed={months === m} onClick={() => setMonths(months === m ? 0 : m)} className={`rounded-lg border px-3.5 min-h-[42px] text-sm ${months === m ? "bg-[#7A1C1C] border-[#7A1C1C] text-white" : "border-stone-300"}`}>{m} · ${cost(m)}</button>))}</div></div>
      )}
      <button type="button" onClick={pay} disabled={busy || !total} className={`${btn.solid} w-full mt-6`} data-testid="extras-pay">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{total ? `Pay $${total} by card` : "Choose what to add"}</button>
    </Modal>
  );
}

// The member's classifieds: status, results, and everything they can do with each listing
export default function MyListingsSection() {
  const { toast } = useToast();
  const options = useClassifiedOptions();
  const [me, setMe] = useState(null);
  const [busy, setBusy] = useState("");
  const [extras, setExtras] = useState(null);
  const load = useCallback(() => apiClient.get("/members/me/classifieds").then((r) => setMe(r.data)).catch(() => setMe((m) => m || { failed: true, listings: [] })), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (me && window.location.hash === "#listings") document.getElementById("listings")?.scrollIntoView({ block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!me]);
  if (!me || me.failed || (!me.can_post && !me.listings.length)) return null;

  const run = async (c, fn, done) => {
    setBusy(c.id);
    try { await fn(); if (done) toast({ title: done }); await load(); } catch (e) {
      toast({ title: "That didn't work", description: e.response?.data?.detail || "Please try again.", variant: "destructive" });
    } finally { setBusy(""); }
  };
  const base = "/members/me/classifieds";
  const n = me.allowance.total;
  return (
    <div id="listings" className="bg-white border border-stone-200 rounded-2xl p-6 scroll-mt-28" data-testid="my-listings">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="font-display text-2xl text-[#8B1A1A] flex items-center gap-2"><Tag className="w-5 h-5" /> My classifieds</h2>
          <p className="text-sm text-stone-600 mt-1">{n > 0 ? `${Math.min(me.allowance.used, n)} of ${n} free ad${n === 1 ? "" : "s"} used${me.allowance_period === "year" ? " in the last 12 months" : ""}.` : me.prices.single != null ? `Regular ads are $${me.prices.single} per ${me.period_months === 1 ? "month" : `${me.period_months} months`}. Paid members get a free ad.` : ""} Reviewed within 48–72 hours.</p>
        </div>
        {me.can_post && <Link to="/classified/post-ad" className={btn.solid} data-testid="my-listings-post"><Plus className="w-4 h-4" /> Post a listing</Link>}
      </div>
      {me.listings.length === 0 ? (
        <p className="rounded-xl border border-dashed border-stone-300 py-8 px-4 text-center text-sm text-stone-600">{n > 0 ? "Your membership includes a free ad. " : ""}Sell something, find a roommate, offer a ride.</p>
      ) : (
        <ul className="divide-y divide-stone-200 border-t border-stone-200">
          {me.listings.map((c) => {
            const [label, tone] = STATE[c.state] || [c.state, "bg-stone-100"];
            const live = c.state === "live" || c.state === "featured";
            const wait = busy === c.id;
            return (
              <li key={c.id} className="py-4" data-testid={`my-listing-${c.id}`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
                  {live ? <Link to={listingPath(c)} className="font-semibold text-stone-900 hover:text-[#7A1C1C]">{c.title}</Link> : <span className="font-semibold text-stone-900">{c.title || "Untitled draft"}</span>}
                </div>
                <div className="mt-1.5 text-sm text-stone-600 space-y-1">
                  {c.state === "rejected" && <p className="text-rose-800 flex gap-1.5"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /><span><strong>{c.reject_reason}.</strong> {c.reject_note} Edit it and submit again.</span></p>}
                  {c.state === "removed" && <p className="text-rose-800">Taken down by the club: {c.reject_reason}. {c.reject_note}</p>}
                  {c.state === "pending" && <p className="flex gap-1.5"><Clock className="w-4 h-4 mt-0.5 shrink-0" /> A reviewer checks it within 48–72 hours.</p>}
                  {c.state === "awaiting_payment" && <p>Pay for this ad to send it for review.</p>}
                  {c.state === "expired" && <p>{c.extra ? "The paid time is over. Renew it to show it again." : !me.paid_member ? "Hidden because your membership ended. It comes back when you renew." : "Your membership no longer covers this type of listing."}</p>}
                  {c.under_review && <p className="text-amber-800">Hidden while a reviewer checks reports about it.</p>}
                  {soon(c) && <p className="text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2" data-testid="listing-expiring"><strong>Ends {longDate(c.expires_at)}.</strong> {c.extra ? "Add months to keep it up." : "Renew your membership to keep it up."}</p>}
                  {live && !soon(c) && <p className="flex gap-1.5"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" /><span>{c.expires_at ? `Live through ${longDate(c.expires_at)}.` : "Live."}{c.state === "featured" && ` Featured until ${longDate(c.featured_until)}.`}{c.state === "live" && c.featured_from && utc(c.featured_from) > new Date() && ` Featured from ${longDate(c.featured_from)}.`}</span></p>}
                  {(live || c.views > 0) && (
                    <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]" data-testid="listing-results">
                      <span className="inline-flex items-center gap-1"><Eye className="w-3.5 h-3.5" /> {c.views} view{c.views === 1 ? "" : "s"}</span>
                      <span className="inline-flex items-center gap-1"><Phone className="w-3.5 h-3.5" /> {c.contact_clicks} contact click{c.contact_clicks === 1 ? "" : "s"}</span>
                      <span className="inline-flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5" /> {c.shares} share{c.shares === 1 ? "" : "s"}</span>
                    </p>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                  {c.unpaid_order && c.state !== "removed" && <button disabled={wait} onClick={() => run(c, () => startCardPayment("classified", c.unpaid_order.id))} className={`${btn.solid} !min-h-[38px] !px-4`} data-testid={`pay-listing-${c.id}`}>Pay ${c.unpaid_order.amount}{c.state !== "awaiting_payment" ? " for extras" : ""}</button>}
                  {me.can_post && c.state !== "removed" && c.state !== "expired" && <Link to={`/classified/edit/${c.id}`} className={`${link} inline-flex items-center`} data-testid={`edit-listing-${c.id}`}>{c.state === "closed" ? "Post again" : c.state === "rejected" ? "Edit and resubmit" : "Edit"}</Link>}
                  {me.can_post && (live || (c.state === "expired" && c.extra)) && !c.unpaid_order && (c.extra || (!c.featured_until || utc(c.featured_until) < new Date())) && <button onClick={() => setExtras(c)} disabled={!options?.prices} className={link} data-testid={`extras-listing-${c.id}`}>{c.state === "expired" ? "Renew" : c.extra ? "Add time or feature" : `Feature for $${options?.prices?.feature ?? 50}`}</button>}
                  {["live", "featured", "pending", "expired"].includes(c.state) && <button disabled={wait} onClick={() => run(c, () => apiClient.post(`${base}/${c.id}/close`), "Marked as sold / filled")} className={link} data-testid={`close-listing-${c.id}`}>Sold / filled</button>}
                  {["draft", "rejected", "closed", "awaiting_payment"].includes(c.state) && <button disabled={wait} onClick={async () => { if (await ask({ title: c.title ? `Delete "${c.title}"?` : "Delete this draft?", text: "This can't be undone.", confirm: "Delete", danger: true })) run(c, () => apiClient.delete(`${base}/${c.id}`), "Deleted"); }} className={`${link} !text-stone-600`}>Delete</button>}
                  {wait && <Loader2 className="w-4 h-4 animate-spin text-[#7A1C1C]" />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {extras && options?.prices && <ExtrasDialog c={extras} me={me} options={options} onClose={() => setExtras(null)} />}
    </div>
  );
}
