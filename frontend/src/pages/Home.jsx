import React, { useEffect, useState } from "react";
import { isEventOver } from "../components/EventsCalendar";
import useMembershipCta from "../components/useMembershipCta";
import { Link } from "react-router-dom";
import HomeHero from "../components/HomeHero";
import { Calendar, MapPin, ArrowRight, Quote, Sparkles, Star, Ticket, UserPlus, Handshake, Store, Camera } from "lucide-react";
import Mandala from "../components/Mandala";
import { useSiteSettings } from "../api/SiteSettingsContext";
import { useMemberAuth } from "../api/MemberAuthContext";
import { apiClient } from "../api/client";
import TicketPurchaseModal from "../components/TicketPurchaseModal";
import HomeMagazine from "../components/HomeMagazine";
import { CategoryPill, ListingPhoto, ago, listingPath, meta } from "../components/ClassifiedParts";

const SectionHeader = ({ eyebrow, title, subtitle, center = false }) => (
  <div className={`mb-10 ${center ? "text-center mx-auto max-w-3xl" : ""}`}>
    <div className={`flex items-center gap-2 mb-3 ${center ? "justify-center" : ""}`}>
      <span className="h-px w-8 bg-[#E07A1F]" />
      <span className="font-cinzel text-xs tracking-[0.28em] text-[#8B1A1A]">{eyebrow}</span>
      <span className="h-px w-8 bg-[#E07A1F]" />
    </div>
    <h2 className="font-display text-4xl md:text-5xl text-stone-900 leading-tight">{title}</h2>
    {subtitle && <p className="mt-3 text-stone-600 font-serif text-lg leading-relaxed">{subtitle}</p>}
  </div>
);

