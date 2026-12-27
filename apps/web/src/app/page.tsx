import { ArrowDown, MapPinned } from 'lucide-react';
import Link from 'next/link';
import { SeverityBadge, SimulatedBadge } from '@/components/badges';
import { Button } from '@/components/ui';
import { CityHero } from '@/features/city/city-hero';
import { IssueExplorer } from '@/features/city/issue-explorer';
import { LiveStats } from '@/features/city/live-stats';
import { Logo, ThemeToggle } from '@/features/shell/theme-toggle';

const STEPS = [
  ['Show the problem', 'Take a photo, type a line, or speak in English, Kannada or Hindi.'],
  ['Check the draft', 'AI suggests a title, category, severity and department. You correct it before anything is sent.'],
  ['A person reviews it', 'An administrator verifies the report, checks for duplicates and assigns a field worker.'],
  ['See the repair', 'The worker uploads after photos. If it is not really fixed, you reopen it.'],
];
const FAQ = [
  ['Is this an official government service?', 'No. CivicSense AI is an independent project that simulates a municipal workflow. Reports here are not sent to any government body. For the city’s own service, contact your corporation.'],
  ['What if I am in danger?', 'Call 112. Nobody monitors CivicSense for emergencies.'],
  ['Who can see my name and photo?', 'Your name is never public. Photos stay private unless you choose to share them, and appear only after an administrator verifies the report. The public map rounds your location to about 110 metres.'],
  ['Does AI decide what happens to my report?', 'No. It suggests. People verify reports, assign work and confirm repairs, and every change to an AI suggestion is logged.'],
  ['What happens if someone already reported it?', 'You will see the nearby report and can support it instead. Linked duplicates are kept, never deleted.'],
];

export default function Landing() {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-surface focus:p-3">Skip to content</a>
      <div className="dark relative isolate overflow-hidden bg-[linear-gradient(160deg,#0a1330_35%,#12307d_78%,#0c5c5a)] text-[#eef3ff]">
        <header className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-4">
          <Logo />
          <nav aria-label="Main" className="flex items-center gap-1">
            <Button asChild variant="ghost" className="hidden sm:inline-flex"><Link href="/map">City map</Link></Button>
            <Button asChild variant="ghost"><Link href="/login">Log in</Link></Button>
            <Button asChild variant="secondary" className="hidden sm:inline-flex"><Link href="/register">Create account</Link></Button>
          </nav>
        </header>
        <div id="main" className="mx-auto grid max-w-7xl items-center gap-6 px-5 pb-8 lg:min-h-[calc(100dvh-76px)] lg:grid-cols-[0.92fr_1.08fr]">
          <div className="pt-8 lg:pt-0">
            <h1 className="text-[clamp(2.6rem,5.6vw,4.9rem)] leading-[1.02]">Give the pothole a ticket number.</h1>
            <p className="mt-5 max-w-lg text-xl text-[#c9d6f7]">Report civic problems in Bengaluru with a photo or your voice, then follow each one until somebody fixes it.</p>
            <p lang="kn" className="mt-3 text-xl text-[#8ff0c6]">ನಿಮ್ಮ ಬೀದಿಯ ಸಮಸ್ಯೆಯನ್ನು ವರದಿ ಮಾಡಿ</p>
            <p lang="hi" className="text-xl text-[#8ff0c6]">अपनी गली की समस्या दर्ज करें</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/app/report">Report an issue</Link></Button>
              <Button asChild size="lg" variant="secondary"><Link href="/map"><MapPinned aria-hidden />See the city map</Link></Button>
            </div>
            <p className="mt-6 text-[#c9d6f7]">Independent demonstration project. Not a government service.</p>
          </div>
          <div className="h-[62vw] max-h-[720px] min-h-[380px] lg:h-[78dvh]"><CityHero /></div>
        </div>
      </div>

      <main className="mx-auto grid max-w-7xl gap-24 px-5 py-20">
        <section aria-labelledby="impact"><h2 id="impact" className="sr-only">Community impact</h2><LiveStats /></section>

        <section aria-labelledby="how">
          <h2 id="how" className="text-4xl">How a report becomes a repair</h2>
          <ol className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="border-t-4 border-brand pt-4">
                <h3 className="text-xl"><span className="mr-2 text-muted tabular">{i + 1}</span>{t}</h3>
                <p className="mt-2 text-muted">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="ai" className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <h2 id="ai" className="text-4xl">You say it once. AI does the form.</h2>
            <p className="mt-4 max-w-prose text-lg text-muted">It drafts the report, looks for the same problem nearby, picks the department from ward and category rules, warns administrators before a target is missed, and compares before and after photos.</p>
            <p className="mt-3 max-w-prose text-lg text-muted">When it is unsure, it says so and asks a person. It never closes, merges or rejects a report by itself.</p>
          </div>
          <div className="grid gap-3">
            <blockquote lang="kn" className="mr-auto max-w-sm rounded-2xl rounded-bl-sm bg-brand px-5 py-4 text-xl text-white">ಬಸ್ ನಿಲ್ದಾಣದ ಹತ್ತಿರ ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಇದೆ</blockquote>
            <ArrowDown className="ml-8 size-6 text-muted" aria-hidden />
            <div className="rounded-2xl border bg-surface p-5">
              <div className="flex flex-wrap items-center gap-2"><SeverityBadge severity="HIGH" /><SimulatedBadge>Example draft</SimulatedBadge></div>
              <h3 className="mt-3 text-xl">Potholes &amp; road damage</h3>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
                <dt className="text-muted">Department</dt><dd>Road Maintenance</dd>
                <dt className="text-muted">Target</dt><dd>72 hours</dd>
                <dt className="text-muted">Next step</dt><dd>You check it, then an administrator reviews it</dd>
              </dl>
            </div>
          </div>
        </section>

        <section aria-labelledby="issues"><h2 id="issues" className="mb-8 text-4xl">What you can report</h2><IssueExplorer /></section>

        <section aria-labelledby="faq" className="grid gap-8 lg:grid-cols-[1fr_2fr]">
          <h2 id="faq" className="text-4xl">Questions people ask</h2>
          <div className="divide-y border-y">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="cursor-pointer text-xl font-semibold">{q}</summary>
                <p className="mt-2 max-w-prose text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-6">
          <p className="max-w-prose text-muted">CivicSense AI is an independent demonstration. It is not run by, or connected to, any government body.</p>
          <div className="flex items-center gap-4"><Link className="font-semibold underline" href="/privacy">Privacy</Link><ThemeToggle /></div>
        </div>
      </footer>
    </>
  );
}
