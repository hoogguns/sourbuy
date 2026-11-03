"use client";
import { useFormStatus } from "react-dom";

/** Submit button that disables itself while the server action runs, and can ask for confirmation first. */
export function SubmitButton({ children, confirm, className, name, value }: { children: React.ReactNode; confirm?: string; className?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}
      className={className ?? "tap inline-flex items-center justify-center rounded-full bg-forest px-4 font-bold text-lime disabled:opacity-50"}
    >
      {pending ? "Working…" : children}
    </button>
  );
}