export default function Home() {
  const s = useSiteSettings();
  const cta = useMembershipCta(s.home_hero_cta_primary || "Become a Member");
  const isMember = cta.state === "member" || cta.state === "pending";
  const [events, setEvents] = useState([]);
  const [gallery, setGallery] = useState([]);
  const [sponsors, setSponsors] = useState([]);
  const [classifieds, setClassifieds] = useState([]);
  const [features, setFeatures] = useState([]);
  const [testimonials, setTestimonials] = useState([]);
  const [eventCategories, setEventCategories] = useState([]);
  const [activeTicketEvent, setActiveTicketEvent] = useState(null);

  useEffect(() => {
    // Featured events for the home page (admin-controlled via "featured" flag on Event)
    apiClient.get("/events?featured=true&limit=6")
      .then((r) => setEvents(Array.isArray(r.data) ? r.data.filter((e) => !isEventOver(e)) : []))
      .catch(() => setEvents([]));
    apiClient.get("/gallery")
      .then((r) => setGallery(Array.isArray(r.data) ? r.data : []))
      .catch(() => setGallery([]));
    apiClient.get("/sponsors")
      .then((r) => setSponsors(Array.isArray(r.data) ? r.data : []))
      .catch(() => setSponsors([]));
    apiClient.get("/feature-highlights")
      .then((r) => setFeatures(Array.isArray(r.data) ? r.data : []))
      .catch(() => setFeatures([]));
    apiClient.get("/testimonials")
      .then((r) => setTestimonials(Array.isArray(r.data) ? r.data : []))
      .catch(() => setTestimonials([]));
    apiClient.get("/event-categories")
      .then((r) => setEventCategories(Array.isArray(r.data) ? r.data : []))
      .catch(() => setEventCategories([]));
  }, []);

  // Listings are for signed-in accounts
  const { isAuthed } = useMemberAuth();
  useEffect(() => {
    if (!isAuthed) { setClassifieds([]); return; }
    apiClient.get("/classifieds").then((r) => setClassifieds(Array.isArray(r.data) ? r.data : [])).catch(() => setClassifieds([]));
  }, [isAuthed]);

  // Compute "years of service" from Stat 1 if it looks like a year, else from 1967
  const founded = parseInt(s.home_stat_1_value, 10);
  const yearsOfService = !isNaN(founded) && founded > 1900 && founded < 2100
    ? new Date().getFullYear() - founded
    : new Date().getFullYear() - 1967;
  return (
    <>
      <HomeHero />

      {/* Upcoming events — placed at top so visitors immediately see what's happening */}
      <section className="py-16 bg-white" data-testid="home-upcoming-events">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex items-end justify-between flex-wrap gap-4 mb-10">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="h-px w-8 bg-[#E07A1F]" />
                <span className="font-cinzel text-xs tracking-[0.28em] text-[#8B1A1A]">SAVE THE DATE</span>
              </div>
              <h2 className="font-display text-4xl md:text-5xl text-stone-900">Upcoming Events</h2>
            </div>
            <Link to="/events/upcoming" className="inline-flex items-center gap-1 text-[#8B1A1A] hover:text-[#E07A1F] font-medium" data-testid="home-view-all-events">View calendar <ArrowRight className="w-4 h-4" /></Link>
          </div>
          {events.length === 0 ? (
            <div className="text-center py-10 text-stone-500 border border-dashed border-stone-300 rounded-xl" data-testid="home-events-empty">
              No featured events yet. Mark an event as <strong>Featured</strong> in the admin panel to showcase it here.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {events.slice(0, 6).map((e) => {
                const hasTickets = Array.isArray(e.ticket_types) && e.ticket_types.length > 0;
                const minPrice = hasTickets ? Math.min(...e.ticket_types.map((t) => Number(t.price || 0))) : null;
                return (
                  <div key={e.id} className="card-hover bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col" data-testid={`home-event-${e.slug || e.id}`}>
                    <div className="relative h-48 overflow-hidden">
                      <Link to={`/event/${e.slug || e.id}`} aria-label={e.title}>
                        <img src={e.image_url || "https://images.unsplash.com/photo-1605302977140-6572a4421aef?crop=entropy&cs=srgb&fm=jpg&q=85&w=1600"} alt={e.title} className="w-full h-full object-cover hover:scale-105 transition duration-700" />
                      </Link>
                      {e.category && <div className="absolute top-3 left-3 bg-white rounded-md px-2.5 py-1 text-[#8B1A1A] text-xs font-semibold">{e.category}</div>}
                      {hasTickets && (
                        <div className="absolute bottom-3 left-3 bg-[#E07A1F] text-white rounded-md px-2.5 py-1 text-xs font-medium flex items-center gap-1">
                          <Ticket className="w-3.5 h-3.5" /> From ${Number.isFinite(minPrice) ? minPrice.toFixed(0) : "0"}
                        </div>
                      )}
                      {e.registration_open && !hasTickets && (
                        <div className="absolute top-3 right-3 bg-[#E07A1F] text-white rounded-md px-2 py-1 text-[10px] font-cinzel tracking-wider">OPEN</div>
                      )}
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <h3 className="font-display text-xl text-stone-900 mb-2"><Link to={`/event/${e.slug || e.id}`} className="hover:text-[#8B1A1A]">{e.title}</Link></h3>
                      <div className="flex items-center gap-3 text-xs text-stone-500 mb-3 flex-wrap">
                        {e.date && <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {e.date}</span>}
                        {e.venue && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {e.venue.split(",")[0]}</span>}
                      </div>
                      <p className="text-sm text-stone-600 line-clamp-2 mb-4 flex-1">{e.description}</p>
                      <div className="flex items-center justify-between mt-auto">
                        <Link to="/events/upcoming" className="text-sm font-medium text-[#8B1A1A] inline-flex items-center gap-1 hover:text-[#E07A1F]" data-testid={`home-event-details-${e.slug || e.id}`}>Details <ArrowRight className="w-3.5 h-3.5" /></Link>
                        {hasTickets && e.registration_open && (
                          <button
                            onClick={() => setActiveTicketEvent(e)}
                            className="px-3.5 py-2 bg-[#E07A1F] hover:bg-[#c66c1a] text-white text-xs rounded-md font-medium transition inline-flex items-center gap-1.5"
                            data-testid={`home-buy-tickets-${e.slug || e.id}`}
                          >
                            <Ticket className="w-3.5 h-3.5" /> Buy Tickets
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Join · Support · Community */}
      <section className="pb-16 bg-white" data-testid="home-pathways">
        <div className="max-w-7xl mx-auto px-6 grid md:grid-cols-3 gap-5">
          {[
            isMember
              ? { to: "/member/dashboard", icon: UserPlus, eyebrow: "MEMBERSHIP", title: "Your membership", text: "See your membership, family, tickets and renewal date on your dashboard.", cta: "Open my dashboard" }
              : { to: cta.to, icon: UserPlus, eyebrow: "MEMBERSHIP", title: cta.state === "expired" ? "Renew your membership" : cta.state === "free" ? "Upgrade your membership" : "Join India Club", text: "Member pricing on every event, voting rights and a 1000+ family community.", cta: cta.label },
            { to: "/sponsorship/become-sponsor", icon: Handshake, eyebrow: "SPONSOR", title: "Support the community", text: "Annual Platinum, Gold, Silver and Bronze sponsorships for local businesses.", cta: "Become a sponsor" },
            { to: "/business-directory", icon: Store, eyebrow: "COMMUNITY", title: "Classifieds & directory", text: "Find community businesses, services, housing and more.", cta: "Explore community", extra: { to: "/classified", label: "Classifieds" } },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <div key={t.to} className="p-7 rounded-2xl border border-amber-100 bg-cream flex flex-col" data-testid={`pathway-${t.eyebrow.toLowerCase()}`}>
                <div className="w-12 h-12 rounded-xl bg-[#8B1A1A] flex items-center justify-center mb-4"><Icon className="w-6 h-6 text-amber-100" /></div>
                <div className="font-cinzel text-[10px] tracking-[0.25em] text-[#E07A1F]">{t.eyebrow}</div>
                <h3 className="font-display text-2xl text-stone-900 mt-1 mb-2">{t.title}</h3>
                <p className="text-sm text-stone-600 flex-1">{t.text}</p>
                <div className="mt-5 flex items-center gap-4 text-sm font-medium">
                  <Link to={t.to} className="inline-flex items-center gap-1 text-[#8B1A1A] hover:text-[#E07A1F]">{t.cta} <ArrowRight className="w-4 h-4" /></Link>
                  {t.extra && <Link to={t.extra.to} className="text-stone-600 hover:text-[#8B1A1A]">{t.extra.label}</Link>}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Welcome */}
      <section className="relative pt-24 pb-20 bg-cream">
        <Mandala className="absolute -left-32 top-10 w-[400px] h-[400px]" color="#8B1A1A" opacity={0.06} />
        <div className="max-w-6xl mx-auto px-6 grid lg:grid-cols-2 gap-12 items-center relative">
          <div>
            <SectionHeader eyebrow="WELCOME" title="A Home Away From Home" />
            <p className="text-stone-700 leading-relaxed mb-5" data-testid="home-about-intro">
              {s.about_mission}
            </p>
            <p className="text-stone-700 leading-relaxed mb-5">
              {s.about_history}
            </p>
            <p className="text-stone-700 leading-relaxed mb-7">
              ICGD is a membership-based and member-run organization. As a member you will network with hundreds of families who share Asian Indian heritage, and attend all our cultural events and concerts at member pricing.
            </p>
            <div className="flex gap-3">
              <Link to="/about/mission" className="px-6 py-3 bg-[#8B1A1A] hover:bg-[#6f1414] text-amber-50 rounded-md font-medium transition">Our Mission</Link>
              <Link to="/about/executive-committee" className="px-6 py-3 border-2 border-[#8B1A1A] text-[#8B1A1A] hover:bg-[#8B1A1A] hover:text-amber-50 rounded-md font-medium transition">Meet The Team</Link>
            </div>
          </div>
          <div className="relative">
            <div className="absolute -inset-3 bg-[#E07A1F]/15 rounded-2xl -rotate-2" />
            <img src="https://images.unsplash.com/photo-1605292356183-a77d0a9c9d1d?crop=entropy&cs=srgb&fm=jpg&q=85&w=1600" alt="Cultural performance" className="relative rounded-2xl shadow-2xl w-full object-cover h-[520px]" />
            <div className="absolute -bottom-6 -left-6 bg-white rounded-xl shadow-xl px-5 py-4 border border-amber-100">
              <div className="font-display text-3xl text-[#8B1A1A]" data-testid="home-years-badge">{yearsOfService}<span className="text-[#E07A1F]">+</span></div>
              <div className="font-cinzel text-[10px] tracking-[0.2em] text-stone-500">YEARS OF SERVICE</div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Cards */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-6">
          <SectionHeader center eyebrow="GET INVOLVED" title="Be Part of the Community" subtitle="Become a member, sponsor, or donor — every contribution helps us celebrate our heritage and serve the community." />
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6" data-testid="home-features">
            {features.map((f) => (
              <Link to={f.link || "/"} key={f.id} className="group card-hover bg-white rounded-2xl overflow-hidden border border-stone-200 block">
                <div className="relative h-44 overflow-hidden">
                  {f.image_url && <img src={f.image_url} alt={f.title} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4">
                    <span className="inline-block px-2 py-0.5 text-[10px] font-cinzel tracking-[0.2em] rounded" style={{ background: f.accent || "#8B1A1A", color: "#fff" }}>FEATURED</span>
                  </div>
                </div>
                <div className="p-6">
                  <h3 className="font-display text-xl text-stone-900 mb-2">{f.title}</h3>
                  <p className="text-sm text-stone-600 leading-relaxed mb-4">{f.description}</p>
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-[#8B1A1A] group-hover:text-[#E07A1F] transition">
                    {f.cta || "Learn More"} <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition" />
                  </span>
                </div>
              </Link>
            ))}
            {features.length === 0 && (
              <div className="col-span-full text-center text-stone-500 py-6 border border-dashed border-stone-300 rounded-xl" data-testid="home-features-empty">
                No featured tiles yet. Add them in Admin → Feature Tiles.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Event Categories */}
      <section className="py-20 bg-deepcream relative overflow-hidden">
        <Mandala className="absolute -right-40 top-10 w-[500px] h-[500px]" color="#8B1A1A" opacity={0.07} />
        <div className="max-w-7xl mx-auto px-6 relative">
          <SectionHeader eyebrow="OUR PROGRAMS" title="Signature Cultural Events" subtitle="From Diwali to DIFI, sports leagues to Golden Jewels gatherings — there is something for every family member, year-round." />
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5" data-testid="home-event-categories">
            {eventCategories.slice(0, 8).map((e) => (
              <Link to={`/events/${e.slug}`} key={e.slug} className="group relative h-72 rounded-xl overflow-hidden card-hover">
                {e.image_url && <img src={e.image_url} alt={e.name} className="absolute inset-0 w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                <div className="absolute top-4 left-4 w-12 h-12 rounded-full flex items-center justify-center" style={{ background: e.color || "#8B1A1A" }}>
                  <Sparkles className="w-5 h-5 text-white" />
                </div>
                <div className="absolute bottom-0 left-0 right-0 p-5 text-white">
                  <div className="font-cinzel text-[10px] tracking-[0.22em] text-amber-200 mb-1">{(e.tagline || "").toUpperCase()}</div>
                  <h3 className="font-display text-2xl mb-1">{e.name}</h3>
                  <p className="text-xs text-amber-50/80 line-clamp-2">{e.description}</p>
                </div>
              </Link>
            ))}
            {eventCategories.length === 0 && (
              <div className="col-span-full text-center text-stone-500 py-6 border border-dashed border-stone-300 rounded-xl" data-testid="home-event-categories-empty">
                No event categories yet. Add them in Admin → Event Pages.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Community stories */}
      <section className="py-20 bg-[#1a0e0a] text-amber-50 relative overflow-hidden" data-testid="home-stories">
        <Mandala className="absolute -left-40 -bottom-20 w-[500px] h-[500px]" color="#E07A1F" opacity={0.12} />
        <div className="max-w-7xl mx-auto px-6 relative">
          <div className="flex items-center gap-2 mb-3">
            <span className="h-px w-8 bg-[#E07A1F]" />
            <span className="font-cinzel text-xs tracking-[0.28em] text-[#E07A1F]">COMMUNITY STORIES</span>
          </div>
          <h2 className="font-display text-4xl md:text-5xl mb-10">Celebrating our people</h2>
          <div className="grid md:grid-cols-3 gap-5">
            {[
              { slug: "golden-jewels", to: "/events/golden-jewels", title: "Golden Jewels", text: "Honouring our seniors and the generation that built this community." },
              { slug: "rising-stars", to: "/events/rising-stars", title: "Rising Stars", text: "Showcasing the talent and achievements of our youth." },
              { slug: "photos", to: "/gallery", title: "Photos", text: "Moments from Diwali, DIFI, picnics and more." },
            ].map((st) => {
              const catImg = eventCategories.find((c) => c.slug === st.slug)?.image_url;
              const img = st.slug === "photos" ? gallery[0]?.image_url : catImg;
              return (
                <Link key={st.slug} to={st.to} className="group relative h-64 rounded-2xl overflow-hidden border border-amber-100/10" data-testid={`story-${st.slug}`}>
                  {img ? <img src={img} alt="" className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition duration-700" /> : <div className="absolute inset-0 bg-[#8B1A1A]" />}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                  <div className="absolute bottom-0 p-6">
                    {st.slug === "photos" && <Camera className="w-5 h-5 text-[#E07A1F] mb-2" />}
                    <h3 className="font-display text-2xl text-amber-100">{st.title}</h3>
                    <p className="text-sm text-amber-50/80 mt-1">{st.text}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <HomeMagazine />

      {/* Latest Classifieds */}
      <section className="py-20 bg-cream">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex items-end justify-between flex-wrap gap-4 mb-10">
            <SectionHeader eyebrow="COMMUNITY" title="Latest Classifieds" />
            <Link to="/classified" className="inline-flex items-center gap-1 text-[#8B1A1A] hover:text-[#E07A1F] font-medium">Browse all <ArrowRight className="w-4 h-4" /></Link>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5" data-testid="home-classifieds">
            {classifieds.slice(0, 6).map((c) => (
              <Link key={c.id} to={listingPath(c)} className="flex gap-4 p-4 bg-white rounded-xl border border-stone-200 card-hover">
                {c.thumb_url && <ListingPhoto c={c} className="w-28 aspect-[4/3] rounded-lg shrink-0" />}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2"><CategoryPill c={c} /><span className="text-xs text-stone-500">{ago(c.created_at)}</span></div>
                  <h4 className="font-semibold text-stone-900 mt-2 leading-snug line-clamp-2">{c.title}</h4>
                  <p className="text-sm text-stone-600 mt-1">{meta([c.location, c.price])}</p>
                </div>
              </Link>
            ))}
            {!isAuthed && (
              <div className="col-span-full text-center bg-white border border-stone-200 rounded-xl px-6 py-10" data-testid="home-classifieds-gate">
                <p className="text-lg font-semibold text-stone-900">Rooms, rides, tutors, furniture, jobs and more</p>
                <p className="mt-1.5 text-stone-600">Log in or create a free account to see what the community is sharing.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Link to="/login?next=%2Fclassified&mode=signup" className="px-6 py-3 bg-[#8B1A1A] hover:bg-[#6f1414] text-amber-50 rounded-md font-medium">Create a free account</Link>
                  <Link to="/login?next=%2Fclassified" className="px-6 py-3 border-2 border-[#8B1A1A] text-[#8B1A1A] rounded-md font-medium">Log in</Link>
                </div>
              </div>
            )}
            {isAuthed && classifieds.length === 0 && (
              <div className="col-span-full text-center text-stone-600 py-8 border border-dashed border-stone-300 rounded-xl" data-testid="home-classifieds-empty">
                No listings yet. <Link to="/classified/post-ad" className="font-semibold text-[#8B1A1A] underline underline-offset-2">Post the first one</Link>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Sponsors marquee */}
      <section className="py-16 bg-white border-y border-amber-100">
        <div className="max-w-7xl mx-auto px-6">
          <SectionHeader center eyebrow="PROUD PARTNERS" title="Our Sponsors & Well Wishers" />
          <div className="relative overflow-hidden" data-testid="home-sponsors">
            {sponsors.length === 0 ? (
              <div className="text-center text-stone-500 py-6" data-testid="home-sponsors-empty">
                No sponsors yet. Add them in the admin panel to feature their logos here.
              </div>
            ) : (
              <div className="flex gap-12 animate-marquee" style={{ width: "max-content" }}>
                {[...sponsors, ...sponsors].map((sp, i) => (
                  <div key={i} className="h-20 w-36 flex items-center justify-center bg-stone-50 rounded-lg border border-stone-100 grayscale hover:grayscale-0 transition">
                    {sp.logo_url ? (
                      <img src={sp.logo_url} alt={sp.name} className="max-h-14 max-w-[120px] object-contain" onError={(e) => (e.target.style.display = "none")} />
                    ) : (
                      <span className="text-xs font-medium text-stone-700 px-2 text-center">{sp.name}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="text-center mt-10">
            <Link to="/sponsorship/become-sponsor" className="inline-block px-7 py-3 bg-[#E07A1F] hover:bg-[#c66c1a] text-white rounded-md font-medium transition">Become a Sponsor</Link>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="py-20 bg-deepcream">
        <div className="max-w-6xl mx-auto px-6">
          <SectionHeader center eyebrow="VOICES OF OUR COMMUNITY" title="What Our Patrons Say" />
          <div className="grid md:grid-cols-3 gap-6" data-testid="home-testimonials">
            {testimonials.slice(0, 3).map((t) => (
              <div key={t.id} className="bg-white p-7 rounded-xl border border-amber-100 relative card-hover">
                <Quote className="absolute top-5 right-5 w-7 h-7 text-[#E07A1F]/30" />
                <div className="flex gap-0.5 text-[#E07A1F] mb-3">
                  {Array.from({ length: Math.max(1, Math.min(5, t.rating || 5)) }).map((_, i) => <Star key={i} className="w-4 h-4 fill-current" />)}
                </div>
                <p className="text-stone-700 leading-relaxed mb-5 font-serif text-base italic">&ldquo;{t.body}&rdquo;</p>
                <div className="font-display text-lg text-[#8B1A1A]">{t.name}</div>
                {t.date && <div className="text-xs text-stone-500">{t.date}</div>}
              </div>
            ))}
            {testimonials.length === 0 && (
              <div className="col-span-full text-center text-stone-500 py-6 border border-dashed border-stone-300 rounded-xl" data-testid="home-testimonials-empty">
                No testimonials yet. Add them in Admin → Testimonials.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 bg-[#8B1A1A] relative overflow-hidden">
        <Mandala className="absolute -right-32 -top-20 w-[500px] h-[500px]" color="#FFD89B" opacity={0.18} />
        <div className="max-w-4xl mx-auto px-6 text-center text-amber-50 relative">
          <div className="font-cinzel text-xs tracking-[0.3em] text-[#E07A1F] mb-4">JOIN OUR FAMILY</div>
          <h2 className="font-display text-4xl md:text-5xl mb-5" data-testid="home-cta-title">{s.home_why_join_title}</h2>
          <p className="text-amber-50/80 font-serif text-lg leading-relaxed mb-8" data-testid="home-cta-text">{s.home_why_join_text}</p>
          <div className="flex flex-wrap gap-3 justify-center">
            <Link to={cta.to} className="px-7 py-3.5 bg-[#E07A1F] hover:bg-[#c66c1a] text-white rounded-md font-medium transition">{cta.label}</Link>
            <Link to="/sponsorship/donate" className="px-7 py-3.5 bg-white/10 backdrop-blur border border-amber-100/30 hover:bg-white/20 text-amber-50 rounded-md font-medium transition">Donate</Link>
          </div>
        </div>
      </section>

      {activeTicketEvent && (
        <TicketPurchaseModal
          event={activeTicketEvent}
          onClose={() => setActiveTicketEvent(null)}
          onSuccess={() => setActiveTicketEvent(null)}
        />
      )}
    </>
  );
}
