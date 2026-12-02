// written by: Kim Seng Srun, Derek Oum
// tested by: Likheng Yeo
// debugged by: Derek Oum
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api';
import { LevelPicker } from '../components/LevelPicker';
import { Alert, ChannelIcon, Highlighted, LevelBadge, PageHeader, PageSpinner, Reasons, ScoreBar, Spinner, StatusBadge } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { errorMessage } from '../lib/errors';
import { timeAgo, useLoad } from '../lib/useLoad';
import type { ChannelType, ImportanceLevel, NewsView, ProfileView, SourceView } from '../types';
import { CHANNEL_LABEL, LEVEL_LABEL } from '../types';

/**
 * Your feed (UC-6, UC-7, UC-23; DashboardPage in Section 8): the newest stories scored
 * for this subscriber, with their line, channels, priorities and sources alongside.
 */
export default function DashboardPage() {
  const toast = useToast();
  const location = useLocation();
  const justConnected = (location.state as { justConnected?: ChannelType } | null)?.justConnected;
  const { data, error, loading, setData } = useLoad(async () => {
    const [channels, profile, sources, history, news, priorities] = await Promise.all([
      api.getChannels(),
      api.getProfile(),
      api.getSources(),
      api.getHistory(1),
      api.getNews(12),
      // An API older than migration 0002 has no priorities; the feed still works without them.
      api.getPriorities().catch(() => ({ topics: [], watchWords: [] })),
    ]);
    return { channels, profile, sources, history, news, priorities };
  });
  const [sending, setSending] = useState(false);

  async function refreshNews() {
    const news = await api.getNews(12).catch(() => null);
    if (news) setData((d) => (d ? { ...d, news } : d));
  }

  async function sendSample() {
    setSending(true);
    try {
      const res = await api.sendSampleNews();
      if (res.delivered === 0 && res.failed === 0) toast('Connect a channel first.', 'error');
      else toast(`Test notification sent to ${res.delivered} channel${res.delivered === 1 ? '' : 's'}${res.failed ? `; ${res.failed} failed` : ''}.`, res.failed ? 'error' : 'success');
      const history = await api.getHistory(1);
      setData((d) => (d ? { ...d, history } : d));
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSending(false);
    }
  }

  if (loading) return <PageSpinner />;
  if (error || !data) return <Alert>{error ?? 'Your feed could not be loaded. Check that the server is running, then reload.'}</Alert>;

  const connected = data.channels.filter((c) => c.isVerified);
  const words = data.priorities.watchWords.filter((w) => w.points > 0).map((w) => w.word);
  const reaching = data.news.filter((n) => n.notifies).length;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Your feed"
        actions={
          <button className="btn-secondary" onClick={sendSample} disabled={sending || connected.length === 0} title={connected.length === 0 ? 'Connect a channel first' : undefined}>
            {sending && <Spinner />} Send a test notification
          </button>
        }
      >
        The newest stories from the sources you follow, scored for you. Highlighted stories reach your line, so they are sent to your channels.
      </PageHeader>

      {justConnected && (
        <Alert tone="success">
          {CHANNEL_LABEL[justConnected]} is connected. Stories that reach your line will arrive there.{' '}
          <Link to="/dashboard/notifications" className="font-semibold underline">Add another channel</Link>
        </Alert>
      )}
      {connected.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border-2 border-ink bg-white p-5">
          <div>
            <p className="font-bold">No channel connected yet</p>
            <p className="text-sm text-ink-mute">Connect Telegram, Discord or email so stories that reach your line can be sent to you.</p>
          </div>
          <Link to="/dashboard/notifications" className="btn-primary">Connect a channel</Link>
        </div>
      )}

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="feed-title">
          <div className="flex items-baseline justify-between border-b-2 border-ink pb-2">
            <h2 id="feed-title" className="font-bold">Latest stories</h2>
            <p className="tabular text-sm text-ink-mute">{reaching} of {data.news.length} reach your line</p>
          </div>
          {data.news.length === 0 ? (
            <p className="py-12 text-ink-mute">No stories yet. They appear here a few minutes after the collector checks your sources.</p>
          ) : (
            <ul>{data.news.map((n) => <FeedRow key={n.itemId} news={n} words={words} />)}</ul>
          )}
        </section>

        <aside className="space-y-9">
          <YourLine profile={data.profile} onSaved={async (profile) => { setData((d) => (d ? { ...d, profile } : d)); await refreshNews(); }} />

          <section>
            <SideTitle title="Priorities" link={{ to: '/dashboard/priorities', label: 'Edit' }} />
            {data.priorities.watchWords.length === 0 && !data.priorities.topics.some((t) => t.adjustment) ? (
              <p className="text-sm text-ink-mute">Everyone sees the same scores until you set your own. Add the products and topics you care about.</p>
            ) : (
              <div className="space-y-2 text-sm">
                {data.priorities.watchWords.length > 0 && (
                  <p className="flex flex-wrap gap-1.5">
                    {data.priorities.watchWords.map((w) => (
                      <span key={w.word} className={`rounded px-1.5 py-0.5 font-semibold ${w.points > 0 ? 'bg-mark' : 'bg-ink/5 text-ink-mute line-through'}`}>{w.word}</span>
                    ))}
                  </p>
                )}
                {data.priorities.topics.filter((t) => t.adjustment).map((t) => (
                  <p key={t.ruleId} className="tabular text-ink-mute">{t.name} <span className="font-bold text-ink">{t.adjustment > 0 ? '+' : '−'}{Math.abs(t.adjustment)}</span></p>
                ))}
              </div>
            )}
          </section>

          <section>
            <SideTitle title="Channels" link={{ to: '/dashboard/notifications', label: 'Manage' }} />
            {connected.length === 0 ? (
              <p className="text-sm text-ink-mute">None connected.</p>
            ) : (
              <ul className="space-y-2">
                {connected.map((c) => (
                  <li key={c.channelId} className="flex items-center gap-2.5 text-sm">
                    <ChannelIcon type={c.channelType} className="h-8 w-8" />
                    <span className="min-w-0 flex-1 truncate">{CHANNEL_LABEL[c.channelType]}{!c.isEnabled && <span className="text-ink-mute"> (paused)</span>}</span>
                    <span className="text-xs text-ink-mute">{LEVEL_LABEL[c.minImportance ?? data.profile.defaultThreshold]}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <SideTitle title="Recently sent" link={{ to: '/dashboard/history', label: 'History' }} />
            {data.history.items.length === 0 ? (
              <p className="text-sm text-ink-mute">Nothing sent yet.</p>
            ) : (
              <ul className="space-y-3">
                {data.history.items.slice(0, 4).map((d) => (
                  <li key={d.deliveryId} className="text-sm">
                    <a href={d.link} target="_blank" rel="noreferrer" className="line-clamp-2 font-serif font-medium leading-snug hover:underline">{d.title}</a>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-ink-mute">{CHANNEL_LABEL[d.channelType]}, {timeAgo(d.sentAt)} <StatusBadge status={d.status} /></p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <SourcesPanel profile={data.profile} sources={data.sources} onSaved={async (profile) => { setData((d) => (d ? { ...d, profile } : d)); await refreshNews(); }} />
        </aside>
      </div>
    </div>
  );
}

function SideTitle({ title, link }: { title: string; link?: { to: string; label: string } }) {
  return (
    <div className="mb-3 flex items-baseline justify-between border-b-2 border-ink pb-2">
      <h2 className="font-bold">{title}</h2>
      {link && <Link to={link.to} className="text-sm font-semibold text-ink-mute underline decoration-rule underline-offset-4 hover:text-ink hover:decoration-ink">{link.label}</Link>}
    </div>
  );
}

function FeedRow({ news: n, words }: { news: NewsView; words: string[] }) {
  const scored = n.importanceScore != null && n.importanceLevel;
  const level = n.personalLevel ?? n.importanceLevel;
  return (
    <li className={`grid gap-x-5 gap-y-2 border-b border-rule py-4 sm:grid-cols-[11rem_minmax(0,1fr)] ${n.notifies ? 'border-l-[3px] border-l-mark-deep pl-3 sm:pl-4' : 'pl-[calc(3px+0.75rem)] sm:pl-[calc(3px+1rem)]'}`}>
      <div className="pt-1">
        {scored ? <ScoreBar base={n.importanceScore!} personal={n.personalScore} /> : <p className="text-xs text-ink-mute">Not scored yet</p>}
      </div>
      <div className="min-w-0">
        <a href={n.link} target="_blank" rel="noreferrer" className="headline hover:underline">
          <Highlighted text={n.title} words={words} />
        </a>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-mute">
          <span>{n.sourceName}, {timeAgo(n.publishedAt)}</span>
          {level && <LevelBadge level={level} prefix={n.reasons?.length ? 'For you: ' : ''} />}
          {n.notifies && <span className="font-semibold text-ink">Reaches your line</span>}
        </p>
        {n.reasons && n.reasons.length > 0 && <div className="mt-1.5"><Reasons reasons={n.reasons} /></div>}
      </div>
    </li>
  );
}

function YourLine({ profile, onSaved }: { profile: ProfileView; onSaved: (p: ProfileView) => void }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  async function change(level: ImportanceLevel | null) {
    if (!level || level === profile.defaultThreshold) return;
    setSaving(true);
    try {
      onSaved(await api.setThreshold(level));
      toast(`Your line is now "${LEVEL_LABEL[level]}".`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <SideTitle title="Your line" />
      <p className="mb-3 text-sm text-ink-mute">Stories at or above this level are sent to every channel that doesn't set its own.</p>
      <div className="flex items-center gap-3">
        <LevelPicker name="Your line" value={profile.defaultThreshold} onChange={change} disabled={saving} />
        {saving && <Spinner className="h-4 w-4 text-ink-mute" />}
      </div>
    </section>
  );
}

function SourcesPanel({ profile, sources, onSaved }: { profile: ProfileView; sources: SourceView[]; onSaved: (p: ProfileView) => void }) {
  const toast = useToast();
  const [picked, setPicked] = useState<Set<number>>(new Set(profile.followedSourceIds));
  const [saving, setSaving] = useState(false);

  useEffect(() => setPicked(new Set(profile.followedSourceIds)), [profile.followedSourceIds]);

  const dirty = useMemo(() => {
    const a = [...picked].sort().join(',');
    const b = [...profile.followedSourceIds].sort().join(',');
    return a !== b;
  }, [picked, profile.followedSourceIds]);

  function toggle(id: number) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    try {
      onSaved(await api.setFollowedSources([...picked]));
      toast('Sources saved.', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between border-b-2 border-ink pb-2">
        <h2 className="font-bold">Sources you follow</h2>
        <span className="tabular text-sm text-ink-mute">{picked.size} of {sources.length}</span>
      </div>
      <ul className="space-y-0.5">
        {sources.map((s) => (
          <li key={s.sourceId}>
            <label className="flex cursor-pointer items-center gap-2.5 rounded px-1 py-1.5 text-sm hover:bg-ink/5">
              <input type="checkbox" className="h-4 w-4 rounded border-ink-mute text-ink focus:ring-ink" checked={picked.has(s.sourceId)} onChange={() => toggle(s.sourceId)} />
              <span className="truncate">{s.name}</span>
            </label>
          </li>
        ))}
      </ul>
      {dirty && (
        <div className="mt-3 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => setPicked(new Set(profile.followedSourceIds))}>Undo</button>
          <button className="btn-primary" onClick={save} disabled={saving || picked.size === 0}>{saving && <Spinner />} Save sources</button>
        </div>
      )}
    </section>
  );
}
