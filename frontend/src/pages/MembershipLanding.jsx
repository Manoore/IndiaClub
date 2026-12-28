import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiClient } from "../api/client";
import { fmtLongDate } from "../components/MembershipTermNote";
import { isHidden } from "../components/PageGuard";
import { useSiteSettings } from "../api/SiteSettingsContext";

// The main Membership page: plans, comparison and common questions (team design, December 2026).
// Prices come from Admin > Membership Plans; the wording below is the page's own.
const CARDS = [
  { slug: "student", name: "Student", price: 20, text: "For students.", tickets: "you", join: "Join as a Student" },
  { slug: "individual", name: "Individual", price: 30, text: "For one adult who wants the full member experience.", tickets: "you", join: "Join as Individual" },
  { slug: "family", name: "Family", price: 50, text: "For you, your spouse and your children under 21.", tickets: "your whole verified family", join: "Join as a Family", popular: true },
  { slug: "business", name: "Business", price: 250, text: "For local business owners. Includes a Family membership.", tickets: "your family plus 4 named guests at every event", join: "Join as a Business" },
];
const yes = "✓";
const none = "—";
const ROWS = [
  ["Member pricing on event tickets", "Non-member price", "You", "You", "Your family", "Family + 4 guests"],
  ["Tickets and QR codes saved in your account", yes, yes, yes, yes, yes],
  ["Vibrant Dayton magazine (quarterly, online and PDF)", yes, yes, yes, yes, <><Mark v={yes} /><br /><span className="text-[13px] font-semibold">+ free business feature every 2 years</span></>],
  ["Classified ads", "Browse and contact", "1 free entry", "1 free entry", "1 free entry", <b className="font-semibold">1 free multi-line entry with a photo</b>],
  ["Directory listing", none, "Member Directory", "Member Directory", "Member Directory", <b className="font-semibold">Business Directory</b>],
  ["Ads in Vibrant Dayton", none, "10% off", "10% off", "15% off", <b className="font-semibold">Free ½ page</b>],
  ["Table at events", none, "10% off", "10% off", "15% off", <b className="font-semibold">30% off</b>],
  ["How to pay", "Free", "Card online", "Card online", "Card online", "Card or check"],
];
const QUESTIONS = [
  ["Who counts as family?", "Your spouse and children under 21. Add them once in your account and we verify them, then book named tickets for everyone in one checkout."],
  ["Can I bring guests?", "Always. Parents, relatives and friends are welcome at the non-member price, booked in the same order as your family."],
  ["How do Business guests work?", "Business members name up to 4 extra people at member price for each event. Unused places don't carry over."],
  ["How do I pay?", "By card online, and your membership is active right away. Business members may also pay by check; we activate it once the check arrives."],
  ["Honorary membership", <>Awarded by the Executive Committee to people who have served our community. Nominations go to <a href="mailto:president@indiaclubdayton.org" className="text-[#7A1C1C] underline underline-offset-2 break-words">president@indiaclubdayton.org</a>.</>],
  ["Where does my membership go?", "Into our cultural programs, scholarships and community service. India Club is a 501(c)(3) nonprofit, EIN 31-1184659."],
];

function Mark({ v }) {
  if (v === yes) return <span className="text-[#7A1C1C]" role="img" aria-label="Included">✓</span>;
  if (v === none) return <span className="text-[#A39587]" role="img" aria-label="Not included">—</span>;
  return v;
}

const label = "text-[13px] tracking-[2px] uppercase font-semibold";
const wrap = "max-w-[1120px] mx-auto";
const gold = "inline-flex items-center justify-center rounded-lg bg-[#E9C77B] hover:bg-[#F1D696] text-[#3A1A0A] font-semibold text-base transition-colors";
const outline = "border border-[#7A1C1C] text-[#7A1C1C] hover:bg-[#7A1C1C] hover:text-white";
const h2 = "font-display font-semibold text-[#7A1C1C]";

