import React, { useEffect, useState } from "react";
import CrudPage from "./CrudPage";
import { apiClient, thumbUrl, fullOnError } from "../api/client";
import { useToast } from "../hooks/use-toast";
import { PaymentBadge, PaymentSelect } from "./PaymentStatus";
import StripeActions from "./StripeActions";
import { ArrowDown, ArrowUp, Copy } from "lucide-react";
import GalleryAlbums from "./GalleryAlbums";
import { useAdminAuth } from "../api/AdminAuthContext";

const DuplicateEventButton = ({ row, reload }) => {
  const { toast } = useToast();
  const dup = async () => {
    try {
      const r = await apiClient.post(`/admin/events/${row.id}/duplicate`);
      toast({ title: "Event copied", description: `${r.data.title} — registration is closed until you open it.` });
      reload();
    } catch (e) {
      toast({ title: "Copy failed", description: e.response?.data?.detail || e.message });
    }
  };
  return <button onClick={dup} className="p-1.5 text-stone-500 hover:text-[#8B1A1A]" title="Duplicate event with its pricing" data-testid={`event-duplicate-${row.id}`}><Copy className="w-4 h-4" /></button>;
};

const EVENT_CATEGORIES = ["DIFI", "Diwali", "Rising Stars", "Golden Jewels", "Women's Connect", "Sports", "Picnic", "Other"];

export const EventsAdmin = () => {
  // A role limited to some categories (e.g. Golden Jewels Lead) only gets those to choose from
  const { profile } = useAdminAuth();
  const limited = profile?.event_categories;
  const categoryOptions = limited?.length ? limited : EVENT_CATEGORIES;
  return (
  <CrudPage title="Events" description={limited?.length ? `Manage ${limited.join(", ")} events.` : "Manage upcoming and past events."} endpoint="events"
    extraActions={(row, reload) => <DuplicateEventButton row={row} reload={reload} />}
    columns={[
      { key: "image_url", label: "Image", render: (r) => r.image_url ? <img src={r.image_url} loading="lazy" decoding="async" alt="" className="w-14 h-14 rounded object-cover" /> : <div className="w-14 h-14 bg-stone-100 rounded" /> },
      { key: "title", label: "Title" },
      { key: "category", label: "Category" },
      { key: "date", label: "Date" },
      { key: "venue", label: "Venue" },
      { key: "registration_open", label: "Reg", render: (r) => r.registration_open ? <span className="text-green-700 text-xs">OPEN</span> : <span className="text-stone-400 text-xs">CLOSED</span> },
    ]}
    fields={[
      { key: "_diagnostic", label: "Sales Readiness", type: "diagnostic" },
      { key: "title", label: "Title", type: "text", required: true },
      { key: "slug", label: "Slug (URL-friendly)", type: "text", required: true, hint: "e.g. diwali-2026" },
      { key: "category", label: "Category", type: "select", required: true, options: categoryOptions },
      { key: "event_format", label: "Format", type: "select", options: ["in_person", "online", "hybrid"], default: "in_person", hint: "in_person · online (Zoom/YouTube) · hybrid (both)" },
      { key: "date", label: "Date (display)", type: "text", required: true, placeholder: "May 17, 2026", hint: "Free-text shown in cards. Use the structured fields below for accurate sorting." },
      { key: "time", label: "Time", type: "text", placeholder: "5:00 PM – 9:00 PM" },
      { key: "start_date", label: "Start (date & time)", type: "datetime", hint: "Used for sorting and the online URL countdown" },
      { key: "end_date", label: "End (date & time)", type: "datetime", hint: "Set this to a later date for multi-day events" },
      { key: "venue", label: "Venue", type: "text", hint: "Required for in-person & hybrid events" },
      { key: "online_url", label: "Online Link (Zoom/YouTube/Meet)", type: "text", placeholder: "https://zoom.us/j/...", hint: "Required for online & hybrid events" },
      { key: "image_url", label: "Featured Image", type: "image" },
      { key: "description", label: "Short Description", type: "textarea", rows: 2 },
      { key: "long_description", label: "Long Description", type: "textarea", rows: 5 },
      { key: "highlights", label: "Highlights", type: "tags", hint: "One bullet per line" },
      { key: "price_periods", label: "Registration Periods", type: "price-periods" },
      { key: "ticket_types", label: "Ticket Types", type: "ticket-types", hint: "With registration periods, set non-member and member prices for each period. Without periods, use regular / member / early-bird prices." },
      { key: "capacity", label: "Event capacity", type: "number", default: 0, hint: "Total tickets across all types (0 = no limit)" },
      { key: "sponsor_perks", label: "Sponsor perks at this event", type: "sponsor-perks" },
      { key: "promo_codes", label: "Promo Codes", type: "promo-codes" },
      { key: "donations_enabled", label: "Ask for a donation at checkout", type: "checkbox", default: true, hint: "Show the Support India Club donation choices" },
      { key: "fee_mode", label: "Card processing fees", type: "select", default: "absorb", placeholder: "ICGD covers card fees",
        options: [{ label: "ICGD covers card fees", value: "absorb" }, { label: "Offer buyers an optional fee contribution", value: "voluntary" }],
        hint: "Mandatory surcharges are not offered: they need card-network registration and can't apply to debit or prepaid cards." },
      { key: "fee_percent", label: "Fee contribution — percent", type: "number", default: 3, hint: "Used only for the optional contribution" },
      { key: "fee_fixed", label: "Fee contribution — fixed ($)", type: "number", default: 0.3 },
      { key: "_preview", label: "Price preview", type: "pricing-preview" },
      { key: "registration_open", label: "Registration Open", type: "checkbox", hint: "Allow public registration" },
      { key: "featured", label: "Featured", type: "checkbox", hint: "Show on homepage" },
    ]} />
  );
};

