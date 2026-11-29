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
- NODE_ENV=production.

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
- HttpOnly, SameSite=Lax session cookie; Secure in production.
- Authorization code exchange and client secret usage occur server-side.
- Provider identity is fetched before a login is marked connected.
- Access tokens are held only by the server and are not returned to the browser.
- Disconnect attempts provider token revocation and clears the server session token.

The current session/token store is in-memory and intended for a single Node instance. A multi-instance or restart-resilient production deployment should replace it with a shared encrypted session store (for example Redis) and add refresh-token rotation persistence. OAuth scopes may require provider app verification and user/admin consent.