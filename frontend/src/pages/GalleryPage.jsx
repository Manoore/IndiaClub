import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import { apiClient, thumbUrl, fullOnError } from "../api/client";
import { X, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

const PAGE = 60; // photos per "Show more"

export default function GalleryPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(null);
  const [info, setInfo] = useState([]); // titles and years of published albums, newest first
  // The chosen album is in the address, so other pages can link straight to it
  const [params, setParams] = useSearchParams();
  const album = params.get("album") || "All";
  const setAlbum = (a) => setParams(a === "All" ? {} : { album: a });
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    apiClient.get("/gallery")
      .then((r) => setItems(Array.isArray(r.data) ? r.data : []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { apiClient.get("/gallery/albums").then((r) => setInfo(r.data || [])).catch(() => {}); }, []);

  const albums = ["All", ...info.map((a) => a.name)];
  const nameOf = (n) => { const a = info.find((x) => x.name === n); return a ? `${a.title}${a.year && !a.title.includes(String(a.year)) ? ` ${a.year}` : ""}` : n; };

  const filtered = useMemo(() => album === "All" ? items : items.filter((g) => (g.album || "General") === album), [items, album]);
  useEffect(() => { setShown(PAGE); setActive(null); }, [album]);
  const next = () => setActive((i) => (i + 1) % filtered.length);
  const prev = () => setActive((i) => (i - 1 + filtered.length) % filtered.length);

  return (
    <>
      <PageHeader eyebrow="OUR MEMORIES" title="Gallery" subtitle="Moments from our cultural celebrations, festivals and community gatherings." image="https://images.unsplash.com/photo-1463592177119-bab2a00f3ccb?crop=entropy&cs=srgb&fm=jpg&q=85&w=1600" />
      <section className="py-12 bg-cream">
        <div className="max-w-7xl mx-auto px-6">
          {/* Album filter chips */}
          {albums.length > 2 && (
            <div className="flex gap-2 flex-wrap mb-6" data-testid="gallery-albums">
              {albums.map((a) => (
                <button
                  key={a}
                  onClick={() => setAlbum(a)}
                  className={`px-4 py-1.5 rounded-full text-xs font-medium transition border ${album === a ? "bg-[#8B1A1A] text-amber-50 border-[#8B1A1A]" : "bg-white text-stone-600 border-stone-200 hover:border-[#8B1A1A]"}`}
                  data-testid={`gallery-album-${a}`}
                >
                  {a === "All" ? a : nameOf(a)}
                </button>
              ))}
            </div>
          )}
          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-7 h-7 text-[#8B1A1A] animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20 text-stone-500 border border-dashed border-stone-300 rounded-xl" data-testid="gallery-empty">
              {album === "All" ? "Photos will appear here soon." : <>This album isn't available. <button type="button" onClick={() => setAlbum("All")} className="text-[#8B1A1A] underline">See all photos</button></>}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3" data-testid="gallery-grid">
              {filtered.slice(0, shown).map((g, i) => (
                <button key={g.id || i} onClick={() => setActive(i)} className="relative aspect-square overflow-hidden rounded-lg group" data-testid={`gallery-item-${i}`}>
                  <img src={thumbUrl(g.image_url, "l")} onError={fullOnError(g.image_url)} alt={g.title} loading="lazy" decoding="async" className="w-full h-full object-cover group-hover:scale-110 transition duration-500" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/0 to-transparent opacity-0 group-hover:opacity-100 transition" />
                  <div className="absolute bottom-2 left-2 right-2 text-left text-white text-xs font-display opacity-0 group-hover:opacity-100 transition">{g.title}</div>
                </button>
              ))}
            </div>
          )}
          {!loading && filtered.length > shown && (
            <div className="text-center mt-8">
              <button onClick={() => setShown((n) => n + PAGE)} className="px-6 py-2.5 border-2 border-[#8B1A1A] text-[#8B1A1A] hover:bg-[#8B1A1A] hover:text-amber-50 rounded-md text-sm font-medium transition" data-testid="gallery-more">
                Show more photos ({filtered.length - shown} more)
              </button>
            </div>
          )}
        </div>
      </section>
      {active !== null && filtered[active] && (
        <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center" onClick={() => setActive(null)} data-testid="gallery-lightbox">
          <button className="absolute top-6 right-6 text-white p-2" aria-label="close"><X className="w-7 h-7" /></button>
          {filtered.length > 1 && (
            <>
              <button onClick={(e) => { e.stopPropagation(); prev(); }} className="absolute left-6 top-1/2 -translate-y-1/2 text-white p-3 bg-white/10 rounded-full hover:bg-white/20" aria-label="prev"><ChevronLeft className="w-6 h-6" /></button>
              <button onClick={(e) => { e.stopPropagation(); next(); }} className="absolute right-6 top-1/2 -translate-y-1/2 text-white p-3 bg-white/10 rounded-full hover:bg-white/20" aria-label="next"><ChevronRight className="w-6 h-6" /></button>
            </>
          )}
          <div className="max-w-5xl max-h-[85vh] mx-6" onClick={(e) => e.stopPropagation()}>
            <img src={filtered[active].image_url} alt={filtered[active].title} className="max-h-[80vh] mx-auto object-contain rounded-lg" />
            <div className="text-center text-amber-100 mt-4 font-display text-xl">{filtered[active].title}</div>
            {filtered[active].album && <div className="text-center text-amber-200/70 text-xs font-cinzel tracking-[0.22em] mt-1">{nameOf(filtered[active].album).toUpperCase()}</div>}
          </div>
        </div>
      )}
    </>
  );
}
