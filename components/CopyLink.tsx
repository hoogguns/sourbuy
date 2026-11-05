"use client";
import { useState } from "react";

/** "Save" = keep the private link. Anyone with it can view the page, so we say so. */
export function CopyLink({ label = "Save quote (private link)", title = "My Sour Buy quote" }: { label?: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="tap inline-flex items-center justify-center rounded-full border-2 border-forest/20 bg-white px-5 font-bold text-forest"
      onClick={async () => {
        try {
          if (navigator.share) await navigator.share({ title, url: location.href.split("?")[0] });
          else { await navigator.clipboard.writeText(location.href.split("?")[0]); setCopied(true); }
        } catch {}
      }}
    >
      {copied ? "Link copied — keep it private" : label}
    </button>
  );
}
