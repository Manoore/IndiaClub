import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, Eye, EyeOff, History, Loader2, Plus, Trash2 } from "lucide-react";
import { apiClient } from "../api/client";
import { useToast } from "../hooks/use-toast";
import { ask } from "../components/AskDialog";
import MediaUpload from "./MediaUpload";
import RichTextEditor from "./RichTextEditor";

const box = "w-full px-3 py-2 border border-stone-300 rounded-md text-sm bg-white outline-none focus:border-[#8B1A1A]";
const small = "inline-flex items-center gap-1.5 px-3 py-1.5 border border-stone-300 hover:border-[#8B1A1A] rounded-md text-sm bg-white disabled:opacity-40";
const icon = "p-2 text-stone-600 hover:text-[#8B1A1A] disabled:opacity-30";
const newId = () => Math.random().toString(36).slice(2, 12);

const TYPES = {
  text: ["Text", "Paragraphs, headings and links, with an optional picture"],
  list: ["Highlights", "A list of short points"],
  details: ["Details", "Date, time, venue, instructions, contact"],
  buttons: ["Buttons", "Registration, tickets, volunteering, sponsorship"],
  photos: ["Photos", "A small set of pictures"],
  video: ["Video", "A YouTube or Vimeo video"],
  files: ["Downloads", "PDF files to download"],
  packages: ["Packages and sign-up form", "Sponsorship levels with the form to sign up"],
};
// Which boxes each section's lines have
const LINES = {
  list: { add: "Add a point", boxes: [["text", "Point"]] },
  details: { add: "Add a detail", boxes: [["label", "Label, e.g. Date"], ["text", "Text"]] },
  buttons: { add: "Add a button", boxes: [["label", "Button text"], ["link", "Link, e.g. /contact or https://…"]] },
  photos: { add: "Add a photo", boxes: [["label", "Caption (optional)"]], image: true },
  files: { add: "Add a file", boxes: [["label", "Name, e.g. Sponsorship brochure"]], file: true },
};
const move = (list, i, d) => { const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; };
const when = (d) => (d ? new Date(`${d}${/Z|[+-]\d\d:\d\d$/.test(d) ? "" : "Z"}`).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "");
export const errorText = (e, fallback = "Please try again.") => {
  const d = e.response?.data?.detail;
  if (typeof d === "string") return d;
  return Array.isArray(d) && d[0]?.msg ? `${(d[0].loc || []).slice(-1)[0]}: ${d[0].msg}` : fallback;
};

const Arrows = ({ i, count, onMove, name }) => (
  <>
    <button type="button" className={icon} disabled={i === 0} onClick={() => onMove(-1)} aria-label={`Move ${name} up`} title="Move up"><ArrowUp className="w-4 h-4" /></button>
    <button type="button" className={icon} disabled={i === count - 1} onClick={() => onMove(1)} aria-label={`Move ${name} down`} title="Move down"><ArrowDown className="w-4 h-4" /></button>
  </>
);

function Lines({ s, set }) {
  const L = LINES[s.type];
  if (!L) return null;
  const items = s.items || [];
  const put = (i, k, v) => set("items", items.map((x, n) => (n === i ? { ...x, [k]: v } : x)));
  return (
    <div className="space-y-2.5">
      {items.map((x, i) => (
        <div key={i} className="flex items-start gap-2 p-3 bg-stone-50 border border-stone-200 rounded-md">
          <div className="flex-1 min-w-0 grid sm:grid-cols-2 gap-2">
            {L.boxes.map(([k, ph]) => (s.type === "details" && k === "text"
              ? <textarea key={k} rows={1} value={x[k] || ""} onChange={(e) => put(i, k, e.target.value)} placeholder={ph} aria-label={`${ph} ${i + 1}`} className={box} />
              : <input key={k} value={x[k] || ""} onChange={(e) => put(i, k, e.target.value)} placeholder={ph} aria-label={`${ph} ${i + 1}`} className={`${box} ${L.boxes.length === 1 ? "sm:col-span-2" : ""}`} />))}
            {(L.image || L.file) && <div className="sm:col-span-2"><MediaUpload kind={L.file ? "pdf" : "image"} value={(L.file ? x.link : x.image_url) || ""} onChange={(v) => put(i, L.file ? "link" : "image_url", v)} /></div>}
          </div>
          <div className="flex flex-shrink-0">
            <Arrows i={i} count={items.length} name={`line ${i + 1}`} onMove={(d) => set("items", move(items, i, d))} />
            <button type="button" className={icon} onClick={() => set("items", items.filter((_, n) => n !== i))} aria-label={`Remove line ${i + 1}`} title="Remove"><Trash2 className="w-4 h-4" /></button>
          </div>
        </div>
      ))}
      <button type="button" className={small} onClick={() => set("items", [...items, {}])}><Plus className="w-4 h-4" /> {L.add}</button>
    </div>
  );
}

