CREATE TABLE children (
  id                   text             PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{3,40}$'),
  source               text             NOT NULL CHECK (source IN ('published', 'fictional')),
  label                text             NOT NULL CHECK (length(label) BETWEEN 1 AND 200),
  signs                text[]           NOT NULL CHECK (array_position(signs, NULL) IS NULL
                                        AND array_to_string(signs, ' ') ~ '^HP:[0-9]{7}( HP:[0-9]{7}){2,199}$'),
  pmid                 text             CHECK (pmid ~ '^[0-9]{1,8}$'),
  paper_title          text,
  published_diagnosis  text,
  home_id              text             CHECK (home_id ~ '^home-[a-z]$'),
  home_sample_id       text             CHECK (home_sample_id ~ '^[a-z][0-9]$'),
  arrives_later        boolean          NOT NULL DEFAULT false,
  reference_bar        double precision NOT NULL CHECK (reference_bar >= 0),
  reference_version    text             NOT NULL,
  UNIQUE (id, source),
  CHECK (num_nonnulls(pmid, paper_title, published_diagnosis) = CASE source WHEN 'published' THEN 3 ELSE 0 END),
  CHECK (num_nonnulls(home_id, home_sample_id) = CASE source WHEN 'fictional' THEN 2 ELSE 0 END)
);

CREATE TABLE arrivals (
  world_id    uuid        NOT NULL REFERENCES worlds (id) ON DELETE CASCADE,
  child_id    text        NOT NULL REFERENCES children (id) ON DELETE RESTRICT,
  arrived_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, child_id)
);
CREATE INDEX arrivals_child_id_idx ON arrivals (child_id);

CREATE TABLE questions (
  id              uuid        PRIMARY KEY,
  world_id        uuid        NOT NULL REFERENCES worlds (id) ON DELETE CASCADE,
  home_id         text        NOT NULL CHECK (home_id ~ '^home-[a-z]$'),
  source          text        NOT NULL CHECK (source IN ('fictional', 'published')),
  pmid            text        CHECK (pmid ~ '^[0-9]{1,8}$'),
  signs           text[]      NOT NULL CHECK (array_position(signs, NULL) IS NULL
                              AND array_to_string(signs, ' ') ~ '^HP:[0-9]{7}( HP:[0-9]{7}){3,11}$'),
  policy_version  text        NOT NULL,
  body_hash       bytea       NOT NULL CHECK (octet_length(body_hash) = 32),
  received_at     timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  UNIQUE (id, source),
  CHECK (expires_at > received_at),
  CHECK ((source = 'published') = (pmid IS NOT NULL))
);
CREATE INDEX questions_world_id_idx ON questions (world_id, received_at);
CREATE INDEX questions_expires_at_idx ON questions (expires_at);

CREATE TABLE taken_back_questions (
  question_id  uuid        PRIMARY KEY,
  expires_at   timestamptz NOT NULL
);

CREATE TABLE verdicts (
  question_id  uuid        NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  child_id     text        NOT NULL REFERENCES children (id) ON DELETE RESTRICT,
  verdict      text        NOT NULL CHECK (verdict IN ('look_closer', 'not_related', 'cannot_tell')),
  comment      text        CHECK (length(comment) BETWEEN 1 AND 500),
  decided_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (question_id, child_id),
  UNIQUE (question_id, child_id, verdict)
);
CREATE INDEX verdicts_child_id_idx ON verdicts (child_id);

CREATE TABLE contacts (
  id               uuid        PRIMARY KEY,
  question_id      uuid        NOT NULL,
  question_source  text        NOT NULL DEFAULT 'fictional' CHECK (question_source = 'fictional'),
  child_id         text        NOT NULL,
  child_source     text        NOT NULL DEFAULT 'fictional' CHECK (child_source = 'fictional'),
  verdict          text        NOT NULL DEFAULT 'look_closer' CHECK (verdict = 'look_closer'),
  asker_door_id    uuid        NOT NULL UNIQUE,
  listed_door_id   uuid        NOT NULL UNIQUE,
  state            text        NOT NULL DEFAULT 'opening' CHECK (state IN ('opening', 'talking', 'sending', 'sent', 'closed')),
  close_reason     text        CHECK (close_reason IN ('no_common_terms', 'taken_back', 'coordinator')),
  language         text        CHECK (language IN ('en', 'es', 'fr', 'id', 'interpreter')),
  channel          text        CHECK (channel IN ('letters', 'voice', 'video')),
  companion        text        CHECK (companion IN ('coordinator_present', 'coordinator_on_call', 'families_alone')),
  first_share      text        CHECK (first_share IN ('shared_signs', 'first_names', 'first_names_and_country')),
  photos           text        CHECK (photos IN ('never', 'after_first_contact', 'from_the_start')),
  pace             text        CHECK (pace IN ('no_deadline', 'within_a_month', 'within_a_week')),
  busy_until       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  changed_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (question_id, child_id),
  FOREIGN KEY (question_id, question_source) REFERENCES questions (id, source) ON DELETE CASCADE,
  FOREIGN KEY (child_id, child_source) REFERENCES children (id, source) ON DELETE RESTRICT,
  FOREIGN KEY (question_id, child_id, verdict) REFERENCES verdicts (question_id, child_id, verdict) ON DELETE CASCADE,
  CHECK (asker_door_id <> listed_door_id),
  CHECK ((state = 'closed') = (close_reason IS NOT NULL)),
  CHECK (num_nonnulls(language, channel, companion, first_share, photos, pace) IN (0, 6)),
  CHECK (state NOT IN ('sending', 'sent') OR language IS NOT NULL)
);
CREATE INDEX contacts_child_id_idx ON contacts (child_id, child_source);
CREATE INDEX contacts_unfinished_idx ON contacts (changed_at) WHERE state IN ('opening', 'sending');

CREATE TABLE door_closings (
  door_id     uuid        PRIMARY KEY,
  home_id     text        NOT NULL CHECK (home_id ~ '^home-[a-z]$'),
  attempts    integer     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX door_closings_created_at_idx ON door_closings (created_at);