export const NewsAdmin = () => (
  <CrudPage title="News & Announcements" endpoint="news"
    columns={[
      { key: "title", label: "Title" },
      { key: "slug", label: "Slug" },
      { key: "published", label: "Status", render: (r) => r.published ? <span className="text-green-700 text-xs">PUBLISHED</span> : <span className="text-stone-400 text-xs">DRAFT</span> },
    ]}
    fields={[
      { key: "title", label: "Title", type: "text", required: true },
      { key: "slug", label: "Slug", type: "text", required: true },
      { key: "image_url", label: "Featured Image", type: "image" },
      { key: "body", label: "Body", type: "textarea", rows: 8, required: true },
      { key: "published", label: "Published", type: "checkbox", default: true },
    ]} />
);

export const ExecTeamAdmin = () => (
  <CrudPage title="Executive Team" endpoint="exec-team"
    columns={[
      { key: "image_url", label: "Photo", render: (r) => <img src={r.image_url} loading="lazy" decoding="async" alt="" className="w-12 h-12 rounded-full object-cover" /> },
      { key: "name", label: "Name" },
      { key: "role", label: "Role" },
      { key: "serving_since", label: "Since" },
      { key: "order", label: "Order" },
      { key: "active", label: "Active", render: (r) => r.active ? "✓" : "✕" },
    ]}
    fields={[
      { key: "name", label: "Name", type: "text", required: true },
      { key: "role", label: "Role/Title", type: "text", required: true },
      { key: "image_url", label: "Photo", type: "image" },
      { key: "serving_since", label: "Serving since (year)", type: "number", placeholder: "2015", hint: "First year on the Executive Committee, not the start of the current role. Empty: nothing is shown." },
      { key: "bio", label: "Bio", type: "textarea" },
      { key: "order", label: "Display Order", type: "number", default: 100 },
      { key: "active", label: "Active", type: "checkbox", default: true },
    ]} />
);

export const GalleryAdmin = () => (
  <>
  <GalleryAlbums />
  <CrudPage title="Photos" endpoint="gallery"
    columns={[
      { key: "image_url", label: "Image", render: (r) => <img src={thumbUrl(r.image_url, "m")} onError={fullOnError(r.image_url)} loading="lazy" decoding="async" alt="" className="w-16 h-16 rounded object-cover" /> },
      { key: "title", label: "Title" },
      { key: "album", label: "Album" },
    ]}
    fields={[
      { key: "title", label: "Title", type: "text", required: true },
      { key: "image_url", label: "Image", type: "image", required: true },
      { key: "album", label: "Album", type: "text", default: "General", hint: "Photos with the same album name are shown together" },
    ]} />
  </>
);

const SPONSOR_STATE = { live: ["Live", "text-green-800"], scheduled: ["Starts later", "text-sky-800"], expired: ["Ended", "text-stone-600"], hidden: ["Not published", "text-stone-600"] };

