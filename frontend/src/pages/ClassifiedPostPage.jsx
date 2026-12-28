import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ImagePlus, Loader2 } from "lucide-react";
import { apiClient, absoluteUrl } from "../api/client";
import { useMemberAuth } from "../api/MemberAuthContext";
import { useToast } from "../hooks/use-toast";
import { startCardPayment } from "../components/PaymentMethodPicker";
import {
  btn, card, CategoryPill, FeaturedPill, ListingPhoto, longDate, meta, OfferPill, SoftPill, useClassifiedOptions, utc,
} from "../components/ClassifiedParts";

const EMPTY = { format: "single", title: "", category: "", location: "", price: "", contact: "", description: "", image_url: "", website: "", member_offer: "" };
const input = "w-full h-12 rounded-lg border border-[#DDD2C3] bg-white px-[15px] text-[15px] text-[#2A221D] placeholder:text-[#7D7168] focus:border-[#7A1C1C] focus:outline-none focus:ring-2 focus:ring-[#7A1C1C]/15 disabled:cursor-not-allowed";
const section = "rounded-xl border border-[#E8DFD3] p-5 sm:p-6";

const Field = ({ label, hint, children, className = "" }) => (
  <label className={`block text-sm font-medium ${className}`}>{label}<span className="block mt-1.5 font-normal">{children}</span>
    {hint && <span className="block mt-1.5 text-xs font-normal text-[#6F6259]">{hint}</span>}
  </label>
);

const Gate = ({ title, text, children }) => (
  <div className="bg-[#FBF7F1] min-h-[55vh]"><div className="max-w-xl mx-auto px-5 py-20 text-center" data-testid="post-gate">
    <h1 className="font-display font-semibold text-4xl text-[#7A1C1C]">{title}</h1>
    <p className="mt-3 text-[15px] leading-relaxed text-[#5C5048]">{text}</p>
    <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>
  </div></div>
);

function PhotoBox({ value, onChange, disabled }) {
  const ref = useRef();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const send = async (file) => {
    if (!file || disabled) return;
    if (!/^image\/(jpeg|png)$/.test(file.type)) { toast({ title: "Please choose a JPG or PNG photo", variant: "destructive" }); return; }
    if (file.size > 5 * 1024 * 1024) { toast({ title: "That photo is over 5 MB", description: "Please choose a smaller one.", variant: "destructive" }); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await apiClient.post("/members/me/classifieds/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      onChange(r.data.url);
    } catch (e) {
      toast({ title: "Upload failed", description: e.response?.data?.detail || "Please try again.", variant: "destructive" });
    } finally { setBusy(false); }
  };
  return (
    <div>
      <button type="button" disabled={disabled || busy} onClick={() => ref.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files?.[0]); }}
        className={`w-full h-[136px] rounded-lg border border-dashed overflow-hidden flex items-center justify-center gap-2 text-[13px] font-medium text-[#6F6259] ${over ? "border-[#7A1C1C] bg-[#F7EDE4]" : "border-[#C9BBA8]"} ${disabled ? "cursor-not-allowed" : "hover:border-[#7A1C1C]"}`} data-testid="post-photo">
        {busy ? <Loader2 className="w-5 h-5 animate-spin text-[#7A1C1C]" /> : value ? <img src={absoluteUrl(value)} alt="Your listing" className="w-full h-full object-cover" /> : <>{!disabled && <ImagePlus className="w-4 h-4" />} 1 image, JPG or PNG, up to 5 MB</>}
      </button>
      {value && <button type="button" onClick={() => onChange("")} className="mt-1.5 text-xs font-semibold text-[#7A1C1C] underline">Remove photo</button>}
      <input ref={ref} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => { send(e.target.files?.[0]); e.target.value = ""; }} data-testid="post-photo-input" />
    </div>
  );
}

