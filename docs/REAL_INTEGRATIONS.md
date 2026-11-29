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


## Communication layer and verified commands

- `src/services/communication/commandBus.ts` serializes commands by adapter/operation, records started/confirmed/failed outcomes, and only returns a confirmed result after the adapter's read-back verifier succeeds.
- `adapterRegistry.ts` registers OBS and the vMix, Streamlabs Desktop, PRISM, Wirecast, Meld and Streamer.bot adapters. A disconnected adapter rejects commands before transport.
- OBS scene changes, stream/record transitions, source filters, audio volume/mute, compressor settings and Browser Sources use request + read-back confirmation. Failed multi-step mixer/filter operations attempt to restore their original settings before returning an error.

## Multi-RTMP target management

The WebSocket-enabled Multi-RTMP vendor adapter supports `add_target`, `update_service_param`, `update_stream_key`, `delete_target`, `list_targets`, `start_all` and `stop_all`. The Hub reads the plugin's actual target inventory on connect. New targets are created in the plugin, then configured with server and stream key; if either configuration step fails, the Hub attempts to delete the incomplete target. Stream status is read from each target's `isRunning` field. Start/stop is only reported as successful after the complete target inventory and every target's live state match the expected result.

## Smart Ducking and audio filters

Smart Ducking subscribes to OBS `InputVolumeMeters` events, converts actual linear peak values to dB, applies an attack/release delay, changes the selected music source's gain, and reads back the resulting dB value. On disable it restores the captured original gain and verifies the restoration. It does not generate synthetic meters. The mixer reads the actual `Mic/Aux` volume/mute state on OBS connection. Filter enable/disable uses `GetSourceFilterList` and `SetSourceFilterEnabled`; the compressor UI only applies to an existing native OBS `compressor_filter` and verifies threshold, ratio, attack and release values, restoring prior settings if verification fails.

## VDO.Ninja

The VDO.Ninja tab can create or update a real OBS `browser_source` in the current program scene using the generated HTTPS room URL. It verifies the source type and URL after the OBS request. The Master Control source injector can also create a local `ffmpeg_source` for a supplied media path. The new Fontes OBS tab reads `GetSceneItemList` and toggles source visibility through `SetSceneItemEnabled`, with a read-back before changing the UI. The OBS Browser Source is the actual ingest path; the guest/chat panel does not claim to be a VDO.Ninja control API or live guest telemetry feed.

## PTZ camera control (VISCA over IP)

The Node server provides a private-LAN VISCA-over-IP adapter. Run the Node Hub server on the same computer/LAN as the camera (a cloud-hosted Render instance cannot route to a private home-LAN address). Configure `PTZ_HOST` with the camera's private IPv4 address, `PTZ_PORT` (default `52381`), and `PTZ_ALLOWED_EMAILS` with a comma-separated allowlist of authorized OAuth account emails. The adapter sends VISCA-over-IP packets for pan/tilt, zoom, stop and home, then requires a camera VISCA ACK before the UI reports success. Requests require same-origin browser context, an active Hub OAuth session, and an email matching the server-side allowlist. It intentionally rejects public IP targets. This adapter is for cameras exposing VISCA over IP; ONVIF-only cameras require a separate ONVIF adapter and are not falsely shown as supported.

## Event automations

OBS `StreamStateChanged`, `RecordStateChanged`, `MediaInputPlaybackEnded` and `CurrentProgramSceneChanged` events drive automation rules. The microphone-silence trigger is derived from real `InputVolumeMeters` peak telemetry and fires after 5 continuous seconds below -45 dB. A rule executes only from a real OBS event and verifies any resulting scene change with `GetCurrentProgramScene`. No timer-based fake event generation is used.
