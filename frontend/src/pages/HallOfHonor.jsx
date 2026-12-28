import React, { useEffect, useMemo, useState } from "react";
import { Award, Loader2, Search } from "lucide-react";
import { apiClient, absoluteUrl } from "../api/client";

const plain = (t) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\./g, " ").replace(/\s+/g, " ").toLowerCase().trim();
const box = "w-full rounded-md border border-stone-300 bg-white px-3 py-2.5 text-[15px] outline-none focus:border-[#8B1A1A]";

// Community Service Awards: every recognition since 1977, newest first
export default function HallOfHonor() {
  const [all, setAll] = useState(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");
  const [when, setWhen] = useState("");

  useEffect(() => {
    apiClient.get("/awardees", { params: { type: "community" } }).then((r) => setAll(Array.isArray(r.data) ? r.data : [])).catch(() => { setError(true); setAll([]); });
  }, []);

  const years = useMemo(() => [...new Set((all || []).map((a) => a.year))], [all]);
  const decades = [...new Set(years.map((y) => Math.floor(y / 10) * 10))];
  const words = plain(q).split(" ").filter(Boolean);
  const shown = (all || []).filter((a) => words.every((w) => plain(a.name).includes(w))
    && (!when || (when.endsWith("s") ? Math.floor(a.year / 10) * 10 === parseInt(when, 10) : a.year === Number(when))));
  const groups = [];
  shown.forEach((a) => { const g = groups[groups.length - 1]; if (g?.year === a.year) g.items.push(a); else groups.push({ year: a.year, items: [a] }); });

  if (!all) return <div className="py-24 bg-cream flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-[#8B1A1A]" aria-label="Loading" /></div>;
  return (
    <section className="py-16 bg-cream" data-testid="hall-of-honor">
      <div className="max-w-5xl mx-auto px-6">
        <div className="grid md:grid-cols-[1fr_auto] gap-8 items-center">
          <p className="text-stone-700 leading-relaxed font-serif text-lg">The Community Service Awards recognize the contributions of members of our community for their selfless work and service.</p>
          {all.length > 0 && <p className="bg-[#8B1A1A] text-amber-50 rounded-2xl px-7 py-5 text-center"><span className="block font-display text-4xl" data-testid="honor-count">{all.length}</span><span className="text-sm">{all.length === 1 ? "recognition" : "recognitions"} across {years.length} {years.length === 1 ? "year" : "years"}</span></p>}
        </div>

        <div className="mt-9 grid sm:grid-cols-[1fr_220px] gap-3">
          <label className="relative block"><span className="sr-only">Search by name</span>
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-500" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" className={`${box} pl-9`} data-testid="honor-search" />
          </label>
          <label><span className="sr-only">Year or decade</span>
            <select value={when} onChange={(e) => setWhen(e.target.value)} className={box} data-testid="honor-when">
              <option value="">All years</option>
              <optgroup label="Decade">{decades.map((d) => <option key={d} value={`${d}s`}>{d}s</option>)}</optgroup>
              <optgroup label="Year">{years.map((y) => <option key={y} value={y}>{y}</option>)}</optgroup>
            </select>
          </label>
        </div>
        <p className="mt-3 text-sm text-stone-600" role="status" data-testid="honor-shown">{(q || when) && `${shown.length} ${shown.length === 1 ? "recognition" : "recognitions"} found`}</p>

        <div className="mt-6 space-y-9">
          {groups.map((g) => (
            <div key={g.year} className="grid sm:grid-cols-[110px_1fr] gap-x-6 gap-y-3" data-testid={`honor-year-${g.year}`}>
              <h2 className="font-display text-3xl text-[#8B1A1A] sm:pt-3">{g.year}</h2>
              <ul className="grid md:grid-cols-2 gap-3">
                {g.items.map((a) => (
                  <li key={a.id} className={`bg-white border border-amber-100 rounded-xl p-4 flex gap-4 ${a.contribution ? "md:col-span-2" : "items-center"}`}>
                    {a.photo_url
                      ? <img src={absoluteUrl(a.photo_url)} alt="" loading="lazy" className="w-16 h-16 rounded-full object-cover flex-shrink-0" />
                      : <span className="w-11 h-11 rounded-full bg-amber-50 flex items-center justify-center flex-shrink-0"><Award className="w-5 h-5 text-[#C2640F]" /></span>}
                    <div className="min-w-0">
                      <h3 className="font-display text-xl leading-snug text-stone-900 break-words">{a.name}</h3>
                      {a.posthumous && <p className="text-sm text-stone-600 italic">Awarded posthumously</p>}
                      {a.contribution && <p className="mt-1 text-[15px] leading-relaxed text-stone-600 whitespace-pre-line">{a.contribution}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {shown.length === 0 && (
            <div className="text-center py-12 text-stone-600 border border-dashed border-stone-300 rounded-xl" data-testid="honor-empty">
              {error ? "We couldn't load the list. Please refresh the page." : all.length === 0 ? "The Hall of Honor will appear here soon." : <>No recognitions match. <button type="button" onClick={() => { setQ(""); setWhen(""); }} className="font-medium text-[#8B1A1A] underline underline-offset-2">Show everyone</button></>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
