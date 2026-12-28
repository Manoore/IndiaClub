import React, { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useParams, useSearchParams } from "react-router-dom";
import { ChevronDown, Loader2, Search, SlidersHorizontal } from "lucide-react";
import { apiClient } from "../api/client";
import { useMemberAuth } from "../api/MemberAuthContext";
import {
  ago, btn, card, CategoryPill, ClassifiedsGate, ClubPill, FeaturedPill, isFree, listingPath, ListingPhoto, meta, OfferPill, posted, ShowContact, SoftPill,
  useClassifiedOptions, utc,
} from "../components/ClassifiedParts";
import ClassifiedPostPage from "./ClassifiedPostPage";

const PAGE = 20;
const SHOW_ONLY = [
  { key: "free", label: "Free items", test: isFree },
  { key: "offer", label: "Has an ICGD member offer", test: (c) => !!c.member_offer },
  { key: "week", label: "Posted in the last 7 days", test: (c) => Date.now() - utc(c.created_at) < 7 * 86400000 },
  { key: "business", label: "Business listings", test: (c) => c.poster === "business" },
];
const priceOf = (c) => {
  if (isFree(c)) return 0;
  const m = (c.price || "").replace(/,/g, "").match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : Infinity;
};

function ClubAction({ c }) {
  if (c.website) return <a href={c.website} target="_blank" rel="noopener noreferrer" className={btn.gold}>{c.cta_label || "Learn more"}</a>;
  if (c.has_contact) return <ShowContact c={c} className={btn.gold} light label={c.cta_label || undefined} />;
  return <Link to={listingPath(c)} className={btn.gold}>Read more</Link>;
}

function FeaturedCard({ c, icon }) {
  const where = meta([c.poster === "club" ? "Club notice" : c.category_label, c.location, c.price]);
  const shell = "snap-start shrink-0 w-[78vw] max-w-[300px] sm:w-auto sm:max-w-none flex flex-col rounded-xl overflow-hidden border";
  if (c.poster === "club") {
    return (
      <article className={`${shell} bg-[#7A1C1C] border-[#7A1C1C] p-[18px]`} data-testid={`featured-${c.id}`}>
        <div><ClubPill /></div>
        <h3 className="mt-2.5 text-lg font-bold leading-snug text-[#FBF3E6]"><Link to={listingPath(c)} className="hover:underline">{c.title}</Link></h3>
        <p className="mt-2.5 text-sm leading-snug text-[#F2E4D3]">{where}</p>
        {c.description && <p className="mt-2 text-sm leading-relaxed text-[#F2E4D3]/85 line-clamp-4">{c.description}</p>}
        <div className="mt-auto pt-5"><ClubAction c={c} /></div>
      </article>
    );
  }
  if (c.format === "rich") {
    return (
      <article className={`${shell} bg-white border-[#E8DFD3]`} data-testid={`featured-${c.id}`}>
        <Link to={listingPath(c)} tabIndex={-1} aria-hidden="true"><ListingPhoto c={c} icon={icon} className="w-full aspect-[4/3]" /></Link>
        <div className="p-4 flex flex-col items-start gap-2">
          <div className="flex flex-wrap gap-1.5"><FeaturedPill /><SoftPill>{c.poster === "business" ? "Business" : "Member"}</SoftPill></div>
          <h3 className="text-base font-bold leading-snug text-[#2A221D]"><Link to={listingPath(c)} className="hover:text-[#7A1C1C]">{c.title}</Link></h3>
          <p className="text-sm leading-snug text-[#5C5048]">{where}</p>
          {c.member_offer && <OfferPill>{c.member_offer}</OfferPill>}
        </div>
      </article>
    );
  }
  return (
    <article className={`${shell} bg-white border-[#E8DFD3] p-[18px]`} data-testid={`featured-${c.id}`}>
      <div className="flex flex-wrap gap-1.5"><FeaturedPill /><SoftPill>Member</SoftPill></div>
      <h3 className="mt-2.5 text-lg font-bold leading-snug text-[#2A221D]"><Link to={listingPath(c)} className="hover:text-[#7A1C1C]">{c.title}</Link></h3>
      <p className="mt-2.5 text-sm leading-snug text-[#5C5048]">{where}</p>
      <p className="mt-2.5 text-sm text-[#5C5048]">{posted(c.created_at)}</p>
      <div className="mt-auto pt-5"><ShowContact c={c} /></div>
    </article>
  );
}