export default function ClassifiedPostPage() {
  const { id } = useParams(); // editing an existing listing
  const nav = useNavigate();
  const { toast } = useToast();
  const { isAuthed } = useMemberAuth();
  const options = useClassifiedOptions();
  const [me, setMe] = useState(null);
  const [failed, setFailed] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [feature, setFeature] = useState(false);
  const [extra, setExtra] = useState(false);
  const [months, setMonths] = useState(1);
  const [rules, setRules] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isAuthed) return;
    apiClient.get("/members/me/classifieds").then((r) => {
      setMe(r.data);
      const own = id && r.data.listings.find((x) => x.id === id);
      if (own) setF(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, own[k] || EMPTY[k]])));
      else if (r.data.free_left.rich > 0) setF((x) => ({ ...x, format: "rich" }));
    }).catch(() => setFailed(true));
  }, [isAuthed, id]);

  const here = id ? `/classified/edit/${id}` : "/classified/post-ad";
  if (!isAuthed) {
    return <Gate title="Sign in to post a listing" text="A free account can post a paid ad. Paid members get a free ad with their membership.">
      <Link to={`/login?next=${encodeURIComponent(here)}`} className={btn.solid} data-testid="post-signin">Sign in</Link>
      <Link to={`/login?next=${encodeURIComponent(here)}&mode=signup`} className={btn.outline}>Create a free account</Link>
    </Gate>;
  }
  if (failed) return <Gate title="We couldn't load this page" text="Please refresh it in a moment."><Link to="/classified" className={btn.outline}>Back to classifieds</Link></Gate>;
  if (!me || !options) return <div className="bg-[#FBF7F1] min-h-[55vh] flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-[#7A1C1C]" aria-label="Loading" /></div>;
  if (!me.can_post) {
    return <Gate title="Posting isn't available for your account" text="You can browse and contact sellers. Paid members can post ads.">
      <Link to="/membership" className={btn.solid} data-testid="post-join">Become a member</Link>
      <Link to="/classified" className={btn.outline}>Back to classifieds</Link>
    </Gate>;
  }
  const own = id ? me.listings.find((x) => x.id === id) : null;
  if (id && (!own || own.state === "removed")) return <Gate title="This listing can't be edited" text="It may have been deleted or taken down."><Link to="/member/dashboard#listings" className={btn.solid}>My listings</Link></Gate>;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const rich = f.format === "rich";
  const p = options.prices || { feature: 50, feature_days: 30 };
  const renewing = !!(own?.extra && own.paid_until);
  const priceOf = (kind) => me.prices[renewing ? `${kind}_renewal` : kind];
  const rate = priceOf(rich ? "rich" : "single"); // per period; null when this ad isn't sold to this account
  const cost = (m) => Math.round((rate || 0) * m / me.period_months * 100) / 100;
  const per = me.period_months === 1 ? "month" : `${me.period_months} months`;
  // A listing being edited doesn't compete with itself, and months already paid keep covering it
  const ownPlace = !!(own && !own.extra && ["pending", "live"].includes(own.status) && own.format === f.format);
  const covered = !!(own?.extra && (own.months_credit > 0 || (own.paid_until && utc(own.paid_until) > new Date())));
  const freeLeft = ownPlace || me.free_left[f.format] > 0;
  const canFeature = !(own?.feature_credit > 0 || (own?.featured_until && utc(own.featured_until) > new Date()));
  const needsExtra = !covered && !freeLeft;
  const total = (feature && canFeature ? p.feature : 0) + (needsExtra && extra ? cost(months) : 0);
  const canDraft = !own || ["draft", "rejected", "closed"].includes(own.status);
  const cat = options.categories.find((c) => c.key === f.category);
  const n = me.allowance.total;

  const save = async (action) => {
    setError("");
    if (action === "submit" && needsExtra && !extra) {
      setError(rate == null ? "You've used your free ads, and this kind isn't sold to your account type." : n ? "Your free ad is already used. Tick \"Pay for this ad\", or mark your other ad as sold first." : "Tick \"Pay for this ad\" and choose how long it should run.");
      return;
    }
    setBusy(action);
    let r;
    try {
      const body = { ...f, action, rules_ok: rules, feature: feature && canFeature, extra_months: needsExtra && extra ? months : 0 };
      r = await (own ? apiClient.put(`/members/me/classifieds/${own.id}`, body) : apiClient.post("/members/me/classifieds", body));
    } catch (e) {
      const d = e.response?.data?.detail;
      setError(typeof d === "string" ? d : "Something isn't right. Please check the form and try again.");
      setBusy("");
      return;
    }
    if (r.data.order) {
      try { await startCardPayment("classified", r.data.order.id); return; } catch (e) {
        toast({ title: "Your listing is saved, but the payment page didn't open", description: "Use the Pay button on your dashboard to try again.", variant: "destructive" });
      }
    } else {
      toast(action === "draft" ? { title: "Draft saved" } : { title: "Submitted for review", description: "Listings are reviewed within 48–72 hours. Your dashboard shows when it goes live." });
    }
    nav("/member/dashboard#listings");
  };

  const typeCard = (value, title, text, disabled) => (
    <label className={`flex gap-3.5 rounded-lg border p-[18px] ${f.format === value ? "border-[#7A1C1C] ring-1 ring-[#7A1C1C] bg-white" : "border-[#DDD2C3] bg-[#F9F5EE]"} ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`} data-testid={`post-type-${value}`}>
      <input type="radio" name="format" value={value} checked={f.format === value} disabled={disabled || covered} onChange={() => setF({ ...f, format: value })} className="mt-1 shrink-0 accent-[#7A1C1C]" />
      <span><span className="block text-base font-semibold leading-snug">{title}</span><span className="block mt-1 text-xs leading-snug text-[#6F6259]">{text}</span></span>
    </label>
  );
  const off = !rich;
  const sample = !f.title;
  const preview = { ...f, category_label: cat?.short };

  return (
    <div className="-mb-24 pb-24 bg-[#FBF7F1] text-[#2A221D]" data-testid="post-page">
      <div className="max-w-[1208px] mx-auto px-5 sm:px-6 pt-10 pb-20">
        <Link to="/classified" className="text-sm font-semibold text-[#7A1C1C] underline underline-offset-2">← Back to classifieds</Link>
        <h1 className="font-display font-semibold text-[34px] sm:text-[42px] leading-tight text-[#7A1C1C] mt-2">{own ? "Edit listing" : "Post a listing"}</h1>
        <div className="mt-5 rounded-xl bg-[#F3EBDF] px-5 py-3.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-[15px]" data-testid="post-plan">
          <p><strong className="font-semibold">{me.paid_member ? `Your plan: ${me.account_name} membership` : "Free account"}</strong>{n > 0 ? <> · {n} free ad{n > 1 ? "s" : ""}{me.allowance_period === "year" ? " per 12 months" : ""} · <strong className="font-semibold">{Math.min(me.allowance.used, n)} of {n} used</strong></> : me.prices.single != null && ` · regular ad $${me.prices.single} per ${per}`}{me.paid_member && me.valid_through && !me.lifetime ? ` · valid through ${longDate(`${me.valid_through.slice(0, 10)}T12:00:00`)}` : ""}</p>
          {!me.paid_member && <p className="text-[13px]"><Link to="/membership" className="font-semibold text-[#7A1C1C] underline underline-offset-2">Paid members get a free ad</Link></p>}
        </div>
        {own?.state === "rejected" && (
          <div className="mt-4 rounded-xl border border-[#E9B8B0] bg-[#FDF1EF] px-5 py-3.5 text-[15px]" role="status"><strong className="font-semibold">Not approved: {own.reject_reason}.</strong> {own.reject_note} Make the change below and submit it again.</div>
        )}
        {own?.status === "live" && <p className="mt-4 text-sm text-[#5C5048]">Saving changes sends the listing back for review. It's hidden until a reviewer approves it.</p>}

        <form onSubmit={(e) => { e.preventDefault(); save("submit"); }} className="mt-6 grid lg:grid-cols-[1fr_300px] gap-6 lg:gap-7 items-start">
          <div className="space-y-5 min-w-0">
            <section className={`${section} bg-white`}>
              <h2 className="text-[17px] font-semibold mb-4">1. Listing type</h2>
              <div className="grid sm:grid-cols-2 gap-3.5">
                {typeCard("single", "Regular ad", "Title, price, area and contact.")}
                {typeCard("rich", "Enhanced ad with photo", `Photo, longer description, website and member offer.${me.business ? "" : " Comes with a Business membership."}`, !me.business)}
              </div>
            </section>

            <section className={`${section} bg-white`}>
              <h2 className="text-[17px] font-semibold mb-3.5">2. Details</h2>
              <Field label="Title" hint={f.title ? `${f.title.length} of 80 characters` : "Up to 80 characters"}>
                <input required maxLength={80} value={f.title} onChange={set("title")} placeholder="e.g. Room for rent for a student, furnished" className={input} data-testid="post-title" />
              </Field>
              <div className="grid sm:grid-cols-3 gap-3.5 mt-4">
                <Field label="Category">
                  <select required value={f.category} onChange={set("category")} className={input} data-testid="post-category"><option value="">Choose…</option>{options.categories.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select>
                </Field>
                <Field label="Area">
                  <select required value={f.location} onChange={set("location")} className={input} data-testid="post-area"><option value="">Choose…</option>{options.areas.map((a) => <option key={a}>{a}</option>)}</select>
                </Field>
                <Field label="Price (optional)">
                  <input maxLength={40} value={f.price} onChange={set("price")} placeholder="$500, Free, $25 / hour" className={input} data-testid="post-price" />
                </Field>
              </div>
              <Field label="Contact email or phone" hint={'Hidden until a signed-in visitor clicks "Show contact".'} className="mt-4">
                <input required maxLength={150} value={f.contact} onChange={set("contact")} placeholder="you@example.com or (937) 555-0100" className={input} data-testid="post-contact" />
              </Field>
            </section>

            <section className={`${section} ${off ? "bg-[#F9F5EE] text-[#6F6259]" : "bg-white"}`} aria-disabled={off}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                <h2 className="text-[17px] font-semibold">Enhanced ad details</h2>
                {!me.business && <SoftPill>Business membership</SoftPill>}
              </div>
              <Field label="Description" hint={f.description ? `${f.description.length} of 1,000 characters` : undefined}>
                <textarea required={rich} disabled={off} maxLength={1000} rows={4} value={f.description} onChange={set("description")} placeholder="Up to 1,000 characters" className={`${input} !h-auto py-3 leading-relaxed`} data-testid="post-description" />
              </Field>
              <div className="grid sm:grid-cols-2 gap-3.5 mt-4">
                <div><span className="block text-sm font-medium mb-1.5">Photo</span><PhotoBox value={f.image_url} onChange={(v) => setF((x) => ({ ...x, image_url: v }))} disabled={off} /></div>
                <div className="space-y-4">
                  <Field label="Website"><input disabled={off} maxLength={300} value={f.website} onChange={set("website")} placeholder="https://" className={input} data-testid="post-website" /></Field>
                  <Field label="ICGD member offer"><input disabled={off} maxLength={80} value={f.member_offer} onChange={set("member_offer")} placeholder="e.g. 10% off for ICGD members" className={input} data-testid="post-offer" /></Field>
                </div>
              </div>
            </section>

            <section className={`${section} bg-white`}>
              <h2 className="text-[17px] font-semibold mb-3.5">3. Extras (optional)</h2>
              <div className="space-y-4">
                <label className={`flex gap-3.5 ${canFeature ? "cursor-pointer" : "opacity-60"}`}>
                  <input type="checkbox" checked={feature && canFeature} disabled={!canFeature} onChange={(e) => setFeature(e.target.checked)} className="mt-1 w-[14px] h-[14px] shrink-0 accent-[#7A1C1C]" data-testid="post-feature" />
                  <span className="text-[15px]"><strong className="font-semibold">Feature this listing</strong> · ${p.feature} for {p.feature_days} days
                    <span className="block text-[13px] text-[#6F6259]">{canFeature ? `Shown in the Featured strip at the top of classifieds. Next free start date: ${options.next_feature_start ? longDate(options.next_feature_start) : "today"}. Your ${p.feature_days} days start once it's approved.` : "This listing already has a featured slot."}</span></span>
                </label>
                <div>
                  <label className={`flex gap-3.5 ${needsExtra ? "cursor-pointer" : ""}`}>
                    <input type="checkbox" checked={needsExtra && extra} disabled={!needsExtra || rate == null} onChange={(e) => { setExtra(e.target.checked); setMonths(options.months.includes(months) ? months : options.months[0]); }} className="mt-1 w-[14px] h-[14px] shrink-0 accent-[#7A1C1C]" data-testid="post-extra" />
                    <span className="text-[15px]"><strong className="font-semibold">Pay for this ad</strong>{rate != null && ` · $${rate} per ${per}, paid upfront`}
                      <span className="block text-[13px] text-[#6F6259]">{covered ? `Already paid for${own.paid_until ? ` through ${longDate(own.paid_until)}` : ""}.` : !needsExtra ? "Not needed: this one is free with your membership." : rate == null ? "This kind of ad isn't sold to your account type." : n ? "Your free ad is already used. Choose how long this one should run." : "Choose how long your ad should run."}</span></span>
                  </label>
                  {needsExtra && extra && (
                    <div className="mt-2.5 ml-7 flex flex-wrap gap-2" role="radiogroup" aria-label="Months">
                      {options.months.map((m) => (
                        <button key={m} type="button" role="radio" aria-checked={months === m} onClick={() => setMonths(m)} className={`rounded-lg border px-4 min-h-[44px] text-sm font-medium ${months === m ? "bg-[#7A1C1C] border-[#7A1C1C] text-white" : "border-[#DDD2C3] bg-white hover:border-[#7A1C1C]"}`} data-testid={`post-months-${m}`}>{m} month{m > 1 ? "s" : ""} · ${cost(m)}</button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className={`${section} bg-white`}>
              <h2 className="text-[17px] font-semibold mb-3">4. Review and submit</h2>
              <p className="text-sm leading-relaxed text-[#5C5048]">Not allowed:</p>
              <ul className="mt-1 mb-3.5 list-disc pl-5 text-sm leading-relaxed text-[#5C5048]">{(options.not_allowed || []).map((x) => <li key={x}>{x}</li>)}</ul>
              <label className="flex gap-3.5 text-[15px] cursor-pointer"><input type="checkbox" checked={rules} onChange={(e) => setRules(e.target.checked)} className="mt-1 w-[14px] h-[14px] shrink-0 accent-[#7A1C1C]" data-testid="post-rules" />My listing follows the classifieds rules</label>
              <div className="mt-4 pt-4 border-t border-[#E8DFD3] flex flex-wrap items-center justify-between gap-4">
                <p className="text-[15px]" data-testid="post-total">Total today: <strong className="font-semibold">${total.toFixed(2)}</strong> <span className="text-[13px] text-[#6F6259]">· {total ? "paid by card on the next page" : covered ? "already paid" : needsExtra ? "choose how long to run your ad" : "free with your membership"}</span></p>
                <div className="flex flex-wrap gap-2.5 w-full sm:w-auto">
                  {canDraft && <button type="button" onClick={() => save("draft")} disabled={!!busy || !f.title.trim()} className={`${btn.outline} !border-[#DDD2C3] min-h-[46px] px-5 flex-1 sm:flex-none`} data-testid="post-draft">{busy === "draft" && <Loader2 className="w-4 h-4 animate-spin" />}Save draft</button>}
                  <button type="submit" disabled={!!busy || !rules} className={`${btn.solid} flex-1 sm:flex-none whitespace-nowrap`} data-testid="post-submit">{busy === "submit" && <Loader2 className="w-4 h-4 animate-spin" />}{total ? `Pay $${total} and submit` : "Submit for review"}</button>
                </div>
              </div>
              {error && <p role="alert" className="mt-3 text-sm font-medium text-rose-700" data-testid="post-error">{error}</p>}
              <p className="mt-3.5 text-[13px] text-[#6F6259]">Listings are reviewed within 48–72 hours. Your dashboard shows when yours goes live.</p>
            </section>
          </div>

          <aside className="lg:sticky lg:top-24">
            <h2 className="text-[15px] font-semibold mb-3">Preview</h2>
            <div className={`${card} overflow-hidden`} data-testid="post-preview">
              {rich && <ListingPhoto c={{ ...preview, thumb_url: "" }} icon={cat?.icon} className="w-full aspect-[4/3]" />}
              <div className="p-[18px]">
                {rich && <div className="flex flex-wrap gap-1.5 mb-2">{feature && canFeature && <FeaturedPill />}<SoftPill>Business</SoftPill></div>}
                <p className={`text-sm leading-snug text-[#5C5048] break-words ${sample ? "opacity-60" : ""}`}><strong className="text-base font-bold text-[#2A221D]">{f.title || "Your title"}</strong> · {meta([f.price, f.location || "Area", "Today"])}</p>
                {rich && f.description && <p className="mt-2 text-sm leading-relaxed text-[#5C5048] whitespace-pre-line line-clamp-4 break-words">{f.description}</p>}
                <div className="mt-2.5 flex flex-wrap gap-2">{!rich && feature && canFeature && <FeaturedPill />}{cat && <CategoryPill c={preview} />}<SoftPill>Verified member</SoftPill>{rich && f.member_offer && <OfferPill>{f.member_offer}</OfferPill>}</div>
              </div>
            </div>
            <div className={`${card} mt-4 p-[18px]`}>
              <h2 className="text-sm font-semibold">After you submit</h2>
              <ol className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#5C5048] list-decimal pl-4">
                <li>A reviewer checks it within 48–72 hours.</li>
                <li>It goes live for {needsExtra || covered ? "the months you paid for" : "the rest of your membership"}.</li>
                <li>Mark it "Sold / filled" any time to free your listing.</li>
                <li>Share it on WhatsApp from its page.</li>
              </ol>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}
