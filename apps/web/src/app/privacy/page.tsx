import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/features/shell/theme-toggle';

export const metadata: Metadata = { title: 'Privacy' };
const ITEMS = [
  ['What is stored', 'Your name, email, language, reports, photos, comments and support votes. Passwords are stored only as Argon2id hashes.'],
  ['What the public sees', 'The report text, category, status and a position rounded to about 110 metres. Never your name, exact location or address.'],
  ['Photos', 'Files are re-encoded on upload, which removes embedded location and camera details. Photos are private unless you share them, and shared photos appear only after a report is verified.'],
  ['AI processing', 'If the operator turns on a hosted AI model, your photo and description are sent to that provider to draft the report. In demonstration mode nothing leaves this server.'],
  ['Your controls', 'From Profile you can download your data or delete your account. After deletion, submitted reports stay as anonymous records with photos hidden.'],
];
export default function Privacy() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <Link href="/"><Logo /></Link>
      <h1 className="mt-10 text-4xl">Privacy</h1>
      <p className="mt-3 text-muted">How this demonstration handles data. An operator needs their own legal review before real use.</p>
      {ITEMS.map(([t, d]) => <section key={t} className="mt-8"><h2 className="text-2xl">{t}</h2><p className="mt-2 max-w-prose">{d}</p></section>)}
    </main>
  );
}
