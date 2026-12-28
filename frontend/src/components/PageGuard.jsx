import React from "react";
import { Link, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { NAV } from "../data/mock";
import { useSiteSettings, useSiteSettingsRaw } from "../api/SiteSettingsContext";
import { wantsPreview } from "../api/usePageContent";

// Pages an admin switched off (Admin > Site Content > Pages) come as addresses in settings.hidden_pages
export const isHidden = (path, hidden) => (hidden || []).some((h) => path === h || path.startsWith(`${h}/`));

// The public menu without links to pages that are off
export function useNav() {
  const { hidden_pages: off, event_pages: pages } = useSiteSettings();
  // Event pages the club added itself follow the usual ones
  const menu = NAV.map((n) => (n.to !== "/events" ? n : { ...n, children: [...n.children, ...(pages || []).map((p) => ({ label: p.name, to: `/events/${p.slug}` })).filter((p) => !n.children.some((c) => c.to === p.to))] }));
  return menu.filter((n) => !isHidden(n.to, off)).map((n) => (n.children ? { ...n, children: n.children.filter((c) => !isHidden(c.to, off)) } : n));
}

export default function PageGuard({ children }) {
  const { settings, loading } = useSiteSettingsRaw();
  const loc = useLocation();
  const path = loc.pathname.replace(/\/+$/, "");
  if (!isHidden(path, settings.hidden_pages) || wantsPreview(loc.search)) return children;
  if (loading) return <div className="min-h-[55vh] bg-cream flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-[#8B1A1A]" aria-label="Loading" /></div>;
  return (
    <section className="bg-cream min-h-[55vh] px-6 py-24 text-center" data-testid="page-unavailable">
      <h1 className="font-display text-4xl text-[#8B1A1A]">This page isn't available</h1>
      <p className="mt-3 text-stone-600">It may be back later. In the meantime, see what's happening at the club.</p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link to="/" className="px-6 py-3 bg-[#8B1A1A] hover:bg-[#6f1414] text-amber-50 rounded-md font-medium">Home</Link>
        <Link to="/events" className="px-6 py-3 border-2 border-[#8B1A1A] text-[#8B1A1A] rounded-md font-medium">Events</Link>
      </div>
    </section>
  );
}
