"use client";
import { useState } from "react";

/** "Save quote" = keep the private link. Anyone with it can view this quote, so we say so. */
export function CopyLink() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="tap inline-flex items-center justify-center rounded-full border-2 border-forest/20 bg-white px-5 font-bold text-forest"
      onClick={async () => {
        try {
          if (navigator.share) await navigator.share({ title: "My Sour Buy quote", url: location.href });
          else { await navigator.clipboard.writeText(location.href); setCopied(true); }
        } catch {}
      }}
    >
      {copied ? "Link copied — keep it private" : "Save quote (private link)"}
    </button>
  );
}
