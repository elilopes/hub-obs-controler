# OAuth2 setup

The Hub uses a server-side Authorization Code flow with PKCE. Provider client secrets and access/refresh tokens remain on the Node server; they are never placed in browser localStorage or returned to React.

## Supported real OAuth providers

- Google: YouTube account identity and Google Meet/Workspace account identity.
- Twitch: Helix user identity.
- Discord: account identity (identify, email).

The other provider cards remain disconnected until their own provider-specific OAuth configuration and API validation are implemented. They must not be treated as authenticated.

## Required environment

Set these variables on the same server that hosts the Hub:

- PUBLIC_URL: public HTTPS origin, for example https://hub.example.com.
- GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.
- TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET.
- DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET.
- OAUTH_TOKEN_ENCRYPTION_KEY: 64 hexadecimal characters (32 random bytes) used for AES-256-GCM encryption.
- OAUTH_STORE_PATH: encrypted session file path. On Render with a persistent disk mounted at /var/data, use /var/data/oauth-sessions.enc.
- OAUTH_AUDIT_PATH: persistent JSONL security audit path. Keep it outside the public static directory and on protected persistent storage.
- OAUTH_AUDIT_ADMIN_EMAILS: comma-separated list of verified OAuth profile email addresses allowed to read the security audit API and panel.
- NODE_ENV=production.

Generate the encryption key with `openssl rand -hex 32` (Linux/macOS) or `[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))` (PowerShell). Keep it only in the server environment; losing this key makes saved OAuth sessions unreadable.

Register these exact redirect URIs in each provider developer console:

- https://hub.example.com/api/oauth/google/callback
- https://hub.example.com/api/oauth/twitch/callback
- https://hub.example.com/api/oauth/discord/callback

Replace hub.example.com with the value used in PUBLIC_URL. Use HTTPS in production.

## Run

```bash
npm install
npm run build
npm start
```

For local development, copy .env.example to .env, set PUBLIC_URL=http://localhost:3000 and configure the provider client IDs/secrets. Register the localhost callback URLs in each provider console. Then run npm run dev and npm run dev:oauth in separate terminals. Vite forwards /api requests to the OAuth server on port 3001.

The Node server serves dist/ and handles OAuth routes on the same origin in production. Do not deploy this as a static-only site; the OAuth callback requires the Node server.

## Security behavior

- Random OAuth state and PKCE S256 verifier/challenge.
- State is bound to the initiating server session and expires after 10 minutes.
- HttpOnly, SameSite=Lax session cookie; Secure in production. Server-side sessions have a fixed 30-day lifetime, expired sessions are pruned, and OAuth start requests reject cross-site Fetch Metadata.
- Authorization code exchange and client secret usage occur server-side.
- Provider identity is fetched before a login is marked connected.
- Access tokens are held only by the server and are not returned to the browser.
- Disconnect attempts provider token revocation and clears the server session token.
- Persistent audit events cover OAuth connection, denial, rejected callbacks, callback failures and disconnects. The audit reader requires an authenticated profile matching OAUTH_AUDIT_ADMIN_EMAILS; otherwise it returns HTTP 403.
- Audit entries use an allowlist and exclude credentials, authorization codes, state values and arbitrary provider error text. Protect and back up the audit file separately from application source.

OAuth sessions and refresh tokens are persisted in an AES-256-GCM encrypted file. Use a persistent disk for OAUTH_STORE_PATH; ephemeral containers will lose the file on redeploy/restart. The current store is designed for a single Node instance; multi-instance deployments should use a shared encrypted store such as Redis or a database. OAuth scopes may require provider app verification and user/admin consent.