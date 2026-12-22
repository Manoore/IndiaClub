import React, { useEffect, useState } from "react";
import { apiClient } from "../api/client";
import { useAdminAuth } from "../api/AdminAuthContext";
import { useToast } from "../hooks/use-toast";
import { Loader2, Plus, Pencil, Trash2, X, ShieldCheck, KeyRound, Eye, EyeOff, RotateCcw, Lock, Mail } from "lucide-react";
import { EmailCard, ShareLink } from "./EmailCard";
import { ask } from "../components/AskDialog";

const AREA_LABELS = {
  "*": "Everything", dashboard: "Dashboard", members: "Members", events: "Events", tickets: "Ticket orders",
  checkin: "Check-in", sponsors: "Sponsors", finance: "Donations & revenue", reports: "Reports", content: "Website content",
  classifieds: "Classifieds review",
};
const EMPTY = { username: "", name: "", email: "", role: "volunteer", password: "", disabled: false, how: "invite" };
const EMPTY_ROLE = { label: "", areas: ["dashboard", "events"], event_categories: [] };

const roleSummary = (r) => {
  if (!r) return "";
  const areas = r.areas.map((a) => AREA_LABELS[a] || a).join(", ");
  return r.event_categories?.length ? `${areas} · only ${r.event_categories.join(", ")} events` : areas;
};

const Modal = ({ children, onSubmit, title, onClose }) => (
  <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
    <form onSubmit={onSubmit} className="bg-white rounded-2xl w-full max-w-lg p-6 space-y-4 max-h-[92vh] overflow-y-auto">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl">{title}</h2>
        <button type="button" onClick={onClose} className="p-1 text-stone-500" aria-label="Close"><X className="w-5 h-5" /></button>
      </div>
      {children}
    </form>
  </div>
);

