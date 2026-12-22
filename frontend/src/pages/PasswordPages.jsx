import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { apiClient } from "../api/client";

const input = "mt-1.5 w-full px-4 py-3 border border-stone-300 rounded-md text-base outline-none focus:border-[#8B1A1A] focus:ring-2 focus:ring-[#8B1A1A]/15";
const button = "w-full py-3.5 bg-[#8B1A1A] hover:bg-[#6f1414] disabled:opacity-60 text-amber-50 rounded-md font-medium flex items-center justify-center gap-2 transition-colors";
const quiet = "text-sm font-medium text-[#8B1A1A] underline underline-offset-2";
const loginFor = (kind) => (kind === "admin" ? "/admin/login" : "/login");

const Shell = ({ icon: Icon, title, text, children, dark, testid }) => (
  <section className={`px-4 py-14 sm:py-20 flex items-center justify-center ${dark ? "min-h-screen bg-[#1a0e0a]" : "bg-cream"}`} data-testid={testid}>
    <div className="w-full max-w-md bg-white rounded-2xl border border-amber-100 shadow-sm p-7 sm:p-8">
      <div className="text-center mb-6">
        <span className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#8B1A1A] text-amber-100 mb-3"><Icon className="w-5 h-5" /></span>
        <h1 className="font-display text-3xl leading-tight text-[#8B1A1A]">{title}</h1>
        {text && <p className="mt-2 text-[15px] leading-relaxed text-stone-600 break-words">{text}</p>}
      </div>
      {children}
    </div>
  </section>
);
const Problem = ({ children }) => <p role="alert" className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-md px-3 py-2.5" data-testid="password-error">{children}</p>;
const problem = (e) => e.response?.data?.detail || "Couldn't reach the server. Please try again in a minute.";

// /forgot-password for members, /admin/forgot-password for admins
export function ForgotPasswordPage({ kind = "member" }) {
  const admin = kind === "admin";
  const [account, setAccount] = useState("");
  const [state, setState] = useState({});
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      await apiClient.post("/auth/forgot-password", { kind, account: account.trim() });
      setState({ sent: true });
    } catch (err) { setState({ error: problem(err) }); }
  };
  if (state.sent) return (
    <Shell icon={Mail} dark={admin} title="Check your email" text={`If ${account.trim()} has ${admin ? "an admin" : "an"} account with us, a link to choose a new password is on its way. It works for 1 hour.`} testid="forgot-sent">
      <p className="text-sm text-stone-500 text-center">Nothing after a few minutes? Look in your spam folder, or <button type="button" onClick={() => setState({})} className={quiet}>try again</button>.</p>
      <p className="mt-5 text-center"><Link to={loginFor(kind)} className={quiet}>Back to sign in</Link></p>
    </Shell>
  );
  return (
    <Shell icon={Lock} dark={admin} title="Forgot your password?" text={admin ? "Enter your username or email and we'll send you a link to choose a new one." : "Enter your email and we'll send you a link to choose a new one."} testid="forgot-page">
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium text-stone-700">{admin ? "Username or email" : "Email"}
          <input required minLength={3} type={admin ? "text" : "email"} autoComplete={admin ? "username" : "email"} value={account} onChange={(e) => setAccount(e.target.value)} className={input} data-testid="forgot-account" />
        </label>
        {state.error && <Problem>{state.error}</Problem>}
        <button disabled={state.busy} className={button} data-testid="forgot-submit">{state.busy && <Loader2 className="w-4 h-4 animate-spin" />} Send me a link</button>
      </form>
      <p className="mt-5 text-center"><Link to={loginFor(kind)} className={quiet}>Back to sign in</Link></p>
    </Shell>
  );
}

// /set-password#<secret>: opened from an emailed link, for members and admins
export function SetPasswordPage() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [link, setLink] = useState(null); // {kind, purpose, account, min_length} | {error}
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [seen, setSeen] = useState(false);
  const [state, setState] = useState({});

  useEffect(() => {
    // Take the secret out of the address bar and history
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
    if (token.length < 20) { setLink({ error: "This link isn't complete. Open it again from your email, or ask for a new one." }); return; }
    apiClient.post("/auth/password-link", { token }).then((r) => setLink(r.data)).catch((e) => setLink({ error: problem(e) }));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    if (pw !== again) { setState({ error: "The two passwords don't match." }); return; }
    setState({ busy: true });
    try {
      await apiClient.post("/auth/set-password", { token, password: pw });
      localStorage.removeItem(link.kind === "admin" ? "icgd_admin_token" : "icgd_member_token"); // old sessions have ended
      setState({ done: true });
    } catch (err) { setState({ error: problem(err) }); }
  };

  if (!link) return <Shell icon={Lock} title="Choose your password"><Loader2 className="w-6 h-6 animate-spin mx-auto text-[#8B1A1A]" /></Shell>;
  if (link.error) return (
    <Shell icon={Lock} title="This link doesn't work" text={link.error} testid="set-password-bad">
      <Link to="/forgot-password" className={button}>Get a new link</Link>
      <p className="mt-5 text-center"><Link to="/admin/forgot-password" className={quiet}>I'm an admin</Link></p>
    </Shell>
  );
  // A full page load, so the sign-in page starts without the old session
  if (state.done) return (
    <Shell icon={CheckCircle2} title="Your password is set" text={`You can now sign in as ${link.account}.`} testid="set-password-done">
      <a href={loginFor(link.kind)} className={button}>Sign in</a>
    </Shell>
  );
  return (
    <Shell icon={Lock} title={link.purpose === "invite" ? "Welcome! Choose your password" : "Choose a new password"} text={<>{link.kind === "admin" ? "Admin username" : "Account"}: <b className="text-stone-900">{link.account}</b></>} testid="set-password-page">
      <form onSubmit={submit} className="space-y-4">
        <input type="text" autoComplete="username" value={link.account} readOnly hidden />
        <label className="block text-sm font-medium text-stone-700">New password
          <span className="relative block">
            <input required minLength={link.min_length} type={seen ? "text" : "password"} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={`${input} pr-12`} data-testid="set-password-new" />
            <button type="button" onClick={() => setSeen(!seen)} aria-label={seen ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 mt-[3px] p-2 text-stone-500">{seen ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}</button>
          </span>
          <span className="block mt-1.5 text-[13px] font-normal text-stone-500">{link.min_length} characters or more</span>
        </label>
        <label className="block text-sm font-medium text-stone-700">Type it again
          <input required type={seen ? "text" : "password"} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={input} data-testid="set-password-again" />
        </label>
        {state.error && <Problem>{state.error}</Problem>}
        <button disabled={state.busy} className={button} data-testid="set-password-submit">{state.busy && <Loader2 className="w-4 h-4 animate-spin" />} Save password</button>
      </form>
    </Shell>
  );
}
