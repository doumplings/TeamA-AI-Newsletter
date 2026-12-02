// written by: Kim Seng Srun, Derek Oum
// tested by: Paulen Chhun
// debugged by: Derek Oum
// Data shapes shared with the Web API.
// These mirror Table 8-3 (enumerations) and Table 8-4 (request and view types)
// in Report 2 Part 2, so the client and the FastAPI server speak the same JSON.

export type Role = 'subscriber' | 'admin';
export type ImportanceLevel = 'low' | 'medium' | 'high';
export type ChannelType = 'telegram' | 'email' | 'discord';
export type DeliveryStatus = 'queued' | 'sent' | 'failed' | 'permanent_failure';
export type SourceType = 'rss' | 'html' | 'api';

export interface AccountView {
  userId: number;
  email: string;
  role: Role;
}

export interface ChannelView {
  channelId: number;
  channelType: ChannelType;
  maskedContact: string;
  isEnabled: boolean;
  isVerified: boolean;
  /** null means "use the default threshold from the profile". */
  minImportance: ImportanceLevel | null;
}

export interface ChannelChanges {
  isEnabled: boolean;
  minImportance: ImportanceLevel | null;
}

export interface ProfileView {
  defaultThreshold: ImportanceLevel;
  followedSourceIds: number[];
}

export interface SourceView {
  sourceId: number;
  name: string;
  sourceType: SourceType;
  url: string;
  baseWeight: number;
  isActive: boolean;
}

/** One personal adjustment (Equation 6.4): a topic you weighted, or a word you watch. */
export interface ReasonView {
  kind: 'topic' | 'word';
  label: string;
  points: number;
}

export interface DeliveryView {
  deliveryId: number;
  title: string;
  link: string;
  sourceName: string;
  importanceLevel: ImportanceLevel;
  channelType: ChannelType;
  status: DeliveryStatus;
  sentAt: string | null;
  /** The story's score for everyone (0-100). */
  importanceScore?: number | null;
  /** Your score when it was sent, after your priorities. */
  personalScore?: number | null;
  personalLevel?: ImportanceLevel | null;
  reasons?: ReasonView[];
  /** The subscriber it went to; only sent to administrators, who see everyone's deliveries. */
  recipient?: string | null;
}

/** An item the collector stored; importanceLevel stays null until it is scored. */
export interface NewsView {
  itemId: number;
  title: string;
  link: string;
  sourceName: string;
  summary: string | null;
  importanceLevel: ImportanceLevel | null;
  publishedAt: string;
  importanceScore?: number | null;
  personalScore?: number | null;
  personalLevel?: ImportanceLevel | null;
  reasons?: ReasonView[];
  /** True when your level for this story reaches your default level. */
  notifies?: boolean;
}

/** A scoring topic (a rule of Table 6-6b) and your own adjustment to it. */
export interface TopicView {
  ruleId: number;
  code: string;
  name: string;
  /** Points the topic adds for everyone. */
  weight: number;
  /** Your change, from -40 to +40; 0 = as for everyone. */
  adjustment: number;
}

export interface WatchWord {
  word: string;
  /** Positive raises a story that mentions it, negative lowers it. */
  points: number;
}

export interface PrioritiesView {
  topics: TopicView[];
  watchWords: WatchWord[];
}

export interface PrioritiesRequest {
  topics: { ruleId: number; adjustment: number }[];
  watchWords: WatchWord[];
}

export interface HistoryPageView {
  items: DeliveryView[];
  page: number;
  totalPages: number;
}

/** Result of POST /channels/{id}/verify. */
export interface VerifyResult {
  ok: boolean;
  attemptsLeft: number;
  channel?: ChannelView;
}

/** Result of POST /channels/telegram/link (Section 10.2, Change 1). */
export interface TelegramLinkView {
  url: string;
  expiresInSeconds: number;
}

/** Result of POST /channels/{id}/test. In mock mode the code is returned so you can demo it. */
export interface SendTestResult {
  sent: boolean;
  demoCode?: string;
}

export const LEVEL_LABEL: Record<ImportanceLevel, string> = {
  high: 'High only',
  medium: 'Medium and up',
  low: 'Everything',
};

export const CHANNEL_LABEL: Record<ChannelType, string> = {
  telegram: 'Telegram',
  email: 'Email',
  discord: 'Discord',
};

// ---- Admin: source management (UC-9) and pipeline status ----

export type CycleType = 'scrape' | 'classify' | 'dispatch';

export interface AdminSourceView {
  sourceId: number;
  name: string;
  sourceType: SourceType;
  url: string;
  baseWeight: number; // 0-30: source points (30 official, 20 news site, 10 community)
  isActive: boolean;
  termsUrl: string | null; // reviewed terms-of-use page; the collector refuses sources without it
  config: Record<string, unknown>;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  consecutiveFailures: number;
  lastError: string | null;
  itemCount: number; // news items collected from this source
}

/** POST body (all required except config). PATCH sends a Partial of this. */
export interface AdminSourceRequest {
  name: string;
  sourceType: SourceType;
  url: string;
  baseWeight: number;
  isActive: boolean;
  termsUrl: string;
  config?: Record<string, unknown>;
}

export interface CycleRunView {
  runId: number;
  cycleType: CycleType;
  startedAt: string;
  finishedAt: string | null; // null = still running or did not finish
  itemsProcessed: number;
  failures: number;
  notes: string | null; // usually a small JSON string; show it compactly
}

export interface PipelineStatusView {
  counts: {
    sources: number; activeSources: number;
    newsItems: number; unclassified: number; undispatched: number; duplicates: number;
    high: number; medium: number; low: number;
    deliveriesQueued: number; deliveriesSent: number; deliveriesFailed: number; deliveriesPermanentFailure: number;
    subscribers: number; verifiedChannels: number;
  };
  runs: CycleRunView[]; // newest first, up to 30
}
