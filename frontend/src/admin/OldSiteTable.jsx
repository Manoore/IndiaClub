import React from "react";
import { CheckCircle2 } from "lucide-react";

export const num = (n) => (n ?? 0).toLocaleString();
const th = "px-4 py-3 font-medium";
const td = "px-4 py-3 text-right tabular-nums whitespace-nowrap";

// Old total − not counted + added or removed = on the site now. `name` draws the first cell, so each page decides what a click does.
export default function OldSiteTable({ kinds, name, open, previous }) {
  const tickets = kinds.find((k) => k.kind === "tickets");
  return (
    <>
      <div className="bg-white border border-stone-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm" data-testid="old-counts">
          <thead><tr className="text-stone-600 border-b border-stone-200"><th className={`${th} text-left`}>Data</th>{previous && <th className={`${th} text-right`}>Previous export</th>}<th className={`${th} text-right`}>Old site</th><th className={`${th} text-right`}>Kept here</th><th className={`${th} text-right`}>Not counted</th><th className={`${th} text-right`}>Added or removed</th><th className={`${th} text-right`}>On the site now</th></tr></thead>
          <tbody>
            {kinds.map((k) => (
              <tr key={k.kind} className={`border-b border-stone-100 last:border-0 ${open === k.kind ? "bg-amber-50" : ""}`}>
                <td className="px-4 py-3">{name(k)}</td>
                {previous && <td className={td}>{num(k.previous)}</td>}
                <td className={td}>{num(k.current)}</td>
                <td className={td}>{num(k.kept)}{k.kept === k.current ? <CheckCircle2 className="inline w-4 h-4 ml-1.5 text-green-700" aria-label="Matches" /> : <span className="ml-1.5 text-red-700">differs</span>}</td>
                <td className={td}>{k.not_counted ? `− ${num(k.not_counted)}` : "0"}</td>
                <td className={td}>{k.now === null ? "—" : k.added ? `${k.added < 0 ? "−" : "+"} ${num(Math.abs(k.added))}` : "0"}</td>
                <td className={`${td} font-semibold text-stone-900`}>{k.now === null ? "—" : num(k.now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-3 space-y-1 text-sm text-stone-600 max-w-3xl">
        <li>Old site − not counted + added or removed = on the site now.</li>
        <li>Event Registrations: the old site counted every person. Here a booking is one order, so people on an order aren't counted again.</li>
        {tickets && <li>Event Tickets: one old row can hold several tickets. The {num(tickets.used)} rows in use hold {num(tickets.now - tickets.added)} tickets.</li>}
      </ul>
    </>
  );
}
