"use client";
import { useEffect, useState } from "react";

/** Shows an absolute URL built from a site path, with a copy button. */
export function CopyText({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  const [url, setUrl] = useState(path);
  useEffect(() => setUrl(new URL(path, window.location.origin).toString()), [path]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 break-all rounded-lg bg-mist px-3 py-2 text-sm">{url}</code>
      <button type="button" className="tap rounded-full bg-forest px-4 font-bold text-lime"
        onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true)).catch(() => {})}>
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
