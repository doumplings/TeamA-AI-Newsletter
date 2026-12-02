// written by: Kim Seng Srun, Derek Oum
// tested by: Sokhom Sidhisakdeh Chhin
// debugged by: Likheng Yeo
import { Link } from 'react-router-dom';
import { ChannelIcon, LevelBadge, Logo } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import type { ImportanceLevel } from '../types';

// Example stories (fictional companies) scored with the real rules: source + topics,
// and for one reader, a watch word. Kept in step with scripts/demo_feed.py.
const WIRE: { title: string; source: string; base: number; mine?: number; why?: string }[] = [
  { title: 'Lumen Labs releases Orion 2, with lower API pricing', source: 'Lumen Labs blog', base: 90 },
  { title: 'Orion API adds batch pricing for long documents', source: 'Lumen Labs blog', base: 50, mine: 75, why: 'you watch “Orion”' },
  { title: 'Legacy completions endpoint will be retired in March', source: 'Developer forum notice', base: 70 },
  { title: 'Quill, a vector database startup, raises $40M', source: 'Tech news site', base: 40 },
  { title: 'How we evaluate tool use in language models', source: 'Research blog', base: 30 },
  { title: 'Join us at the developer meetup in Berlin', source: 'Lumen Labs blog', base: 10 },
];
const LINE = 70;

