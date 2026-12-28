import axios from "axios";

// Resolve API base URL.
// Priority:
//  - Local dev / Emergent preview hosts → use REACT_APP_BACKEND_URL (.env)
//  - Anywhere else (Firebase / custom domain) → use window.__ICGD_API_URL__
//    (editable in build/index.html post-build), fall back to env var.
const envUrl = (process.env.REACT_APP_BACKEND_URL || "").replace(/\/+$/, "");
const runtimeUrl =
  ((typeof window !== "undefined" && window.__ICGD_API_URL__) || "").replace(/\/+$/, "");
const host =
  typeof window !== "undefined" ? window.location.hostname : "";
const isDevOrPreview =
  /^(localhost|127\.0\.0\.1)$/.test(host) ||
  host.endsWith(".preview.emergentagent.com");
const BASE = isDevOrPreview ? envUrl || runtimeUrl : runtimeUrl || envUrl;

if (typeof window !== "undefined") {
  const isLocal = /^(localhost|127\.0\.0\.1)$/.test(host);
  if (!BASE && !isLocal) {
    // eslint-disable-next-line no-console
    console.error(
      "[ICGD] No backend URL configured. Edit window.__ICGD_API_URL__ in build/index.html or set REACT_APP_BACKEND_URL before build."
    );
  } else if (BASE) {
    // eslint-disable-next-line no-console
    console.info("[ICGD] API base:", BASE);
  }
}

export const API = `${BASE}/api`;

// Uploaded files come back as "/api/files/<id>" — make them absolute so they load from any host
export const absoluteUrl = (p) => (p && p.startsWith("/") ? `${BASE}${p}` : p);

// Photos brought over from the old site have ready-made thumbnails next to them:
// s ≈ 50px, m ≈ 100px, l ≈ 640px. Anything else is returned unchanged.
const OLD_GALLERY = "indiaclubdayton.org/images/phocagallery/";
export const thumbUrl = (url, size = "m") => {
  if (!url || !url.includes(OLD_GALLERY) || url.includes("/thumbs/")) return url;
  const i = url.lastIndexOf("/");
  return `${url.slice(0, i)}/thumbs/phoca_thumb_${size}_${url.slice(i + 1)}`;
};
// onError handler: fall back to the full image if a thumbnail is missing
export const fullOnError = (full) => (ev) => { if (full && ev.currentTarget.src !== full) ev.currentTarget.src = full; };

export const apiClient = axios.create({ baseURL: API });

// Attach the right token based on the URL
apiClient.interceptors.request.use((config) => {
  const url = config.url || "";
  if (url.startsWith("/admin/") || url === "/admin") {
    const t = localStorage.getItem("icgd_admin_token");
    if (t) config.headers.Authorization = `Bearer ${t}`;
  } else {
    const t = localStorage.getItem("icgd_member_token");
    if (t) config.headers.Authorization = `Bearer ${t}`;
  }
  return config;
});

// Auto-logout admin on 401 from admin endpoints; clear member token on 401 from member endpoints
// FastAPI sends form errors as a list of objects; turn them into one sentence so every
// `e.response.data.detail` shown on screen is plain text
export const errorText = (detail, fallback = "Something went wrong") => {
  if (!detail) return fallback;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const parts = detail.map((d) => {
      if (typeof d === "string") return d;
      const field = (d?.loc || []).filter((x) => x !== "body").join(" ").replace(/_/g, " ");
      return field ? `${field}: ${d?.msg || "invalid"}` : d?.msg || "";
    }).filter(Boolean);
    return parts.join("; ") || fallback;
  }
  if (typeof detail === "object") return detail.msg || detail.message || fallback;
  return String(detail);
};

apiClient.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.data && typeof err.response.data === "object" && "detail" in err.response.data) {
      err.response.data.detail = errorText(err.response.data.detail);
    }
    const status = err.response && err.response.status;
    const url = (err.config && err.config.url) || "";
    if (status === 401) {
      if (url.startsWith("/admin/")) {
        localStorage.removeItem("icgd_admin_token");
        if (
          typeof window !== "undefined" &&
          window.location.pathname.startsWith("/admin") &&
          window.location.pathname !== "/admin/login"
        ) {
          window.location.href = "/admin/login";
        }
      } else if (url.startsWith("/members/me") || url.startsWith("/classifieds")) {
        localStorage.removeItem("icgd_member_token");
      }
    }
    return Promise.reject(err);
  }
);

export const fileUrl = (id) => (id ? `${API}/files/${id}` : null);

export const downloadFile = async (url, filename) => {
  const r = await apiClient.get(url, { responseType: "blob" });
  const href = URL.createObjectURL(r.data);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
};
