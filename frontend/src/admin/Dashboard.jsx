import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiClient } from "../api/client";
import { useAdminAuth } from "../api/AdminAuthContext";
import OldSiteTable from "./OldSiteTable";
import { Users, Inbox, DollarSign, Calendar, ClipboardList, Building2, Newspaper, Image, Tag, Ticket, Award, Handshake, Store } from "lucide-react";

// Each card opens the screen behind the number (filtered where the screen supports it)
const CARDS = [
  { key: "members_active", label: "Active Members", icon: Users, color: "#2E5E3E", to: "/admin/members?status=active", area: "members" },
  { key: "members_pending", label: "Pending Approvals", icon: ClipboardList, color: "#E07A1F", to: "/admin/members?status=pending", area: "members" },
  { key: "members", label: "Total Members", icon: Users, color: "#8B1A1A", to: "/admin/members", area: "members" },
  { key: "subscribers", label: "Newsletter Subs", icon: Users, color: "#C9A961", to: "/admin/subscribers", area: "content" },
  { key: "donations", label: "Donations", icon: DollarSign, color: "#2E5E3E", to: "/admin/donations", area: "finance" },
  { key: "contact", label: "Contact Inbox", icon: Inbox, color: "#C9A961", to: "/admin/contact-messages", area: "content" },
  { key: "events", label: "Events", icon: Calendar, color: "#8B1A1A", to: "/admin/events", area: "events" },
  { key: "ticket_orders", label: "Ticket Orders", icon: Ticket, color: "#E07A1F", to: "/admin/ticket-orders", area: "tickets" },
  { key: "tickets_sold", label: "Tickets Sold", icon: Ticket, color: "#2E5E3E", to: "/admin/ticket-orders", area: "tickets" },
  { key: "news", label: "News", icon: Newspaper, color: "#E07A1F", to: "/admin/news", area: "content" },
  { key: "gallery", label: "Gallery", icon: Image, color: "#C9A961", to: "/admin/gallery", area: "content" },
  { key: "sponsors", label: "Sponsors", icon: Building2, color: "#2E5E3E", to: "/admin/sponsors", area: "sponsors" },
  { key: "classifieds_pending", label: "Classifieds to Review", icon: Tag, color: "#8B1A1A", to: "/admin/classifieds", area: ["content", "classifieds"] },
  { key: "registrations", label: "Sign-ups without a Ticket", icon: Award, color: "#E07A1F", to: "/admin/event-registrations", area: "events", hideZero: true },
  { key: "sponsorships_pending", label: "Sponsorships Awaiting Payment", icon: Handshake, color: "#E07A1F", to: "/admin/sponsorships?status=pending", area: "sponsors" },
  { key: "sponsorships_active", label: "Active Sponsorships", icon: Handshake, color: "#2E5E3E", to: "/admin/sponsorships?status=active", area: "sponsors" },
  { key: "businesses_pending", label: "Businesses to Review", icon: Store, color: "#8B1A1A", to: "/admin/businesses", area: "content" },
];

export default function Dashboard() {
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const { can } = useAdminAuth();
  const webmaster = can("users");
  const [old, setOld] = useState(null);
  useEffect(() => { if (webmaster) apiClient.get("/admin/old-site").then((r) => setOld(r.data)).catch(() => {}); }, [webmaster]);
  useEffect(() => {
    apiClient.get("/admin/stats").then((r) => { setStats(r.data); setLoading(false); }).catch(() => setLoading(false));
  }, []);
  return (
    <div>
      <div className="mb-7">
        <h1 className="font-display text-4xl text-stone-900">Dashboard</h1>
        <p className="text-stone-500 mt-1">Quick snapshot of everything happening at India Club.</p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {CARDS.filter((c) => can(...[].concat(c.area)) && !(c.hideZero && !stats[c.key])).map((c) => {
          const Icon = c.icon;
          return (
            <Link key={c.key} to={c.to} className="block p-5 bg-white border border-stone-200 rounded-xl card-hover hover:border-[#8B1A1A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B1A1A]" data-testid={`dash-card-${c.key}`}>
              <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3" style={{ background: `${c.color}1A` }}>
                <Icon className="w-5 h-5" style={{ color: c.color }} />
              </div>
              <div className="font-display text-3xl text-stone-900">{loading ? "—" : (stats[c.key] ?? 0).toLocaleString()}</div>
              <div className="text-xs text-stone-500 mt-1">{c.label}</div>
            </Link>
          );
        })}
      </div>

      {old?.kinds.length > 0 && (
        <section className="mt-10" data-testid="dash-old-site">
          <h2 className="font-display text-2xl text-stone-900 mb-3">Old site and new site totals</h2>
          <OldSiteTable kinds={old.kinds} name={(k) => <Link to={`/admin/old-site?kind=${k.kind}`} className="font-medium text-[#8B1A1A] underline-offset-2 hover:underline">{k.label}</Link>} />
        </section>
      )}

      <div className="mt-10 grid lg:grid-cols-2 gap-5">
        <div className="p-6 bg-gradient-to-br from-[#8B1A1A] to-[#6f1414] text-amber-50 rounded-2xl">
          <h3 className="font-display text-2xl mb-2">Welcome back!</h3>
          <p className="text-amber-50/80">You're managing India Club of Greater Dayton. Browse the sidebar to manage content, partners, and review submissions.</p>
          <div className="mt-5 flex gap-2 flex-wrap">
            {can("users") && <Link to="/admin/old-site" className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded text-sm font-medium transition">Old site totals</Link>}
            <a href="/admin/events" className="px-4 py-2 bg-[#E07A1F] hover:bg-[#c66c1a] rounded text-sm font-medium transition">Manage Events</a>
            <a href="/admin/classifieds" className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded text-sm font-medium transition">Review classifieds</a>
          </div>
        </div>
        <div className="p-6 bg-white border border-stone-200 rounded-2xl">
          <h3 className="font-display text-xl text-[#8B1A1A] mb-3">Quick Tips</h3>
          <ul className="space-y-2 text-sm text-stone-700">
            <li>• Upload images directly from edit screens — they're stored in MongoDB.</li>
            <li>• Use the Search box on every page to quickly filter records.</li>
            <li>• Change your password under <strong>Settings</strong>.</li>
            <li>• Submissions are saved permanently — delete only when sure.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
