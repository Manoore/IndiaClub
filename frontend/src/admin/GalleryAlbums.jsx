import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { apiClient, thumbUrl, fullOnError } from "../api/client";
import { useToast } from "../hooks/use-toast";
import MediaUpload from "./MediaUpload";
import { errorText } from "./PageEditor";

const box = "w-full mt-1 px-3 py-2 border border-stone-300 rounded-md text-sm font-normal bg-white outline-none focus:border-[#8B1A1A]";

// Title, year, cover and visibility of each album. The photos themselves are in the table below.
export default function GalleryAlbums() {
  const { toast } = useToast();
  const [rows, setRows] = useState(null);
  const [e, setE] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { apiClient.get("/admin/gallery-albums").then((r) => setRows(r.data)).catch(() => setRows([])); }, []);
  const save = async (ev) => {
    ev.preventDefault();
    setBusy(true);
    try {
      const r = await apiClient.put("/admin/gallery-albums", { name: e.name, title: e.title, year: e.year ? Number(e.year) : null, cover_url: e.custom_cover, published: e.published });
      setRows(r.data); setE(null);
      toast({ title: "Album saved" });
    } catch (err) { toast({ title: "Couldn't save", description: errorText(err) }); } finally { setBusy(false); }
  };
  return (
    <section className="mb-9" data-testid="gallery-albums-admin">
      <h1 className="font-display text-2xl sm:text-3xl text-stone-900">Albums</h1>
      <p className="text-stone-600 mt-1 mb-4 text-sm">Set the title, year and cover, or hide an album. Link albums to an event in Event Pages. To add an album, give a new photo a new album name.</p>
      {!rows ? <Loader2 className="w-6 h-6 animate-spin text-[#8B1A1A]" /> : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {rows.map((a) => (
            <button key={a.name} type="button" onClick={() => setE({ ...a, year: a.year ?? "" })} className="flex items-center gap-3 p-2.5 bg-white border border-stone-200 hover:border-[#8B1A1A] rounded-lg text-left">
              <img src={thumbUrl(a.cover_url, "m")} onError={fullOnError(a.cover_url)} alt="" loading="lazy" className="w-16 h-12 rounded object-cover bg-stone-100" />
              <span className="min-w-0"><span className="block font-medium text-sm truncate">{a.title}</span><span className="block text-xs text-stone-600">{a.year || "No year"} · {a.count} photos{a.published ? "" : " · Hidden"}</span></span>
            </button>
          ))}
        </div>
      )}
      {e && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={save} role="dialog" aria-modal="true" aria-label="Edit album" className="bg-white rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-6 space-y-4">
            <h2 className="font-display text-2xl text-[#8B1A1A]">Edit album</h2>
            <label className="block text-sm font-medium">Title<input required maxLength={120} value={e.title} onChange={(x) => setE({ ...e, title: x.target.value })} className={box} data-testid="album-title" /></label>
            <label className="block text-sm font-medium">Year<input type="number" min="1967" max="2100" value={e.year} onChange={(x) => setE({ ...e, year: x.target.value })} className={box} /></label>
            <div><div className="text-sm font-medium mb-1">Cover (optional)</div><MediaUpload kind="image" value={e.custom_cover} onChange={(v) => setE({ ...e, custom_cover: v })} /><p className="text-xs text-stone-500 mt-1">Empty: the album's first photo.</p></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={e.published} onChange={(x) => setE({ ...e, published: x.target.checked })} className="w-4 h-4 accent-[#8B1A1A]" /> Published (visitors can see it)</label>
            <div className="flex justify-end gap-2.5"><button type="button" onClick={() => setE(null)} className="px-5 py-2.5 border border-stone-300 rounded-md text-sm">Cancel</button><button type="submit" disabled={busy} className="px-5 py-2.5 bg-[#8B1A1A] text-white rounded-md text-sm font-medium disabled:opacity-60">Save</button></div>
          </form>
        </div>
      )}
    </section>
  );
}
