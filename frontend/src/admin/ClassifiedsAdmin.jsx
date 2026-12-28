import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Flag, ImagePlus, Loader2, Plus } from "lucide-react";
import { apiClient, absoluteUrl } from "../api/client";
import ClassifiedPricing from "./ClassifiedPricing";
import { useAdminAuth } from "../api/AdminAuthContext";
import { useToast } from "../hooks/use-toast";
import StripeActions from "./StripeActions";
import { CATEGORY_ICONS, ago, listingPath, longDate, meta, Modal, utc } from "../components/ClassifiedParts";
import { ask } from "../components/AskDialog";

// One screen for the board: review queue, live listings, reports, categories and extra allowances
const inp = "w-full px-3 py-2 border border-stone-300 rounded-md text-sm bg-white outline-none focus:border-[#8B1A1A]";
const b = {
  main: "px-3.5 py-2 bg-[#8B1A1A] hover:bg-[#6f1414] text-white rounded-md text-sm font-medium disabled:opacity-50 inline-flex items-center gap-1.5",
  ok: "px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-sm font-medium disabled:opacity-50",
  line: "px-3 py-2 border border-stone-300 hover:border-[#8B1A1A] rounded-md text-sm disabled:opacity-50 inline-flex items-center gap-1.5",
};
const STATES = {
  pending: "Waiting for review", live: "Live", featured: "Featured", expired: "Expired", closed: "Closed", rejected: "Rejected", removed: "Removed", awaiting_payment: "Waiting for payment",
};
const errText = (e) => { const d = e.response?.data?.detail; return typeof d === "string" ? d : "Please check the details and try again."; };
const waited = (v) => { const h = Math.max(0, Math.round((Date.now() - utc(v)) / 3600000)); return h < 48 ? `waiting ${h} hour${h === 1 ? "" : "s"}` : `waiting ${Math.round(h / 24)} days`; };

function ReasonDialog({ c, mode, reasons, onDone, onClose }) {
  const [reason, setReason] = useState(reasons[0] || "");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await apiClient.post(`/admin/classifieds/${c.id}/${mode}`, { reason, note }); onDone(mode === "reject" ? "Rejected" : "Removed"); } catch (err) { setError(errText(err)); setBusy(false); }
  };
  return (
    <Modal title={mode === "reject" ? "Reject listing" : "Remove listing"} onClose={onClose} testid="reason-dialog">
      <form onSubmit={send} className="space-y-3">
        <p className="text-sm">{c.title}</p>
        <label className="block text-sm font-medium">Reason<select value={reason} onChange={(e) => setReason(e.target.value)} className={`${inp} mt-1`} data-testid="reason-select">{reasons.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label className="block text-sm font-medium">Note to the member (optional)<textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className={`${inp} mt-1`} data-testid="reason-note" /></label>
        <p className="text-xs text-stone-500">The member sees this on their dashboard{mode === "reject" ? " and can fix the listing and submit it again" : ""}.</p>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <button disabled={busy} className={b.main} data-testid="reason-send">{mode === "reject" ? "Reject" : "Remove"}</button>
      </form>
    </Modal>
  );
}

