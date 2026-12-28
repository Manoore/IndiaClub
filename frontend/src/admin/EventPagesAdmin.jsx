import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, Copy, ExternalLink, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { apiClient, absoluteUrl } from "../api/client";
import { useToast } from "../hooks/use-toast";
import { ask } from "../components/AskDialog";
import { errorText } from "./PageEditor";

const icon = "p-2 text-stone-600 hover:text-[#8B1A1A] disabled:opacity-30";

// Event landing pages: DIFI, Diwali and any the club adds
export default function EventPagesAdmin() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  const load = () => apiClient.get("/admin/page-content/event").then((r) => setRows(r.data)).catch((e) => { setRows([]); toast({ title: "Couldn't load the pages", description: errorText(e) }); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const create = async (from) => {
    const name = await ask({ title: from ? `Copy “${from.name}”` : "New event page", text: from ? "The copy starts unpublished, with the same sections, pictures and albums. The original doesn't change." : "It starts unpublished.", confirm: from ? "Copy" : "Create", input: { label: "Page name", placeholder: from ? `${from.name} ${new Date().getFullYear() + 1}` : "Holi" } });
    if (!name) return;
    try {
      const r = await apiClient.post("/admin/page-content/event", { name: name.slice(0, 80), copy_from: from?.id });
      navigate(`/admin/event-categories/${r.data.id}`);
    } catch (e) { toast({ title: "Couldn't create the page", description: errorText(e) }); }
  };
  const shift = async (i, d) => {
    const n = [...rows];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    setRows(n);
    try { await apiClient.post("/admin/page-content/event/order", { ids: n.map((r) => r.id) }); } catch (e) { toast({ title: "Couldn't change the order", description: errorText(e) }); load(); }
  };
  const remove = async (r) => {
    if (!(await ask({ title: `Delete “${r.name}”?`, text: "The page and its text are deleted for good. Events and photo albums are not affected.", confirm: "Delete", danger: true }))) return;
    try { await apiClient.delete(`/admin/event-categories/${r.id}`); load(); } catch (e) { toast({ title: "Couldn't delete the page", description: errorText(e) }); }
  };
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div><h1 className="font-display text-2xl sm:text-3xl text-stone-900">Event Pages</h1><p className="text-stone-600 mt-1 text-sm max-w-2xl">The pages for DIFI, Diwali and the club's other events. For a new year, copy last year's page or edit it: earlier versions are kept. Single events with tickets are under Events.</p></div>
        <button type="button" onClick={() => create()} className="inline-flex items-center gap-2 px-4 py-2 bg-[#8B1A1A] hover:bg-[#6f1414] text-white rounded-md text-sm font-medium" data-testid="new-event-page"><Plus className="w-4 h-4" /> New page</button>
      </div>
      {!rows ? <Loader2 className="w-6 h-6 animate-spin text-[#8B1A1A]" /> : (
        <ul className="space-y-2.5" data-testid="event-pages">
          {rows.map((r, i) => (
            <li key={r.id} className="bg-white border border-stone-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
              {r.image_url ? <img src={absoluteUrl(r.image_url)} alt="" className="w-20 h-14 rounded-md object-cover" /> : <div className="w-20 h-14 rounded-md bg-stone-100" />}
              <div className="flex-1 min-w-[160px]"><Link to={`/admin/event-categories/${r.id}`} className="font-medium text-stone-900 hover:text-[#8B1A1A]">{r.name}</Link>
                <div className="text-xs text-stone-500">/events/{r.slug}</div>
                <div className={`text-xs font-medium ${r.live ? "text-green-800" : "text-stone-600"}`}>{r.live ? "Published" : "Not published"}{r.has_draft && r.live ? ", with changes not public yet" : ""}</div></div>
              <div className="flex items-center">
                <button type="button" className={icon} disabled={i === 0} onClick={() => shift(i, -1)} aria-label={`Move ${r.name} up`} title="Move up"><ArrowUp className="w-4 h-4" /></button>
                <button type="button" className={icon} disabled={i === rows.length - 1} onClick={() => shift(i, 1)} aria-label={`Move ${r.name} down`} title="Move down"><ArrowDown className="w-4 h-4" /></button>
                <button type="button" className={icon} onClick={() => create(r)} aria-label={`Copy ${r.name}`} title="Copy"><Copy className="w-4 h-4" /></button>
                {r.live && <a className={icon} href={`/events/${r.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${r.name}`} title="Open page"><ExternalLink className="w-4 h-4" /></a>}
                {!r.live && <button type="button" className={icon} onClick={() => remove(r)} aria-label={`Delete ${r.name}`} title="Delete"><Trash2 className="w-4 h-4" /></button>}
                <Link to={`/admin/event-categories/${r.id}`} className="ml-2 inline-flex items-center gap-1.5 px-3 py-1.5 border border-stone-300 hover:border-[#8B1A1A] rounded-md text-sm" data-testid={`edit-page-${r.slug}`}><Pencil className="w-3.5 h-3.5" /> Edit</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
