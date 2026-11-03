import type { Metadata } from "next";
import { ContentPage } from "@/components/ContentPage";
import { pageBySlug } from "@/content/pages";

const page = pageBySlug("contact")!;
export const metadata: Metadata = { title: page.title, description: page.description, alternates: { canonical: "/contact" } };

export default async function Contact({ searchParams }: { searchParams: Promise<{ ref?: string; topic?: string }> }) {
  const { ref, topic } = await searchParams;
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const safeRef = ref && /^SB-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(ref) ? ref : null;
  const safeTopic = topic && /^[a-z0-9-]{2,40}$/.test(topic) ? topic : null;
  const subject = encodeURIComponent(safeRef ? `Quote ${safeRef}` : safeTopic ? `Manual quote: ${safeTopic}` : "Hello Sour Buy");
  return (
    <ContentPage page={page}>
      <div className="mt-8 rounded-[var(--radius-card)] bg-white p-6">
        {safeRef && <p className="mb-3">Your quote number: <span className="font-mono font-bold">{safeRef}</span></p>}
        {email ? (
          <a href={`mailto:${email}?subject=${subject}`} className="tap inline-flex items-center rounded-full bg-forest px-6 py-3 font-extrabold text-lime">Email {email}</a>
        ) : (
          <p className="font-semibold text-forest">Our support inbox is being set up. Check back shortly.</p>
        )}
      </div>
    </ContentPage>
  );
}