function FeatureDialog({ c, data, onDone, onClose }) {
  const iso = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const first = Math.max(Date.now(), utc(data.next_feature_start).getTime());
  const [start, setStart] = useState(iso(first));
  const [end, setEnd] = useState(iso(first + 29 * 86400000));
  const [error, setError] = useState("");
  const booked = data.listings.filter((x) => x.id !== c.id && x.status === "live" && x.featured_until && utc(x.featured_until) > new Date());
  const send = async (e) => {
    e.preventDefault(); setError("");
    // Starting today means starting now, not at midnight
    try { await apiClient.post(`/admin/classifieds/${c.id}/feature`, { on: true, start: start === iso(Date.now()) ? undefined : start, end }); onDone("Featured"); } catch (err) { setError(errText(err)); }
  };
  return (
    <Modal title="Feature listing" onClose={onClose} testid="feature-dialog">
      <form onSubmit={send} className="space-y-3">
        <p className="text-sm">{c.title}</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium">From<input type="date" required value={start} onChange={(e) => setStart(e.target.value)} className={`${inp} mt-1`} /></label>
          <label className="text-sm font-medium">Until<input type="date" required value={end} onChange={(e) => setEnd(e.target.value)} className={`${inp} mt-1`} /></label>
        </div>
        <div className="text-xs text-stone-600"><p className="font-medium">{booked.length} of {data.slots} places booked</p>
          <ul className="mt-1 space-y-0.5">{booked.map((x) => <li key={x.id}>{x.title}: {longDate(x.featured_from)} to {longDate(x.featured_until)}{x.orders.some((o) => o.lines?.some((l) => /featured/i.test(l[0]))) ? " (paid)" : ""}</li>)}</ul></div>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <button className={b.main} data-testid="feature-send">Save</button>
      </form>
    </Modal>
  );
}

