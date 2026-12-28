import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { apiClient } from "../api/client";
import { useToast } from "../hooks/use-toast";
import { ask } from "../components/AskDialog";

// Site Content > Pages: take a public page down, or put it back
export default function PagesPanel() {
  const [pages, setPages] = useState(null);
  const [busy, setBusy] = useState("");
  const { toast } = useToast();
  useEffect(() => { apiClient.get("/admin/site-settings/pages").then((r) => setPages(r.data)).catch(() => setPages([])); }, []);
  const toggle = async (p) => {
    const on = !p.published;
    if (!(await ask({ title: `${on ? "Publish" : "Unpublish"} ${p.name}?`, text: on ? "Everyone will be able to see it, and its menu links come back." : "Visitors can't open it and its menu links go away. Nothing is deleted.", confirm: on ? "Publish" : "Unpublish" }))) return;
    setBusy(p.path);
    try {
      setPages((await apiClient.put("/admin/site-settings/pages", { path: p.path, published: on })).data);
      toast({ title: `${p.name} is ${on ? "published" : "off the site"}` });
    } catch (e) { toast({ title: "Couldn't save", description: e.response?.data?.detail || "Please try again.", variant: "destructive" }); } finally { setBusy(""); }
  };
  if (!pages) return <Loader2 className="w-6 h-6 animate-spin text-[#8B1A1A]" />;
  return (
    <div data-testid="pages-panel">
      <p className="text-sm text-stone-600 mb-3">Unpublished pages keep all their content. To publish or hide one program, use the Programs screen.</p>
      <ul className="divide-y divide-stone-200 border-y border-stone-200">
        {pages.map((p) => (
          <li key={p.path} className="py-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex-1 min-w-[220px]">
              <p className="font-medium text-stone-900">{p.name} <span className={`ml-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${p.published ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-700"}`}>{p.published ? "Published" : "Unpublished"}</span></p>
              <p className="text-sm text-stone-600 mt-0.5">{p.text}</p>
            </div>
            <button type="button" disabled={busy === p.path} onClick={() => toggle(p)} className={`px-4 py-2 rounded-md text-sm font-medium border disabled:opacity-60 ${p.published ? "border-stone-300 text-stone-800" : "bg-[#8B1A1A] border-[#8B1A1A] text-white"}`} data-testid={`page-toggle-${p.path.split("/").pop()}`}>{p.published ? "Unpublish" : "Publish"}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
