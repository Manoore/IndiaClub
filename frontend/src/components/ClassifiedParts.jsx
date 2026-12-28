import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Baby, BookOpen, Briefcase, Car, Gift, GraduationCap, Heart, HelpCircle, Home, Laptop, Loader2, Music, PawPrint, Plane, Search,
  Shirt, ShoppingBag, Sofa, Tag, Utensils, Wrench, X,
} from "lucide-react";
import { apiClient, absoluteUrl } from "../api/client";
import { useMemberAuth } from "../api/MemberAuthContext";

// Shared pieces of the classifieds pages (browse, listing page, post form, dashboard and admin)

export const CATEGORY_ICONS = {
  Home, ShoppingBag, Gift, Wrench, GraduationCap, Briefcase, Car, Search, HelpCircle, Tag, Sofa, Utensils, Music, Shirt, Laptop,
  BookOpen, Baby, Heart, PawPrint, Plane,
};

const PILL = {
  housing: "bg-[#ECE4F6] text-[#4A2C82]",
  "for-sale": "bg-[#F6E7D0] text-[#6A4710]",
  free: "bg-[#E3F0DF] text-[#1F5130]",
  services: "bg-[#F3EBDF] text-[#5A1212]",
  classes: "bg-[#DFF0EE] text-[#165049]",
  jobs: "bg-[#E0ECF8] text-[#1D4777]",
  rides: "bg-[#E0ECF8] text-[#1D4777]",
  wanted: "bg-[#FCE6CD] text-[#83460B]",
  "lost-found": "bg-[#F8E1E4] text-[#80203A]",
};
const pillBase = "inline-flex items-center rounded-full px-2.5 py-[3px] text-xs font-semibold leading-[1.35]";
export const Pill = ({ className = "", children }) => <span className={`${pillBase} ${className}`}>{children}</span>;
export const CategoryPill = ({ c }) => <Pill className={`whitespace-nowrap ${PILL[c.category] || "bg-[#F3EBDF] text-[#5A1212]"}`}>{c.category_label}</Pill>;
export const FeaturedPill = () => <Pill className="bg-[#C9962B] text-[#2A1D08]">Featured</Pill>;
export const OfferPill = ({ children }) => <Pill className="bg-[#E3F0DF] text-[#1F5130]">ICGD member offer: {children}</Pill>;
export const SoftPill = ({ children }) => <Pill className="bg-[#F3EBE1] text-[#5A1212]">{children}</Pill>;
export const ClubPill = () => <Pill className="bg-[#E9C77B] text-[#3A2606]">India Club</Pill>;

export const btn = {
  outline: "inline-flex items-center justify-center gap-2 rounded-lg border border-[#7A1C1C] bg-white px-4 min-h-[44px] text-sm font-semibold text-[#7A1C1C] hover:bg-[#7A1C1C] hover:text-white transition-colors disabled:opacity-60",
  solid: "inline-flex items-center justify-center gap-2 rounded-lg bg-[#7A1C1C] px-5 min-h-[46px] text-sm font-semibold text-white hover:bg-[#5A1212] transition-colors disabled:opacity-60",
  gold: "inline-flex items-center justify-center gap-2 rounded-lg bg-[#E9C77B] px-5 min-h-[44px] text-sm font-semibold text-[#2A1D08] hover:bg-[#F1D696] transition-colors",
};
export const card = "bg-white border border-[#E8DFD3] rounded-xl";

