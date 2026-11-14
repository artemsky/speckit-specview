# Research: Team Invites

## Invite token

- **Decision**: 32 random bytes in the link, stored as a SHA-256 hash (D-02).
- **Rationale**: Revoking is a single row update, and a leaked database does not contain usable links.
- **Alternatives considered**: A signed, stateless token (JWT). Rejected: it cannot be revoked without a
  deny-list, which brings the lookup back.

## Expiry

- **Decision**: Compute expiry from `last_sent_at` at read time (D-01).
- **Rationale**: No scheduled job to run, monitor and keep in sync with the clock.
- **Alternatives considered**: A nightly job that flips a status column. Rejected: invites would stay "pending"
  for up to a day after they expire.

## Rate limiting

- **Decision**: A sliding one-hour window per workspace in the existing Redis (D-03).
- **Rationale**: Already operated, already monitored, and precise enough for 50 events per hour.
- **Alternatives considered**: Counting rows in the invites table. Rejected: resends do not create rows.

| Option | Revocable | Extra infrastructure | Verdict |
|---|---|---|---|
| Hashed random token | ✅ | none | chosen |
| Stateless signed token | ❌ | deny-list | rejected |
| Short numeric code | ✅ | none | rejected: guessable without extra throttling |
