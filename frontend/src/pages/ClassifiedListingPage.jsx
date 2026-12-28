import React, { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ExternalLink, Flag, Loader2, MessageCircle, Store } from "lucide-react";
import { apiClient } from "../api/client";
import { useMemberAuth } from "../api/MemberAuthContext";
import { useToast } from "../hooks/use-toast";
import {
  btn, card, CategoryPill, ClassifiedsGate, ClubPill, FeaturedPill, ListingPhoto, longDate, Modal, OfferPill, ShowContact, SignInDialog, SoftPill,
  useClassifiedOptions,
} from "../components/ClassifiedParts";

function ReportDialog({ c, reasons, onClose }) {
  const { toast } = useToast();
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiClient.post(`/classifieds/${c.id}/report`, { reason, note });
      toast({ title: "Thank you", description: "A reviewer will look at this listing." });
      onClose();
    } catch (err) {
      toast({ title: "Couldn't send the report", description: err.response?.data?.detail || "Please try again.", variant: "destructive" });
      setBusy(false);
    }
  };
  return (
    <Modal title="Report this listing" onClose={onClose} testid="report-dialog">
      <form onSubmit={send}>
        <fieldset className="space-y-1">
          <legend className="text-sm text-[#5C5048] mb-1">What's wrong with it?</legend>
          {reasons.map((r) => (
            <label key={r} className="flex items-center gap-3 text-[15px] min-h-[36px] cursor-pointer"><input type="radio" name="reason" required checked={reason === r} onChange={() => setReason(r)} className="accent-[#7A1C1C]" />{r}</label>
          ))}
        </fieldset>
        <label className="block mt-3 text-sm font-medium">Anything to add? (optional)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className="mt-1.5 w-full rounded-lg border border-[#DDD2C3] px-3 py-2 font-normal" />
        </label>
        <button type="submit" disabled={busy || !reason} className={`${btn.solid} w-full mt-4`} data-testid="report-send">{busy && <Loader2 className="w-4 h-4 animate-spin" />}Send report</button>
      </form>
    </Modal>
  );
}

const Row = ({ label, children }) => (
  <div className="flex justify-between gap-6 py-2.5 text-sm"><dt className="text-[#6F6259]">{label}</dt><dd className="font-medium text-right">{children}</dd></div>
);

