import React, { useEffect, useState } from "react";
import { Copy, Mail } from "lucide-react";
import { apiClient } from "../api/client";
import { useToast } from "../hooks/use-toast";

// Whether the site can send email, with a test (Admin Users, Webmaster only)
export function EmailCard({ status }) {
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  if (!status) return null;
  const test = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiClient.post("/admin/users/email-test", { to });
      toast({ title: "Test email sent", description: `Check the inbox of ${to}.` });
    } catch (err) { toast({ title: "Test email failed", description: err.response?.data?.detail || err.message }); } finally { setBusy(false); }
  };
  return (
    <div className="bg-white border border-stone-200 rounded-xl p-5 mb-5 flex flex-wrap items-center gap-4" data-testid="email-card">
      <Mail className="w-5 h-5 text-[#8B1A1A] shrink-0" />
      <div className="flex-1 min-w-[220px]">
        <div className="font-medium text-stone-900">Email: {status.ready ? <span className="text-green-700">on</span> : <span className="text-amber-700">not set up</span>}</div>
        <p className="text-sm text-stone-500 break-words">{status.ready ? `Invitations and password links are sent from ${status.from}.` : `Invitations give you a link to share yourself, and "Forgot password" is off, until ${status.missing.join(" and ")} ${status.missing.length > 1 ? "are" : "is"} added in Render.`}</p>
      </div>
      {status.ready && (
        <form onSubmit={test} className="flex gap-2 w-full sm:w-auto">
          <input required type="email" aria-label="Send a test email to" placeholder="Send a test to…" value={to} onChange={(e) => setTo(e.target.value)} className="flex-1 min-w-0 px-3 py-2 border border-stone-200 rounded-md text-sm" />
          <button disabled={busy} className="px-4 py-2 border border-stone-300 rounded-md text-sm whitespace-nowrap disabled:opacity-60">{busy ? "Sending…" : "Send test"}</button>
        </form>
      )}
    </div>
  );
}

// Shown when a link couldn't be emailed: the Webmaster passes it on themselves
export function ShareLink({ share, onClose }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [share]);
  if (!share) return null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(share.link); setCopied(true); } catch { document.getElementById("share-link")?.select(); }
  };
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-label="Share this link" className="bg-white rounded-2xl w-full max-w-lg p-6" data-testid="share-link">
        <h2 className="font-display text-2xl text-[#8B1A1A]">Share this link with {share.name}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-stone-600">It wasn't emailed: {share.error}. Send it to them privately. It lets them choose their password, works once and expires in {share.expires || (share.purpose === "invite" ? "7 days" : "1 hour")}. It won't be shown again.</p>
        <input id="share-link" readOnly value={share.link} onFocus={(e) => e.target.select()} aria-label="Password link" className="mt-4 w-full px-3 py-2.5 border border-stone-300 rounded-md text-sm bg-stone-50" />
        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button type="button" onClick={onClose} className="px-5 py-2.5 border border-stone-300 rounded-md text-sm font-medium">Done</button>
          <button type="button" onClick={copy} className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#8B1A1A] text-amber-50 rounded-md text-sm font-medium"><Copy className="w-4 h-4" /> {copied ? "Copied" : "Copy link"}</button>
        </div>
      </div>
    </div>
  );
}