export const utc = (v) => (v ? new Date(/Z|[+-]\d\d:\d\d$/.test(v) ? v : `${v}Z`) : null);
export const longDate = (v) => (v ? utc(v).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" }) : "");
export const ago = (v) => {
  const d = utc(v);
  if (!d) return "";
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const n = Math.round((day(new Date()) - day(d)) / 86400000);
  if (n <= 0) return "Today";
  if (n === 1) return "Yesterday";
  if (n < 30) return `${n} days ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
export const posted = (v) => { const a = ago(v); return /^(Today|Yesterday)$/.test(a) ? `Posted ${a.toLowerCase()}` : `Posted ${/ago$/.test(a) ? "" : "on "}${a}`; };
export const isFree = (c) => c.category === "free" || /^\s*(free|\$?0(\.00)?)\b/i.test(c.price || "");
export const meta = (parts) => parts.filter(Boolean).join(" · ");
export const listingPath = (c) => `/classified/listing/${c.id}`;

// 4:3 photo, or the category's icon when a Business listing has no photo
export function ListingPhoto({ c, full, className = "", icon }) {
  const [broken, setBroken] = useState(false);
  const src = full ? c.image_url : c.thumb_url || c.image_url;
  const Icon = CATEGORY_ICONS[icon] || Tag;
  if (src && !broken) {
    return <img src={absoluteUrl(src)} alt={full ? c.title : ""} loading={full ? "eager" : "lazy"} decoding="async" onError={() => setBroken(true)} className={`object-cover bg-[#EFE4D3] ${className}`} />;
  }
  return <div className={`bg-[#EFE4D3] flex items-center justify-center text-[#B59E7C] ${className}`} aria-hidden="true"><Icon className="w-9 h-9" strokeWidth={1.5} /></div>;
}

export function Modal({ title, onClose, children, testid }) {
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl w-full max-w-md p-6 max-h-[92vh] overflow-y-auto text-left" data-testid={testid}>
        <div className="flex items-start justify-between gap-4 mb-3">
          <h2 className="font-display text-2xl font-semibold text-[#7A1C1C]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 -mr-1 text-[#8A7D72] hover:text-[#2A221D]"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Listings are for signed-in accounts, free or paid
export function ClassifiedsGate({ next }) {
  const to = `/login?next=${encodeURIComponent(next)}`;
  return (
    <div className="bg-[#FBF7F1] min-h-[60vh] px-5 py-20 sm:py-28 text-center text-[#2A221D]" data-testid="classifieds-gate">
      <p className="text-[13px] font-semibold tracking-[0.18em] uppercase text-[#7A6D62]">Community classifieds</p>
      <h1 className="font-display font-semibold text-[34px] sm:text-[44px] leading-tight text-[#7A1C1C] mt-3 max-w-2xl mx-auto">Log in to see the classifieds</h1>
      <p className="mt-4 text-[17px] leading-relaxed text-[#5C5048] max-w-lg mx-auto">Listings are shared within our community. A free account is all you need to browse and contact sellers; no paid membership required.</p>
      <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
        <Link to={`${to}&mode=signup`} className={`${btn.solid} px-6`} data-testid="gate-signup">Create a free account</Link>
        <Link to={to} className={`${btn.outline} px-6 min-h-[46px]`} data-testid="gate-login">Log in</Link>
      </div>
    </div>
  );
}

export function SignInDialog({ next, onClose, text }) {
  const to = `/login?next=${encodeURIComponent(next)}`;
  return (
    <Modal title="Create a free account" onClose={onClose} testid="classified-signin">
      <p className="text-[15px] leading-relaxed text-[#5C5048] mb-5">{text}</p>
      <div className="flex flex-col sm:flex-row gap-2.5">
        <Link to={`${to}&mode=signup`} className={`${btn.solid} flex-1`} data-testid="classified-signup-link">Create a free account</Link>
        <Link to={to} className={`${btn.outline} flex-1`} data-testid="classified-signin-link">Sign in</Link>
      </div>
    </Modal>
  );
}

// A contact can hold an email, a phone number or both; each becomes a link
export function ContactLinks({ text, light }) {
  const parts = (text || "").split(/([^\s@,;]+@[^\s@,;]+\.[^\s@,;]+|\+?[\d(][\d\s().-]{6,}\d)/g).filter((p) => p.trim());
  return (
    <span className={`text-sm font-semibold break-words ${light ? "text-[#F2E4D3]" : "text-[#2A221D]"}`} data-testid="classified-contact">
      {parts.map((p, i) => (p.includes("@")
        ? <a key={i} href={`mailto:${p}`} className="underline underline-offset-2 break-all">{p}</a>
        : p.replace(/\D/g, "").length >= 7
          ? <a key={i} href={`tel:${p.replace(/[^\d+]/g, "")}`} className="underline underline-offset-2 whitespace-nowrap">{p}</a>
          : <span key={i}>{p}</span>))}
    </span>
  );
}

// "Show contact" (or "Reply" for wanted posts): signed-in accounts only
export function ShowContact({ c, className = btn.outline, light, label }) {
  const { isAuthed } = useMemberAuth();
  const loc = useLocation();
  const [state, setState] = useState({ busy: false, contact: null, error: "", ask: false });
  if (!c.has_contact) return null;
  if (state.contact) return <ContactLinks text={state.contact} light={light} />;
  const click = async () => {
    if (!isAuthed) { setState((s) => ({ ...s, ask: true })); return; }
    setState((s) => ({ ...s, busy: true, error: "" }));
    try {
      const r = await apiClient.post(`/classifieds/${c.id}/contact`);
      setState({ busy: false, contact: r.data.contact || "No contact given", error: "", ask: false });
    } catch (e) {
      if (e.response?.status === 401) setState((s) => ({ ...s, busy: false, ask: true }));
      else setState((s) => ({ ...s, busy: false, error: e.response?.data?.detail || "Please try again." }));
    }
  };
  return (
    <>
      <button type="button" onClick={click} disabled={state.busy} className={`${className} whitespace-nowrap`} data-testid={`show-contact-${c.id}`} aria-label={`${label || "Show contact"}: ${c.title}`}>
        {state.busy && <Loader2 className="w-4 h-4 animate-spin" />}{label || (c.category === "wanted" ? "Reply" : "Show contact")}
      </button>
      {state.error && <span role="alert" className="block text-xs text-rose-700 mt-1">{state.error}</span>}
      {state.ask && <SignInDialog next={loc.pathname.startsWith("/classified/listing/") ? loc.pathname : listingPath(c)} onClose={() => setState((s) => ({ ...s, ask: false }))}
        text="Contact details are shown to signed-in people only, to keep spam away from our members. An account is free and takes a minute." />}
    </>
  );
}

export const useClassifiedOptions = () => {
  const [options, setOptions] = useState(null);
  useEffect(() => { apiClient.get("/classifieds/options").then((r) => setOptions(r.data)).catch(() => setOptions({ categories: [], areas: [], failed: true })); }, []);
  return options;
};
