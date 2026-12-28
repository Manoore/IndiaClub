import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Calendar, Download, Eye, Images, Info, MapPin, Star } from "lucide-react";
import { absoluteUrl, thumbUrl, fullOnError } from "../api/client";
import useMembershipCta from "./useMembershipCta";

const eyebrow = "font-cinzel text-xs tracking-[0.22em] text-[#E07A1F]";

export const PreviewBar = () => (
  <div className="bg-amber-300 text-stone-900 text-sm font-medium px-6 py-2.5 flex items-center justify-center gap-2 text-center" role="status" data-testid="preview-bar">
    <Eye className="w-4 h-4 flex-shrink-0" /> Preview. Visitors can't see this until you publish.
  </div>
);

// Formatted text. The server has already removed everything except simple formatting and safe links.
export const RichText = ({ html, className = "" }) => (html ? <div className={`rich-text ${className}`} dangerouslySetInnerHTML={{ __html: html }} /> : null);

const SmartLink = ({ to, className, children }) => {
  const cta = useMembershipCta();
  // The standard membership button follows the visitor: join, renew, upgrade or open the dashboard
  if (to === "/membership" && children === "Become a Member") return <Link to={cta.to} className={className}>{cta.label}</Link>;
  if (to.startsWith("/") && !to.startsWith("/api/")) return <Link to={to} className={className}>{children}</Link>;
  const web = /^(https?:|\/api\/)/i.test(to);
  return <a href={absoluteUrl(to)} className={className} {...(web ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{children}</a>;
};

const Buttons = ({ items, dark }) => (
  <div className="flex flex-wrap gap-3">
    {items.map((b, i) => (
      <SmartLink key={i} to={b.link} className={`px-5 py-2.5 rounded-md text-sm font-medium transition ${dark
        ? (i === 0 ? "bg-[#E07A1F] hover:bg-[#c66c1a] text-white" : "border border-amber-100/40 hover:bg-white/10")
        : (i === 0 ? "bg-[#8B1A1A] hover:bg-[#6f1414] text-amber-50" : "border-2 border-[#8B1A1A] text-[#8B1A1A] hover:bg-[#8B1A1A] hover:text-amber-50")}`}>{b.label}</SmartLink>
    ))}
  </div>
);

const factIcon = (label) => (/venue|where|location|address|place/i.test(label) ? MapPin : /date|time|timing|when|day/i.test(label) ? Calendar : Info);

function Section({ s }) {
  const items = s.items || [];
  const picture = s.image_url && <img src={absoluteUrl(s.image_url)} alt={s.title || ""} loading="lazy" className="w-full rounded-xl object-cover max-h-[520px]" />;
  const heading = s.title && <h2 className="font-display text-3xl text-[#8B1A1A] break-words">{s.title}</h2>;
  if (s.highlight) {
    return (
      <div className="h-full bg-[#8B1A1A] text-amber-50 rounded-2xl p-7 space-y-4">
        {s.title && <h2 className="font-display text-2xl break-words">{s.title}</h2>}
        <RichText html={s.html} className="rich-text-light" />
        {picture}
        {s.type === "buttons" ? <Buttons items={items} dark /> : items.length > 0 && <ul className="space-y-2">{items.map((i, n) => <li key={n}>{i.label && <b>{i.label}{i.text ? ": " : ""}</b>}{i.text}</li>)}</ul>}
      </div>
    );
  }
  switch (s.type) {
    case "list":
      return (
        <div className="h-full bg-white p-6 rounded-2xl border border-amber-100">
          {s.title && <h2 className={`${eyebrow} mb-3`}>{s.title.toUpperCase()}</h2>}
          <RichText html={s.html} className="mb-3 text-sm" />
          <ul className="space-y-2">{items.map((i, n) => <li key={n} className="flex items-start gap-2 text-stone-700 text-sm"><Star className="w-4 h-4 text-[#E07A1F] mt-0.5 flex-shrink-0 fill-current" /><span className="min-w-0 break-words">{i.label && <b>{i.label}{i.text ? ": " : ""}</b>}{i.text}</span></li>)}</ul>
        </div>
      );
    case "details":
      return (
        <div className="space-y-3">
          {s.title && <h2 className={eyebrow}>{s.title.toUpperCase()}</h2>}
          <RichText html={s.html} className="text-sm" />
          <dl className="space-y-3">
            {items.map((i, n) => {
              const Icon = factIcon(i.label);
              return (
                <div key={n} className="bg-white p-5 rounded-xl border border-amber-100 flex items-start gap-3">
                  <Icon className="w-5 h-5 text-[#8B1A1A] mt-0.5 flex-shrink-0" />
                  <div className="min-w-0"><dt className="text-sm text-stone-600">{i.label}</dt><dd className="font-medium text-stone-900 whitespace-pre-line break-words">{i.text}</dd></div>
                </div>
              );
            })}
          </dl>
        </div>
      );
    case "buttons":
      return <div className="space-y-4">{heading}<RichText html={s.html} />{picture}<Buttons items={items} /></div>;
    case "photos":
      return (
        <div className="space-y-4">{heading}<RichText html={s.html} />
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {items.filter((i) => i.image_url).map((i, n) => (
              <figure key={n}><img src={absoluteUrl(i.image_url)} alt={i.label || ""} loading="lazy" className="w-full aspect-[4/3] object-cover rounded-xl" />{i.label && <figcaption className="mt-1.5 text-sm text-stone-600">{i.label}</figcaption>}</figure>
            ))}
          </div>
        </div>
      );
    case "video":
      return (
        <div className="space-y-4">{heading}<RichText html={s.html} />
          {s.embed && <div className="aspect-video rounded-xl overflow-hidden bg-black"><iframe src={s.embed} title={s.title || "Video"} className="w-full h-full" loading="lazy" allow="fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>}
        </div>
      );
    case "files":
      return (
        <div className="space-y-4">{heading}<RichText html={s.html} />
          <ul className="space-y-2">{items.map((i, n) => (
            <li key={n}><SmartLink to={i.link} className="flex items-center gap-3 p-4 bg-white border border-amber-100 rounded-xl hover:border-[#8B1A1A] text-[#8B1A1A] font-medium"><Download className="w-5 h-5 flex-shrink-0" />{i.label}</SmartLink></li>
          ))}</ul>
        </div>
      );
    default:
      return <div className="space-y-4">{heading}{picture}<RichText html={s.html} className="font-serif text-lg" /></div>;
  }
}

export function SectionGrid({ sections }) {
  return (
    <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-2 gap-x-8 gap-y-10">
      {sections.map((s) => <div key={s.id} className={`min-w-0 ${s.half ? "" : "md:col-span-2"}`} data-testid={`section-${s.type}`}><Section s={s} /></div>)}
    </div>
  );
}

export const albumLink = (name) => `/gallery?album=${encodeURIComponent(name)}`;

export function EventAlbums({ albums }) {
  if (!albums?.length) return null;
  return (
    <section className="py-16 bg-white" data-testid="event-albums">
      <div className="max-w-7xl mx-auto px-6">
        <h2 className="font-display text-3xl md:text-4xl text-stone-900 mb-7">Photo galleries</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {albums.map((a) => (
            <Link key={a.name} to={albumLink(a.name)} className="group card-hover bg-cream rounded-xl border border-amber-100 overflow-hidden" data-testid={`album-${a.name}`}>
              <div className="aspect-[3/2] overflow-hidden bg-stone-100"><img src={thumbUrl(absoluteUrl(a.cover_url), "l")} onError={fullOnError(absoluteUrl(a.cover_url))} alt="" loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition duration-500" /></div>
              <div className="p-5">
                <h3 className="font-display text-xl text-stone-900 break-words">{a.title}</h3>
                <p className="text-sm text-stone-600 mt-0.5">{a.year && a.title !== String(a.year) ? `${a.year} · ` : ""}{a.count} {a.count === 1 ? "photo" : "photos"}</p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#8B1A1A]"><Images className="w-4 h-4" /> View Photo Gallery <ArrowRight className="w-4 h-4" /></span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
