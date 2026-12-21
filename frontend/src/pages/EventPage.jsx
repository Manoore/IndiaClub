import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Calendar, Clock, MapPin, Video, Ticket, ArrowLeft, Loader2, Share2, Check, Sparkles, Users } from "lucide-react";
import { apiClient } from "../api/client";
import TicketPurchaseModal from "../components/TicketPurchaseModal";
import { isEventOver } from "../components/EventsCalendar";
import { currentPeriod, EVENT_FALLBACK } from "./EventsPage";

const money = (n) => (n == null || Number.isNaN(Number(n)) ? null : Number(n) === 0 ? "Free" : `$${Number(n).toFixed(Number(n) % 1 ? 2 : 0)}`);
const when = (d) => (d ? new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null);

// What each ticket costs right now: the current registration period's prices, else the ticket's own
const ticketRows = (e) => {
  const period = currentPeriod(e);
  return (e.ticket_types || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)).map((t) => {
    const pp = period ? (t.period_prices || {})[period.id] || {} : {};
    const nm = Number(pp.non_member ?? t.price ?? 0);
    const mem = Number(pp.member ?? t.member_price ?? nm);
    const soldOut = Number(t.quantity_total) > 0 && Number(t.quantity_sold || 0) >= Number(t.quantity_total);
    return { id: t.id, name: t.name, description: t.description, nm, mem, child: t.child_price, membersOnly: t.members_only, soldOut,
             saleEnd: t.sale_end, left: Number(t.quantity_total) > 0 ? Math.max(0, Number(t.quantity_total) - Number(t.quantity_sold || 0)) : null };
  });
};

