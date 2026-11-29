# OBS Live Visual Effects

The visual-effects panels now use real OBS sources and filters. The Hub does not treat a local preview as proof that an effect is live: it sends the command through OBS WebSocket and reads the resulting source/filter/scene state before reporting success.

## Runtime requirements

- OBS Studio with obs-websocket 5.x enabled.
- Hub connected in **Direct / Produção Real** mode.
- The OBS computer must be able to load the Hub's HTTPS deployment as a Browser Source.
- Optional native plugins listed below must be installed in OBS itself. The Hub does not silently install native OBS plugins.

## Effects and their execution path

| Hub feature | OBS execution | Dependency |
|---|---|---|
| Ticker, DSK-style persistent text, captions, confetti, snow, fireworks, disco and applause | Shared Browser Source Hub - Efeitos Visuais, installed at the top of every scene | None beyond OBS Browser Source |
| Virtual backgrounds | Browser Source Hub - Virtual Background, placed immediately behind the selected camera source in each scene | OBS Background Removal plugin for segmentation |
| Background removal / blur | Native OBS source filter background_removal | [obs-backgroundremoval](https://github.com/royshil/obs-backgroundremoval), compatible model/pipeline files |
| Face tracking | Native OBS source filter face_tracker_filter | [obs-face-tracker](https://github.com/norihiro/obs-face-tracker), dlib models |
| 3D transform | Native OBS source filter streamfx-filter-transform | [StreamFX](https://github.com/Vhonowslend/StreamFX-Public) |
| Masks, stroke, glow and shadow | Native OBS shader filter shader_filter with Hub-generated shader code | [obs-shaderfilter](https://github.com/exeldro/obs-shaderfilter) |
| Color grade presets | Native OBS Color Correction filter color_filter_v2 | Built into OBS |
| Keyboard, mouse and gamepad overlay | Browser Source Hub - Input Overlay consuming plugin WebSocket events | [Input Overlay](https://github.com/univrsal/input-overlay) |

## Input Overlay setup

1. Install the Input Overlay OBS plugin.
2. In OBS, open **Tools → Input Overlay Settings**.
3. Enable its WebSocket Server and the required keyboard/mouse or gamepad hooks.
4. Keep the server bound to loopback where possible. The Hub Browser Source connects to ws://127.0.0.1:<port>; default port is 16899.
5. Select Keyboard + Mouse or Gamepad in the Hub. The Browser Source shows a live connection indicator; if the plugin server is unavailable, it visibly reports that state instead of fabricating input activity.

Do not expose the plugin WebSocket port to the public Internet.

## Verification behavior

- Native filters are created only when OBS reports the filter kind as available.
- The Hub merges OBS-provided default filter settings with its settings, applies the filter, then reads the filter list back and verifies its kind, enabled state and requested parameters.
- Scene transforms are read, updated and re-read. The mask workflow retains the original transform for restoration while the Hub session is active.
- Browser Sources are checked by input kind and URL. Scene presence, visibility and z-order are checked after insertion.
- A missing plugin, missing source, disconnected OBS session or unconfirmed setting produces an explicit error. It is not reported as an applied effect.

## Known boundaries

- Color grade presets use OBS Color Correction settings. They are not .cube LUT file imports.
- Background removal and face tracking require their external plugin models to be installed and initialized. OBS WebSocket can confirm filter configuration, but the Hub cannot certify model inference quality without a running OBS/video session.
- Input Overlay is considered installed when its Browser Source is confirmed; actual event flow is separately indicated inside the Browser Source by its WebSocket connection status.
- The repository CI validates tests and the production build. A real OBS installation, plugin versions, webcam and capture hardware are still required for end-to-end live homologation.


## Runtime audit API (read-only)

`OBSWebSocketService.auditSourceFilter(sourceName, filterName, expectedKind?, expectedSettings?)` reads the OBS filter-kind registry and source filter list and reports missing/disabled filters, kind mismatch, and parameter mismatches. `auditBrowserOverlay(sceneName, sourceName, expectedUrl?)` reads the Browser Source settings and scene item state to report missing, disabled, wrong-kind, or URL-mismatched overlays. Both return structured issues instead of implying visual output. These APIs require a live OBS WebSocket connection.

## Live homologation checklist (requires OBS host)

- [ ] Apply the effect while the OBS program scene is active and confirm the camera/source is visible in the OBS program output.
- [ ] Verify filter name, type, enabled state, and requested settings using the audit API.
- [ ] Observe the actual rendered output (not the Hub panel preview); verify effect quality, clipping, latency, and compositing order.
- [ ] For Face Tracking, confirm tracker lock and sustained movement on camera; settings readback alone is not tracking proof.
- [ ] For Background Removal, confirm segmentation inference on moving subject and edges; settings readback alone is not inference proof.
- [ ] For Shader Filter and StreamFX, confirm the plugin filter appears and the effect renders; settings readback alone is not compilation/render proof.
- [ ] For Input Overlay, verify the Browser Source's connection badge and generate actual keyboard/mouse/gamepad events; OBS confirms source presence, while the overlay itself reports socket state.

The Hub cannot remotely certify rendered pixels, segmentation quality, tracker lock, shader compilation, or input events without an attached OBS runtime and corresponding video/event observation. Diagnostics explicitly avoid claiming those validations from configuration readback.
