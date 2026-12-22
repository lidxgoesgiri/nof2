CREATE TABLE asks (
  id             uuid        PRIMARY KEY,
  world_id       uuid        NOT NULL REFERENCES worlds (id) ON DELETE CASCADE,
  sample_id      text        NOT NULL CHECK (sample_id ~ '^[a-z][0-9]$'),
  source         text        NOT NULL CHECK (source IN ('fictional', 'published')),
  signs          text[]      NOT NULL CHECK (array_position(signs, NULL) IS NULL
                             AND array_to_string(signs, ' ') ~ '^HP:[0-9]{7}( HP:[0-9]{7}){3,11}$'),
  body_hash      bytea       NOT NULL CHECK (octet_length(body_hash) = 32),
  created_at     timestamptz NOT NULL DEFAULT now(),
  taken_back_at  timestamptz
);
CREATE INDEX asks_world_id_idx ON asks (world_id);
CREATE UNIQUE INDEX asks_one_live_per_sample_idx ON asks (world_id, sample_id) WHERE taken_back_at IS NULL;

CREATE TABLE envelopes (
  question_id     uuid        PRIMARY KEY,
  ask_id          uuid        NOT NULL REFERENCES asks (id) ON DELETE CASCADE,
  registry_id     text        NOT NULL CHECK (registry_id ~ '^reg-[1-9]$'),
  policy_version  text        NOT NULL,
  state           text        NOT NULL DEFAULT 'waiting'
                              CHECK (state IN ('waiting', 'sealed', 'refused', 'taking_back', 'taken_back')),
  refusal         text        CHECK (refusal IN ('policy-changed', 'not-accepted')),
  attempts        integer     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  changed_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ask_id, registry_id),
  UNIQUE (question_id, registry_id),
  CHECK ((state = 'refused') = (refusal IS NOT NULL))
);
CREATE INDEX envelopes_unfinished_idx ON envelopes (changed_at) WHERE state IN ('waiting', 'taking_back');

CREATE TABLE contact_terms (
  world_id     uuid        NOT NULL REFERENCES worlds (id) ON DELETE CASCADE,
  sample_id    text        NOT NULL CHECK (sample_id ~ '^[a-z][0-9]$'),
  language     text[]      NOT NULL CHECK (cardinality(language) BETWEEN 1 AND 5 AND language <@ ARRAY['en', 'es', 'fr', 'id', 'interpreter']),
  channel      text[]      NOT NULL CHECK (cardinality(channel) BETWEEN 1 AND 3 AND channel <@ ARRAY['letters', 'voice', 'video']),
  companion    text[]      NOT NULL CHECK (cardinality(companion) BETWEEN 1 AND 3 AND companion <@ ARRAY['coordinator_present', 'coordinator_on_call', 'families_alone']),
  first_share  text[]      NOT NULL CHECK (cardinality(first_share) BETWEEN 1 AND 3 AND first_share <@ ARRAY['shared_signs', 'first_names', 'first_names_and_country']),
  photos       text[]      NOT NULL CHECK (cardinality(photos) BETWEEN 1 AND 3 AND photos <@ ARRAY['never', 'after_first_contact', 'from_the_start']),
  pace         text[]      NOT NULL CHECK (cardinality(pace) BETWEEN 1 AND 3 AND pace <@ ARRAY['no_deadline', 'within_a_month', 'within_a_week']),
  changed_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, sample_id)
);

CREATE TABLE doors (
  id           uuid        PRIMARY KEY,
  world_id     uuid        NOT NULL REFERENCES worlds (id) ON DELETE CASCADE,
  registry_id  text        NOT NULL CHECK (registry_id ~ '^reg-[1-9]$'),
  side         text        NOT NULL CHECK (side IN ('asker', 'listed')),
  sample_id    text        NOT NULL CHECK (sample_id ~ '^[a-z][0-9]$'),
  question_id  uuid,
  token_hash   bytea       NOT NULL CHECK (octet_length(token_hash) = 32),
  state        text        NOT NULL DEFAULT 'talking' CHECK (state IN ('talking', 'held', 'opened', 'closed')),
  changed_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (question_id, registry_id) REFERENCES envelopes (question_id, registry_id) ON DELETE CASCADE,
  CHECK ((side = 'asker') = (question_id IS NOT NULL))
);
CREATE INDEX doors_world_id_idx ON doors (world_id);
CREATE INDEX doors_question_id_idx ON doors (question_id, registry_id);

CREATE TABLE door_checks (
  door_id     uuid        NOT NULL REFERENCES doors (id) ON DELETE CASCADE,
  -- the six terms in this order, so one package has exactly one spelling
  proposal    text        NOT NULL CHECK (proposal ~ '^(en|es|fr|id|interpreter)[|](letters|voice|video)[|](coordinator_present|coordinator_on_call|families_alone)[|](shared_signs|first_names|first_names_and_country)[|](never|after_first_contact|from_the_start)[|](no_deadline|within_a_month|within_a_week)$'),
  checked_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (door_id, proposal)
);

CREATE TABLE letters (
  door_id       uuid        PRIMARY KEY REFERENCES doors (id) ON DELETE CASCADE,
  language      text        NOT NULL CHECK (language IN ('en', 'es', 'fr', 'id', 'interpreter')),
  channel       text        NOT NULL CHECK (channel IN ('letters', 'voice', 'video')),
  companion     text        NOT NULL CHECK (companion IN ('coordinator_present', 'coordinator_on_call', 'families_alone')),
  first_share   text        NOT NULL CHECK (first_share IN ('shared_signs', 'first_names', 'first_names_and_country')),
  photos        text        NOT NULL CHECK (photos IN ('never', 'after_first_contact', 'from_the_start')),
  pace          text        NOT NULL CHECK (pace IN ('no_deadline', 'within_a_month', 'within_a_week')),
  shared_signs  text[]      NOT NULL CHECK (array_position(shared_signs, NULL) IS NULL
                            AND array_to_string(shared_signs, ' ') ~ '^HP:[0-9]{7}( HP:[0-9]{7}){0,11}$'),
  other_first_name  text    CHECK (length(other_first_name) BETWEEN 1 AND 40),
  other_country     text    CHECK (length(other_country) BETWEEN 1 AND 60),
  held_at       timestamptz NOT NULL DEFAULT now(),
  opened_at     timestamptz,
  CHECK (first_share <> 'shared_signs' OR num_nonnulls(other_first_name, other_country) = 0),
  CHECK (first_share <> 'first_names' OR other_country IS NULL)
);
