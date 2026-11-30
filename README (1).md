# CI0D (single room 079, phones only)

Setup: `npm install`, create a PostgreSQL DB, copy `.env.example` to `.env` and set `DATABASE_URL`,
then `export $(cat .env | xargs) && npm start`. Schema is applied automatically on start (see schema.sql).
Production: use HTTPS (NODE_ENV=production sets Secure cookie) and a host that supports WebSockets.

Rules: only PIN `079` works (anything else: "Invalid PIN"); max 2 participants, enforced in a DB transaction
with an advisory lock; history persists; "Delete for me" hides per participant; no editing.

Security note: a 3-digit PIN is NOT strong security. Anyone who knows it can join when a seat is free
and will see the saved history. "Phones only" is based on User-Agent and can be spoofed.
