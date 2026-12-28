import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { apiClient } from "./client";

// ?preview=1 shows an admin their unpublished changes. The server only gives drafts to a signed-in admin.
export const wantsPreview = (search) => new URLSearchParams(search).get("preview") === "1" && !!localStorage.getItem("icgd_admin_token");

export function usePreview() {
  return wantsPreview(useLocation().search);
}

// A page the club edits: { page, loading, preview }. page is null when it isn't available.
export default function usePageContent(kind, slug) {
  const preview = usePreview();
  const [state, setState] = useState({ page: undefined });
  useEffect(() => {
    if (!slug) { setState({ page: null }); return undefined; }
    let on = true;
    setState({ page: undefined });
    const url = preview ? `/admin/page-content/${kind}/${slug}/preview` : kind === "event" ? `/pages/event/${encodeURIComponent(slug)}` : `/pages/${kind}`;
    apiClient.get(url).then((r) => on && setState({ page: r.data })).catch(() => on && setState({ page: null }));
    return () => { on = false; };
  }, [kind, slug, preview]);
  return { page: state.page, loading: state.page === undefined, preview };
}
