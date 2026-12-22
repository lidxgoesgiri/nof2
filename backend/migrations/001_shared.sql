CREATE TABLE worlds (
  id          uuid        PRIMARY KEY,
  kind        text        NOT NULL CHECK (kind IN ('visitor', 'review')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  CHECK (expires_at > created_at)
);
CREATE INDEX worlds_expires_at_idx ON worlds (expires_at);

CREATE TABLE seats (
  token_hash  bytea       PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  world_id    uuid        NOT NULL REFERENCES worlds (id) ON DELETE CASCADE,
  role        text        NOT NULL CHECK (role IN ('family', 'coordinator', 'reviewer')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX seats_world_id_idx ON seats (world_id);

CREATE TABLE used_passes (
  pass_id     uuid        PRIMARY KEY,
  expires_at  timestamptz NOT NULL
);

CREATE TABLE rate_counters (
  bucket        text        NOT NULL CHECK (length(bucket) BETWEEN 1 AND 120),
  window_start  timestamptz NOT NULL,
  hits          integer     NOT NULL DEFAULT 1 CHECK (hits > 0),
  PRIMARY KEY (bucket, window_start)
);
