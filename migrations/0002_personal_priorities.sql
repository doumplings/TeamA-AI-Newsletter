-- written by: Derek Oum, Paulen Chhun
-- tested by: Kim Seng Srun
-- debugged by: Sokhom Sidhisakdeh Chhin
-- AI Newsletter — migration 0002: personal priorities (PostgreSQL 16+)
--
-- What is important to one subscriber is not always important to another. The global
-- importance score (Equation 6.1) stays the same for everyone; each subscriber can add
-- their own weight to a topic (a scoring rule) and watch words of their own, and the
-- dispatcher works out a personal score per subscriber (Equation 6.4).
--
-- Safe to run more than once: init_db.py applies every file in migrations/ in order.

BEGIN;

-- A subscriber's own weight for one scoring rule's topic ("pricing matters more to me").
CREATE TABLE IF NOT EXISTS topic_preferences (
    user_id     bigint    NOT NULL,
    rule_id     smallint  NOT NULL,
    adjustment  smallint  NOT NULL,  -- points added to (or taken from) the rule's weight
    CONSTRAINT pk_topic_preferences PRIMARY KEY (user_id, rule_id),
    CONSTRAINT fk_topic_preferences_user_id FOREIGN KEY (user_id)
        REFERENCES subscriber_profiles (user_id) ON DELETE CASCADE,
    CONSTRAINT fk_topic_preferences_rule_id FOREIGN KEY (rule_id)
        REFERENCES scoring_rules (rule_id) ON DELETE CASCADE,
    -- A zero adjustment is stored as no row.
    CONSTRAINT ck_topic_preferences_adjustment CHECK (adjustment BETWEEN -40 AND 40 AND adjustment <> 0)
);

-- A word or name a subscriber watches: a model, company or product they depend on.
CREATE TABLE IF NOT EXISTS watch_words (
    watch_id    bigserial    NOT NULL,
    user_id     bigint       NOT NULL,
    word        varchar(40)  NOT NULL,
    points      smallint     NOT NULL,  -- positive raises a story, negative lowers it
    created_at  timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT pk_watch_words PRIMARY KEY (watch_id),
    CONSTRAINT fk_watch_words_user_id FOREIGN KEY (user_id)
        REFERENCES subscriber_profiles (user_id) ON DELETE CASCADE,
    CONSTRAINT ck_watch_words_points CHECK (points BETWEEN -50 AND 50 AND points <> 0),
    CONSTRAINT ck_watch_words_word CHECK (length(btrim(word)) >= 2)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_watch_words_user_word ON watch_words (user_id, lower(word));

-- Each delivery keeps the score it was sent at, and why, so History can explain it.
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS personal_score numeric(5,2) NULL
    CONSTRAINT ck_deliveries_personal_score CHECK (personal_score BETWEEN 0 AND 100);
-- [{"label": "...", "points": n}, ...]: the personal adjustments that applied.
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS personal_notes jsonb NULL;

-- Keep the new tables out of a hosted provider's public REST API, like the others
-- (the app connects as the table owner, which row-level security does not restrict).
ALTER TABLE topic_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE watch_words ENABLE ROW LEVEL SECURITY;

COMMIT;