export default function MembershipLanding({ plans, authState, onJoin, banner }) {
  const navigate = useNavigate();
  const { isAuthed, member } = authState;
  const [promo, setPromo] = useState(null);
  const { hidden_pages: off } = useSiteSettings();
  const questions = QUESTIONS.filter(([q]) => q !== "Honorary membership" || !isHidden("/membership/honorary", off));
  const mem = (isAuthed && member?.membership) || {};
  const paidActive = mem.status === "active" && mem.plan && mem.plan !== "free";
  const regular = plans.find((p) => p.slug === "regular");
  const business = plans.find((p) => p.slug === "business");
  const free = plans.find((p) => p.slug === "free");
  const multi = plans.find((p) => p.slug === "extended")?.tiers || [];
  const tier = (slug) => regular?.tiers?.find((t) => t.slug === slug);

  useEffect(() => {
    if (paidActive) { setPromo(null); return; }
    apiClient.get("/membership/quote", { params: { plan: "regular", tier: "family" } })
      .then((r) => setPromo(r.data?.rule === "promotion" && r.data.promotion_ends ? r.data : null)).catch(() => setPromo(null));
  }, [paidActive]);

  const action = (c) => {
    const current = mem.plan && (mem.tier === c.slug || (c.slug === "business" && mem.plan === "business"));
    if (current && mem.status === "active") return { text: "Your current plan", disabled: true };
    if (current && mem.status === "pending") return { text: "Waiting for payment", go: () => navigate("/member/dashboard") };
    // Switching type within the annual plan costs only the difference
    if (paidActive && mem.plan === "regular") return { text: `Switch to ${c.name}`, go: () => navigate(`/member/dashboard#change-type?tier=${c.slug}`) };
    const t = tier(c.slug);
    if (t) return { text: c.join, go: () => onJoin({ ...regular, tier: t.slug, price: t.price }) };
    if (c.slug === "business" && business) return { text: c.join, go: () => onJoin({ ...business, tier: "business" }) };
    return { text: c.join, disabled: true };
  };
  const become = () => {
    if (paidActive) navigate("/member/dashboard");
    else if (regular) onJoin({ ...regular, tier: undefined });
    else document.getElementById("plans")?.scrollIntoView({ behavior: "smooth" });
  };
  const becomeText = paidActive ? "Go to my dashboard" : "Become a member";
  const years = (slug, y) => multi.find((t) => t.slug === slug)?.term_years || y;
  const price = (slug, p) => multi.find((t) => t.slug === slug)?.price ?? p;

  return (
    <div className="-mb-24 pb-24 bg-[#FBF7F1] text-[#2A221D]" data-testid="membership-landing">
      <section className="bg-[#7A1C1C] text-[#FBF3E6] px-6 pt-16 pb-[72px] sm:pt-[88px] sm:pb-24">
        <div className={`${wrap} flex flex-col gap-[22px]`}>
          <p className="text-[13px] tracking-[3px] uppercase font-semibold text-[#E9C77B] leading-relaxed">Membership · India Club of Greater Dayton</p>
          <h1 className="font-display font-semibold leading-[1.08] max-w-[820px]" style={{ fontSize: "clamp(40px, 5.4vw, 64px)" }}>Belong to Dayton's Indian community</h1>
          <p className="text-[17px] sm:text-[19px] leading-[1.6] max-w-[660px] text-[#F2E4D3]">Since 1967, members have kept Diwali, DIFI, Golden Jewels, Rising Stars and the summer picnic alive for more than 1,000 families. Join to get member pricing on every event, discounts on ads and event tables, and a community that feels like home.</p>
          <div className="flex flex-wrap gap-3.5 mt-2">
            <button type="button" onClick={become} className={`${gold} px-[26px] py-3.5`} data-testid="membership-become">{becomeText}</button>
            <a href="#plans" className="inline-flex items-center rounded-lg border border-[#E9C77B] px-[26px] py-3.5 font-medium hover:bg-white/10 transition-colors">Compare plans</a>
          </div>
        </div>
      </section>
      {banner}

      <section id="plans" className="px-6 pt-14 sm:pt-20 pb-10 scroll-mt-20">
        <div className={wrap}>
          <h2 className={`${h2} text-[34px] sm:text-[40px] leading-tight`}>Choose your plan</h2>
          <p className="mt-2.5 text-[17px] leading-relaxed text-[#5C5048] max-w-[640px]">Annual plans, paid securely by card online. Every plan includes member pricing on tickets for the people it covers.</p>
          <div className="mt-9 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {CARDS.map((c) => {
              const a = action(c);
              const t = tier(c.slug);
              return (
                <div key={c.slug} className={`bg-white rounded-[14px] px-6 py-7 flex flex-col gap-4 ${c.popular ? "border-2 border-[#C9962B] shadow-[0_12px_32px_rgba(122,28,28,0.10)]" : "border border-[#E8DFD3]"}`} data-testid={`tier-${c.slug}`}>
                  <div className="flex items-center justify-between gap-2 min-h-[26px]">
                    <h3 className={`${label} ${c.popular ? "text-[#7A1C1C]" : "text-[#7A6D62]"}`}>{c.name}</h3>
                    {c.popular && <span className="rounded-full bg-[#C9962B] text-[#2A1606] text-xs font-semibold px-2.5 py-1 whitespace-nowrap">Most popular</span>}
                  </div>
                  <p className="flex items-baseline gap-1.5"><span className="font-display text-[44px] leading-none font-semibold">${t?.price ?? c.price}</span><span className="text-[#7A6D62]">/ year</span></p>
                  <p className="text-[15px] leading-[1.55] text-[#5C5048]">{c.text}</p>
                  <p className="bg-[#F7F0E6] rounded-lg px-3.5 py-3 text-sm leading-normal"><b className="font-semibold">Member-price tickets:</b> {c.tickets}</p>
                  <button type="button" onClick={a.go} disabled={a.disabled} className={`mt-auto w-full rounded-lg py-3 font-semibold transition-colors ${a.disabled ? "bg-[#EFE7DC] text-[#6F6259] cursor-default" : c.popular ? "bg-[#7A1C1C] text-white hover:bg-[#5A1212]" : outline}`} data-testid={`signup-${c.slug}`}>{a.text}</button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="px-6 pt-2 pb-10" data-testid="free-member-section">
        <div className={`${wrap} bg-[#F3EBDF] border border-dashed border-[#CDBBA6] rounded-[14px] p-6 sm:p-8 grid lg:grid-cols-[1.1fr_1fr_auto] gap-7 lg:gap-12 items-center`}>
          <div>
            <p className={`${label} text-[#7A6D62]`}>Free account</p>
            <h3 className="mt-2.5 font-display font-semibold text-[26px] leading-tight">Not ready to join? Start with a free account.</h3>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#5C5048]">Members save on every ticket and cover their whole family. Upgrade any time from your account.</p>
          </div>
          <ul className="list-disc pl-5 space-y-2 text-[15px] leading-normal">
            <li>Buy event tickets in minutes</li>
            <li>All your tickets and QR codes in one place</li>
            <li>Faster checkout with your details saved</li>
            <li>Browse <Link to="/classified" className="text-[#7A1C1C] underline underline-offset-2">classified ads</Link> and contact sellers</li>
          </ul>
          {isAuthed
            ? <Link to="/member/dashboard" className={`rounded-lg px-[22px] py-3 text-[15px] font-semibold text-center transition-colors ${outline}`}>Go to my account</Link>
            : <button type="button" disabled={!free} onClick={() => onJoin(free)} className={`rounded-lg px-[22px] py-3 text-[15px] font-semibold transition-colors ${outline}`} data-testid="join-free">Create a free account</button>}
        </div>
      </section>

      <section className="px-6 py-10">
        <div className={wrap}>
          <h2 className={`${h2} text-[32px] leading-tight`}>Compare benefits</h2>
          <p className="lg:hidden mt-1.5 text-sm text-[#6F6259]">Swipe the table to see every plan.</p>
          <div className="mt-6 overflow-x-auto bg-white border border-[#E8DFD3] rounded-[14px]" tabIndex={0} role="region" aria-label="Benefits by plan">
            <table className="w-full min-w-[880px] border-collapse text-[15px] table-fixed" data-testid="compare-table">
              <thead>
                <tr className="bg-[#F3EBDF]">
                  <th scope="col" className="w-[30%] text-left px-4 py-3.5 font-semibold sticky left-0 bg-[#F3EBDF]">Benefit</th>
                  {["Free account", "Student", "Individual", "Family", "Business"].map((n) => <th key={n} scope="col" className={`w-[14%] px-3 py-3.5 font-semibold text-center ${n === "Family" ? "bg-[#F1E2C2] text-[#5A1212]" : n === "Free account" ? "text-[#7A6D62]" : ""}`}>{n}</th>)}
                </tr>
              </thead>
              <tbody>
                {ROWS.map(([name, ...cells]) => (
                  <tr key={name} className="border-t border-[#EFE7DC]">
                    <th scope="row" className="text-left font-medium px-4 py-3.5 leading-snug sticky left-0 bg-white">{name}</th>
                    {cells.map((v, i) => <td key={i} className={`px-3 py-3.5 text-center leading-snug ${i === 3 ? `bg-[#FBF4E6] ${name.startsWith("Member pricing") ? "font-semibold" : ""}` : i === 0 ? "text-[#7A6D62]" : ""}`}><Mark v={v} /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="px-6 py-10">
        <div className={`${wrap} grid md:grid-cols-2 gap-5`}>
          {[["silver", "Silver", 5, 200, "Pay for 4 years and get the 5th free. Annual Regular benefits, with no yearly renewal."],
            ["gold", "Gold", 10, 400, "Pay for 8 years and get 2 free. The best value for families who are here to stay."]].map(([slug, name, y, p, text]) => (
            <div key={slug} className="bg-[#2A221D] text-[#F5ECE0] rounded-[14px] p-8" data-testid={`multi-${slug}`}>
              <p className={`${label} text-[#E9C77B]`}>Multi-year · {name}</p>
              <h3 className="mt-3 font-display text-[30px] leading-tight font-semibold">{years(slug, y)} years for ${price(slug, p)}</h3>
              <p className="mt-3 text-[15px] leading-[1.6] text-[#D9CCBD]">{text}</p>
            </div>
          ))}
        </div>
        <div className={`${wrap} mt-4`}><Link to="/membership/extended" className="text-[15px] font-semibold text-[#7A1C1C] underline underline-offset-2">See multi-year plans →</Link></div>
      </section>

      <section className="px-6 pt-12 pb-14">
        <div className={wrap}>
          <h2 className={`${h2} text-[32px] leading-tight`}>Good to know</h2>
          <div className="mt-7 grid sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-7">
            {questions.map(([q, a]) => <div key={q} className="min-w-0"><h3 className="text-[17px] font-semibold">{q}</h3><p className="mt-2 text-[15px] leading-[1.6] text-[#5C5048]">{a}</p></div>)}
          </div>
        </div>
      </section>

      {promo ? (
        <section className="px-6 pb-20" data-testid="membership-promo">
          <div className={`${wrap} bg-[#7A1C1C] text-[#FBF3E6] rounded-[18px] px-6 py-9 sm:px-10 sm:py-12 flex flex-wrap items-center justify-between gap-6`}>
            <div className="flex-[1_1_380px]">
              <h2 className="font-display font-semibold text-[32px] leading-tight">Join by {new Date(`${promo.promotion_ends}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric" })}</h2>
              <p className="mt-2.5 text-[17px] leading-[1.55] text-[#F2E4D3]">Members who join during the {promo.promotion.name.replace(/ Special$/, " special")} stay current through {fmtLongDate(promo.valid_through)}.</p>
            </div>
            <button type="button" onClick={become} className={`${gold} px-[30px] py-4`}>Become a member</button>
          </div>
        </section>
      ) : <div className="pb-6" />}
    </div>
  );
}
