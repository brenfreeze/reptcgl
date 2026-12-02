-- Feedback sent from the app's Feedback form. Also emailed (Resend) when RESEND_API_KEY and
-- FEEDBACK_TO are set; `emailed` records whether that worked, so nothing is lost if it didn't.
CREATE TABLE IF NOT EXISTS feedback (
  id          bigserial PRIMARY KEY,
  message     text NOT NULL,
  email       text,
  page        text,
  user_agent  text,
  emailed     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
