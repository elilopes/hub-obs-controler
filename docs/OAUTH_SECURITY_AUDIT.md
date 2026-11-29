# OAuth security audit log

The Hub writes a persistent JSON Lines audit trail to `data/oauth-audit.jsonl` (override with `OAUTH_AUDIT_PATH`). Records cover successful OAuth connections, provider authorization denials, rejected callback state/session checks, callback failures, and disconnects. The logger allowlists event/provider/purpose/reason fields and never records tokens, secrets, authorization codes, raw OAuth state, provider error descriptions, or arbitrary exception messages. Writes are serialized in-process to avoid interleaved records.

## Administrator access

`GET /api/oauth/audit?limit=100` requires an authenticated OAuth session whose verified profile email exactly matches an address in `OAUTH_AUDIT_ADMIN_EMAILS` (comma-separated, case-insensitive). Without an allowlist or matching identity, the endpoint returns HTTP 403. Configure this variable as a protected deployment secret/configuration value. The panel displays audit data only to an authorized administrator.

This is application-level authorization, not a replacement for host access controls. Protect the deployment with HTTPS, restrict access to the server and its persistent disk, and keep audit backups protected. The audit file is append-only from the application perspective; configure external rotation/retention and backup procedures. Do not place it in a public static directory.

The endpoint accepts integer limits from 1 to 500 (default 100). Malformed JSONL records are skipped when reading so one damaged line does not hide subsequent events.