function RichRow({ c, icon }) {
  const club = c.poster === "club";
  return (
    <li className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4 sm:items-center" data-testid={`listing-${c.id}`}>
      {(!club || c.image_url) && (
        <Link to={listingPath(c)} tabIndex={-1} aria-hidden="true" className="shrink-0"><ListingPhoto c={c} icon={icon} className="w-full sm:w-[180px] aspect-[4/3] rounded-lg" /></Link>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap gap-1.5">
          {club ? <ClubPill /> : c.poster === "business" && <SoftPill>Business</SoftPill>}
          {c.member_offer && <OfferPill>{c.member_offer}</OfferPill>}
        </div>
        <h3 className="mt-1.5 text-[17px] font-bold leading-snug text-[#2A221D]"><Link to={listingPath(c)} className="hover:text-[#7A1C1C]">{c.title}</Link></h3>
        {c.description && <p className="mt-1 text-sm leading-relaxed text-[#5C5048] line-clamp-2">{c.description}</p>}
        <p className="mt-1 text-sm text-[#6F6259]">{meta([c.category_label, c.location, c.price, posted(c.created_at)])}</p>
      </div>
      <div className="shrink-0 flex sm:flex-col items-center sm:items-start gap-x-4 gap-y-2 max-w-full sm:max-w-[190px]">
        <ShowContact c={c} />
        {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-[#7A1C1C] underline underline-offset-2">{club && c.cta_label ? c.cta_label : "Website"}</a>}
      </div>
    </li>
  );
}

const SingleRow = ({ c }) => (
  <li className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4" data-testid={`listing-${c.id}`}>
    <p className="flex-1 min-w-0 text-sm leading-relaxed text-[#5C5048]">
      <Link to={listingPath(c)} className="text-base font-bold text-[#2A221D] hover:text-[#7A1C1C]">{c.title}</Link>
      {" · "}{meta([c.price, c.location, ago(c.created_at)])}
    </p>
    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 max-w-full sm:max-w-[60%]">
      <CategoryPill c={c} /><ShowContact c={c} />
    </div>
  </li>
);

const selectCls = "appearance-none w-full rounded-lg bg-white pl-4 pr-10 text-[#2A221D] cursor-pointer";
const Select = ({ children, wrap = "", className = "", ...p }) => (
  <div className={`relative ${wrap}`}>
    <select {...p} className={`${selectCls} ${className}`}>{children}</select>
    <ChevronDown className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#5C5048]" />
  </div>
);

const postText = (o) => {
  const t = (k) => o?.types?.find((x) => x.key === k);
  if (!t("free")) return "Paid members get a free ad with their membership.";
  const per = o.period_months === 1 ? "month" : `${o.period_months} months`;
  return [t("individual").free_regular > 0 && "Paid members get a free regular ad with their membership.", t("business").free_enhanced > 0 && "Business members get a free ad with a photo.",
    t("free").regular_price != null && `With a free account, a regular ad is $${t("free").regular_price} per ${per}.`].filter(Boolean).join(" ");
};

function Browse() {
  const options = useClassifiedOptions();
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [expired, setExpired] = useState(false);
  const [q, setQ] = useState(params.get("q") || "");
  const [area, setArea] = useState("");
  const [only, setOnly] = useState([]);
  const [sort, setSort] = useState("new");
  const [shown, setShown] = useState(PAGE);
  const [openFilters, setOpenFilters] = useState(false);
  const category = params.get("category") || "";

  useEffect(() => { apiClient.get("/classifieds").then((r) => setItems(r.data || [])).catch((e) => (e.response?.status === 401 ? setExpired(true) : setFailed(true))); }, []);
  useEffect(() => { setShown(PAGE); }, [q, area, only, sort, category]);

  const pickCategory = (key) => setParams((p) => { if (key) p.set("category", key); else p.delete("category"); return p; }, { replace: true });

  // Everything except the category, so each chip can say how many listings it would show
  const base = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (items || []).filter((c) => {
      const text = `${c.title} ${c.description || ""} ${c.business?.name || ""}`.toLowerCase();
      return words.every((w) => text.includes(w)) && (!area || c.location === area)
        && only.every((k) => SHOW_ONLY.find((o) => o.key === k).test(c));
    });
  }, [items, q, area, only]);
  const counts = useMemo(() => base.reduce((a, c) => ({ ...a, [c.category]: (a[c.category] || 0) + 1 }), {}), [base]);
  const list = useMemo(() => {
    const l = base.filter((c) => !category || c.category === category);
    return sort === "price" ? [...l].sort((a, b) => priceOf(a) - priceOf(b)) : l;
  }, [base, category, sort]);
  // Paid places first (photos, then single lines), club notices last
  const paid = list.filter((c) => c.featured && c.poster !== "club");
  const strip = [...paid.filter((c) => c.format === "rich"), ...paid.filter((c) => c.format !== "rich"), ...list.filter((c) => c.poster === "club")];

  const cats = options?.categories || [];
  const icons = Object.fromEntries(cats.map((c) => [c.key, c.icon]));
  const p = options?.prices;
  const filtered = !!(q || area || only.length || category);
  const clear = () => { setQ(""); setArea(""); setOnly([]); pickCategory(""); };
  const chip = (on) => `shrink-0 rounded-full border px-4 min-h-[44px] text-sm font-medium transition-colors ${on ? "bg-[#2A221D] border-[#2A221D] text-white" : "bg-white border-[#DDD2C3] text-[#2A221D] hover:border-[#7A1C1C]"}`;

  if (expired) return <ClassifiedsGate next="/classified" />;
  return (
    <div className="-mb-24 pb-24 bg-[#FBF7F1] text-[#2A221D]" data-testid="classifieds-page">
      <section className="bg-[#7A1C1C]">
        <div className="max-w-[1208px] mx-auto px-5 sm:px-6 pt-12 sm:pt-14 pb-10 sm:pb-12">
          <p className="text-[13px] font-semibold tracking-[0.18em] uppercase text-[#E9C77B]">Community classifieds</p>
          <h1 className="font-display font-semibold text-[34px] sm:text-[48px] leading-[1.15] text-[#FBF3E6] mt-4 max-w-[780px]">Buy, sell, rent and find help within the ICGD community</h1>
          <div className="mt-6 sm:mt-7 grid grid-cols-1 sm:grid-cols-[1fr_220px_auto] gap-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-[18px] top-1/2 -translate-y-1/2 text-[#5C5048]" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tutors, rooms, catering, rides…" aria-label="Search listings"
                className="w-full h-[52px] rounded-lg bg-white pl-[46px] pr-4 text-base text-[#2A221D] placeholder:text-[#7D7168]" data-testid="classifieds-search" />
            </div>
            <Select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area" className="h-[52px]" data-testid="classifieds-area">
              <option value="">All areas</option>
              {(options?.areas || []).map((a) => <option key={a}>{a}</option>)}
            </Select>
            <Link to="/classified/post-ad" className={`${btn.gold} h-[52px] px-6`} data-testid="classifieds-post">+ Post a listing</Link>
          </div>
        </div>
      </section>

      <div className="max-w-[1208px] mx-auto px-5 sm:px-6 pb-14">
        <div className="pt-5 -mx-5 px-5 sm:mx-0 sm:px-0 flex sm:flex-wrap gap-2.5 overflow-x-auto scrollbar-hide pb-1" role="group" aria-label="Category">
          <button type="button" onClick={() => pickCategory("")} aria-pressed={!category} className={chip(!category)} data-testid="chip-all">All · {base.length}</button>
          {cats.map((c) => (
            <button key={c.key} type="button" onClick={() => pickCategory(c.key)} aria-pressed={category === c.key} className={chip(category === c.key)} data-testid={`chip-${c.key}`}>{c.short} · {counts[c.key] || 0}</button>
          ))}
        </div>

        {strip.length > 0 && (
          <section className="mt-9" data-testid="featured-strip">
            <div className="flex items-end justify-between gap-4 mb-4">
              <h2 className="font-display font-semibold text-[28px] leading-tight text-[#7A1C1C]">Featured</h2>
              <Link to="/member/dashboard#listings" className="text-sm font-semibold text-[#7A1C1C] underline underline-offset-2 text-right">Feature your listing for ${p?.feature ?? 50} / {p?.feature_days ?? 30} days</Link>
            </div>
            <div className="-mx-5 px-5 sm:mx-0 sm:px-0 flex sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-[18px] overflow-x-auto sm:overflow-visible snap-x scroll-pl-5 pb-2 scrollbar-hide">
              {strip.map((c) => <FeaturedCard key={c.id} c={c} icon={icons[c.category]} />)}
            </div>
          </section>
        )}

        {items === null && !failed && <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-[#7A1C1C]" aria-label="Loading listings" /></div>}
        {failed && <p className={`${card} mt-10 p-8 text-center text-[#5C5048]`} role="alert">We couldn't load the listings. Please refresh the page in a moment.</p>}

        {items?.length === 0 && (
          <div className={`${card} mt-10 px-6 py-14 text-center`} data-testid="classifieds-empty">
            <h2 className="font-display font-semibold text-[28px] text-[#7A1C1C]">Be the first to post</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-[#5C5048] max-w-md mx-auto">The new classifieds board is open. Rooms, rides, tutors, furniture, jobs: if a neighbor could use it, list it here.</p>
            <Link to="/classified/post-ad" className={`${btn.solid} mt-6`}>Post a listing</Link>
          </div>
        )}

        {items?.length > 0 && (
          <div className="mt-10 grid lg:grid-cols-[262px_1fr] gap-5 lg:gap-7 items-start">
            <aside className={`${card} lg:p-5`}>
              <button type="button" onClick={() => setOpenFilters(!openFilters)} aria-expanded={openFilters} className="lg:hidden w-full flex items-center justify-between px-4 min-h-[48px] font-semibold text-[15px]" data-testid="filters-toggle">
                <span className="flex items-center gap-2"><SlidersHorizontal className="w-4 h-4" /> Filters{only.length ? ` · ${only.length}` : ""}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${openFilters ? "rotate-180" : ""}`} />
              </button>
              <div className={`${openFilters ? "block" : "hidden"} lg:block px-4 pb-4 lg:p-0`}>
                <h2 className="hidden lg:block font-semibold text-[15px]">Filters</h2>
                <fieldset className="lg:mt-3">
                  <legend className="text-[13px] text-[#6F6259] mb-1">Show only</legend>
                  {SHOW_ONLY.map((o) => (
                    <label key={o.key} className="flex items-center gap-3 text-sm min-h-[30px] py-0.5 cursor-pointer">
                      <input type="checkbox" checked={only.includes(o.key)} onChange={() => setOnly(only.includes(o.key) ? only.filter((k) => k !== o.key) : [...only, o.key])} className="w-[14px] h-[14px] accent-[#7A1C1C]" data-testid={`filter-${o.key}`} />{o.label}
                    </label>
                  ))}
                </fieldset>
                {filtered && <button type="button" onClick={clear} className="mt-3 text-sm font-semibold text-[#7A1C1C] underline underline-offset-2" data-testid="filters-clear">Clear all</button>}
              </div>
            </aside>

            <section aria-label="Listings" className="min-w-0">
              <div className="flex items-center justify-between gap-3 mb-3.5">
                <p className="text-sm text-[#6F6259]" aria-live="polite" data-testid="classifieds-count">{list.length} listing{list.length === 1 ? "" : "s"} · {sort === "new" ? "newest first" : "lowest price first"}</p>
                <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort" wrap="w-[158px] shrink-0" className="h-[44px] text-sm border border-[#DDD2C3]" data-testid="classifieds-sort">
                  <option value="new">Newest first</option>
                  <option value="price">Lowest price</option>
                </Select>
              </div>
              {list.length === 0 ? (
                <div className={`${card} px-6 py-12 text-center`} data-testid="classifieds-none">
                  <p className="font-semibold">No listings match</p>
                  <p className="text-sm text-[#5C5048] mt-1 mb-4">Try fewer words, another area, or all categories.</p>
                  <button type="button" onClick={clear} className={btn.outline}>Clear filters</button>
                </div>
              ) : (
                <ul className={`${card} divide-y divide-[#E8DFD3]`} data-testid="classifieds-list">
                  {list.slice(0, shown).map((c) => (c.format === "rich" || c.poster === "club" ? <RichRow key={c.id} c={c} icon={icons[c.category]} /> : <SingleRow key={c.id} c={c} />))}
                </ul>
              )}
              {list.length > shown && (
                <div className="text-center mt-4"><button type="button" onClick={() => setShown(shown + PAGE)} className={`${btn.outline} px-7`} data-testid="classifieds-more">Load more listings</button></div>
              )}
            </section>
          </div>
        )}

        <section className="mt-14 lg:-mx-8 rounded-2xl bg-[#F3EBDF] px-5 sm:px-8 py-8 flex flex-col lg:flex-row lg:items-center gap-6 lg:gap-9">
          <div className="flex-1">
            <h2 className="font-display font-semibold text-[26px] leading-tight">Post your own listing</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-[#5C5048]">{postText(options)} Listings are reviewed within 48–72 hours.</p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link to="/classified/post-ad" className={btn.solid}>Post a listing</Link>
            <Link to="/membership" className={`${btn.outline} min-h-[46px] px-5 !bg-transparent hover:!bg-[#7A1C1C]`}>Become a member</Link>
          </div>
        </section>
      </div>
    </div>
  );
}

// Older menu links (categories, locations, all-ads, post-ads) keep working
export default function ClassifiedPage() {
  const { sub } = useParams();
  const { search } = useLocation();
  const { isAuthed, bootstrapping } = useMemberAuth();
  if (sub === "business-directory") return <Navigate to="/business-directory" replace />;
  if (sub === "post-ad" || sub === "post-ads") return <ClassifiedPostPage />;
  if (bootstrapping) return <div className="bg-[#FBF7F1] min-h-[60vh] flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-[#7A1C1C]" aria-label="Loading" /></div>;
  if (!isAuthed) return <ClassifiedsGate next={`/classified${search}`} />;
  return <Browse />;
}