export const SponsorsAdmin = () => {
  const { toast } = useToast();
  const [tiers, setTiers] = useState(["Platinum", "Gold", "Silver", "Bronze"]);
  useEffect(() => { apiClient.get("/admin/sponsorship-plans").then((r) => setTiers((t) => [...new Set([...t, ...r.data.map((p) => p.name)])])).catch(() => {}); }, []);
  // Order counts within a tier; the tiers themselves run from Platinum down
  const shift = async (row, d, reload, items) => {
    const same = items.filter((s) => s.tier === row.tier).map((s) => s.id);
    const i = same.indexOf(row.id);
    [same[i], same[i + d]] = [same[i + d], same[i]];
    try { await apiClient.post("/admin/sponsors/order", { ids: same }); reload(); } catch (e) { toast({ title: "Couldn't change the order", description: e.response?.data?.detail || e.message }); }
  };
  const publish = async (row, reload) => {
    try { await apiClient.put(`/admin/sponsors/${row.id}`, { active: !row.active }); toast({ title: row.active ? "Taken off the site" : "Published" }); reload(); } catch (e) { toast({ title: "Couldn't save", description: e.response?.data?.detail || e.message }); }
  };
  const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString() : "");
  return (
    <CrudPage title="Sponsors" endpoint="sponsors"
      description={<>Everything here feeds the Sponsor Directory and the home page. Sponsors who pay online are added by themselves. Past sponsors stay in this list. <a href="/sponsorship/sponsor-directory?preview=1" target="_blank" rel="noopener noreferrer" className="text-[#8B1A1A] underline" data-testid="sponsors-preview">Preview the directory</a>, including sponsors that aren't public yet.</>}
      columns={[
        { key: "logo_url", label: "Logo", render: (r) => r.logo_url ? <img src={r.logo_url} loading="lazy" decoding="async" alt="" className="w-14 h-14 rounded object-contain bg-white border" /> : <div className="w-14 h-14 bg-stone-100 rounded" /> },
        { key: "name", label: "Name", render: (r) => <><div className="font-medium text-stone-900">{r.name}</div>{r.category && <div className="text-xs text-stone-500">{r.category}</div>}</> },
        { key: "tier", label: "Tier" },
        { key: "expires_at", label: "Dates", render: (r) => (r.start_date || r.expires_at ? <span className="text-xs whitespace-nowrap">{day(r.start_date)}{r.expires_at ? ` to ${day(r.expires_at)}` : " on"}</span> : <span className="text-stone-500 text-xs">No dates</span>) },
        { key: "_state", label: "Status", render: (r) => { const [t, c] = SPONSOR_STATE[r._state] || SPONSOR_STATE.hidden; return <span className={`text-xs font-medium ${c}`}>{t}</span>; } },
      ]}
      extraActions={(row, reload, items) => {
        const same = items.filter((s) => s.tier === row.tier);
        const i = same.findIndex((s) => s.id === row.id);
        return (
          <>
            <button onClick={() => shift(row, -1, reload, items)} disabled={i === 0} className="p-1.5 text-stone-500 hover:text-[#8B1A1A] disabled:opacity-30" aria-label={`Move ${row.name} up`} title="Move up in its tier"><ArrowUp className="w-4 h-4" /></button>
            <button onClick={() => shift(row, 1, reload, items)} disabled={i === same.length - 1} className="p-1.5 text-stone-500 hover:text-[#8B1A1A] disabled:opacity-30" aria-label={`Move ${row.name} down`} title="Move down in its tier"><ArrowDown className="w-4 h-4" /></button>
            <button onClick={() => publish(row, reload)} className="ml-1 px-2 py-1 border border-stone-200 rounded text-xs hover:border-[#8B1A1A]">{row.active ? "Unpublish" : "Publish"}</button>
          </>
        );
      }}
      fields={[
        { key: "name", label: "Name", type: "text", required: true },
        { key: "logo_url", label: "Logo", type: "image" },
        { key: "tier", label: "Tier", type: "select", options: tiers, default: "Bronze" },
        { key: "category", label: "Category", type: "text", placeholder: "Restaurant" },
        { key: "description", label: "Short description", type: "textarea", hint: "Up to 600 letters" },
        { key: "website", label: "Website", type: "text" },
        { key: "email", label: "Public email", type: "text", hint: "Anyone can see this in the directory" },
        { key: "phone", label: "Public phone", type: "text", hint: "Anyone can see this in the directory" },
        { key: "start_date", label: "Start date", type: "date", hint: "Empty: shows as soon as it's published" },
        { key: "expires_at", label: "End date", type: "date" },
        { key: "auto_hide", label: "After the end date", type: "checkbox", default: true, hint: "Hide automatically" },
        { key: "active", label: "Published", type: "checkbox", default: true, hint: "Show on the public site" },
      ]} />
  );
};

export const DonorsAdmin = () => (
  <CrudPage title="Donors Directory" endpoint="donors"
    columns={[
      { key: "name", label: "Name" },
      { key: "amount", label: "Amount", render: (r) => <span className="font-semibold text-[#E07A1F]">${Number(r.amount || 0).toLocaleString()}</span> },
      { key: "year", label: "Year" },
      { key: "tier", label: "Tier" },
    ]}
    fields={[
      { key: "name", label: "Donor Name", type: "text", required: true },
      { key: "amount", label: "Amount", type: "number", required: true },
      { key: "year", label: "Year", type: "number", required: true, default: new Date().getFullYear() },
      { key: "tier", label: "Tier", type: "select", options: ["Founder", "Platinum", "Diamond", "Gold", "Silver", "Bronze"], default: "Bronze" },
      { key: "anonymous", label: "Anonymous Donor", type: "checkbox" },
    ]} />
);

export const PastPresidentsAdmin = () => (
  <CrudPage title="Past Presidents" endpoint="past-presidents"
    columns={[
      { key: "year", label: "Year" },
      { key: "name", label: "Name" },
      { key: "order", label: "Order" },
    ]}
    fields={[
      { key: "year", label: "Year", type: "text", required: true, placeholder: "2024" },
      { key: "name", label: "Name", type: "text", required: true },
      { key: "order", label: "Order", type: "number", default: 0 },
    ]} />
);

const missingYears = (years) => {
  const out = [];
  for (let y = Math.min(...years); y < new Date().getFullYear(); y += 1) if (!years.includes(y)) out.push(y);
  const runs = [];
  out.forEach((y) => { const r = runs[runs.length - 1]; if (r && r[1] === y - 1) r[1] = y; else runs.push([y, y]); });
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)).join(", ");
};

