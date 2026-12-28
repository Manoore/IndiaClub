import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import CrudPage from "./CrudPage";
import { apiClient } from "../api/client";
import { useToast } from "../hooks/use-toast";
import { errorText } from "./PageEditor";

const box = "w-full mt-1 px-3 py-2 border border-stone-300 rounded-md text-sm font-normal bg-white outline-none focus:border-[#8B1A1A]";
const NAMES = { advertise: "Advertise", youth: "Youth nomination", volunteer: "Volunteer nomination" };

export function MagazineActionsAdmin() {
  const { toast } = useToast();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { apiClient.get("/admin/magazine-actions").then((r) => setD(r.data)).catch((e) => setError(errorText(e, "Couldn't load the buttons."))); }, []);
  if (!d) return error ? <p role="alert">{error}</p> : <Loader2 className="w-6 h-6 animate-spin text-[#8B1A1A]" />;
  const set = (key, k, v) => setD({ ...d, actions: d.actions.map((a) => (a.key === key ? { ...a, [k]: v } : a)) });
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await apiClient.put("/admin/magazine-actions", { editorial_email: d.editorial_email.trim() || null, actions: d.actions });
      setD(r.data);
      toast({ title: "Saved" });
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="max-w-3xl" data-testid="magazine-actions-admin">
      <h1 className="font-display text-2xl sm:text-3xl text-stone-900">Magazine Buttons</h1>
      <p className="text-stone-600 mt-1 mb-6 text-sm">The three buttons at the top of the Vibrant Dayton page. What people send is kept in <Link to="/admin/magazine-submissions" className="text-[#8B1A1A] underline">Magazine Submissions</Link>. Once email is set up, it is also emailed to the editorial team.</p>
      <label className="block bg-white border border-stone-200 rounded-xl p-5 text-sm font-medium">Editorial team's email<input type="email" value={d.editorial_email} placeholder={d.club_email} onChange={(e) => setD({ ...d, editorial_email: e.target.value })} className={box} data-testid="editorial-email" /><span className="text-xs font-normal text-stone-500">Empty: {d.club_email}</span></label>
      {d.actions.map((a) => (
        <fieldset key={a.key} className="mt-4 bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <legend className="sr-only">{NAMES[a.key]}</legend>
          <div className="flex items-center justify-between gap-3"><h2 className="font-display text-xl">{NAMES[a.key]}</h2><label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={a.visible} onChange={(e) => set(a.key, "visible", e.target.checked)} className="w-4 h-4 accent-[#8B1A1A]" /> Show</label></div>
          <label className="block text-sm font-medium">Button text<input required maxLength={60} value={a.label} onChange={(e) => set(a.key, "label", e.target.value)} className={box} data-testid={`label-${a.key}`} /></label>
          <label className="block text-sm font-medium">Description<input maxLength={200} value={a.text} onChange={(e) => set(a.key, "text", e.target.value)} className={box} /></label>
          <label className="block text-sm font-medium">Link (optional)<input value={a.link} onChange={(e) => set(a.key, "link", e.target.value)} placeholder="Leave empty to use the built-in form" className={box} /></label>
        </fieldset>
      ))}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="mt-5 px-7 py-2.5 bg-[#8B1A1A] hover:bg-[#6f1414] disabled:opacity-60 text-white rounded-md text-sm font-medium">{busy ? "Saving…" : "Save"}</button>
    </form>
  );
}

export const MagazineSubmissionsAdmin = () => (
  <CrudPage title="Magazine Submissions" description="Advertising inquiries and nominations from the Vibrant Dayton page." endpoint="magazine-submissions" isInbox readOnly
    columns={[
      { key: "kind", label: "For", render: (r) => NAMES[r.kind] || r.kind },
      { key: "about", label: "About", render: (r) => (
        <details className="max-w-md"><summary className="cursor-pointer font-medium text-stone-900">{r.about}</summary>
          <dl className="mt-2 space-y-1.5">{(r.answers || []).map((a) => <div key={a.label}><dt className="text-xs text-stone-500">{a.label}</dt><dd className="whitespace-pre-line break-words">{a.value}</dd></div>)}</dl></details>) },
      { key: "name", label: "From", render: (r) => <><div>{r.name}</div><a href={`mailto:${r.email}`} className="text-xs text-[#8B1A1A] underline">{r.email}</a>{r.phone && <div className="text-xs text-stone-500">{r.phone}</div>}</> },
      { key: "emailed", label: "Emailed", render: (r) => (r.emailed ? "Yes" : <span className="text-rose-700">Not delivered</span>) },
      { key: "created_at", label: "Date", render: (r) => (r.created_at ? new Date(r.created_at).toLocaleDateString() : "") },
    ]} fields={[]} />
);
