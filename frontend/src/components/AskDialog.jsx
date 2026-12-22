import React, { useEffect, useRef, useState } from "react";
import * as Alert from "@radix-ui/react-alert-dialog";

// In-app replacement for window.confirm and window.prompt.
//   if (!(await ask({ title: "Delete this event?", confirm: "Delete", danger: true }))) return;
//   const note = await ask({ title: "Reject?", confirm: "Reject", input: { label: "Reason" } });  // text, or null if cancelled
let show = null;
export const ask = (options) => new Promise((resolve) => {
  if (show) show({ ...options, resolve });
  else resolve(options.input ? null : false);
});

export default function AskHost() {
  const [q, setQ] = useState(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const current = useRef(null);
  const field = useRef(null);
  const cancel = useRef(null);

  const finish = (yes) => {
    const c = current.current;
    if (!c) return;
    current.current = null;
    setOpen(false);
    c.resolve(c.input ? (yes ? text.trim() : null) : yes);
  };

  useEffect(() => {
    show = (next) => {
      // A second question replaces the first, which counts as cancelled
      const old = current.current;
      if (old) old.resolve(old.input ? null : false);
      current.current = next;
      setText("");
      setQ(next);
      setOpen(true);
    };
    return () => { show = null; };
  }, []);

  return (
    <Alert.Root open={open} onOpenChange={(o) => { if (!o) finish(false); }}>
      <Alert.Portal>
        <Alert.Overlay className="fixed inset-0 z-[90] bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Alert.Content
          className="fixed left-1/2 top-1/2 z-[91] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-6 shadow-xl max-h-[92vh] overflow-y-auto text-left data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          onOpenAutoFocus={(e) => { e.preventDefault(); (q?.input ? field : cancel).current?.focus(); }}
          onEscapeKeyDown={(e) => e.stopPropagation()}
          {...(q?.text ? {} : { "aria-describedby": undefined })}
          data-testid="ask-dialog"
        >
          <form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); finish(true); }}>
            <Alert.Title className="font-display text-2xl leading-snug text-[#8B1A1A] break-words">{q?.title}</Alert.Title>
            {q?.text && <Alert.Description className="mt-2 text-[15px] leading-relaxed text-stone-600 break-words">{q.text}</Alert.Description>}
            {q?.input && (
              <label className="block mt-4 text-sm font-medium text-stone-700">{q.input.label}
                <textarea ref={field} rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder={q.input.placeholder}
                  className="mt-1.5 w-full rounded-md border border-stone-300 px-3 py-2 text-[15px] font-normal text-stone-900 outline-none focus:border-[#8B1A1A] focus:ring-2 focus:ring-[#8B1A1A]/15" data-testid="ask-input" />
              </label>
            )}
            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button ref={cancel} type="button" onClick={() => finish(false)} className="rounded-md border border-stone-300 px-5 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50" data-testid="ask-cancel">Cancel</button>
              <button type="submit" className={`rounded-md px-5 py-2.5 text-sm font-medium text-white ${q?.danger ? "bg-red-700 hover:bg-red-800" : "bg-[#8B1A1A] hover:bg-[#6f1414]"}`} data-testid="ask-confirm">{q?.confirm || "OK"}</button>
            </div>
          </form>
        </Alert.Content>
      </Alert.Portal>
    </Alert.Root>
  );
}