export default function ClassifiedListingPage() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const { isAuthed, bootstrapping } = useMemberAuth();
  const options = useClassifiedOptions();
  const [c, setC] = useState(null);
  const [missing, setMissing] = useState(false);
  const [dialog, setDialog] = useState("");

  useEffect(() => {
    if (!isAuthed) return undefined;
    let live = true;
    setC(null); setMissing(false);
    apiClient.get(`/classifieds/${id}`).then((r) => {
      if (!live) return;
      setC(r.data);
      apiClient.post(`/classifieds/${id}/track`, { event: "view" }).catch(() => {});
    }).catch(() => live && setMissing(true));
    return () => { live = false; };
  }, [id, isAuthed]);
  useEffect(() => { if (c) document.title = `${c.title} · Classifieds | India Club of Greater Dayton`; }, [c]);

  if (!isAuthed && !bootstrapping) return <ClassifiedsGate next={pathname} />;
  if (missing) {
    return (
      <div className="bg-[#FBF7F1] min-h-[55vh] px-5 py-20 text-center" data-testid="listing-missing">
        <h1 className="font-display font-semibold text-4xl text-[#7A1C1C]">This listing is no longer available</h1>
        <p className="mt-3 text-[#5C5048]">It may have been sold, filled or taken down.</p>
        <Link to="/classified" className={`${btn.solid} mt-6`}>Browse classifieds</Link>
      </div>
    );
  }
  if (!c) return <div className="bg-[#FBF7F1] min-h-[55vh] flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-[#7A1C1C]" aria-label="Loading" /></div>;

  const club = c.poster === "club";
  const rich = c.format === "rich";
  const icon = options?.categories?.find((x) => x.key === c.category)?.icon;
  const wa = `https://wa.me/?text=${encodeURIComponent(`${c.title}${c.price ? ` (${c.price})` : ""}\n${window.location.origin}${pathname}`)}`;
  return (
    <div className="-mb-24 pb-24 bg-[#FBF7F1] text-[#2A221D]" data-testid="listing-page">
      <div className="max-w-[1208px] mx-auto px-5 sm:px-6 pt-10 pb-16">
        <Link to="/classified" className="text-sm font-semibold text-[#7A1C1C] underline underline-offset-2">← Back to classifieds</Link>
        <div className="mt-6 grid lg:grid-cols-[1fr_340px] gap-6 lg:gap-7 items-start">
          <article className={`${card} overflow-hidden`}>
            {c.image_url && <ListingPhoto c={c} full icon={icon} className="w-full max-h-[560px] !object-contain" />}
            <div className="p-5 sm:p-8">
              <div className="flex flex-wrap gap-1.5">
                {c.featured && <FeaturedPill />}
                {club ? <ClubPill /> : c.poster === "business" && <SoftPill>Business</SoftPill>}
                <CategoryPill c={c} />
                {c.verified && <SoftPill>Verified member</SoftPill>}
              </div>
              <h1 className="font-display font-semibold text-[30px] sm:text-[38px] leading-[1.2] text-[#7A1C1C] mt-3 break-words">{c.title}</h1>
              {c.price && <p className="mt-2 text-xl font-semibold">{c.price}</p>}
              {c.member_offer && <p className="mt-3"><OfferPill>{c.member_offer}</OfferPill></p>}
              {c.description
                ? <p className="mt-5 text-base leading-[1.7] text-[#3F352E] whitespace-pre-line break-words max-w-[68ch]">{c.description}</p>
                : !rich && <p className="mt-5 text-[15px] text-[#5C5048]">Contact the member for details.</p>}
            </div>
          </article>

          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className={`${card} p-5`}>
              <dl className="divide-y divide-[#EFE7DC] -mt-2.5">
                <Row label="Category">{c.category_name}</Row>
                <Row label="Area">{c.location}</Row>
                <Row label="Posted">{longDate(c.created_at)}</Row>
                <Row label="Posted by">{club ? "India Club" : c.business ? <Link to={`/business/${c.business.slug}`} className="text-[#7A1C1C] underline underline-offset-2">{c.business.name}</Link> : c.verified ? "ICGD member" : "Community member"}</Row>
              </dl>
              <div className="mt-3 flex flex-col gap-2.5 [&>button]:w-full">
                {club && c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className={btn.solid}>{c.cta_label || "Learn more"}</a>}
                <ShowContact c={c} className={btn.solid} />
                {!club && c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className={btn.outline}><ExternalLink className="w-4 h-4" /> Visit website</a>}
                {c.business && <Link to={`/business/${c.business.slug}`} className={btn.outline}><Store className="w-4 h-4" /> See the business page</Link>}
                <a href={wa} target="_blank" rel="noopener noreferrer" onClick={() => apiClient.post(`/classifieds/${id}/track`, { event: "share" }).catch(() => {})} className={btn.outline} data-testid="share-whatsapp"><MessageCircle className="w-4 h-4" /> Share on WhatsApp</a>
              </div>
            </div>
            {!club && (
              <div className="px-1 text-[13px] leading-relaxed text-[#6F6259]">
                <p>Meet in a public place and see the item before you pay. India Club doesn't handle payments between members.</p>
                <button type="button" onClick={() => setDialog(isAuthed ? "report" : "signin")} className="mt-2 inline-flex items-center gap-1.5 min-h-[32px] font-semibold text-[#7A1C1C] underline underline-offset-2" data-testid="report-open"><Flag className="w-3.5 h-3.5" /> Report this listing</button>
              </div>
            )}
          </aside>
        </div>
      </div>
      {dialog === "report" && <ReportDialog c={c} reasons={options?.report_reasons || []} onClose={() => setDialog("")} />}
      {dialog === "signin" && <SignInDialog next={pathname} onClose={() => setDialog("")} text="Sign in to report a listing, so reviewers know the report is genuine." />}
    </div>
  );
}
