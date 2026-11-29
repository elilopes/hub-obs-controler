# OAuth security audit log

The Hub writes a JSON Lines audit trail to `data/oauth-audit.jsonl` (override with `OAUTH_AUDIT_PATH`). Records cover OAuth callback success/denial/rejection/errors and disconnects. No tokens, secrets, authorization codes, or state values are logged.

`GET /api/oauth/audit?limit=100` returns recent records to a session with at least one OAuth connection. Limit is clamped to 1–500. This endpoint is not role-based administrator authentication; protect the host. Configure deployment-level log rotation and backups.
