"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

/** Copies a .cfwbak file (e.g. from a USB drive) into this app's backup folder so it can be restored. */
export function BackupUpload() {
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input ref={input} type="file" accept=".cfwbak" className="text-sm" />
      <button
        type="button"
        className="btn-secondary"
        disabled={busy}
        onClick={async () => {
          const f = input.current?.files?.[0];
          if (!f) return setMsg({ ok: false, text: "Choose a .cfwbak file first" });
          setBusy(true);
          setMsg(null);
          try {
            const r = await fetch("/settings/backup/upload", { method: "PUT", body: f, headers: { "x-file-name": encodeURIComponent(f.name) } });
            const j = (await r.json()) as { name?: string; error?: string };
            if (!r.ok) throw new Error(j.error ?? "Upload failed");
            setMsg({ ok: true, text: `Added ${j.name}. It is listed below; nothing has been restored yet.` });
            if (input.current) input.current.value = "";
            router.refresh();
          } catch (e) {
            setMsg({ ok: false, text: (e as Error).message });
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Copying…" : "Add backup file"}
      </button>
      {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</span>}
    </div>
  );
}