// Club-wide switch: require two-step sign-in for every admin
const SecurityCard = () => {
  const { toast } = useToast();
  const { profile } = useAdminAuth();
  const [req, setReq] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { apiClient.get("/admin/security").then((r) => setReq(r.data.require_2fa)).catch(() => setReq(null)); }, []);
  if (req === null) return null;
  const toggle = async () => {
    const next = !req;
    if (next && !(await ask({ title: "Require two-step sign-in for every admin?", text: "Anyone who hasn't set it up will be asked to before they can use admin.", confirm: "Require it" }))) return;
    setBusy(true);
    try {
      setReq((await apiClient.put("/admin/security", { require_2fa: next })).data.require_2fa);
      toast({ title: next ? "Two-step sign-in is now required" : "Two-step sign-in is now optional" });
    } catch (e) {
      toast({ title: "Couldn't change it", description: e.response?.data?.detail || e.message });
    } finally { setBusy(false); }
  };
  return (
    <div className="bg-white border border-stone-200 rounded-xl p-5 mb-6 flex items-start gap-4 flex-wrap" data-testid="security-card">
      <ShieldCheck className="w-6 h-6 text-[#8B1A1A] shrink-0" />
      <div className="flex-1 min-w-[14rem]">
        <div className="font-medium text-stone-900">Require two-step sign-in for all admins</div>
        <p className="text-sm text-stone-500">{req ? "On: every admin must use an authenticator app code when signing in." : "Off: each admin can turn it on in Settings."}
          {!req && !profile?.two_factor?.enabled && " Turn it on for your own account first (Settings)."}</p>
      </div>
      <button type="button" role="switch" aria-checked={req} onClick={toggle} disabled={busy}
        className={`relative w-12 h-7 rounded-full transition ${req ? "bg-[#8B1A1A]" : "bg-stone-300"} disabled:opacity-60`} data-testid="require-2fa-toggle">
        <span className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${req ? "left-6" : "left-1"}`} />
      </button>
    </div>
  );
};

// Roles a Webmaster makes, e.g. "Golden Jewels Lead": chosen sections, optionally only some event categories
const RolesCard = ({ roles, reload }) => {
  const { toast } = useToast();
  const [opts, setOpts] = useState(null);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { apiClient.get("/admin/users/role-options").then((r) => setOpts(r.data)).catch(() => setOpts({ areas: [], event_categories: [] })); }, []);
  const custom = roles.filter((r) => r.custom);
  const builtIn = roles.filter((r) => !r.custom);
  const fail = (title) => (e) => toast({ title, description: e.response?.data?.detail || e.message });
  const toggle = (key, v) => setEditing((e) => ({ ...e, [key]: e[key].includes(v) ? e[key].filter((x) => x !== v) : [...e[key], v] }));
  const save = async (ev) => {
    ev.preventDefault();
    setSaving(true);
    try {
      const body = { label: editing.label, areas: editing.areas, event_categories: editing.event_categories };
      if (editing.builtin) await apiClient.put(`/admin/users/builtin-roles/${editing.builtin}`, { ...body, hidden: !!editing.hidden });
      else if (editing.id) await apiClient.put(`/admin/users/custom-roles/${editing.id}`, body);
      else await apiClient.post("/admin/users/custom-roles", body);
      toast({ title: editing.id || editing.builtin ? "Role updated" : "Role created" });
      setEditing(null);
      reload();
    } catch (e) {
      toast({ title: "Save failed", description: e.response?.data?.detail || e.message });
    } finally { setSaving(false); }
  };
  const remove = async (r) => {
    if (!(await ask({ title: `Delete the role "${r.label}"?`, text: "This can't be undone.", confirm: "Delete", danger: true }))) return;
    try { await apiClient.delete(`/admin/users/custom-roles/${r.id}`); reload(); } catch (e) { toast({ title: "Can't delete", description: e.response?.data?.detail || e.message }); }
  };
  const setHidden = async (r, hidden) => {
    if (hidden && !(await ask({ title: `Hide "${r.label}"?`, text: "It won't be offered when adding or editing users. Anyone who already has it keeps it.", confirm: "Hide role" }))) return;
    try {
      await apiClient.put(`/admin/users/builtin-roles/${r.value}`, { label: r.label, areas: r.areas, event_categories: r.event_categories || [], hidden });
      toast({ title: hidden ? "Role hidden" : "Role shown again" });
      reload();
    } catch (e) { fail("Couldn't change it")(e); }
  };
  const resetRole = async (r) => {
    if (!(await ask({ title: `Reset "${r.label}"?`, text: `It goes back to how it came (${r.default_label}): the original name, sections and event limits. It's also shown again.`, confirm: "Reset role" }))) return;
    try { await apiClient.post(`/admin/users/builtin-roles/${r.value}/reset`); toast({ title: "Role reset" }); reload(); } catch (e) { fail("Couldn't reset it")(e); }
  };
  const iconBtn = "p-1.5 text-stone-500 hover:text-[#8B1A1A]";
  const box = "inline-flex items-center gap-2 text-sm px-3 py-2 border rounded-md cursor-pointer";
  return (
    <div className="mt-8" data-testid="roles-card">
      <div className="flex items-end justify-between gap-3 flex-wrap mb-3">
        <div>
          <h2 className="font-display text-xl text-stone-900">Roles</h2>
          <p className="text-sm text-stone-500">Change what each role can open, hide roles you don't use, or make new ones for committees, e.g. <i>Golden Jewels Lead</i>.</p>
        </div>
        <button onClick={() => setEditing({ ...EMPTY_ROLE })} className="inline-flex items-center gap-2 px-4 py-2 border border-[#8B1A1A] text-[#8B1A1A] rounded-md text-sm" data-testid="add-role"><Plus className="w-4 h-4" /> New role</button>
      </div>
      <h3 className="text-xs uppercase tracking-wider text-stone-500 mb-2">Built-in roles</h3>
      <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-100 mb-6" data-testid="builtin-roles">
        {builtIn.map((r) => (
          <div key={r.value} className={`p-4 flex items-start gap-3 ${r.hidden ? "bg-stone-50" : ""}`} data-testid={`role-${r.value}`}>
            <div className="flex-1 min-w-0">
              <div className={`font-medium ${r.hidden ? "text-stone-400" : "text-stone-900"}`}>
                {r.label}
                {r.hidden && <span className="ml-2 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-stone-200 text-stone-600">Hidden</span>}
                {r.edited && !r.hidden && <span className="ml-2 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Changed</span>}
                {r.edited && r.label !== r.default_label && <span className="ml-2 text-xs text-stone-400">was {r.default_label}</span>}
              </div>
              <div className="text-xs text-stone-500">{roleSummary(r)}</div>
            </div>
            {r.locked ? (
              <span className="p-1.5 text-stone-400" title="Webmaster always has full access, so someone can always manage the site"><Lock className="w-4 h-4" /></span>
            ) : (<>
              <button onClick={() => setEditing({ builtin: r.value, hidden: r.hidden, label: r.label, areas: r.areas, event_categories: r.event_categories || [] })} className={iconBtn} title="Edit" data-testid={`edit-role-${r.value}`}><Pencil className="w-4 h-4" /></button>
              <button onClick={() => setHidden(r, !r.hidden)} className={iconBtn} title={r.hidden ? "Show again" : "Hide (don't offer this role)"} data-testid={`hide-role-${r.value}`}>{r.hidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}</button>
              {r.edited && <button onClick={() => resetRole(r)} className={iconBtn} title="Reset to original" data-testid={`reset-role-${r.value}`}><RotateCcw className="w-4 h-4" /></button>}
            </>)}
          </div>
        ))}
      </div>
      <h3 className="text-xs uppercase tracking-wider text-stone-500 mb-2">Club roles</h3>
      <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-100">
        {custom.length === 0 ? <p className="p-5 text-sm text-stone-500">No club roles yet. Use New role to make one, e.g. Golden Jewels Lead.</p> : custom.map((r) => (
          <div key={r.value} className="p-4 flex items-start gap-3" data-testid={`role-${r.value}`}>
            <div className="flex-1 min-w-0">
              <div className="font-medium text-stone-900">{r.label}</div>
              <div className="text-xs text-stone-500">{roleSummary(r)}</div>
            </div>
            <button onClick={() => setEditing({ id: r.id, label: r.label, areas: r.areas, event_categories: r.event_categories || [] })} className="p-1.5 text-stone-500 hover:text-[#8B1A1A]" title="Edit"><Pencil className="w-4 h-4" /></button>
            <button onClick={() => remove(r)} className="p-1.5 text-stone-500 hover:text-red-600" title="Delete"><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
      </div>
      {editing && opts && (
        <Modal title={editing.builtin ? "Edit built-in role" : editing.id ? "Edit role" : "New role"} onSubmit={save} onClose={() => setEditing(null)}>
          <label className="block text-sm">
            <span className="text-xs uppercase tracking-wider text-stone-500">Role name</span>
            <input required value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} placeholder="e.g. Golden Jewels Lead" className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md" data-testid="role-label" />
          </label>
          <div>
            <div className="text-xs uppercase tracking-wider text-stone-500 mb-2">Sections they can use</div>
            <div className="flex flex-wrap gap-2">
              {opts.areas.map((a) => (
                <label key={a} className={`${box} ${editing.areas.includes(a) ? "border-[#8B1A1A] bg-amber-50" : "border-stone-200"}`}>
                  <input type="checkbox" checked={editing.areas.includes(a)} onChange={() => toggle("areas", a)} className="accent-[#8B1A1A]" /> {AREA_LABELS[a] || a}
                </label>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-stone-500 mb-1">Only these event categories</div>
            <p className="text-xs text-stone-500 mb-2">Leave all unticked to allow every event. Limits Events, Ticket orders, Check-in and Registrations.</p>
            <div className="flex flex-wrap gap-2">
              {opts.event_categories.map((c) => (
                <label key={c} className={`${box} ${editing.event_categories.includes(c) ? "border-[#8B1A1A] bg-amber-50" : "border-stone-200"}`}>
                  <input type="checkbox" checked={editing.event_categories.includes(c)} onChange={() => toggle("event_categories", c)} className="accent-[#8B1A1A]" /> {c}
                </label>
              ))}
            </div>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 border border-stone-200 rounded-md text-sm">Cancel</button>
            <button disabled={saving || !editing.areas.length} className="px-4 py-2 bg-[#8B1A1A] text-amber-50 rounded-md text-sm disabled:opacity-60" data-testid="role-save">{saving ? "Saving…" : "Save role"}</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default function AdminUsersAdmin() {
  const { username: me } = useAdminAuth();
  const { toast } = useToast();
  const [users, setUsers] = useState(null);
  const [roles, setRoles] = useState([]);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState(null);
  const [share, setShare] = useState(null);

  const load = async () => setUsers((await apiClient.get("/admin/users")).data);
  const loadRoles = () => apiClient.get("/admin/users/roles").then((r) => setRoles(r.data));
  useEffect(() => {
    load();
    loadRoles();
    apiClient.get("/admin/users/email-status").then((r) => setEmail(r.data)).catch(() => {});
  }, []);

  // A link was emailed, or has to be shared by hand
  const linkResult = (u, r) => {
    if (r.sent) toast({ title: r.purpose === "invite" ? "Invitation sent" : "Password link sent", description: `Emailed to ${u.email}.` });
    else setShare({ ...r, name: u.name || u.username });
  };
  const sendLink = async (u) => {
    if (!(await ask(u.invited
      ? { title: `Invite ${u.name || u.username} again?`, text: "They get a new link to choose their password. Earlier links stop working.", confirm: "Send invitation" }
      : { title: `Send ${u.name || u.username} a new password link?`, text: "Their current password keeps working until they choose a new one.", confirm: "Send link" }))) return;
    try { linkResult(u, (await apiClient.post(`/admin/users/${u.id}/send-link`)).data); } catch (e) { toast({ title: "Couldn't send it", description: e.response?.data?.detail || e.message }); }
  };

  const roleOf = (v) => roles.find((r) => r.value === v);
  const roleLabel = (v) => roleOf(v)?.label || v;

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { originalRole, how, ...rest } = editing;
      const inviting = !editing.id && how === "invite";
      const body = { ...rest, email: editing.email.trim() || null, password: (!inviting && editing.password) || null };
      if (editing.id) await apiClient.put(`/admin/users/${editing.id}`, body);
      else {
        const r = await apiClient.post("/admin/users", body);
        if (r.data.invite) linkResult(r.data, r.data.invite);
      }
      if (!inviting || editing.disabled) toast({ title: editing.id ? "User updated" : "User created" });
      setEditing(null);
      load();
    } catch (err) {
      toast({ title: "Save failed", description: err.response?.data?.detail || err.message });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (u) => {
    if (!(await ask({ title: `Delete admin user "${u.username}"?`, text: "They won't be able to sign in to admin any more. This can't be undone.", confirm: "Delete", danger: true }))) return;
    try {
      await apiClient.delete(`/admin/users/${u.id}`);
      load();
    } catch (err) {
      toast({ title: "Delete failed", description: err.response?.data?.detail || err.message });
    }
  };

  const resetTwoStep = async (u) => {
    if (!(await ask({ title: `Reset two-step sign-in for "${u.username}"?`, text: "Use this if they lost their phone and backup codes. They'll sign in with just their password and set it up again.", confirm: "Reset" }))) return;
    try {
      await apiClient.post(`/admin/users/${u.id}/reset-2fa`);
      toast({ title: "Two-step sign-in reset" });
      load();
    } catch (err) {
      toast({ title: "Reset failed", description: err.response?.data?.detail || err.message });
    }
  };

  const selected = roleOf(editing?.role);
  const builtIn = roles.filter((r) => !r.custom);
  const custom = roles.filter((r) => r.custom);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl text-stone-900">Admin Users</h1>
          <p className="text-stone-500 mt-1 text-sm">Give each EC member and volunteer their own login. Their role decides what they can see.</p>
        </div>
        <button onClick={() => {
          const visible = roles.filter((r) => !r.hidden);
          const role = visible.some((r) => r.value === EMPTY.role) ? EMPTY.role : (visible[visible.length - 1] || {}).value || "webmaster";
          setEditing({ ...EMPTY, role });
        }} className="inline-flex items-center gap-2 px-4 py-2 bg-[#8B1A1A] hover:bg-[#6f1414] text-amber-50 rounded-md text-sm" data-testid="add-admin-user">
          <Plus className="w-4 h-4" /> Add user
        </button>
      </div>

      <SecurityCard />
      <EmailCard status={email} />

      <div className="bg-white border border-stone-200 rounded-xl overflow-x-auto">
        {!users ? (
          <div className="p-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-[#8B1A1A]" /></div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wider text-stone-500">
              <tr><th className="px-4 py-3">Username</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Two-step</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-stone-100" data-testid={`admin-user-${u.username}`}>
                  <td className="px-4 py-3 font-medium">{u.username}{u.username === me && <span className="ml-2 text-[10px] text-stone-400">(you)</span>}</td>
                  <td className="px-4 py-3">{u.name || "—"}{u.email && <span className="block text-xs text-stone-500">{u.email}</span>}</td>
                  <td className="px-4 py-3">{roleLabel(u.role)}</td>
                  <td className="px-4 py-3">{u.two_factor ? <span className="text-xs text-green-700">On</span> : <span className="text-xs text-stone-400">Off</span>}</td>
                  <td className="px-4 py-3">{u.disabled ? <span className="text-xs text-red-600">Disabled</span> : u.invited ? <span className="text-xs text-amber-700">Invited</span> : <span className="text-xs text-green-700">Active</span>}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {u.two_factor && u.username !== me && (
                      <button onClick={() => resetTwoStep(u)} className="p-1.5 text-stone-500 hover:text-[#8B1A1A]" title="Reset two-step sign-in (lost phone)" data-testid={`reset-2fa-${u.username}`}><KeyRound className="w-4 h-4" /></button>
                    )}
                    {!u.disabled && u.username !== me && (
                      <button onClick={() => sendLink(u)} className="p-1.5 text-stone-500 hover:text-[#8B1A1A]" title={u.invited ? "Send the invitation again" : "Send a new password link"} data-testid={`send-link-${u.username}`}><Mail className="w-4 h-4" /></button>
                    )}
                    <button onClick={() => setEditing({ ...EMPTY, ...u, password: "", originalRole: u.role })} className="p-1.5 text-stone-500 hover:text-[#8B1A1A]" title="Edit"><Pencil className="w-4 h-4" /></button>
                    {u.username !== me && (
                      <button onClick={() => remove(u)} className="p-1.5 text-stone-500 hover:text-red-600 ml-1" title="Delete"><Trash2 className="w-4 h-4" /></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <RolesCard roles={roles} reload={loadRoles} />
      <ShareLink share={share} onClose={() => setShare(null)} />

      {editing && (
        <Modal title={editing.id ? "Edit user" : "New admin user"} onSubmit={save} onClose={() => setEditing(null)}>
          <label className="block text-sm">
            <span className="text-xs uppercase tracking-wider text-stone-500">Username</span>
            <input required disabled={!!editing.id} value={editing.username} onChange={(e) => setEditing({ ...editing, username: e.target.value })}
              className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md disabled:bg-stone-50" data-testid="au-username" />
          </label>
          <label className="block text-sm">
            <span className="text-xs uppercase tracking-wider text-stone-500">Full name</span>
            <input value={editing.name || ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md" />
          </label>
          <label className="block text-sm">
            <span className="text-xs uppercase tracking-wider text-stone-500">Email</span>
            <input type="email" required={!editing.id && editing.how === "invite" && !!email?.ready} value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md" data-testid="au-email" />
            <span className="block text-xs text-stone-500 mt-1">For their invitation and "Forgot password" links.</span>
          </label>
          <label className="block text-sm">
            <span className="text-xs uppercase tracking-wider text-stone-500">Role</span>
            <select value={editing.role} onChange={(e) => setEditing({ ...editing, role: e.target.value })} className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md bg-white" data-testid="au-role">
              <optgroup label="Built-in roles">{builtIn.filter((r) => !r.hidden || r.value === editing.originalRole).map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</optgroup>
              {custom.length > 0 && <optgroup label="Club roles">{custom.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</optgroup>}
            </select>
            {selected && <span className="block text-xs text-stone-500 mt-1">Can access: {roleSummary(selected)}</span>}
          </label>
          {!editing.id && (
            <fieldset className="text-sm space-y-2">
              <legend className="text-xs uppercase tracking-wider text-stone-500 mb-1">Password</legend>
              {[["invite", email?.ready ? "Email them a link to choose their own" : "Give me a link to share, so they choose their own"], ["set", "I'll set it now"]].map(([v, l]) => (
                <label key={v} className="flex items-center gap-2"><input type="radio" name="how" checked={editing.how === v} onChange={() => setEditing({ ...editing, how: v })} className="accent-[#8B1A1A]" data-testid={`au-how-${v}`} /> {l}</label>
              ))}
            </fieldset>
          )}
          {(editing.id || editing.how === "set") && <label className="block text-sm">
            <span className="text-xs uppercase tracking-wider text-stone-500">{editing.id ? "New password (leave empty to keep)" : "Password (8+ characters)"}</span>
            <input type="password" required={!editing.id} minLength={8} value={editing.password} onChange={(e) => setEditing({ ...editing, password: e.target.value })}
              className="mt-1 w-full px-3 py-2 border border-stone-200 rounded-md" autoComplete="new-password" data-testid="au-password" />
          </label>}
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!editing.disabled} onChange={(e) => setEditing({ ...editing, disabled: e.target.checked })} className="accent-[#8B1A1A]" />
            Disable this login
          </label>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 border border-stone-200 rounded-md text-sm">Cancel</button>
            <button disabled={saving} className="px-4 py-2 bg-[#8B1A1A] text-amber-50 rounded-md text-sm disabled:opacity-60" data-testid="au-save">
              {saving ? "Saving…" : !editing.id && editing.how === "invite" ? "Add and invite" : "Save"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
