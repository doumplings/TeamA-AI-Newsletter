// written by: Kim Seng Srun, Derek Oum
// tested by: Paulen Chhun
// debugged by: Derek Oum
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { Alert, ChannelIcon, LevelBadge, PageHeader, PageSpinner, Reasons, ScoreBar, StatusBadge } from '../components/ui';
import { useLoad } from '../lib/useLoad';
import type { DeliveryView } from '../types';
import { CHANNEL_LABEL } from '../types';

/** Notification history, newest first, with why each story reached you (UC-8, HistoryPage in Section 8).
 *  An administrator has no channels of their own, so they see every subscriber's deliveries. */
export default function HistoryPage() {
  const isAdmin = useAuth().account?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const { data, error, loading } = useLoad(() => api.getHistory(page), [page]);

  const goTo = (p: number) => setParams(p === 1 ? {} : { page: String(p) });

  return (
    <div className="space-y-8">
      <PageHeader title="History">
        {isAdmin
          ? 'Every story sent to every subscriber, newest first, with who it went to and the score it had for them.'
          : 'Every story sent to you, newest first, with the score it had for you and why.'}
      </PageHeader>

      {loading ? (
        <PageSpinner />
      ) : error || !data ? (
        <Alert>{error ?? 'Your history could not be loaded.'}</Alert>
      ) : data.items.length === 0 ? (
        <div className="border-t-2 border-ink py-14">
          <p className="font-bold">Nothing sent yet</p>
          <p className="mt-1 text-sm text-ink-mute">
            {isAdmin
              ? 'When a story reaches a subscriber’s line, it is sent to their channels and listed here.'
              : 'When a story reaches your line, it is sent to your channels and listed here.'}
          </p>
        </div>
      ) : (
        <>
          <div className="border-t-2 border-ink">
            <div className="hidden grid-cols-[minmax(0,1fr)_11rem_8rem_6.5rem_7rem] gap-5 border-b border-rule py-2 text-sm font-semibold text-ink-mute md:grid">
              <span>Story</span><span>{isAdmin ? 'Score for them' : 'Score for you'}</span><span>Channel</span><span>Status</span><span className="text-right">Sent</span>
            </div>
            <ul>{data.items.map((d) => <Row key={d.deliveryId} d={d} />)}</ul>
          </div>

          <nav className="flex items-center justify-between" aria-label="Pages">
            <button className="btn-secondary" onClick={() => goTo(data.page - 1)} disabled={data.page <= 1}>Newer</button>
            <span className="tabular text-sm text-ink-mute">Page {data.page} of {data.totalPages}</span>
            <button className="btn-secondary" onClick={() => goTo(data.page + 1)} disabled={data.page >= data.totalPages}>Older</button>
          </nav>
        </>
      )}
    </div>
  );
}

function Row({ d }: { d: DeliveryView }) {
  const level = d.personalLevel ?? d.importanceLevel;
  return (
    <li className="grid gap-x-5 gap-y-2 border-b border-rule py-4 md:grid-cols-[minmax(0,1fr)_11rem_8rem_6.5rem_7rem] md:items-start">
      <div className="min-w-0">
        <a href={d.link} target="_blank" rel="noreferrer" className="headline hover:underline">{d.title}</a>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-mute">
          {d.sourceName}
          {d.recipient && <span>· to <span className="font-semibold text-ink">{d.recipient}</span></span>}
          <LevelBadge level={level} prefix={d.reasons?.length ? (d.recipient ? 'For them: ' : 'For you: ') : ''} />
        </p>
        {d.reasons && d.reasons.length > 0 && <div className="mt-1.5"><Reasons reasons={d.reasons} /></div>}
      </div>
      <div className="pt-1">
        {d.importanceScore != null ? <ScoreBar base={d.importanceScore} personal={d.personalScore} /> : <span className="text-xs text-ink-mute">No score recorded</span>}
      </div>
      <span className="inline-flex items-center gap-2 text-sm"><ChannelIcon type={d.channelType} className="h-7 w-7" />{CHANNEL_LABEL[d.channelType]}</span>
      <span className="pt-1"><StatusBadge status={d.status} /></span>
      <span className="tabular whitespace-nowrap pt-0.5 text-sm text-ink-mute md:text-right">{formatDate(d.sentAt)}</span>
    </li>
  );
}

function formatDate(iso: string | null) {
  if (!iso) return 'Waiting';
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
