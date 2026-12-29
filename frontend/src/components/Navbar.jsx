import React, { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Menu, X, ChevronDown, Phone, Mail, LogIn, LogOut, User, Heart } from "lucide-react";
import { useNav } from "./PageGuard";
import { useSiteSettings } from "../api/SiteSettingsContext";
import { Button } from "./ui/button";
import { useMemberAuth } from "../api/MemberAuthContext";
import useMembershipCta from "./useMembershipCta";

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [openSubmenu, setOpenSubmenu] = useState(null);
  const location = useLocation();
  const { isAuthed, member, logout } = useMemberAuth();
  const navigate = useNavigate();
  const cta = useMembershipCta("Join Us");
  const nav = useNav();
  const { contact_phone } = useSiteSettings();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
    setOpenSubmenu(null);
  }, [location.pathname]);

  return (
    <div className="sticky top-0 z-50">
      {/* Top utility bar */}
      <div className="hidden md:block bg-[#8B1A1A] text-amber-50 text-xs">
        <div className="max-w-7xl mx-auto px-6 py-2 flex items-center justify-between">
          <div className="flex items-center gap-5">
            <span className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5" /> {contact_phone}</span>
            <span className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> contact@indiaclubdayton.org</span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/classified" className="hover:text-amber-200 transition">Classifieds</Link>
            <Link to="/sponsorship/donate" className="hover:text-amber-200 transition">Donate</Link>
            <Link to="/sponsorship/become-sponsor" className="hover:text-amber-200 transition">Advertise With Us</Link>
            {isAuthed ? (
              <Link to="/member/dashboard" className="flex items-center gap-1 hover:text-amber-200 transition" data-testid="navbar-dashboard-link">
                <User className="w-3.5 h-3.5" /> Hi, {member?.first_name || "Member"}
              </Link>
            ) : (
              <Link to="/login" className="flex items-center gap-1 hover:text-amber-200 transition" data-testid="navbar-login-link">
                <LogIn className="w-3.5 h-3.5" /> Member Login
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Main nav */}
      <nav className={`transition-all duration-300 ${scrolled ? "bg-white/95 backdrop-blur shadow-md" : "bg-white"}`}>
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex items-center justify-between h-20">
            {/* Logo */}
            <Link to="/" className="flex items-center gap-3 group">
              <div className="relative h-12 flex items-center">
                <img src="/icgd/misc/newweblogo.png" alt="India Club of Greater Dayton" className="h-12 w-auto" />
              </div>
            </Link>

            {/* Desktop nav */}
            <ul className="hidden lg:flex items-center gap-1">
              {nav.map((item) => (
                <li key={item.label} className="relative group">
                  <Link to={item.to} className="flex items-center gap-1 px-3 py-2 rounded-md text-stone-800 hover:text-[#8B1A1A] font-medium text-sm transition-colors">
                    {item.label}
                    {item.children && <ChevronDown className="w-3.5 h-3.5" />}
                  </Link>
                  {item.children && (
                    <div className="absolute left-0 top-full pt-2 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50">
                      <div className="min-w-[240px] bg-white rounded-lg shadow-xl border border-stone-200 overflow-hidden">
                        <div className="h-1 bg-gradient-to-r from-[#8B1A1A] via-[#E07A1F] to-[#C9A961]" />
                        <ul className="py-2">
                          {item.children.map((c) => (
                            <li key={c.label}>
                              <Link to={c.to} className="block px-4 py-2 text-sm text-stone-700 hover:bg-amber-50 hover:text-[#8B1A1A] transition-colors">
                                {c.label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>

            <div className="hidden lg:flex items-center gap-2">
              <Link to={cta.to}>
                <Button className="bg-[#8B1A1A] hover:bg-[#6f1414] text-amber-50 font-medium" data-testid="nav-membership-cta">{cta.label}</Button>
              </Link>
            </div>

            {/* Phones and tablets: sign-in / account stays visible next to the menu button */}
            <div className="lg:hidden flex items-center gap-1">
              {isAuthed ? (
                <Link to="/member/dashboard" className="flex items-center gap-1.5 px-2.5 py-2 rounded-md text-sm font-medium text-[#8B1A1A] hover:bg-amber-50" data-testid="mobile-account-link" aria-label="My account">
                  <User className="w-5 h-5" /> <span className="max-w-[7rem] truncate">{member?.first_name || "Account"}</span>
                </Link>
              ) : (
                <Link to="/login" className="flex items-center gap-1.5 px-2.5 py-2 rounded-md text-sm font-medium text-[#8B1A1A] hover:bg-amber-50" data-testid="mobile-login-link">
                  <LogIn className="w-5 h-5" /> Log in
                </Link>
              )}
              <button onClick={() => setOpen(!open)} className="p-2 text-[#8B1A1A]" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} data-testid="mobile-menu-toggle">
                {open ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile menu */}
        {open && (
          <div className="lg:hidden border-t border-stone-200 bg-white max-h-[80vh] overflow-y-auto">
            <ul className="px-6 py-4 space-y-1">
              <li className="pb-3 mb-2 border-b border-stone-100" data-testid="mobile-menu-account">
                {isAuthed ? (
                  <div className="flex items-center justify-between gap-2">
                    <Link to="/member/dashboard" className="flex items-center gap-2 py-2 font-medium text-[#8B1A1A]">
                      <User className="w-4 h-4" /> My Dashboard{member?.first_name ? ` · ${member.first_name}` : ""}
                    </Link>
                    <button onClick={() => { logout(); setOpen(false); navigate("/"); }} className="flex items-center gap-1.5 py-2 text-sm text-stone-600 hover:text-[#8B1A1A]" data-testid="mobile-logout">
                      <LogOut className="w-4 h-4" /> Sign out
                    </button>
                  </div>
                ) : (
                  <Link to="/login" className="flex items-center gap-2 py-2 font-medium text-[#8B1A1A]" data-testid="mobile-menu-login">
                    <LogIn className="w-4 h-4" /> Member Login / Register
                  </Link>
                )}
              </li>
              {nav.map((item) => (
                <li key={item.label}>
                  <div className="flex items-center justify-between">
                    <Link to={item.to} className="py-2 font-medium text-stone-800">{item.label}</Link>
                    {item.children && (
                      <button onClick={() => setOpenSubmenu(openSubmenu === item.label ? null : item.label)} className="p-2 text-stone-500">
                        <ChevronDown className={`w-4 h-4 transition ${openSubmenu === item.label ? "rotate-180" : ""}`} />
                      </button>
                    )}
                  </div>
                  {item.children && openSubmenu === item.label && (
                    <ul className="pl-4 mb-2 border-l-2 border-amber-200 space-y-1">
                      {item.children.map((c) => (
                        <li key={c.label}>
                          <Link to={c.to} className="block py-1.5 text-sm text-stone-600 hover:text-[#8B1A1A]">{c.label}</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
              <li className="pt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-stone-600">
                <Link to="/sponsorship/donate" className="flex items-center gap-1 py-1.5 hover:text-[#8B1A1A]"><Heart className="w-3.5 h-3.5" /> Donate</Link>
                <Link to="/sponsorship/become-sponsor" className="py-1.5 hover:text-[#8B1A1A]">Advertise With Us</Link>
                <span className="py-1.5 flex items-center gap-1"><Phone className="w-3.5 h-3.5" /> {contact_phone}</span>
              </li>
              <li>
                <Link to={cta.to} className="block mt-4 text-center bg-[#8B1A1A] text-amber-50 py-2 rounded-md">{cta.label}</Link>
              </li>
            </ul>
          </div>
        )}
      </nav>
    </div>
  );
}