function SectionCard({ s, i, count, open, onOpen, onChange, onMove, onRemove }) {
  const set = (k, v) => onChange({ ...s, [k]: v });
  const name = s.title || TYPES[s.type][0];
  return (
    <div className={`bg-white border rounded-xl ${s.hidden ? "border-dashed border-stone-300" : "border-stone-200"}`} data-testid={`edit-section-${i}`}>
      <div className="flex items-center gap-1 pl-4 pr-2 py-2">
        <button type="button" onClick={onOpen} aria-expanded={open} className="flex-1 min-w-0 flex items-center gap-2.5 text-left py-1.5">
          <ChevronDown className={`w-4 h-4 flex-shrink-0 text-stone-500 transition-transform ${open ? "" : "-rotate-90"}`} />
          <span className="min-w-0"><span className={`block font-medium truncate ${s.hidden ? "text-stone-500" : "text-stone-900"}`}>{name}</span>
            <span className="block text-xs text-stone-500">{s.title ? TYPES[s.type][0] : TYPES[s.type][1]}{s.hidden ? " · Hidden" : ""}</span></span>
        </button>
        <Arrows i={i} count={count} name={name} onMove={onMove} />
        <button type="button" className={icon} onClick={() => set("hidden", !s.hidden)} aria-label={s.hidden ? `Show ${name}` : `Hide ${name}`} title={s.hidden ? "Show" : "Hide"}>{s.hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
        <button type="button" className={icon} onClick={onRemove} aria-label={`Remove ${name}`} title="Remove"><Trash2 className="w-4 h-4" /></button>
      </div>
      {open && (
        <div className="px-4 pb-5 pt-1 space-y-4 border-t border-stone-100">
          <label className="block text-sm font-medium text-stone-700 pt-3">Heading (optional)<input value={s.title || ""} maxLength={160} onChange={(e) => set("title", e.target.value)} className={`${box} mt-1 font-normal`} /></label>
          <div><div className="text-sm font-medium text-stone-700 mb-1">{s.type === "text" ? "Text" : s.type === "packages" ? "Note in the form" : "Text (optional)"}</div><RichTextEditor value={s.html} onChange={(v) => set("html", v)} label={`${name} text`} /></div>
          {s.type === "video" && <label className="block text-sm font-medium text-stone-700">Video link<input value={s.url || ""} onChange={(e) => set("url", e.target.value)} placeholder="https://www.youtube.com/watch?v=…" className={`${box} mt-1 font-normal`} /></label>}
          <Lines s={s} set={set} />
          {(s.type === "text" || s.type === "buttons") && <div><div className="text-sm font-medium text-stone-700 mb-1">Picture (optional)</div><MediaUpload kind="image" value={s.image_url || ""} onChange={(v) => set("image_url", v)} /></div>}
          {s.type !== "packages" && (
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!s.half} onChange={(e) => set("half", e.target.checked)} className="w-4 h-4 accent-[#8B1A1A]" /> Half width (two side by side)</label>
              {["text", "list", "details", "buttons"].includes(s.type) && <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!s.highlight} onChange={(e) => set("highlight", e.target.checked)} className="w-4 h-4 accent-[#8B1A1A]" /> Red box</label>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Packages({ rows, onChange }) {
  const put = (i, k, v) => onChange(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  return (
    <div className="bg-white border border-stone-200 rounded-xl p-5" data-testid="edit-packages">
      <h2 className="font-display text-xl text-stone-900">Sponsorship packages</h2>
      <p className="text-sm text-stone-600 mt-1 mb-4">New prices apply to new sponsors when you publish this page. Sponsors who already signed up keep their package. Ticket perks are set in <Link to="/admin/sponsorship-plans" className="text-[#8B1A1A] underline">Sponsorship Plans</Link>.</p>
      <div className="grid lg:grid-cols-2 gap-3">
        {rows.map((p, i) => (
          <div key={i} className={`border rounded-lg p-4 space-y-2.5 ${p.active ? "border-stone-200" : "border-dashed border-stone-300 bg-stone-50"}`}>
            <div className="flex items-center gap-2">
              <input value={p.name} maxLength={60} onChange={(e) => put(i, "name", e.target.value)} aria-label="Package name" placeholder="Package name" className={box} />
              <label className="flex items-center gap-1 text-sm flex-shrink-0">$<input type="number" min="1" step="0.01" value={p.price} onChange={(e) => put(i, "price", e.target.value)} aria-label={`${p.name} price per year`} className={`${box} w-28`} data-testid={`package-price-${p.slug || i}`} /></label>
            </div>
            <textarea rows={4} value={p.benefits.join("\n")} onChange={(e) => put(i, "benefits", e.target.value.split("\n"))} aria-label={`${p.name} benefits`} placeholder="Benefits, one per line" className={box} />
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={p.active} onChange={(e) => put(i, "active", e.target.checked)} className="w-4 h-4 accent-[#8B1A1A]" /> On sale</label>
              <span className="flex"><Arrows i={i} count={rows.length} name={p.name} onMove={(d) => onChange(move(rows, i, d))} />
                {!p.slug && <button type="button" className={icon} onClick={() => onChange(rows.filter((_, n) => n !== i))} aria-label="Remove package"><Trash2 className="w-4 h-4" /></button>}</span>
            </div>
          </div>
        ))}
      </div>
      <button type="button" className={`${small} mt-4`} onClick={() => onChange([...rows, { slug: "", name: "", price: "", benefits: [], active: true }])}><Plus className="w-4 h-4" /> Add a package</button>
    </div>
  );
}

function Albums({ chosen, onChange }) {
  const [all, setAll] = useState([]);
  useEffect(() => { apiClient.get("/admin/page-content/albums").then((r) => setAll(r.data)).catch(() => {}); }, []);
  const info = (n) => all.find((a) => a.name === n);
  const label = (a) => `${a.title}${a.year && !a.title.includes(String(a.year)) ? ` (${a.year})` : ""}`;
  return (
    <div className="bg-white border border-stone-200 rounded-xl p-5" data-testid="edit-albums">
      <h2 className="font-display text-xl text-stone-900">Photo galleries</h2>
      <p className="text-sm text-stone-600 mt-1 mb-4">Link albums from the Gallery, from any year. Removing one here never deletes its photos.</p>
      <ul className="space-y-2">
        {chosen.map((n, i) => {
          const a = info(n);
          return (
            <li key={n} className="flex items-center gap-3 border border-stone-200 rounded-lg p-2">
              {a?.cover_url && <img src={a.cover_url} alt="" className="w-14 h-10 object-cover rounded" />}
              <span className="flex-1 min-w-0 text-sm">{a ? label(a) : n}{a && !a.published && <span className="block text-xs text-amber-800">Hidden in the Gallery, so visitors won't see it here</span>}</span>
              <Arrows i={i} count={chosen.length} name={n} onMove={(d) => onChange(move(chosen, i, d))} />
              <button type="button" className={icon} onClick={() => onChange(chosen.filter((x) => x !== n))} aria-label={`Unlink ${n}`} title="Unlink"><Trash2 className="w-4 h-4" /></button>
            </li>
          );
        })}
      </ul>
      <select value="" onChange={(e) => e.target.value && onChange([...chosen, e.target.value])} aria-label="Link an album" className={`${box} mt-3 max-w-sm`} data-testid="album-add">
        <option value="">Link an album…</option>
        {all.filter((a) => !chosen.includes(a.name)).map((a) => <option key={a.name} value={a.name}>{label(a)}, {a.count} photos</option>)}
      </select>
    </div>
  );
}

export default function PageEditor({ kind }) {
  const { id } = useParams();
  const ref = kind === "event" ? id : kind;
  const base = `/admin/page-content/${kind}/${ref}`;
  const { toast } = useToast();
  const [d, setD] = useState(null);
  const [c, setC] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null);
  const [round, setRound] = useState(0); // redraws the text boxes when other content is loaded

  const take = useCallback((data) => {
    setD(data);
    setC({ ...data.content, sections: data.content.sections.map((s) => ({ ...s, id: s.id || newId() })) });
    setDirty(false);
    setRound((n) => n + 1);
  }, []);
  useEffect(() => { apiClient.get(base).then((r) => take(r.data)).catch((e) => setError(errorText(e, "Couldn't load this page."))); }, [base, take]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!c) return error ? <p role="alert" className="text-red-700">{error}</p> : <Loader2 className="w-6 h-6 animate-spin text-[#8B1A1A]" />;
  const edit = (k, v) => { setC((x) => ({ ...x, [k]: typeof v === "function" ? v(x[k]) : v })); setDirty(true); };
  const setSection = (id_, s) => edit("sections", (l) => l.map((x) => (x.id === id_ ? s : x)));

  const save = async () => {
    const content = { ...c, packages: c.packages?.map((p) => ({ ...p, price: Number(p.price) })) ?? null };
    const r = await apiClient.put(base, { rev: d.rev, content });
    return r.data;
  };
  const work = async (what, fn) => {
    setBusy(what); setError("");
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(""); }
  };
  const saveDraft = () => work("save", async () => { take(await save()); toast({ title: "Draft saved", description: "Visitors still see the published page." }); });
  const preview = () => {
    // Open the tab during the click, or the browser blocks it
    const w = window.open("", "_blank");
    work("preview", async () => {
      try { if (dirty) take(await save()); } catch (e) { w?.close(); throw e; }
      const url = `${d.path}?preview=1`;
      if (w) w.location = url; else window.location.assign(url);
    });
  };
  const publish = async () => {
    const label = await ask({ title: "Publish this page?", text: `Visitors will see it straight away at ${d.path}.${c.packages ? " Package prices apply to new sponsors from now on." : ""}`, confirm: "Publish", input: { label: "Name this version (optional)", placeholder: `For example, ${c.title} ${new Date().getFullYear()}` } });
    if (label === null) return;
    work("publish", async () => {
      const now = dirty ? await save() : d;
      if (dirty) take(now);
      const r = await apiClient.post(`${base}/publish`, { rev: now.rev, label: label.slice(0, 80) });
      take(r.data);
      toast({ title: "Published" });
    });
  };
  const simple = (what, title, q) => async () => {
    if (!(await ask(q))) return;
    work(what, async () => { const r = await apiClient.post(`${base}/${what}`, { rev: d.rev }); take(r.data); toast({ title }); });
  };
  const unpublish = simple("unpublish", "Page taken off the site", { title: "Take this page off the site?", text: "Its address and menu link stop working. Everything is kept, and you can publish it again.", confirm: "Unpublish" });
  const discard = simple("discard", "Changes discarded", { title: "Discard the draft?", text: "The editor goes back to the published page.", confirm: "Discard", danger: true });
  const restore = async (v) => {
    if (!(await ask({ title: `Bring back “${v.label}”?`, text: "It becomes your draft. Visitors see it only after you publish.", confirm: "Bring back" }))) return;
    work("restore", async () => { const r = await apiClient.post(`${base}/versions/${v.id}/restore`, { rev: d.rev }); take(r.data); window.scrollTo({ top: 0, behavior: "smooth" }); toast({ title: "Loaded as a draft" }); });
  };
  const add = (type) => { const s = { id: newId(), type, title: "", html: "", items: LINES[type] ? [{}] : [], url: "", image_url: "", half: false, highlight: false, hidden: false }; edit("sections", (l) => [...l, s]); setOpen(s.id); };
  const status = !d.live ? "Not published" : d.has_draft || dirty ? "Published, with changes not public yet" : "Published";
  const types = Object.keys(TYPES).filter((t) => t !== "packages" || (kind !== "event" && !c.sections.some((s) => s.type === "packages")));
  return (
    <div className="max-w-5xl" data-testid="page-editor">
      {kind === "event" && <Link to="/admin/event-categories" className="inline-flex items-center gap-1.5 text-sm text-stone-600 hover:text-[#8B1A1A] mb-3"><ArrowLeft className="w-4 h-4" /> All event pages</Link>}
      <div className="sticky top-[60px] lg:top-0 z-10 -mx-2 px-2 py-3 mb-5 bg-stone-50/95 backdrop-blur flex flex-wrap items-center justify-between gap-3 border-b border-stone-200">
        <div className="min-w-0"><h1 className="font-display text-2xl sm:text-3xl text-stone-900 break-words">{d.name}</h1>
          <p className="text-sm text-stone-600" role="status" data-testid="page-status">{status}{dirty ? " · Not saved" : ""}</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={saveDraft} disabled={!!busy || !dirty} className={small} data-testid="save-draft">{busy === "save" && <Loader2 className="w-4 h-4 animate-spin" />} Save draft</button>
          <button type="button" onClick={preview} disabled={!!busy} className={small} data-testid="preview-page"><Eye className="w-4 h-4" /> Preview</button>
          <button type="button" onClick={publish} disabled={!!busy || (d.live && !d.has_draft && !dirty)} className="px-5 py-1.5 rounded-md bg-[#8B1A1A] hover:bg-[#6f1414] disabled:opacity-40 text-white text-sm font-medium inline-flex items-center gap-2" data-testid="publish-page">{busy === "publish" && <Loader2 className="w-4 h-4 animate-spin" />} Publish</button>
        </div>
        {error && <p role="alert" className="basis-full text-red-700 text-sm" data-testid="page-error">{error}</p>}
      </div>

      <div className="space-y-6" key={round}>
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-xl text-stone-900">Top of the page</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="text-sm font-medium text-stone-700">Page title<input value={c.title} maxLength={120} onChange={(e) => edit("title", e.target.value)} className={`${box} mt-1 font-normal`} data-testid="page-title" /></label>
            <label className="text-sm font-medium text-stone-700">Small line above it<input value={c.eyebrow} maxLength={120} onChange={(e) => edit("eyebrow", e.target.value)} className={`${box} mt-1 font-normal`} /></label>
          </div>
          <label className="block text-sm font-medium text-stone-700">Short description<textarea rows={2} maxLength={400} value={c.subtitle} onChange={(e) => edit("subtitle", e.target.value)} className={`${box} mt-1 font-normal`} data-testid="page-subtitle" />{kind === "event" && <span className="font-normal text-xs text-stone-500">The title, this text and the banner are also used on the home page and the events overview.</span>}</label>
          <div><div className="text-sm font-medium text-stone-700 mb-1">Banner picture</div><MediaUpload kind="image" value={c.image_url} onChange={(v) => edit("image_url", v)} /></div>
        </div>

        <div className="space-y-3">
          <h2 className="font-display text-xl text-stone-900">Sections</h2>
          {c.sections.map((s, i) => (
            <SectionCard key={s.id} s={s} i={i} count={c.sections.length} open={open === s.id} onOpen={() => setOpen(open === s.id ? null : s.id)}
              onChange={(n) => setSection(s.id, n)} onMove={(dir) => edit("sections", (l) => move(l, i, dir))}
              onRemove={async () => { if (await ask({ title: "Remove this section?", text: "To take it off the page for now, hide it instead.", confirm: "Remove", danger: true })) edit("sections", (l) => l.filter((x) => x.id !== s.id)); }} />
          ))}
          <div className="flex flex-wrap gap-2 pt-1" data-testid="add-section">
            {types.map((t) => <button key={t} type="button" onClick={() => add(t)} title={TYPES[t][1]} className={small}><Plus className="w-4 h-4" /> {TYPES[t][0]}</button>)}
          </div>
        </div>

        {kind === "event" ? <Albums chosen={c.albums || []} onChange={(v) => edit("albums", v)} /> : <Packages rows={c.packages || []} onChange={(v) => edit("packages", v)} />}

        {d.versions.length > 0 && (
          <div className="bg-white border border-stone-200 rounded-xl p-5" data-testid="page-versions">
            <h2 className="font-display text-xl text-stone-900 flex items-center gap-2"><History className="w-5 h-5" /> Earlier versions</h2>
            <p className="text-sm text-stone-600 mt-1 mb-3">Every published version is kept. Bring one back to reuse it for a new year.</p>
            <ul className="divide-y divide-stone-100">{d.versions.map((v) => (
              <li key={v.id} className="py-2.5 flex items-center justify-between gap-3 text-sm"><span className="min-w-0"><b className="font-medium">{v.label}</b><span className="block text-xs text-stone-500">{when(v.created_at)}{v.by ? ` by ${v.by}` : ""}</span></span>
                <button type="button" onClick={() => restore(v)} disabled={!!busy} className={small}>Bring back</button></li>))}</ul>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {d.live && <button type="button" onClick={unpublish} disabled={!!busy} className={small} data-testid="unpublish-page">Take off the site</button>}
          {(d.has_draft || dirty) && d.live && <button type="button" onClick={d.has_draft ? discard : () => take(d)} disabled={!!busy} className={small}>Discard changes</button>}
        </div>
      </div>
    </div>
  );
}