export const AwardeesAdmin = () => {
  const [items, setItems] = useState([]);
  const shown = items.filter((a) => a.type !== "difi" && a.published !== false);
  const years = [...new Set(shown.map((a) => a.year))];
  const notes = shown.filter((a) => a.review_note).length;
  return (
    <CrudPage title="Awards" endpoint="awardees" onItems={setItems}
      description={<>Community Service Awards appear in the <a href="/about/community-service-awardees" target="_blank" rel="noopener noreferrer" className="text-[#8B1A1A] underline">Hall of Honor</a>.
        {years.length > 0 && <span className="block mt-1.5" data-testid="awards-summary">{shown.length} published recognitions in {years.length} years.{missingYears(years) && ` No records for ${missingYears(years)}.`}{notes > 0 && ` ${notes} ${notes === 1 ? "name has" : "names have"} a question to check: search for “confirm”.`}</span>}</>}
      columns={[
        { key: "year", label: "Year" },
        { key: "name", label: "Name", render: (r) => <><div className="font-medium text-stone-900">{r.name}</div>{r.posthumous && <div className="text-xs text-stone-500">Posthumous</div>}{r.review_note && <div className="text-xs text-amber-800 max-w-sm">{r.review_note}</div>}</> },
        { key: "type", label: "Type", render: (r) => <span className="px-2 py-0.5 bg-amber-100 text-amber-900 rounded text-xs whitespace-nowrap">{r.type === "difi" ? "DIFI" : "Community"}</span> },
        { key: "contribution", label: "Description" },
        { key: "published", label: "Status", render: (r) => (r.published !== false ? <span className="text-green-800 text-xs">Published</span> : <span className="text-stone-600 text-xs">Not published</span>) },
      ]}
      fields={[
        { key: "name", label: "Recipient's name", type: "text", required: true },
        { key: "year", label: "Award year", type: "number", required: true },
        { key: "contribution", label: "Description", type: "textarea", hint: "What the award recognized" },
        { key: "photo_url", label: "Photo", type: "image" },
        { key: "posthumous", label: "Posthumous", type: "checkbox", hint: "Awarded after the person passed away" },
        { key: "published", label: "Published", type: "checkbox", default: true, hint: "Show in the Hall of Honor" },
        { key: "type", label: "Type", type: "select", options: [{ label: "Community Service", value: "community" }, { label: "DIFI Award", value: "difi" }], default: "community", required: true },
        { key: "order", label: "Order within the year", type: "number", default: 100 },
        { key: "review_note", label: "Note for admins", type: "textarea", rows: 2, hint: "Never shown to visitors. Clear it once the question is settled." },
      ]} />
  );
};

export const TaxReturnsAdmin = () => (
  <CrudPage title="Tax Returns" endpoint="tax-returns"
    columns={[
      { key: "year", label: "Year" },
      { key: "filed_by", label: "Filed By" },
      { key: "president", label: "President" },
      { key: "available", label: "Available", render: (r) => r.available ? "✓" : "✕" },
    ]}
    fields={[
      { key: "year", label: "Year", type: "number", required: true },
      { key: "filed_by", label: "Filed By", type: "text" },
      { key: "president", label: "President", type: "text" },
      { key: "file_url", label: "Tax return (PDF)", type: "file", hint: "Shown as the View button on About → Tax Returns" },
      { key: "available", label: "Document Available", type: "checkbox", default: true },
      { key: "order", label: "Order", type: "number", default: 0 },
    ]} />
);

export const ProgramsAdmin = () => (
  <CrudPage title="Programs" endpoint="programs"
    columns={[
      { key: "image_url", label: "Image", render: (r) => r.image_url ? <img src={r.image_url} loading="lazy" decoding="async" alt="" className="w-14 h-14 rounded object-cover" /> : <div className="w-14 h-14 bg-stone-100 rounded" /> },
      { key: "name", label: "Name" },
      { key: "slug", label: "Slug" },
      { key: "impact", label: "Impact" },
      { key: "published", label: "On site", render: (r) => r.published === false ? "Hidden" : "✓" },
    ]}
    fields={[
      { key: "name", label: "Name", type: "text", required: true },
      { key: "slug", label: "Slug", type: "text", required: true },
      { key: "image_url", label: "Image", type: "image" },
      { key: "summary", label: "Short Summary", type: "textarea", rows: 2 },
      { key: "intro", label: "Intro Paragraph", type: "textarea", rows: 3 },
      { key: "initiatives", label: "Initiatives", type: "array-of-objects", schema: ["name", "desc"] },
      { key: "impact", label: "Impact Statement", type: "text" },
      { key: "published", label: "Published", type: "checkbox", default: true, hint: "The whole section is switched on or off in Site Content > Pages." },
      { key: "order", label: "Order", type: "number", default: 100 },
    ]} />
);

