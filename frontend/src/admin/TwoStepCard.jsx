import React, { useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, Loader2, Copy, Check } from "lucide-react";
import { apiClient } from "../api/client";
import { useAdminAuth } from "../api/AdminAuthContext";
import { useToast } from "../hooks/use-toast";

const inputCls = "w-full px-4 py-3 border border-stone-200 rounded-md outline-none focus:border-[#8B1A1A]";
const codeCls = `${inputCls} text-center text-xl tracking-[0.35em] font-mono`;

// Backup codes are shown once; the admin copies or writes them down
const BackupCodes = ({ codes, onDone }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(codes.join("\n")); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* copy by hand */ }
  };
  return (
    <div className="space-y-3" data-testid="twostep-backup-codes">
      <p className="text-sm text-stone-700"><b>Save these backup codes now.</b> Each one signs you in once if you lose your phone. They won't be shown again.</p>
      <ol className="grid grid-cols-2 gap-2 font-mono text-sm bg-stone-50 border border-stone-200 rounded-lg p-4">
        {codes.map((c) => <li key={c} className="text-stone-800">{c}</li>)}
      </ol>
      <div className="flex gap-2 flex-wrap">
        <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 px-4 py-2 border border-stone-300 rounded-md text-sm">
          {copied ? <Check className="w-4 h-4 text-green-700" /> : <Copy className="w-4 h-4" />} {copied ? "Copied" : "Copy codes"}
        </button>
        <button type="button" onClick={onDone} className="px-4 py-2 bg-[#8B1A1A] hover:bg-[#6f1414] text-amber-50 rounded-md text-sm" data-testid="twostep-codes-saved">I've saved them</button>
      </div>
    </div>
  );
};

export default function TwoStepCard() {
  const { refreshProfile } = useAdminAuth();
  const { toast } = useToast();
  const [status, setStatus] = useState(null);
  const [setup, setSetup] = useState(null); // {qr, secret}
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState(null);
  const [mode, setMode] = useState(null); // "disable" | "newcodes"
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => apiClient.get("/admin/2fa/status").then((r) => setStatus(r.data)).catch(() => setStatus(null));
  useEffect(() => { load(); }, []);

  const call = async (fn) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast({ title: "Didn't work", description: e.response?.data?.detail || e.message }); } finally { setBusy(false); }
  };
  const start = () => call(async () => { setSetup((await apiClient.post("/admin/2fa/setup")).data); setCode(""); });
  const enable = (e) => { e.preventDefault(); call(async () => {
    const r = await apiClient.post("/admin/2fa/enable", { code });
    setSetup(null); setCode(""); setCodes(r.data.backup_codes); await load(); refreshProfile();
    toast({ title: "Two-step sign-in is on" });
  }); };
  const disable = (e) => { e.preventDefault(); call(async () => {
    await apiClient.post("/admin/2fa/disable", { password, code });
    setMode(null); setPassword(""); setCode(""); await load(); refreshProfile();
    toast({ title: "Two-step sign-in is off" });
  }); };
  const newCodes = (e) => { e.preventDefault(); call(async () => {
    const r = await apiClient.post("/admin/2fa/backup-codes", { code });
    setMode(null); setCode(""); setCodes(r.data.backup_codes); load();
  }); };

  if (!status) return null;
  const on = status.enabled;
  return (
    <div className={`bg-white p-7 rounded-2xl border ${status.must_set_up ? "border-amber-400 ring-2 ring-amber-200" : "border-stone-200"} space-y-4`} id="two-step" data-testid="twostep-card">
      <div className="flex items-center gap-2">
        {on ? <ShieldCheck className="w-5 h-5 text-green-700" /> : <ShieldAlert className="w-5 h-5 text-[#8B1A1A]" />}
        <h2 className="font-display text-xl text-[#8B1A1A]">Two-step sign-in</h2>
        <span className={`ml-auto text-xs font-medium px-2 py-0.5 rounded-full ${on ? "bg-green-100 text-green-800" : "bg-stone-100 text-stone-600"}`} data-testid="twostep-state">{on ? "On" : "Off"}</span>
      </div>

      {codes ? <BackupCodes codes={codes} onDone={() => setCodes(null)} /> : setup ? (
        <form onSubmit={enable} className="space-y-4">
          <ol className="list-decimal pl-5 space-y-1 text-sm text-stone-700">
            <li>Install an authenticator app on your phone: <b>Google Authenticator</b>, <b>Microsoft Authenticator</b> or similar.</li>
            <li>In the app, tap <b>+</b> and scan this code.</li>
            <li>Type the 6-digit code the app shows.</li>
          </ol>
          <div className="flex flex-col sm:flex-row gap-4 items-center">
            <img src={setup.qr} alt="QR code to scan with your authenticator app" className="w-44 h-44 border border-stone-200 rounded-lg" data-testid="twostep-qr" />
            <div className="text-xs text-stone-500 break-all">Can't scan? Enter this key in the app instead:<div className="font-mono text-sm text-stone-800 mt-1" data-testid="twostep-secret">{setup.secret}</div></div>
          </div>
          <input required autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" className={codeCls} data-testid="twostep-code" />
          <div className="flex gap-2">
            <button type="button" onClick={() => setSetup(null)} className="px-4 py-2 border border-stone-200 rounded-md text-sm">Cancel</button>
            <button disabled={busy} className="flex-1 py-2.5 bg-[#8B1A1A] hover:bg-[#6f1414] text-amber-50 rounded-md text-sm font-medium disabled:opacity-60" data-testid="twostep-enable">
              {busy ? <Loader2 className="w-4 h-4 animate-spin inline" /> : "Turn on"}
            </button>
          </div>
        </form>
      ) : mode ? (
        <form onSubmit={mode === "disable" ? disable : newCodes} className="space-y-3">
          {mode === "disable" && <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" className={inputCls} />}
          <input required inputMode="numeric" autoComplete="one-time-code" maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code from your app" className={codeCls} />
          <div className="flex gap-2">
            <button type="button" onClick={() => { setMode(null); setCode(""); }} className="px-4 py-2 border border-stone-200 rounded-md text-sm">Cancel</button>
            <button disabled={busy} className="flex-1 py-2.5 bg-[#8B1A1A] text-amber-50 rounded-md text-sm font-medium disabled:opacity-60">
              {mode === "disable" ? "Turn off two-step sign-in" : "Make new backup codes"}
            </button>
          </div>
        </form>
      ) : on ? (
        <div className="space-y-3">
          <p className="text-sm text-stone-600">When you sign in, you'll enter a code from your authenticator app after your password. Backup codes left: <b>{status.backup_codes_left}</b>.</p>
          <div className="flex gap-2 flex-wrap">
            <button type="button" onClick={() => setMode("newcodes")} className="px-4 py-2 border border-stone-300 rounded-md text-sm">New backup codes</button>
            {!status.required && <button type="button" onClick={() => setMode("disable")} className="px-4 py-2 border border-stone-300 rounded-md text-sm text-red-700" data-testid="twostep-disable">Turn off</button>}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-stone-600">
            {status.must_set_up ? <b className="text-amber-800">The club now requires two-step sign-in. Set it up to keep using admin. </b> : null}
            Protect your admin account: after your password, you'll also type a code from an app on your phone, so a stolen password alone isn't enough.
          </p>
          <button type="button" onClick={start} disabled={busy} className="px-5 py-2.5 bg-[#8B1A1A] hover:bg-[#6f1414] text-amber-50 rounded-md text-sm font-medium disabled:opacity-60" data-testid="twostep-start">
            Set up two-step sign-in
          </button>
        </div>
      )}
    </div>
  );
}
