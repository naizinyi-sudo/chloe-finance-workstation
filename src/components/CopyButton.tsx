"use client";

import { useState } from "react";

/** Copies text to the clipboard. Reads the live textarea (so unsaved edits are copied) when `sourceId` is given. */
export function CopyButton({ text, sourceId, className = "btn-secondary" }: { text: string; sourceId?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "fail">("idle");
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        const live = sourceId ? (document.getElementById(sourceId) as HTMLTextAreaElement | null)?.value : undefined;
        try {
          await navigator.clipboard.writeText(live ?? text);
          setState("done");
        } catch {
          setState("fail");
        }
        setTimeout(() => setState("idle"), 2000);
      }}
    >
      {state === "done" ? "Copied ✓" : state === "fail" ? "Copy failed: select and copy" : "Copy text"}
    </button>
  );
}