function EditDialog({ c, data, onDone, onClose }) {
  const club = !c || c.poster === "club";
  const [f, setF] = useState(() => ({ format: "rich", title: "", category: "", location: "", price: "", contact: "", description: "", image_url: "", website: "", member_offer: "", cta_label: "",
    ...Object.fromEntries(Object.entries(c || {}).filter(([k, v]) => v && ["format", "title", "category", "location", "price", "contact", "description", "image_url", "website", "member_offer", "cta_label"].includes(k))) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const file = useRef();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const upload = async (e) => {
    const x = e.target.files?.[0]; e.target.value = "";
    if (!x) return;
    setBusy(true); setError("");
    try { const fd = new FormData(); fd.append("file", x); const r = await apiClient.post("/admin/classifieds/upload", fd, { headers: { "Content-Type": "multipart/form-data" } }); setF((y) => ({ ...y, image_url: r.data.url })); } catch (err) { setError(errText(err)); }
    setBusy(false);
  };
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await (c ? apiClient.put(`/admin/classifieds/${c.id}`, f) : apiClient.post("/admin/classifieds", f)); onDone(c ? "Saved" : "Posted as India Club"); } catch (err) { setError(errText(err)); setBusy(false); }
  };
  const rich = f.format === "rich";
  const field = (label, k, props = {}) => <label className="block text-sm font-medium">{label}<input value={f[k]} onChange={set(k)} className={`${inp} mt-1`} data-testid={`admin-cls-${k}`} {...props} /></label>;
  return (
    <Modal title={c ? "Edit listing" : "Post a club notice"} onClose={onClose} testid="admin-listing-form">
      <form onSubmit={send} className="space-y-3">
        {field("Title", "title", { required: true, maxLength: 80 })}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">Category<select required value={f.category} onChange={set("category")} className={`${inp} mt-1`} data-testid="admin-cls-category"><option value="">Choose…</option>{data.categories.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</select></label>
          <label className="block text-sm font-medium">Area<select required value={f.location} onChange={set("location")} className={`${inp} mt-1`} data-testid="admin-cls-location"><option value="">Choose…</option>{data.areas.map((x) => <option key={x}>{x}</option>)}</select></label>
          {field("Price (optional)", "price", { maxLength: 40 })}
          {field(club ? "Contact (optional)" : "Contact", "contact", { maxLength: 150 })}
        </div>
        {rich && <>
          <label className="block text-sm font-medium">Description<textarea value={f.description} onChange={set("description")} maxLength={1000} rows={4} className={`${inp} mt-1`} data-testid="admin-cls-description" /></label>
          <div className="grid grid-cols-2 gap-3">{field(club ? "Link" : "Website", "website", { placeholder: "https://", maxLength: 300 })}{club ? field("Button text", "cta_label", { placeholder: "Sign up to help", maxLength: 40 }) : field("Member offer", "member_offer", { maxLength: 80 })}</div>
          <div className="flex items-center gap-3">{f.image_url && <img src={absoluteUrl(f.image_url)} alt="" className="w-20 aspect-[4/3] object-cover rounded" />}
            <button type="button" onClick={() => file.current?.click()} disabled={busy} className={b.line}><ImagePlus className="w-4 h-4" /> {f.image_url ? "Replace photo" : "Add a photo"}</button>
            {f.image_url && <button type="button" onClick={() => setF({ ...f, image_url: "" })} className="text-xs underline">Remove</button>}
            <input ref={file} type="file" accept="image/jpeg,image/png" className="hidden" onChange={upload} /></div>
        </>}
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <button disabled={busy} className={b.main} data-testid="admin-cls-save">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{c ? "Save" : "Post now"}</button>
      </form>
    </Modal>
  );
}

function Item({ c, data, act, open, can }) {
  const cat = data.categories.find((x) => x.key === c.category);
  const editor = can("content");
  const o = c.owner;
  return (
    <li className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5" data-testid={`admin-listing-${c.id}`}>
      <div className="flex flex-col sm:flex-row gap-4">
        {c.image_url && <a href={absoluteUrl(c.image_url)} target="_blank" rel="noopener noreferrer" className="shrink-0"><img src={absoluteUrl(c.thumb_url || c.image_url)} alt="Listing" className="w-full sm:w-40 aspect-[4/3] object-cover rounded-lg" /></a>}
        <div className="flex-1 min-w-0 text-sm">
          <p className="text-xs font-medium text-stone-500">{STATES[c.state] || c.state}{c.state === "pending" && ` · ${waited(c.submitted_at || c.created_at)}`}{c.sample && " · sample from the old page"}{c.extra && " · extra listing"}{c.hidden_by_reports && " · hidden by reports"}</p>
          <h3 className="text-base font-semibold text-stone-900 mt-0.5 break-words">{c.title}</h3>
          <p className="text-stone-600">{meta([cat?.name || c.category, c.location, c.price, c.contact])}</p>
          {c.description && <p className="mt-2 whitespace-pre-line text-stone-700 break-words">{c.description}</p>}
          {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className="text-[#8B1A1A] underline break-all">{c.website}</a>}
          {c.member_offer && <p className="text-emerald-800">Member offer: {c.member_offer}</p>}
          <p className="mt-2 text-xs text-stone-500">{c.poster === "club" ? "Posted by India Club" : o ? `${o.name} · ${o.email} · ${(o.tier || "").replace(/^\w/, (x) => x.toUpperCase())} membership ${o.membership_status}${o.membership_payment && o.membership_payment !== "paid" ? " (not paid yet)" : ""}` : "No member account"}</p>
          {c.reject_reason && <p className="mt-1 text-xs text-rose-700">{c.reject_reason}. {c.reject_note}</p>}
          {["live", "featured", "expired", "closed"].includes(c.state) && <p className="mt-1 text-xs text-stone-500">{c.views || 0} views · {c.contact_clicks || 0} contact clicks · {c.shares || 0} WhatsApp shares{c.featured_until && utc(c.featured_until) > new Date() ? ` · featured ${longDate(c.featured_from)} to ${longDate(c.featured_until)}` : ""}</p>}
          {(c.reports || []).length > 0 && (
            <ul className="mt-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-900 space-y-0.5">{c.reports.map((r, i) => <li key={i} className="flex gap-1.5"><Flag className="w-3.5 h-3.5 shrink-0" /><span>{r.reason}{r.note ? `: ${r.note}` : ""} · {ago(r.at)}</span></li>)}</ul>
          )}
          {can("finance", "members", "tickets", "sponsors") && c.orders.map((x) => (
            <div key={x.id} className="mt-2 text-xs text-stone-600"><p>Paid ${x.amount} by card: {(x.lines || []).map((l) => l[0]).join("; ")}{x.payment_status === "refunded" ? " (refunded)" : ""}</p>
              <StripeActions kind="classified" refId={x.id} stripe={x.stripe} status={x.payment_status} amount={x.amount} onChanged={act.reload} compact /></div>
          ))}
        </div>
        <div className="flex sm:flex-col flex-wrap gap-2 sm:w-36 shrink-0 [&>*]:justify-center">
          {c.state === "pending" && <><button onClick={() => act.post(c, "approve", "Approved. It's live now.")} className={b.ok} data-testid={`approve-${c.id}`}>Approve</button><button onClick={() => open("reject", c)} className={b.line} data-testid={`reject-${c.id}`}>Reject</button></>}
          <button onClick={() => open("edit", c)} className={b.line} data-testid={`edit-${c.id}`}>Edit</button>
          {["live", "featured"].includes(c.state) && (c.featured_until && utc(c.featured_until) > new Date()
            ? <button onClick={() => act.post(c, "feature", "No longer featured", { on: false })} className={b.line}>Stop featuring</button>
            : c.poster !== "club" && <button onClick={() => open("feature", c)} className={b.line} data-testid={`feature-${c.id}`}>Feature</button>)}
          {(c.reports || []).length > 0 && c.state !== "removed" && <button onClick={() => act.post(c, "clear-reports", "Reports cleared")} className={b.line}>Keep listing</button>}
          {["live", "featured", "expired"].includes(c.state) && <button onClick={() => open("remove", c)} className={b.line} data-testid={`remove-${c.id}`}>Remove</button>}
          {["closed", "rejected", "removed"].includes(c.state) && <button onClick={() => act.post(c, "approve", "Back on the board")} className={b.line}>Put back live</button>}
          {["live", "featured"].includes(c.state) && !c.hidden_by_reports && <a href={listingPath(c)} target="_blank" rel="noopener noreferrer" className={b.line}><ExternalLink className="w-3.5 h-3.5" /> View</a>}
          {editor && ["closed", "rejected", "removed"].includes(c.state) && !c.orders.length && <button onClick={async () => { if (await ask({ title: `Delete "${c.title}" for good?`, text: "This can't be undone.", confirm: "Delete", danger: true })) act.remove(c); }} className={`${b.line} text-rose-700`}>Delete</button>}
        </div>
      </div>
    </li>
  );
}

function Categories({ data, act }) {
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState("");
  const cats = data.categories;
  const move = async (i, d) => {
    const ids = cats.map((c) => c.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    await act.call(() => apiClient.put("/admin/classifieds/categories/order", { ids }));
  };
  const save = async (e) => {
    e.preventDefault(); setError("");
    const body = { name: edit.name, short: edit.short, icon: edit.icon, hidden: !!edit.hidden };
    try { await (edit.id ? apiClient.put(`/admin/classifieds/categories/${edit.id}`, body) : apiClient.post("/admin/classifieds/categories", body)); setEdit(null); act.reload(); } catch (err) { setError(errText(err)); }
  };
  return (
    <div>
      <button onClick={() => setEdit({ name: "", short: "", icon: "Tag", hidden: false })} className={`${b.main} mb-4`} data-testid="category-add"><Plus className="w-4 h-4" /> Add category</button>
      <ul className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">
        {cats.map((c, i) => {
          const Icon = CATEGORY_ICONS[c.icon] || CATEGORY_ICONS.Tag;
          return (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <Icon className="w-5 h-5 text-[#8B1A1A] shrink-0" /><span className="flex-1 min-w-0"><span className={`font-medium ${c.hidden ? "text-stone-400" : ""}`}>{c.name}</span><span className="text-stone-500"> · {c.short}{c.hidden ? " · hidden" : ""}</span></span>
              <button onClick={() => move(i, -1)} disabled={!i} aria-label={`Move ${c.name} up`} className="p-1.5 disabled:opacity-25"><ArrowUp className="w-4 h-4" /></button>
              <button onClick={() => move(i, 1)} disabled={i === cats.length - 1} aria-label={`Move ${c.name} down`} className="p-1.5 disabled:opacity-25"><ArrowDown className="w-4 h-4" /></button>
              <button onClick={() => setEdit({ ...c })} className={b.line}>Edit</button>
            </li>
          );
        })}
      </ul>
      {edit && (
        <Modal title={edit.id ? "Edit category" : "Add category"} onClose={() => setEdit(null)} testid="category-form">
          <form onSubmit={save} className="space-y-3">
            <label className="block text-sm font-medium">Name<input required minLength={2} maxLength={60} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={`${inp} mt-1`} data-testid="category-name" /></label>
            <label className="block text-sm font-medium">Short name for the filter buttons<input maxLength={20} value={edit.short} onChange={(e) => setEdit({ ...edit, short: e.target.value })} className={`${inp} mt-1`} /></label>
            <fieldset><legend className="text-sm font-medium mb-1">Icon</legend><div className="flex flex-wrap gap-1.5">{Object.entries(CATEGORY_ICONS).map(([k, I]) => <button key={k} type="button" aria-label={k} aria-pressed={edit.icon === k} onClick={() => setEdit({ ...edit, icon: k })} className={`w-10 h-10 rounded-md border flex items-center justify-center ${edit.icon === k ? "bg-[#8B1A1A] text-white border-[#8B1A1A]" : "border-stone-300"}`}><I className="w-5 h-5" /></button>)}</div></fieldset>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.hidden} onChange={(e) => setEdit({ ...edit, hidden: e.target.checked })} className="accent-[#8B1A1A]" /> Hide from the site (listings already in it stay)</label>
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <button className={b.main} data-testid="category-save">Save</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Allowances() {
  const { toast } = useToast();
  const [rows, setRows] = useState([]);
  const [email, setEmail] = useState("");
  const [extra, setExtra] = useState(1);
  useEffect(() => { apiClient.get("/admin/classifieds/allowances").then((r) => setRows(r.data)).catch(() => {}); }, []);
  const save = async (mail, n) => {
    try { const r = await apiClient.post("/admin/classifieds/allowances", { email: mail, extra: n }); setRows(r.data); setEmail(""); toast({ title: n ? "Extra listings granted" : "Extra listings taken back" }); } catch (e) { toast({ title: "Couldn't save", description: errText(e), variant: "destructive" }); }
  };
  return (
    <div className="max-w-xl">
      <p className="text-sm text-stone-600 mb-4">Give a member extra listings at no charge, on top of the one that comes with their membership.</p>
      <form onSubmit={(e) => { e.preventDefault(); save(email, Number(extra)); }} className="flex flex-wrap items-end gap-3 mb-5">
        <label className="flex-1 min-w-[220px] text-sm font-medium">Member's email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={`${inp} mt-1`} data-testid="allowance-email" /></label>
        <label className="w-28 text-sm font-medium">Extra listings<input type="number" min="1" max="20" required value={extra} onChange={(e) => setExtra(e.target.value)} className={`${inp} mt-1`} /></label>
        <button className={b.main} data-testid="allowance-save">Grant</button>
      </form>
      {rows.length > 0 && <ul className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-200">{rows.map((r) => <li key={r.email} className="flex items-center gap-3 px-4 py-3 text-sm"><span className="flex-1">{r.name} · {r.email}</span><span>{r.extra} extra</span><button onClick={() => save(r.email, 0)} className={b.line}>Take back</button></li>)}</ul>}
    </div>
  );
}

export default function ClassifiedsAdmin() {
  const { can } = useAdminAuth();
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState("review");
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState(null);
  const load = useCallback(() => apiClient.get("/admin/classifieds").then((r) => setData(r.data)).catch(() => setFailed(true)), []);
  useEffect(() => { load(); }, [load]);
  const close = useCallback(() => setDialog(null), []);

  const call = async (fn, done) => {
    try { await fn(); if (done) toast({ title: done }); } catch (e) { toast({ title: "That didn't work", description: errText(e), variant: "destructive" }); }
    await load();
  };
  const act = {
    reload: load, call,
    post: (c, what, done, body) => call(() => apiClient.post(`/admin/classifieds/${c.id}/${what}`, body || {}), done),
    remove: (c) => call(() => apiClient.delete(`/admin/classifieds/${c.id}`), "Deleted"),
  };
  const groups = useMemo(() => {
    const all = data?.listings || [];
    const newest = [...all].sort((a, x) => (utc(x.updated_at || x.created_at) || 0) - (utc(a.updated_at || a.created_at) || 0));
    return {
      review: all.filter((c) => c.state === "pending"),
      live: newest.filter((c) => ["live", "featured"].includes(c.state)),
      reported: newest.filter((c) => (c.reports || []).length && c.state !== "removed"),
      other: newest.filter((c) => !["pending", "live", "featured"].includes(c.state)),
    };
  }, [data]);
  if (failed) return <p role="alert">Couldn't load the classifieds. Please refresh the page.</p>;
  if (!data) return <Loader2 className="w-6 h-6 animate-spin text-[#8B1A1A]" />;

  const editor = can("content");
  const tabs = [["review", `Review queue (${groups.review.length})`], ["live", `Live (${groups.live.length})`], ["reported", `Reported (${groups.reported.length})`], ["other", `Closed and other (${groups.other.length})`],
    ...(editor ? [["categories", "Categories"], ["pricing", "Pricing"], ["allowances", "Extra listings"]] : [])];
  const words = q.toLowerCase().trim();
  const rows = (groups[tab] || []).filter((c) => !words || `${c.title} ${c.description || ""} ${c.contact || ""} ${c.owner?.name || ""} ${c.owner?.email || ""}`.toLowerCase().includes(words));
  const empty = { review: "Nothing is waiting for review.", live: "No live listings yet.", reported: "No reported listings.", other: "Nothing here." };
  const done = (msg) => { toast({ title: msg }); close(); load(); };
  return (
    <div data-testid="classifieds-admin">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div><h1 className="font-display text-3xl sm:text-4xl text-stone-900">Classifieds</h1><p className="text-stone-500 mt-1">Members are told their listing is reviewed within 48–72 hours.</p></div>
        {editor && <button onClick={() => setDialog({ kind: "edit", c: null })} className={b.main} data-testid="post-notice"><Plus className="w-4 h-4" /> Post a club notice</button>}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-2 mb-4" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`shrink-0 px-3.5 py-2 rounded-md text-sm font-medium ${tab === k ? "bg-[#8B1A1A] text-white" : "bg-white border border-stone-200 text-stone-700"}`} data-testid={`cls-tab-${k}`}>{l}</button>)}
      </div>
      {tab === "categories" ? <Categories data={data} act={act} /> : tab === "pricing" ? <ClassifiedPricing /> : tab === "allowances" ? <Allowances /> : (
        <>
          {(groups[tab].length > 5 || q) && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, member or contact" aria-label="Search" className={`${inp} max-w-sm mb-4`} />}
          {rows.length ? <ul className="space-y-3">{rows.map((c) => <Item key={c.id} c={c} data={data} act={act} can={can} open={(kind, x) => setDialog({ kind, c: x })} />)}</ul>
            : <p className="bg-white border border-dashed border-stone-300 rounded-xl py-12 text-center text-stone-500 text-sm">{q ? "No listings match." : empty[tab]}</p>}
        </>
      )}
      {(dialog?.kind === "reject" || dialog?.kind === "remove") && <ReasonDialog c={dialog.c} mode={dialog.kind} reasons={data.reject_reasons} onDone={done} onClose={close} />}
      {dialog?.kind === "feature" && <FeatureDialog c={dialog.c} data={data} onDone={done} onClose={close} />}
      {dialog?.kind === "edit" && <EditDialog c={dialog.c} data={data} onDone={done} onClose={close} />}
    </div>
  );
}