/** Public landing page (UC-1, UI-1, UI-2). */
export default function LandingPage() {
  const { account } = useAuth();

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          {account ? (
            <Link to="/dashboard" className="btn-primary">Open your feed</Link>
          ) : (
            <>
              <Link to="/login" className="btn-ghost">Log in</Link>
              <Link to="/signup" className="btn-primary">Sign up</Link>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl gap-x-14 gap-y-12 px-4 pb-20 pt-10 sm:px-6 lg:grid-cols-[1fr_1.08fr] lg:pt-16">
          <div className="max-w-xl">
            <h1 className="text-[2.6rem] font-extrabold leading-[1.03] tracking-[-0.035em] sm:text-display">
              We read every AI announcement. You get the few that matter to you.
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-ink-mute">
              AI Newsletter watches company blogs and news feeds, gives every story a score from 0 to 100, and sends the
              ones above your line to Telegram, Discord or email. Tell it which products and topics you care about, and
              the score changes for you alone.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/signup" className="btn-primary px-6 py-3 text-base">Sign up free</Link>
              <Link to="/login" className="btn-secondary px-6 py-3 text-base">Log in</Link>
            </div>
          </div>

          <Wire />
        </section>

        <section className="border-t border-rule bg-white">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="max-w-md">
              <h2 className="text-title">One story, two readers</h2>
              <p className="mt-4 leading-relaxed text-ink-mute">
                Every story gets the same score from its source and what it is about: new models, shutdowns, pricing,
                funding, regulation. Then your own priorities are added. A price change for a product you depend on
                matters more to you than to someone who has never used it.
              </p>
              <p className="mt-4 leading-relaxed text-ink-mute">
                You can always see why a story reached you: every point is listed.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Ledger
                reader="Jordan, backend engineer"
                rows={[['Official company blog', 30], ['Price change', 20]]}
                mine={[['Watches “Orion”', 25]]}
              />
              <Ledger reader="Sam, policy analyst" rows={[['Official company blog', 30], ['Price change', 20]]} />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-title">Sent where you already are</h2>
          <div className="mt-10 grid gap-10 md:grid-cols-3">
            {[
              { type: 'telegram' as const, name: 'Telegram', how: 'Tap Start in our bot. There is no code to type.' },
              { type: 'discord' as const, name: 'Discord', how: 'Paste a channel webhook and confirm a 6-digit code, so your team sees it together.' },
              { type: 'email' as const, name: 'Email', how: 'Confirm a 6-digit code. Keep your inbox for High stories only, if you like.' },
            ].map((c) => (
              <div key={c.type} className="flex gap-4">
                <ChannelIcon type={c.type} className="h-11 w-11" />
                <div>
                  <h3 className="font-bold">{c.name}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-mute">{c.how}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-14 flex flex-wrap items-center gap-4 border-t border-rule pt-8">
            <p className="mr-auto max-w-lg text-ink-mute">Each channel can have its own line: everything on Discord, only High in your inbox.</p>
            <Link to="/signup" className="btn-primary px-6 py-3 text-base">Sign up free</Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule py-8">
        <p className="mx-auto max-w-6xl px-4 text-sm text-ink-mute sm:px-6">AI Newsletter. CSCI 441 project by Team A, Fall 2026.</p>
      </footer>
    </div>
  );
}

/** The hero: a stream of scored stories with your line through it. Stories over the line are highlighted. */
function Wire() {
  return (
    <figure className="relative rounded-lg border border-rule bg-white p-5 sm:p-6" aria-label="Example: stories scored, and the ones over your line highlighted">
      <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-3">
        <p className="text-sm font-bold">This morning</p>
        <p className="text-sm text-ink-mute">Your line: <span className="font-semibold text-ink">High, 70</span></p>
      </div>
      <ol>
        {WIRE.map((s, i) => {
          const score = s.mine ?? s.base;
          const reaches = score >= LINE;
          return (
            <li key={s.title} className="grid grid-cols-[36%_1fr] items-start gap-4 border-b border-rule/70 py-3.5 last:border-0">
              <div className="flex items-center gap-2 pt-1.5">
                <div className="relative h-2 flex-1 rounded-full bg-ink/[0.07]">
                  <div className="grow-bar absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${s.base}%`, animationDelay: `${i * 70}ms` }} />
                  {s.mine && (
                    <div className="grow-bar absolute inset-y-0 rounded-r-full bg-mark ring-1 ring-inset ring-mark-deep/60"
                      style={{ left: `${s.base}%`, width: `${s.mine - s.base}%`, animationDelay: `${i * 70 + 350}ms` }} />
                  )}
                  {/* Your line at 70; the ticks of all rows read as one line. */}
                  <span className="absolute -bottom-[1.05rem] -top-[1.05rem] w-[2px] -translate-x-1/2 bg-mark-deep/70" style={{ left: `${LINE}%` }} aria-hidden />
                </div>
                <span className="tabular w-7 text-right text-sm font-bold">{score}</span>
              </div>
              <div className="min-w-0">
                <p className="headline">{reaches ? <mark>{s.title}</mark> : <span className="text-ink-mute">{s.title}</span>}</p>
                <p className="mt-0.5 text-xs text-ink-mute">
                  {s.source}
                  {s.why && <span className="font-semibold text-ink">; {s.base} for everyone, {s.mine} because {s.why}</span>}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      <figcaption className="mt-3 text-xs text-ink-mute">Highlighted stories cross your line and are sent to you. The rest wait in your feed.</figcaption>
    </figure>
  );
}

function Ledger({ reader, rows, mine = [] }: { reader: string; rows: [string, number][]; mine?: [string, number][] }) {
  const base = rows.reduce((sum, [, p]) => sum + p, 0);
  const total = Math.min(100, base + mine.reduce((sum, [, p]) => sum + p, 0));
  const level: ImportanceLevel = total >= 70 ? 'high' : total >= 40 ? 'medium' : 'low';
  const sent = total >= LINE;
  return (
    <div className="rounded-lg border border-rule bg-paper p-5">
      <p className="text-sm font-bold">{reader}</p>
      <p className="headline mt-3">Orion API adds batch pricing for long documents</p>
      <table className="tabular mt-4 w-full text-sm">
        <tbody>
          {rows.map(([label, p]) => (
            <tr key={label}><td className="py-1 text-ink-mute">{label}</td><td className="py-1 text-right font-semibold">+{p}</td></tr>
          ))}
          {mine.map(([label, p]) => (
            <tr key={label}><td className="py-1"><mark>{label}</mark></td><td className="py-1 text-right font-bold">+{p}</td></tr>
          ))}
          <tr className="border-t-2 border-ink">
            <td className="pt-2 font-bold">Score</td>
            <td className="pt-2 text-right text-lg font-extrabold">{total}</td>
          </tr>
        </tbody>
      </table>
      <div className="mt-3 flex items-center justify-between">
        <LevelBadge level={level} />
        <span className={`text-sm font-semibold ${sent ? 'text-ink' : 'text-ink-mute'}`}>{sent ? 'Sent to Telegram' : 'Stays in the feed'}</span>
      </div>
    </div>
  );
}
