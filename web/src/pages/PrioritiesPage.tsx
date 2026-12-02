// written by: Derek Oum, Kim Seng Srun
// tested by: Paulen Chhun
// debugged by: Likheng Yeo
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from '../api';
import { Alert, Highlighted, LevelBadge, PageHeader, PageSpinner, ScoreBar, Spinner } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { errorMessage } from '../lib/errors';
import { useLoad } from '../lib/useLoad';
import type { NewsView, PrioritiesRequest, TopicView, WatchWord } from '../types';

const STEPS = [
  { value: -20, label: 'Less' },
  { value: 0, label: 'As is' },
  { value: 20, label: 'More' },
  { value: 40, label: 'Much more' },
];
const BOOST = 25;
const RANK = { low: 0, medium: 1, high: 2 } as const;

/**
 * Personal priorities (UC-23, Equation 6.4). What is important to one subscriber is not
 * always important to another: each topic can count more or less for you, and a watch
 * list raises (or lowers) stories that name the products you depend on.
 */
export default function PrioritiesPage() {
  const toast = useToast();
  const { data, error, loading, setData } = useLoad(() => api.getPriorities());
  const [topics, setTopics] = useState<Record<number, number>>({});
  const [words, setWords] = useState<WatchWord[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    setTopics(Object.fromEntries(data.topics.map((t) => [t.ruleId, t.adjustment])));
    setWords(data.watchWords);
  }, [data]);

  const request: PrioritiesRequest = useMemo(
    () => ({ topics: Object.entries(topics).map(([ruleId, adjustment]) => ({ ruleId: Number(ruleId), adjustment })), watchWords: words }),
    [topics, words],
  );
  const dirty = useMemo(() => {
    if (!data) return false;
    const saved = JSON.stringify([data.topics.map((t) => [t.ruleId, t.adjustment]), data.watchWords]);
    const now = JSON.stringify([data.topics.map((t) => [t.ruleId, topics[t.ruleId] ?? 0]), words]);
    return saved !== now;
  }, [data, topics, words]);

  async function save() {
    setSaving(true);
    try {
      setData(await api.setPriorities(request));
      toast('Priorities saved. New stories are scored with them from now on.', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <PageSpinner />;
  if (error || !data) return <Alert>{error ?? 'Your priorities could not be loaded.'}</Alert>;

  return (
    <div className="space-y-8">
      <PageHeader title="Priorities">
        What is important to one person isn't always important to another. Weight the topics and watch the names you depend
        on. Every story keeps its score for everyone; these changes only move it for you.
      </PageHeader>

      <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="space-y-10">
          <section aria-labelledby="topics-title">
            <div className="border-b-2 border-ink pb-2">
              <h2 id="topics-title" className="font-bold">Topics</h2>
            </div>
            <ul>
              {data.topics.map((t) => (
                <TopicRow key={t.ruleId} topic={t} value={topics[t.ruleId] ?? 0} onChange={(v) => setTopics((p) => ({ ...p, [t.ruleId]: v }))} />
              ))}
            </ul>
          </section>

          <WatchList words={words} onChange={setWords} />

          <div className={`sticky bottom-4 z-20 flex flex-wrap items-center justify-end gap-3 rounded-lg border border-rule bg-white/95 p-3 backdrop-blur transition-opacity ${dirty ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={!dirty}>
            <p className="mr-auto text-sm font-semibold">You have changes that aren't saved.</p>
            <button className="btn-ghost" onClick={() => setData({ ...data })} disabled={saving}>Undo</button>
            <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Spinner />} Save priorities</button>
          </div>
        </div>

        <Preview request={request} words={words.filter((w) => w.points > 0).map((w) => w.word)} />
      </div>
    </div>
  );
}

function TopicRow({ topic, value, onChange }: { topic: TopicView; value: number; onChange: (v: number) => void }) {
  const mine = topic.weight + value;
  return (
    <li className="grid gap-3 border-b border-rule py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div>
        <p className="font-semibold">{topic.name}</p>
        <p className="tabular mt-0.5 text-sm text-ink-mute">
          {fmt(topic.weight)} for everyone
          {value !== 0 && <>, <span className="rounded bg-mark px-1 font-bold text-ink">{fmt(mine)} for you</span></>}
        </p>
      </div>
      <div role="radiogroup" aria-label={`How much ${topic.name} matters to you`} className="inline-flex rounded-md border border-rule bg-white p-0.5">
        {STEPS.map((s) => (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={value === s.value}
            onClick={() => onChange(s.value)}
            className={`rounded px-2.5 py-1.5 text-xs font-semibold transition-colors ${value === s.value ? 'bg-ink text-white' : 'text-ink-mute hover:text-ink'}`}
          >
            {s.label}
          </button>
        ))}
      </div>
    </li>
  );
}

function WatchList({ words, onChange }: { words: WatchWord[]; onChange: (w: WatchWord[]) => void }) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  function add(points: number) {
    const word = text.trim().split(/\s+/).join(' ');
    if (word.length < 2) return setProblem('Type a name or word of at least 2 characters.');
    if (!/^[\w][\w .+#&'/-]{0,38}[\w+#]$/.test(word)) return setProblem('Use letters, digits and spaces (also - . + #), up to 40 characters.');
    if (words.some((w) => w.word.toLowerCase() === word.toLowerCase())) return setProblem(`"${word}" is already on your list.`);
    if (words.length >= 20) return setProblem('Up to 20 words. Remove one to add another.');
    onChange([...words, { word, points }]);
    setText('');
    setProblem(null);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    add(BOOST);
  }

  return (
    <section aria-labelledby="watch-title">
      <div className="border-b-2 border-ink pb-2">
        <h2 id="watch-title" className="font-bold">Watch list</h2>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ink-mute">
        Models, companies or products you depend on. A story that names one gets {BOOST} more points for you. Mute a word to
        take {BOOST} away instead.
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-wrap gap-2">
        <label htmlFor="watch-word" className="sr-only">Word or name to watch</label>
        <input id="watch-word" className="input min-w-0 flex-1" placeholder="For example: Orion, GPT, Llama 4" value={text}
          onChange={(e) => { setText(e.target.value); setProblem(null); }} maxLength={40} />
        <button type="submit" className="btn-mark">Watch</button>
        <button type="button" className="btn-secondary" onClick={() => add(-BOOST)}>Mute</button>
      </form>
      {problem && <p className="mt-2 text-sm text-rose-700">{problem}</p>}
      {words.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {words.map((w) => (
            <li key={w.word} className={`inline-flex items-center gap-1.5 rounded-md py-1 pl-2.5 pr-1 text-sm font-semibold ${w.points > 0 ? 'bg-mark' : 'border border-rule bg-white text-ink-mute'}`}>
              <span className={w.points > 0 ? '' : 'line-through'}>{w.word}</span>
              <span className="tabular text-xs">{fmt(w.points)}</span>
              <button type="button" className="grid h-6 w-6 place-items-center rounded hover:bg-ink/10" aria-label={`Remove ${w.word}`}
                onClick={() => onChange(words.filter((x) => x.word !== w.word))}>
                <svg viewBox="0 0 16 16" className="h-3 w-3" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m4 4 8 8M12 4l-8 8" /></svg>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The latest stories, re-scored with the priorities on screen (not yet saved). */
function Preview({ request, words }: { request: PrioritiesRequest; words: string[] }) {
  const [news, setNews] = useState<NewsView[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const ticket = ++latest.current;
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const result = await api.previewPriorities(request);
        if (ticket === latest.current) { setNews(result); setFailed(null); }
      } catch (e) {
        if (ticket === latest.current) setFailed(errorMessage(e));
      } finally {
        if (ticket === latest.current) setBusy(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [request]);

  const up = news?.filter((n) => (n.personalScore ?? 0) > (n.importanceScore ?? 0)).length ?? 0;
  const down = news?.filter((n) => (n.personalScore ?? 0) < (n.importanceScore ?? 0)).length ?? 0;
  const reaching = news?.filter((n) => n.notifies).length ?? 0;

  return (
    <section aria-labelledby="preview-title" className="lg:sticky lg:top-24">
      <div className="flex items-baseline justify-between border-b-2 border-ink pb-2">
        <h2 id="preview-title" className="font-bold">Your feed with these priorities</h2>
        {busy && <Spinner className="h-4 w-4 text-ink-mute" />}
      </div>
      {failed && <div className="mt-3"><Alert>{failed}</Alert></div>}
      {news && (
        <>
          <p className="tabular mt-3 text-sm text-ink-mute" aria-live="polite">
            {up} up, {down} down. <span className="font-semibold text-ink">{reaching} of {news.length} reach your line.</span>
          </p>
          <ul className="mt-2">
            {news.map((n) => {
              const moved = n.personalLevel && n.importanceLevel && n.personalLevel !== n.importanceLevel;
              return (
                <li key={n.itemId} className={`border-b border-rule py-3 ${n.notifies ? 'border-l-[3px] border-l-mark-deep pl-3' : 'pl-[calc(3px+0.75rem)]'}`}>
                  <p className="headline text-[0.98rem]"><Highlighted text={n.title} words={words} /></p>
                  {n.importanceScore != null && <ScoreBar className="mt-2" base={n.importanceScore} personal={n.personalScore} />}
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-mute">
                    {n.sourceName}
                    {moved && n.importanceLevel && n.personalLevel && (
                      <span className="inline-flex items-center gap-1.5">
                        <LevelBadge level={n.importanceLevel} />
                        <span aria-hidden>to</span>
                        <LevelBadge level={n.personalLevel} />
                        <span className="sr-only">for you</span>
                      </span>
                    )}
                    {!moved && n.personalLevel && <LevelBadge level={n.personalLevel} />}
                    {moved && n.importanceLevel && n.personalLevel && RANK[n.personalLevel] > RANK[n.importanceLevel] && <span className="font-semibold text-ink">moves up for you</span>}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function fmt(n: number) {
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;
}