export default function EventPage() {
  const { slug } = useParams();
  const [e, setE] = useState(undefined);
  const [buying, setBuying] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setE(undefined);
    apiClient.get(`/events/${encodeURIComponent(slug)}`).then((r) => setE(r.data)).catch(() => setE(null));
  }, [slug]);
  useEffect(() => { if (e) document.title = `${e.title} | India Club of Greater Dayton`; }, [e]);

  const rows = useMemo(() => (e ? ticketRows(e) : []), [e]);
  const period = e ? currentPeriod(e) : null;

  if (e === undefined) return <div className="py-32 flex justify-center"><Loader2 className="w-7 h-7 text-[#8B1A1A] animate-spin" /></div>;
  if (e === null) {
    return (
      <section className="py-32 bg-cream text-center px-6">
        <h1 className="font-display text-3xl text-[#8B1A1A] mb-3">Event not found</h1>
        <Link to="/events/upcoming" className="px-5 py-2.5 bg-[#8B1A1A] text-amber-50 rounded-md text-sm font-medium">All events</Link>
      </section>
    );
  }

  const past = isEventOver(e);
  const hasTickets = rows.length > 0;
  const open = !past && (e.registration_open ?? true) && hasTickets;
  const online = e.event_format === "online" || e.event_format === "hybrid";
  const mapUrl = e.venue && e.event_format !== "online" ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.venue)}` : null;
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: e.title, url });
      else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch { /* cancelled */ }
  };
  const BuyButton = ({ className = "" }) => (open ? (
    <button onClick={() => setBuying(true)} className={`inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#E07A1F] hover:bg-[#c66c1a] text-white rounded-md font-medium ${className}`} data-testid="event-buy">
      <Ticket className="w-4 h-4" /> Buy tickets
    </button>
  ) : (
    <div className={`px-5 py-3 rounded-md text-sm font-medium text-center bg-stone-100 text-stone-500 ${className}`} data-testid="event-closed">
      {past ? "This event has ended" : hasTickets ? "Tickets aren't on sale right now" : "Registration details coming soon"}
    </div>
  ));

  return (
    <div className="bg-cream" data-testid="event-page">
      {/* Picture */}
      <div className="relative h-64 md:h-[26rem] bg-stone-900">
        <img src={e.image_url || EVENT_FALLBACK} alt="" onError={(ev) => { if (ev.currentTarget.src !== EVENT_FALLBACK) ev.currentTarget.src = EVENT_FALLBACK; }}
          className="absolute inset-0 w-full h-full object-cover opacity-90" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/10" />
        <div className="absolute inset-x-0 top-5 max-w-6xl mx-auto px-6">
          <Link to={past ? "/events/past" : "/events/upcoming"} className="inline-flex items-center gap-1.5 text-sm text-white/90 hover:text-white bg-black/30 backdrop-blur px-3 py-1.5 rounded-full">
            <ArrowLeft className="w-4 h-4" /> {past ? "Past events" : "All events"}
          </Link>
        </div>
        <div className="absolute inset-x-0 bottom-0 max-w-6xl mx-auto px-6 pb-7">
          {e.category && <span className="inline-block bg-white/95 text-[#8B1A1A] text-xs font-semibold px-2.5 py-1 rounded-md mb-3">{e.category}</span>}
          <h1 className="font-display text-3xl md:text-5xl text-white leading-tight" data-testid="event-title">{e.title}</h1>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-10 grid lg:grid-cols-[1fr_340px] gap-10">
        {/* Details */}
        <div className="space-y-9 min-w-0">
          {/* Old-site events' summary is the start of the long text; don't show it twice */}
          {e.description && !(e.long_description || "").replace(/\s+/g, " ").startsWith(e.description.replace(/\s+/g, " ").slice(0, 80)) && (
            <p className="text-lg text-stone-700 leading-relaxed">{e.description}</p>
          )}
          {e.long_description && e.long_description !== e.description && (
            <section>
              <h2 className="font-display text-2xl text-[#8B1A1A] mb-3">About this event</h2>
              <div className="text-stone-700 leading-relaxed whitespace-pre-line" data-testid="event-about">{e.long_description}</div>
            </section>
          )}
          {(e.highlights || []).length > 0 && (
            <section>
              <h2 className="font-display text-2xl text-[#8B1A1A] mb-3">Highlights</h2>
              <ul className="grid sm:grid-cols-2 gap-2">
                {e.highlights.map((h) => <li key={h} className="flex gap-2 bg-white border border-stone-200 rounded-lg px-3 py-2 text-sm text-stone-700"><Sparkles className="w-4 h-4 text-[#E07A1F] shrink-0 mt-0.5" /> {h}</li>)}
              </ul>
            </section>
          )}
          {(e.schedule || []).length > 0 && (
            <section>
              <h2 className="font-display text-2xl text-[#8B1A1A] mb-3">Schedule</h2>
              <ol className="border-l-2 border-amber-200 pl-5 space-y-4">
                {e.schedule.map((s, i) => (
                  <li key={i} className="relative">
                    <span className="absolute -left-[27px] top-1.5 w-3 h-3 rounded-full bg-[#E07A1F]" />
                    <div className="text-xs text-stone-500">{[s.day, s.time].filter(Boolean).join(" · ")}</div>
                    <div className="font-medium text-stone-900">{s.title}</div>
                    {s.location_or_link && <div className="text-sm text-stone-600">{s.location_or_link}</div>}
                  </li>
                ))}
              </ol>
            </section>
          )}
          {hasTickets && (
            <section data-testid="event-tickets">
              <div className="flex items-end justify-between gap-3 flex-wrap mb-3">
                <h2 className="font-display text-2xl text-[#8B1A1A]">Tickets</h2>
                {period && <span className="text-xs font-medium bg-[#E07A1F]/10 text-[#9a4f0c] px-2.5 py-1 rounded-full">{period.name} pricing{period.end ? ` until ${when(period.end)}` : ""}</span>}
              </div>
              <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-100">
                {rows.map((t) => (
                  <div key={t.id} className="p-4 flex gap-4 items-start flex-wrap" data-testid={`event-ticket-${t.id}`}>
                    <div className="flex-1 min-w-[12rem]">
                      <div className="font-medium text-stone-900">{t.name}{t.membersOnly && <span className="ml-2 text-[11px] text-[#8B1A1A] bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">Members only</span>}</div>
                      {t.description && <div className="text-sm text-stone-500">{t.description}</div>}
                      {(t.soldOut || t.left != null) && <div className="text-xs mt-1 text-stone-500">{t.soldOut ? "Sold out" : `${t.left} left`}</div>}
                    </div>
                    <div className="text-right text-sm space-y-0.5">
                      {t.mem < t.nm ? (
                        <>
                          <div><span className="text-stone-500">Members</span> <b className="text-[#8B1A1A]">{money(t.mem)}</b></div>
                          <div><span className="text-stone-500">Non-members</span> <b>{money(t.nm)}</b></div>
                        </>
                      ) : <div><b className="text-stone-900">{money(t.nm)}</b></div>}
                      {t.child != null && <div className="text-xs text-violet-700">Children 3–11: {money(t.child)}</div>}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-stone-500 mt-2">Children under 3 are free. Child prices apply to family members verified on your account. Sponsors: enter your sponsor code at checkout.</p>
            </section>
          )}
        </div>

        {/* When and where, and the button */}
        <aside className="lg:sticky lg:top-28 self-start space-y-4">
          <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4 shadow-sm">
            <div className="flex gap-3"><Calendar className="w-5 h-5 text-[#8B1A1A] shrink-0" /><div><div className="font-medium text-stone-900">{e.date}</div>{e.time && <div className="text-sm text-stone-600 flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {e.time}</div>}</div></div>
            {e.venue && e.event_format !== "online" && (
              <div className="flex gap-3"><MapPin className="w-5 h-5 text-[#8B1A1A] shrink-0" /><div className="min-w-0"><div className="text-stone-800">{e.venue}</div>
                {mapUrl && <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-[#8B1A1A] underline">Open in Google Maps</a>}</div></div>
            )}
            {online && <div className="flex gap-3"><Video className="w-5 h-5 text-[#8B1A1A] shrink-0" /><div className="text-stone-800">{e.event_format === "hybrid" ? "In person and online" : "Online event"}<div className="text-xs text-stone-500">The link is sent with your tickets.</div></div></div>}
            {Number(e.capacity) > 0 && <div className="flex gap-3"><Users className="w-5 h-5 text-[#8B1A1A] shrink-0" /><div className="text-stone-800">Up to {e.capacity} guests</div></div>}
            <BuyButton className="w-full" />
            <button onClick={share} className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-stone-300 hover:border-[#8B1A1A] rounded-md text-sm" data-testid="event-share">
              {copied ? <><Check className="w-4 h-4 text-green-700" /> Link copied</> : <><Share2 className="w-4 h-4" /> Share this event</>}
            </button>
          </div>
        </aside>
      </div>

      {/* Phones: keep the button in reach */}
      {open && (
        <div className="lg:hidden sticky bottom-0 z-30 bg-white/95 backdrop-blur border-t border-stone-200 px-4 py-3">
          <BuyButton className="w-full" />
        </div>
      )}

      {buying && <TicketPurchaseModal event={e} onClose={() => setBuying(false)} />}
    </div>
  );
}
