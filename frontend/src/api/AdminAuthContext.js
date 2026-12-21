import React, { createContext, useContext, useState, useEffect } from "react";
import { apiClient } from "./client";

const AdminAuthContext = createContext(null);

export const AdminAuthProvider = ({ children }) => {
  const [token, setToken] = useState(localStorage.getItem("icgd_admin_token"));
  const [username, setUsername] = useState(null);
  const [profile, setProfile] = useState(null); // { role, role_label, areas }
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (token) {
      apiClient.get("/admin/me").then((r) => { setUsername(r.data.username); setProfile(r.data); }).catch(() => logout());
    }
    // eslint-disable-next-line
  }, [token]);

  const signedIn = (data) => {
    localStorage.setItem("icgd_admin_token", data.token);
    setToken(data.token);
    setUsername(data.username);
  };

  // Step 1: username + password. With two-step sign-in on, the server asks for a code next.
  const login = async (u, p) => {
    setLoading(true);
    try {
      const r = await apiClient.post("/admin/login", { username: u, password: p });
      if (r.data.needs_2fa) return { ok: false, needs2fa: true, challenge: r.data.challenge };
      signedIn(r.data);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.response?.data?.detail || "Login failed" };
    } finally {
      setLoading(false);
    }
  };

  // Step 2: the 6-digit code from the authenticator app (or a backup code)
  const verifyCode = async (challenge, code) => {
    setLoading(true);
    try {
      const r = await apiClient.post("/admin/login/2fa", { challenge, code });
      signedIn(r.data);
      return { ok: true, usedBackup: !!r.data.used_backup_code };
    } catch (e) {
      return { ok: false, error: e.response?.data?.detail || "That code didn't work" };
    } finally {
      setLoading(false);
    }
  };

  const refreshProfile = () => apiClient.get("/admin/me").then((r) => setProfile(r.data)).catch(() => {});

  const logout = () => {
    localStorage.removeItem("icgd_admin_token");
    setToken(null);
    setUsername(null);
    setProfile(null);
  };

  // Areas come from the server; "*" means everything (Webmaster)
  const can = (...areas) => {
    const mine = profile?.areas || [];
    return mine.includes("*") || areas.some((a) => mine.includes(a));
  };

  return (
    <AdminAuthContext.Provider value={{ token, username, profile, can, loading, login, verifyCode, refreshProfile, logout, isAuthed: !!token }}>
      {children}
    </AdminAuthContext.Provider>
  );
};

export const useAdminAuth = () => useContext(AdminAuthContext);
