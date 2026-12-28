import React, { useEffect, useRef, useState } from "react";
import { Bold, Heading2, Heading3, Italic, Link as LinkIcon, List, ListOrdered, Pilcrow, Quote, RemoveFormatting, Underline } from "lucide-react";

const TOOLS = [
  ["bold", Bold, "Bold"], ["italic", Italic, "Italic"], ["underline", Underline, "Underline"],
  ["formatBlock:h2", Heading2, "Heading"], ["formatBlock:h3", Heading3, "Smaller heading"], ["formatBlock:p", Pilcrow, "Normal text"],
  ["insertUnorderedList", List, "Bullet list"], ["insertOrderedList", ListOrdered, "Numbered list"], ["formatBlock:blockquote", Quote, "Quote"],
  ["link", LinkIcon, "Link"], ["removeFormat", RemoveFormatting, "Clear formatting"],
];

// Simple formatted text box. The server cleans the result before it is saved.
export default function RichTextEditor({ value, onChange, label }) {
  const box = useRef(null);
  const range = useRef(null);
  const [link, setLink] = useState(null); // null = closed
  // Show the starting text once; after that the box owns its content so the cursor doesn't jump
  useEffect(() => { if (box.current) box.current.innerHTML = value || ""; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = () => onChange(box.current.innerHTML);
  const run = (cmd, arg) => {
    box.current.focus();
    document.execCommand(cmd, false, arg);
    changed();
  };
  const press = (tool) => {
    if (tool === "link") {
      const sel = window.getSelection();
      range.current = sel.rangeCount && box.current.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
      setLink(sel.anchorNode?.parentElement?.closest?.("a")?.getAttribute("href") || "");
      return;
    }
    const [cmd, block] = tool.split(":");
    run(cmd, block ? `<${block}>` : undefined);
  };
  const addLink = () => {
    const url = (link || "").trim();
    setLink(null);
    box.current.focus();
    if (range.current) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range.current); }
    if (!url) run("unlink");
    else if (range.current && !range.current.collapsed) run("createLink", url);
    else run("insertHTML", Object.assign(document.createElement("a"), { textContent: url }).outerHTML.replace("<a", `<a href="${url.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`));
  };
  return (
    <div className="border border-stone-300 rounded-md bg-white focus-within:border-[#8B1A1A]">
      <div className="flex flex-wrap gap-0.5 p-1.5 border-b border-stone-200" role="toolbar" aria-label={`${label} formatting`}>
        {TOOLS.map(([t, Icon, name]) => (
          <button key={t} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => press(t)} title={name} aria-label={name} className="p-2 rounded hover:bg-stone-100 text-stone-700"><Icon className="w-4 h-4" /></button>
        ))}
      </div>
      {link !== null && (
        <div className="flex gap-2 p-2 border-b border-stone-200 bg-stone-50">
          <input autoFocus value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } if (e.key === "Escape") setLink(null); }} placeholder="https://… or /contact" aria-label="Link address" className="flex-1 min-w-0 px-2.5 py-1.5 border border-stone-300 rounded text-sm outline-none focus:border-[#8B1A1A]" />
          <button type="button" onClick={addLink} className="px-3 py-1.5 bg-[#8B1A1A] text-white rounded text-sm">{link.trim() ? "Add link" : "Remove link"}</button>
        </div>
      )}
      <div ref={box} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label} onInput={changed} onBlur={changed}
        onPaste={(e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); }}
        className="rich-text min-h-[130px] max-h-[420px] overflow-y-auto px-3.5 py-3 outline-none" data-testid="rich-text" />
    </div>
  );
}
