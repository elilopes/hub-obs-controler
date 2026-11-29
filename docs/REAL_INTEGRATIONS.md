# Real Desktop Integrations

The Multi-Software panel no longer has a simulation mode. A connection is marked online only after the selected adapter completes its protocol-specific check. Command buttons update their local state only after the target returns a response.

## Supported adapters

| Software | Protocol | Default endpoint | Setup |
|---|---|---:|---|
| vMix | HTTP Web API + XML state | `http://127.0.0.1:8088/api/` | Enable the Web Controller/API in vMix. The browser origin must be allowed by CORS. |
| Streamlabs Desktop | SockJS WebSocket + JSON-RPC | `ws://127.0.0.1:59650/api/websocket` | Enable Settings → Remote Control, open token details, and paste the token in the Hub. |
| PRISM Live Studio | OBS WebSocket v5 compatibility | `ws://127.0.0.1:4455` | This adapter only connects if the configured PRISM endpoint actually implements obs-websocket v5. A successful GetVersion handshake is required. |
| Meld Studio | Qt QWebChannel WebSocket API | `ws://127.0.0.1:13376` | Enable Settings → Advanced → Allow remote connections. The Hub loads Meld's documented QWebChannel client and requires the published `meld` object. |
| Streamer.bot | WebSocket request/response API | `ws://127.0.0.1:8080/` | Enable Servers/Clients → WebSocket Server. The Hub verifies the connection with GetActions and reads the actual action list. |

## Wirecast

Wirecast is intentionally marked unavailable. This repository previously used invented `/api/v1/...` paths and treated an arbitrary HTTP endpoint as a successful connection. No public, documented local API matching those operations was confirmed in the vendor documentation during this implementation. The adapter therefore fails closed instead of showing a false connected state or sending unsupported commands.

If Telestream supplies a supported SDK/API for the target Wirecast edition, it can be added as a dedicated adapter.

## Browser deployment constraints

These adapters run in the browser. When the Hub and desktop application are on the same computer:

- HTTP APIs such as vMix must allow the Hub origin through CORS.
- WebSocket services must be reachable from the browser.
- An HTTPS-hosted Hub cannot directly open insecure `ws://` or `http://` local endpoints in browsers that enforce mixed-content restrictions. Use a local HTTPS/WSS bridge/agent for remote HTTPS deployments.
- Do not expose these control ports to the public internet. Restrict them to localhost or a trusted LAN and use authentication where the target supports it.

## Validation

The code validates protocol handshakes and command responses. End-to-end verification still requires each desktop application to be installed, its remote API enabled, and a real connection test on the target machine. A successful browser build alone does not prove the application-specific command set is supported by every installed version.


## OBS plugin verification

The Hub probes the actual vendor APIs after the OBS WebSocket connection:

- Aitum Vertical: vendor `aitum-vertical-canvas`, probe `version`, then `status` with width 1080 and height 1920. The Hub synchronizes the OBS program scene through the documented `switch_scene` request, then reads `current_scene` for the 1080x1920 canvas and checks `status`. It reports success only when the returned scene name matches the OBS program scene. These request names and fields are implemented in the [Aitum Vertical Canvas source](https://github.com/Aitum/obs-vertical-canvas/blob/main/vertical-canvas.cpp).
- Multi-RTMP: vendor `sorayuki.multi_rtmp`, probe `list_targets`. This requires the WebSocket-enabled build of [SoraYuki OBS Multi-RTMP](https://github.com/davidcool/obs-multi-rtmp-websocket-support), which documents `start_all`, `stop_all`, and `list_targets`. The original upstream plugin without that extension will be reported as unavailable.

Starting/stopping all Multi-RTMP outputs is not considered successful until a fresh `list_targets` response reports every configured enabled target in the expected state. If the plugin response omits targets or state fields, the UI preserves the previous confirmed status and reports an error.

## OAuth2

Google (YouTube/Meet account identity), Twitch and Discord use server-side OAuth2 Authorization Code + PKCE. See [OAUTH2_SETUP.md](OAUTH2_SETUP.md). The other provider cards remain disconnected until their server-side provider flows are configured; the interface no longer reports placeholder logins as authenticated.
