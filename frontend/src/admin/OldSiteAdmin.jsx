import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Search } from "lucide-react";
import { apiClient } from "../api/client";
import { errorText } from "./PageEditor";

const num = (n) => (n ?? 0).toLocaleString();
const day = (d) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString() : "");
const box = "px-3 py-2 border border-stone-300 rounded-md text-sm bg-white outline-none focus:border-[#8B1A1A]";
const th = "px-4 py-3 font-medium";

function Records({ kind }) {
  const [q, setQ] = useState("");
  const [outcome, setOutcome] = useState("");
  const [page, setPage] = useState(0);
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => {
      apiClient.get(`/admin/old-site/${kind.kind}`, { params: { q, outcome: outcome || undefined, page } })
        .then((r) => { if (on) { setD(r.data); setError(""); } }).catch((e) => on && setError(errorText(e, "Couldn't load the records.")));
    }, q ? 300 : 0);
    return () => { on = false; clearTimeout(t); };
  }, [kind.kind, q, outcome, page]);
  const pages = d ? Math.ceil(d.total / d.page_size) : 0;
  return (
    <section className="mt-9" data-testid="old-records">
      <h2 className="font-display text-2xl text-stone-900">{kind.label}</h2>
      <div className="mt-3 flex flex-wrap gap-2.5">
        <label className="relative flex-1 min-w-[200px] max-w-sm"><span className="sr-only">Search</span><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-500" />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search name, email, event" className={`${box} pl-9 w-full`} data-testid="old-search" /></label>
        <select value={outcome} onChange={(e) => { setOutcome(e.target.value); setPage(0); }} aria-label="What happened to it" className={`${box} max-w-full`} data-testid="old-outcome">
          <option value="">All ({num(kind.kept)})</option>
          {kind.outcomes.map((o) => <option key={o.label} value={o.label}>{o.label} ({num(o.count)})</option>)}
        </select>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      {!d ? <Loader2 className="mt-5 w-6 h-6 animate-spin text-[#8B1A1A]" /> : (
        <>
          <p className="mt-3 text-sm text-stone-600" role="status" data-testid="old-total">{num(d.total)} {d.total === 1 ? "record" : "records"}</p>
          <ul className="mt-2 bg-white border border-stone-200 rounded-xl divide-y divide-stone-100">
            {d.rows.map((r) => (
              <li key={r.id}><details className="group">
                <summary className="cursor-pointer px-4 py-3 flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-sm hover:bg-stone-50">
                  <span className="font-medium text-stone-900 flex-1 min-w-[160px] break-words">{r.title}</span>
                  <span className="text-stone-600">{day(r.date)}</span>
                  {r.amount !== null && <span className="tabular-nums">${r.amount.toFixed(2)}</span>}
                  <span className={`text-xs font-medium ${r.used ? "text-green-800" : "text-stone-600"}`}>{r.outcome}</span>
                </summary>
                <dl className="px-4 pb-4 pt-1 grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                  <div><dt className="text-xs text-stone-500">Old number</dt><dd>{r.old_id}</dd></div>
                  {r.details.map((x) => <div key={x.label} className={x.label === "Text" ? "sm:col-span-2" : ""}><dt className="text-xs text-stone-500">{x.label}</dt><dd className="whitespace-pre-line break-words">{x.value}</dd></div>)}
                </dl>
              </details></li>
            ))}
            {d.rows.length === 0 && <li className="px-4 py-8 text-center text-sm text-stone-600">No records match.</li>}
          </ul>
          {pages > 1 && (
            <div className="mt-3 flex items-center gap-3 text-sm">
              <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className={`${box} disabled:opacity-40`}>Previous</button>
              <span>Page {page + 1} of {num(pages)}</span>
              <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} className={`${box} disabled:opacity-40`}>Next</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// Old and new totals side by side, with every old row kept and searchable
export default function OldSiteAdmin() {
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null);
  useEffect(() => { apiClient.get("/admin/old-site").then((r) => setD(r.data)).catch((e) => setError(errorText(e, "Couldn't load this page."))); }, []);
  if (!d) return error ? <p role="alert" className="text-red-700">{error}</p> : <Loader2 className="w-6 h-6 animate-spin text-[#8B1A1A]" />;
  const kind = d.kinds.find((k) => k.kind === open);
  return (
    <div className="max-w-5xl" data-testid="old-site">
      <h1 className="font-display text-2xl sm:text-3xl text-stone-900">Old Site Records</h1>
      {!d.kinds.length ? <p className="mt-2 text-stone-600">No old records have been loaded yet.</p> : (
        <>
          <p className="mt-1 text-sm text-stone-600 max-w-3xl">Every row from the old website, kept for reference. “In use” is what members and admins work with on the new site. The rest is here only, so unpaid bookings and repeated rows don't count in sales or check-in. One Event Tickets row can hold several tickets. Latest export: {d.export}.</p>
          <div className="mt-5 bg-white border border-stone-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm" data-testid="old-counts">
              <thead><tr className="text-stone-600 border-b border-stone-200"><th className={`${th} text-left`}>Data</th><th className={`${th} text-right`}>Previous export</th><th className={`${th} text-right`}>Latest export</th><th className={`${th} text-right`}>Kept here</th><th className={`${th} text-right`}>In use</th></tr></thead>
              <tbody>
                {d.kinds.map((k) => (
                  <tr key={k.kind} className={`border-b border-stone-100 last:border-0 ${open === k.kind ? "bg-amber-50" : ""}`}>
                    <td className="px-4 py-3"><button type="button" onClick={() => setOpen(k.kind)} className="font-medium text-[#8B1A1A] underline-offset-2 hover:underline text-left" data-testid={`old-${k.kind}`}>{k.label}</button></td>
                    <td className="px-4 py-3 text-right tabular-nums">{num(k.previous)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{num(k.current)}</td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">{num(k.kept)}{k.kept === k.current ? <CheckCircle2 className="inline w-4 h-4 ml-1.5 text-green-700" aria-label="Matches" /> : <span className="ml-1.5 text-red-700">differs</span>}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{num(k.used)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {kind ? <Records key={kind.kind} kind={kind} /> : <p className="mt-4 text-sm text-stone-600">Choose a row to see its records and why some aren't in use.</p>}
        </>
      )}
    </div>
  );
}