const PlanRules = ({ plan }) => {
  const rows = (plan.tiers || []).length ? plan.tiers : [plan];
  const tag = (on, label) => on ? <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[11px] whitespace-nowrap">{label}</span> : null;
  return (
    <div className="flex flex-col gap-1">
      {rows.map((t, i) => (
        <div key={i} className="flex flex-wrap items-center gap-1 text-xs">
          {(plan.tiers || []).length > 0 && <span className="text-stone-500 mr-1">{t.name}:</span>}
          {tag(t.includes_family, "Family")}
          {tag(t.member_pricing, "Member prices")}
          {Number(t.term_years) > 1 && <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 text-[11px]">{t.term_years} yrs</span>}
          {t.member_pricing && <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 text-[11px] whitespace-nowrap">{t.member_tickets ?? 1} ticket{Number(t.member_tickets ?? 1) === 1 ? "" : "s"}</span>}
        </div>
      ))}
    </div>
  );
};

export const MembershipPlansAdmin = () => (
  <CrudPage title="Membership Plans" endpoint="membership-plans"
    columns={[
      { key: "name", label: "Plan" },
      { key: "slug", label: "Slug" },
      { key: "price", label: "Price", render: (r) => (r.tiers || []).length
        ? <span>{r.tiers.map((t) => `${t.name} $${t.price}`).join(" · ")}</span>
        : <span>${r.price}</span> },
      { key: "rules", label: "Rules", render: (r) => <PlanRules plan={r} /> },
      { key: "hidden", label: "On site", render: (r) => r.hidden ? "Hidden" : "✓" },
    ]}
    fields={[
      { key: "slug", label: "Slug", type: "text", required: true },
      { key: "name", label: "Name", type: "text", required: true },
      { key: "price", label: "Price (USD)", type: "number", required: true, hint: "Used when the plan has no tiers; otherwise shown as the starting price." },
      { key: "period", label: "Period Label", type: "text", placeholder: "per year" },
      { key: "description", label: "Description", type: "textarea", rows: 2 },
      { key: "benefits", label: "Benefits", type: "tags" },
      { key: "tiers", label: "Tiers", type: "plan-tiers", hint: "Each tier has its own price and rules. Leave empty for a single-price plan." },
      { key: "includes_family", label: "Covers named family members", type: "checkbox", hint: "Plan default; tiers can override" },
      { key: "member_pricing", label: "Member ticket prices", type: "checkbox", default: true, hint: "Plan default; tiers can override" },
      { key: "term_years", label: "Years per purchase", type: "number", default: 1, hint: "Plan default; tiers can override. Lifetime and Free never expire." },
      { key: "family_size", label: "People covered (incl. member)", type: "number", default: 1, hint: "Plan default; tiers can override. My Family holds this many minus one." },
      { key: "member_tickets", label: "Member-price tickets per event", type: "number", default: 1, hint: "Plan default; tiers can override. Extra tickets are sold at the non-member price." },
      { key: "member_guests", label: "Guests at member price per event", type: "number", default: 0, hint: "Plan default; tiers can override. Business members name 4." },
      { key: "featured", label: "Featured", type: "checkbox" },
      { key: "hidden", label: "Hide from the Membership page", type: "checkbox", hint: "Hidden (can't be bought online)" },
      { key: "order", label: "Order", type: "number", default: 100 },
    ]} />
);

export const PerksAdmin = () => (
  <CrudPage title="Member Perks" description="Benefits shown on the member dashboard." endpoint="perks"
    columns={[
      { key: "image_url", label: "Img", render: (r) => r.image_url ? <img src={r.image_url} loading="lazy" decoding="async" alt="" className="w-12 h-12 rounded object-cover" /> : <div className="w-12 h-12 bg-amber-50 border border-amber-100 rounded flex items-center justify-center text-xs text-stone-500">{r.icon || "Gift"}</div> },
      { key: "title", label: "Title" },
      { key: "category", label: "Category" },
      { key: "badge", label: "Badge", render: (r) => r.badge ? <span className="px-2 py-0.5 bg-amber-100 text-amber-900 rounded text-[10px] font-cinzel tracking-wider">{r.badge}</span> : "" },
      { key: "order", label: "Order" },
      { key: "active", label: "Active", render: (r) => r.active ? "✓" : "✕" },
    ]}
    fields={[
      { key: "title", label: "Title", type: "text", required: true },
      { key: "description", label: "Description", type: "textarea", rows: 3, required: true },
      { key: "icon", label: "Icon (Lucide name)", type: "select", default: "Gift", options: ["Gift", "Ticket", "Tag", "Newspaper", "BookOpen", "Vote", "Users", "Store", "Heart", "Award", "Calendar", "Star", "Sparkles", "ShoppingBag", "GraduationCap"] },
      { key: "image_url", label: "Image (optional, overrides icon)", type: "image" },
      { key: "badge", label: "Badge", type: "select", options: [{ label: "(none)", value: "" }, { label: "NEW", value: "NEW" }, { label: "POPULAR", value: "POPULAR" }, { label: "MEMBER-ONLY", value: "MEMBER-ONLY" }, { label: "LIMITED", value: "LIMITED" }] },
      { key: "category", label: "Category", type: "text", default: "General", placeholder: "e.g. Events, Community, Publications" },
      { key: "link", label: "Optional link", type: "text", placeholder: "/events or https://…" },
      { key: "link_label", label: "Link button label", type: "text", placeholder: "Browse Events" },
      { key: "order", label: "Display order", type: "number", default: 100 },
      { key: "active", label: "Active (visible to members)", type: "checkbox", default: true },
    ]} />
);

// Read-only inbox-style pages
export const MembershipAppsAdmin = () => (
  <CrudPage title="Membership Applications" endpoint="membership-applications" isInbox readOnly
    columns={[
      { key: "first_name", label: "Name", render: (r) => `${r.first_name} ${r.last_name}` },
      { key: "email", label: "Email" },
      { key: "phone", label: "Phone" },
      { key: "plan", label: "Plan" },
      { key: "family", label: "Family" },
      { key: "created_at", label: "Date", render: (r) => r.created_at ? new Date(r.created_at).toLocaleDateString() : "" },
    ]}
    fields={[]} />
);

export const SubscribersAdmin = () => (
  <CrudPage title="Newsletter Subscribers" endpoint="subscribers" isInbox readOnly
    columns={[
      { key: "email", label: "Email" },
      { key: "name", label: "Name" },
      { key: "subscribed_at", label: "Subscribed", render: (r) => r.subscribed_at ? new Date(r.subscribed_at).toLocaleDateString() : "" },
    ]} fields={[]} />
);

export const ContactInboxAdmin = () => (
  <CrudPage title="Contact Messages" endpoint="contact-messages" isInbox readOnly
    columns={[
      { key: "name", label: "Name" },
      { key: "email", label: "Email" },
      { key: "subject", label: "Subject" },
      { key: "message", label: "Message", render: (r) => <span className="line-clamp-2 max-w-md">{r.message}</span> },
      { key: "emailed", label: "Emailed", render: (r) => r.emailed ? "✓" : r.emailed === false ? <span className="text-rose-700">Not delivered</span> : "—" },
      { key: "created_at", label: "Date", render: (r) => r.created_at ? new Date(r.created_at).toLocaleDateString() : "" },
    ]} fields={[]} />
);

export const DonationsAdmin = () => {
  const { toast } = useToast();
  const setStatus = async (row, status, reload) => {
    await apiClient.post(`/admin/donations/${row.id}/payment`, { status });
    toast({ title: "Payment status updated" });
    reload();
  };
  return (
    <CrudPage title="Donations" description="Record payment as donations arrive (check, Zelle, cash)." endpoint="donations" isInbox readOnly
      columns={[
        { key: "name", label: "Donor" },
        { key: "email", label: "Email" },
        { key: "amount", label: "Amount", render: (r) => <span className="font-semibold text-[#E07A1F]">${r.amount}</span> },
        { key: "payment_status", label: "Payment", render: (r) => <PaymentBadge status={r.payment_status} /> },
        { key: "message", label: "Message" },
        { key: "created_at", label: "Date", render: (r) => r.created_at ? new Date(r.created_at).toLocaleDateString() : "" },
      ]}
      extraActions={(row, reload) => (
        <div className="flex flex-col items-end gap-1">
          <PaymentSelect value={row.payment_status} onChange={(v) => setStatus(row, v, reload)} testid={`donation-status-${row.id}`} />
          {!row.order_id && <StripeActions kind="donation" refId={row.id} stripe={row.stripe} status={row.payment_status} amount={row.amount} onChanged={reload} compact />}
        </div>
      )}
      fields={[]} />
  );
};

const SponsorPerkSummary = ({ plan }) => {
  const kind = plan.perk_kind || "none";
  if (kind === "none") return <span className="text-stone-400 text-xs">None</span>;
  const text = { free: "Free entry", member: "Member price", percent: `${plan.perk_value}% off`, fixed: `$${plan.perk_value} ticket` }[kind];
  return <span className="text-xs">{text} · {plan.named_people || 0} people</span>;
};

export const SponsorshipPlansAdmin = () => (
  <CrudPage title="Sponsorship Plans" description="Sponsorship levels, prices and ticket perks. Changes here are public straight away; to prepare new prices first, use Become a Sponsor." endpoint="sponsorship-plans"
    columns={[
      { key: "name", label: "Level" },
      { key: "price", label: "Price", render: (r) => `$${Number(r.price || 0).toLocaleString()}` },
      { key: "perk", label: "Ticket perk", render: (r) => <SponsorPerkSummary plan={r} /> },
      { key: "order", label: "Order" },
      { key: "active", label: "Active", render: (r) => r.active ? "✓" : "✕" },
    ]}
    fields={[
      { key: "name", label: "Level name", type: "text", required: true, placeholder: "Platinum" },
      { key: "slug", label: "Slug", type: "text", required: true, placeholder: "platinum" },
      { key: "price", label: "Annual price ($)", type: "number", required: true },
      { key: "benefits", label: "Benefits", type: "tags", hint: "One benefit per line" },
      { key: "perk_kind", label: "Event ticket perk", type: "select", default: "none", placeholder: "No ticket perk",
        options: [{ label: "No ticket perk", value: "none" }, { label: "Free entry", value: "free" }, { label: "Member price", value: "member" },
          { label: "Percent off", value: "percent" }, { label: "Fixed price", value: "fixed" }],
        hint: "Applies to people named on the sponsorship, at every event unless the event restricts it" },
      { key: "perk_value", label: "Perk amount", type: "number", default: 0, hint: "Percent off (e.g. 25) or fixed ticket price ($). Ignored for free entry and member price." },
      { key: "named_people", label: "Named people covered", type: "number", default: 0, hint: "How many people the sponsor can name to get the perk" },
      { key: "order", label: "Display order", type: "number", default: 100 },
      { key: "active", label: "Active", type: "checkbox", default: true },
    ]} />
);

const BUSINESS_CATEGORIES = ["Restaurants & Catering", "Grocery", "Health & Wellness", "Real Estate", "Financial & Tax", "Legal", "Education & Tutoring", "Beauty & Fashion", "Events & Decor", "Technology", "Other"];

export const BusinessesAdmin = () => {
  const { toast } = useToast();
  const review = async (row, action, reload) => {
    await apiClient.post(`/admin/businesses/${row.id}/${action}`);
    toast({ title: action === "approve" ? "Approved — now listed publicly" : "Rejected" });
    reload();
  };
  return (
    <CrudPage title="Business Directory" description="Business members' showcase pages. Approve a new listing to publish it; owners' later edits go live straight away and appear in Change History." endpoint="businesses"
      columns={[
        { key: "logo_url", label: "Logo", render: (r) => r.logo_url ? <img src={r.logo_url} loading="lazy" decoding="async" alt="" className="w-12 h-12 rounded object-contain bg-white border" /> : <div className="w-12 h-12 bg-stone-100 rounded" /> },
        { key: "name", label: "Business" },
        { key: "category", label: "Category" },
        { key: "featured", label: "Featured", render: (r) => (r.featured ? <span className="text-xs font-medium text-[#8B1A1A]">★ Featured</span> : <span className="text-xs text-stone-400">—</span>) },
        { key: "member_id", label: "Listed by", render: (r) => <span className="text-xs text-stone-500">{r.member_id ? "Business member" : "Admin"}</span> },
        { key: "status", label: "Status", render: (r) => (
          <span className={`text-xs font-cinzel tracking-wider ${r.status === "approved" ? "text-green-700" : r.status === "rejected" ? "text-red-600" : "text-amber-700"}`}>{(r.status || "").toUpperCase()}</span>
        ) },
      ]}
      extraActions={(row, reload) => row.status !== "approved" ? (
        <>
          <button onClick={() => review(row, "approve", reload)} className="px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-medium mr-1 hover:bg-green-200">Approve</button>
          <button onClick={() => review(row, "reject", reload)} className="px-2 py-1 bg-red-100 text-red-700 rounded text-xs font-medium mr-1 hover:bg-red-200">Reject</button>
        </>
      ) : row.slug ? (
        <a href={`/business/${row.slug}`} target="_blank" rel="noopener noreferrer" className="px-2 py-1 border border-stone-200 rounded text-xs mr-1 hover:border-[#8B1A1A]">View page</a>
      ) : null}
      fields={[
        { key: "name", label: "Business name", type: "text", required: true },
        { key: "category", label: "Category", type: "select", options: BUSINESS_CATEGORIES, default: "Other" },
        { key: "tagline", label: "Tagline", type: "text" },
        { key: "description", label: "Short description (directory card)", type: "textarea" },
        { key: "about", label: "About the business (business page)", type: "textarea" },
        { key: "services", label: "Services / products", type: "tags" },
        { key: "member_offer", label: "Special offer for ICGD members", type: "text" },
        { key: "phone", label: "Phone", type: "text" },
        { key: "email", label: "Email", type: "text" },
        { key: "website", label: "Website", type: "text" },
        { key: "address", label: "Address", type: "text" },
        { key: "hours", label: "Opening hours", type: "textarea" },
        { key: "logo_url", label: "Logo", type: "image" },
        { key: "cover_url", label: "Cover photo", type: "image" },
        { key: "facebook", label: "Facebook", type: "text" },
        { key: "instagram", label: "Instagram", type: "text" },
        { key: "linkedin", label: "LinkedIn", type: "text" },
        { key: "youtube", label: "YouTube", type: "text" },
        { key: "featured", label: "Featured", type: "checkbox", hint: "Show first in the directory" },
        { key: "status", label: "Status", type: "select", options: ["pending", "approved", "rejected"], default: "approved" },
        { key: "order", label: "Display order", type: "number", default: 100 },
      ]} />
  );
};

export const SponsorInquiriesAdmin = () => (
  <CrudPage title="Sponsorship Inquiries" endpoint="sponsorship-inquiries" isInbox readOnly
    columns={[
      { key: "company", label: "Company" },
      { key: "contact", label: "Contact" },
      { key: "email", label: "Email" },
      { key: "phone", label: "Phone" },
      { key: "tier", label: "Tier" },
      { key: "created_at", label: "Date", render: (r) => r.created_at ? new Date(r.created_at).toLocaleDateString() : "" },
    ]} fields={[]} />
);

export const EventRegistrationsAdmin = () => (
  <CrudPage title="Event Registrations" endpoint="event-registrations" isInbox readOnly
    columns={[
      { key: "name", label: "Name" },
      { key: "email", label: "Email" },
      { key: "phone", label: "Phone" },
      { key: "family_count", label: "Family" },
      { key: "event_id", label: "Event" },
      { key: "created_at", label: "Date", render: (r) => r.created_at ? new Date(r.created_at).toLocaleDateString() : "" },
    ]} fields={[]} />
);


export const HeroSlidesAdmin = () => (
  <CrudPage title="Hero Slides" description="Rotating banner images at the top of the homepage." endpoint="hero-slides"
    columns={[
      { key: "image_url", label: "Image", render: (r) => r.image_url ? <img src={r.image_url} loading="lazy" decoding="async" alt="" className="w-20 h-12 rounded object-cover" /> : <div className="w-20 h-12 bg-stone-100 rounded" /> },
      { key: "headline", label: "Headline" },
      { key: "subhead", label: "Subhead" },
      { key: "order", label: "Order" },
      { key: "active", label: "Active", render: (r) => r.active ? "✓" : "✕" },
    ]}
    fields={[
      { key: "image_url", label: "Background Image", type: "image", required: true, hint: "Wide landscape image (1600×900 recommended)" },
      { key: "headline", label: "Headline", type: "text" },
      { key: "subhead", label: "Subhead", type: "textarea", rows: 2 },
      { key: "cta_label", label: "Button Label", type: "text", placeholder: "Become a Member" },
      { key: "cta_link", label: "Button Link", type: "text", placeholder: "/membership/regular" },
      { key: "order", label: "Order", type: "number", default: 100 },
      { key: "active", label: "Active", type: "checkbox", default: true },
    ]} />
);

export const FeatureHighlightsAdmin = () => (
  <CrudPage title="Feature Highlights" description="The 4 promo tiles on the homepage (Become a Member, Sponsor, etc.)." endpoint="feature-highlights"
    columns={[
      { key: "image_url", label: "Image", render: (r) => r.image_url ? <img src={r.image_url} loading="lazy" decoding="async" alt="" className="w-14 h-14 rounded object-cover" /> : <div className="w-14 h-14 bg-stone-100 rounded" /> },
      { key: "title", label: "Title" },
      { key: "cta", label: "CTA" },
      { key: "link", label: "Link" },
      { key: "order", label: "Order" },
      { key: "active", label: "Active", render: (r) => r.active ? "✓" : "✕" },
    ]}
    fields={[
      { key: "title", label: "Title", type: "text", required: true },
      { key: "description", label: "Description", type: "textarea", rows: 2, required: true },
      { key: "image_url", label: "Image", type: "image" },
      { key: "cta", label: "Button Label", type: "text", default: "Learn More" },
      { key: "link", label: "Link", type: "text", required: true, placeholder: "/membership/regular" },
      { key: "accent", label: "Accent Color", type: "text", default: "#8B1A1A", hint: "Hex color, e.g. #8B1A1A" },
      { key: "order", label: "Order", type: "number", default: 100 },
      { key: "active", label: "Active", type: "checkbox", default: true },
    ]} />
);

export const TestimonialsAdmin = () => (
  <CrudPage title="Testimonials" description="Quotes from community members shown on the homepage." endpoint="testimonials"
    columns={[
      { key: "name", label: "Name" },
      { key: "body", label: "Quote", render: (r) => <span className="text-sm text-stone-600 line-clamp-2 max-w-md inline-block">{r.body}</span> },
      { key: "date", label: "Date" },
      { key: "rating", label: "Rating" },
      { key: "active", label: "Active", render: (r) => r.active ? "✓" : "✕" },
    ]}
    fields={[
      { key: "name", label: "Name", type: "text", required: true },
      { key: "body", label: "Quote", type: "textarea", rows: 4, required: true },
      { key: "date", label: "Date", type: "text", placeholder: "Feb 06, 2024" },
      { key: "rating", label: "Rating (1-5)", type: "number", default: 5 },
      { key: "image_url", label: "Avatar (optional)", type: "image" },
      { key: "order", label: "Order", type: "number", default: 100 },
      { key: "active", label: "Active", type: "checkbox", default: true },
    ]} />
);

export const SiteStatsAdmin = () => (
  <CrudPage title="Site Stats" description="The number tiles shown across the site (e.g. Founded 1967, 1000+ Members)." endpoint="site-stats"
    columns={[
      { key: "label", label: "Label" },
      { key: "value", label: "Value" },
      { key: "order", label: "Order" },
      { key: "active", label: "Active", render: (r) => r.active ? "✓" : "✕" },
    ]}
    fields={[
      { key: "label", label: "Label", type: "text", required: true, placeholder: "Founded" },
      { key: "value", label: "Value", type: "text", required: true, placeholder: "1967" },
      { key: "years_since", label: "Or count years since", type: "number", placeholder: "1967", hint: "Shows the number of years since then and goes up by itself every January. Empty: shows the value above." },
      { key: "order", label: "Order", type: "number", default: 100 },
      { key: "active", label: "Active", type: "checkbox", default: true },
    ]} />
);


export const DIFIAwardsAdmin = () => (
  <CrudPage title="DIFI Awards" description="Awards received by ICGD at the Dayton International Festival." endpoint="difi-awards"
    columns={[
      { key: "year", label: "Year" },
      { key: "title", label: "Award" },
      { key: "note", label: "Note" },
      { key: "active", label: "Active", render: (r) => r.active ? "✓" : "✕" },
    ]}
    fields={[
      { key: "year", label: "Year", type: "number", required: true },
      { key: "title", label: "Award Title", type: "text", required: true },
      { key: "note", label: "Note", type: "text" },
      { key: "order", label: "Order", type: "number", default: 100 },
      { key: "active", label: "Active", type: "checkbox", default: true },
    ]} />
);

export const ConstitutionAdmin = () => (
  <CrudPage title="Constitution & Bylaws" description="Sections of the ICGD constitution, shown on the About page." endpoint="constitution"
    columns={[
      { key: "n", label: "Section #" },
      { key: "title", label: "Title" },
      { key: "items", label: "Clauses", render: (r) => <span className="text-xs text-stone-500">{(r.items || []).length} clauses</span> },
      { key: "order", label: "Order" },
      { key: "active", label: "Active", render: (r) => r.active ? "✓" : "✕" },
    ]}
    fields={[
      { key: "n", label: "Section Number", type: "text", required: true, placeholder: "I, II, III..." },
      { key: "title", label: "Section Title", type: "text", required: true, placeholder: "Name and Location" },
      { key: "items", label: "Clauses (one per line)", type: "tags", hint: "Each line becomes a numbered clause" },
      { key: "order", label: "Order", type: "number", default: 100 },
      { key: "active", label: "Active", type: "checkbox", default: true },
    ]} />
);
