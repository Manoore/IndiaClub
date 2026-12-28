import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, Loader2 } from "lucide-react";
import PageHeader from "../components/PageHeader";
import Honeypot, { HONEYPOT_FIELD } from "../components/Honeypot";
import { MAG_NAME } from "../components/MagazineParts";
import { apiClient } from "../api/client";
import { useMemberAuth } from "../api/MemberAuthContext";

const box = "mt-1.5 w-full rounded-md border border-stone-300 bg-white px-4 py-3 text-[15px] font-normal outline-none focus:border-[#8B1A1A]";
const FORMS = {
  advertise: { about: "Your ad", send: "Send inquiry", done: "Your inquiry is with our editorial team. They'll reply with sizes, prices and dates.", fields: [
    { k: "business", label: "Business name", required: true, max: 150 }, { k: "website", label: "Website", max: 300 },
    { k: "ad_size", label: "Ad size", options: ["Full page", "Half page", "Quarter page", "Not sure yet"] },
    { k: "edition", label: "Which edition?", placeholder: "For example, the next one", max: 100 },
    { k: "details", label: "What would you like to advertise?", required: true, long: true, max: 3000 }] },
  youth: { about: "About the young person", send: "Send nomination", done: "Your nomination is with our editorial team. They'll contact you if they need more.", fields: [
    { k: "nominee", label: "Their name", required: true, max: 120 }, { k: "grade", label: "Grade or age", max: 60 }, { k: "school", label: "School", max: 150 },
    { k: "relationship", label: "How do you know them?", max: 150 }, { k: "achievement", label: "What did they achieve?", required: true, long: true, max: 4000 },
    { k: "parent_aware", label: "Their parent or guardian knows about this nomination and agrees to it", required: true, check: true }] },
  volunteer: { about: "About the volunteer", send: "Send nomination", done: "Your nomination is with our editorial team. They'll contact you if they need more.", fields: [
    { k: "nominee", label: "Their name", required: true, max: 120 }, { k: "nominee_contact", label: "Their email or phone", max: 150 },
    { k: "relationship", label: "How do you know them?", max: 150 }, { k: "service", label: "What do they do for the community?", required: true, long: true, max: 4000 }] },
};

export default function MagazineFormPage() {
  const { kind } = useParams();
  const form = FORMS[kind];
  const { member } = useMemberAuth();
  const [action, setAction] = useState(undefined);
  const [me, setMe] = useState({ name: "", email: "", phone: "" });
  const [answers, setAnswers] = useState({});
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    setAction(undefined); setSent(false); setAnswers({}); setError("");
    apiClient.get("/magazine/actions").then((r) => setAction(r.data.find((a) => a.key === kind) || null)).catch(() => setAction(null));
  }, [kind]);
  useEffect(() => {
    if (member) setMe((m) => ({ name: m.name || `${member.first_name || ""} ${member.last_name || ""}`.trim(), email: m.email || member.email || "", phone: m.phone || member.phone || "" }));
  }, [member]);
  useEffect(() => { if (action) document.title = `${action.label} | ${MAG_NAME}`; }, [action]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await apiClient.post("/magazine/submissions", { kind, ...me, answers, [HONEYPOT_FIELD]: hp });
      setSent(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      const d = err.response?.data?.detail;
      setError(typeof d === "string" ? d : "We couldn't send this. Please check your answers and try again.");
    } finally { setBusy(false); }
  };

  if (action === undefined) return <div className="py-32 bg-cream flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-[#8B1A1A]" aria-label="Loading" /></div>;
  const back = <Link to="/magazine" className="inline-block px-6 py-3 bg-[#8B1A1A] hover:bg-[#6f1414] text-amber-50 rounded-md font-medium">Back to {MAG_NAME}</Link>;
  if (!form || !action) return <section className="py-32 bg-cream text-center px-6"><h1 className="font-display text-3xl text-[#8B1A1A] mb-6">This form isn't available</h1>{back}</section>;
  const set = (k, v) => setAnswers((a) => ({ ...a, [k]: v }));
  const mine = (k, label, type, required) => <label className="block text-sm font-medium text-stone-800">{label}{!required && <span className="font-normal text-stone-500"> (optional)</span>}<input type={type} required={required} maxLength={k === "phone" ? 30 : 120} autoComplete={{ name: "name", email: "email", phone: "tel" }[k]} value={me[k]} onChange={(e) => setMe({ ...me, [k]: e.target.value })} className={box} data-testid={`mag-${k}`} /></label>;
  return (
    <>
      <PageHeader eyebrow={MAG_NAME} title={action.label} subtitle={action.text} image="https://images.unsplash.com/photo-1467810563316-b5476525c0f9?crop=entropy&cs=srgb&fm=jpg&q=85&w=1600" />
      <section className="py-14 bg-cream px-6">
        {sent ? (
          <div className="max-w-xl mx-auto text-center" role="status" data-testid="mag-sent">
            <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto mb-4" />
            <h2 className="font-display text-3xl text-[#8B1A1A]">Thank you, {me.name.trim().split(" ")[0]}</h2>
            <p className="text-stone-700 mt-3 mb-7">{form.done}</p>
            {back}
          </div>
        ) : (
          <form onSubmit={submit} className="relative max-w-2xl mx-auto bg-white border border-amber-100 rounded-2xl p-6 sm:p-8 space-y-5" data-testid="mag-form">
            <Honeypot value={hp} onChange={setHp} />
            <h2 className="font-display text-2xl text-[#8B1A1A]">{form.about}</h2>
            {form.fields.map((f) => (f.check ? (
              <label key={f.k} className="flex items-start gap-3 text-[15px] text-stone-800"><input type="checkbox" required={f.required} checked={answers[f.k] === "Yes"} onChange={(e) => set(f.k, e.target.checked ? "Yes" : "")} className="mt-1 w-4 h-4 accent-[#8B1A1A] flex-shrink-0" data-testid={`mag-${f.k}`} />{f.label}</label>
            ) : (
              <label key={f.k} className="block text-sm font-medium text-stone-800">{f.label}{!f.required && <span className="font-normal text-stone-500"> (optional)</span>}
                {f.options ? <select value={answers[f.k] || ""} onChange={(e) => set(f.k, e.target.value)} className={box} data-testid={`mag-${f.k}`}><option value="">Choose</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>
                  : f.long ? <textarea rows={5} required={f.required} maxLength={f.max} value={answers[f.k] || ""} onChange={(e) => set(f.k, e.target.value)} className={box} data-testid={`mag-${f.k}`} />
                    : <input required={f.required} maxLength={f.max} placeholder={f.placeholder} value={answers[f.k] || ""} onChange={(e) => set(f.k, e.target.value)} className={box} data-testid={`mag-${f.k}`} />}
              </label>
            )))}
            <h2 className="font-display text-2xl text-[#8B1A1A] pt-3">About you</h2>
            {mine("name", "Your name", "text", true)}
            <div className="grid sm:grid-cols-2 gap-5">{mine("email", "Your email", "email", true)}{mine("phone", "Your phone", "tel", false)}</div>
            {error && <p className="text-red-700 text-[15px]" role="alert">{error}</p>}
            <button type="submit" disabled={busy} className="w-full py-3.5 bg-[#8B1A1A] hover:bg-[#6f1414] disabled:opacity-60 text-amber-50 rounded-md font-medium inline-flex items-center justify-center gap-2" data-testid="mag-submit">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? "Sending…" : form.send}</button>
          </form>
        )}
      </section>
    </>
  );
}
