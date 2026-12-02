-- Short share links: /r/<id> → a stored battle log.
-- payload is the same "v1.<base64url(deflate-raw(log))>" string the #log= links carry (~2.5 KB).
-- log_hash dedupes: sharing the same log twice returns the same id.
CREATE TABLE IF NOT EXISTS shares (
  id          text PRIMARY KEY,
  log_hash    text NOT NULL UNIQUE,
  payload     text NOT NULL,
  players     text[] NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
