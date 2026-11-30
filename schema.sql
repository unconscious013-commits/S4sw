CREATE TABLE IF NOT EXISTS participants(
  id SERIAL PRIMARY KEY,
  session TEXT UNIQUE NOT NULL,
  username TEXT NOT NULL,
  seated BOOLEAN NOT NULL DEFAULT true,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS messages(
  id SERIAL PRIMARY KEY,
  sender INT NOT NULL REFERENCES participants(id),
  content TEXT NOT NULL,
  reply_to INT REFERENCES messages(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS hidden(
  message_id INT NOT NULL REFERENCES messages(id),
  participant_id INT NOT NULL REFERENCES participants(id),
  hidden_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(message_id, participant_id)
);
CREATE INDEX IF NOT EXISTS messages_created ON messages(created_at);
