# PhotoGENic camera import prototype

A landscape SwiftUI iPhone coaching app and small Python backend for the PhotoGENic coaching loop: import a photo, see it and its camera settings, receive advice, take another shot.

This project lives separately from the earlier CS160 projects. The initial request described an existing backend; you subsequently confirmed there is none, so this includes one minimal OpenRouter backend. No unrelated project or API keys were copied.

## Status — November 22, 2026

Implemented in source:

- ImageCaptureCore camera discovery, permission request, session management, catalog baseline, latest-JPEG download, new-image callbacks, bounded download retries, timeout, disconnect/reconnect handling, and diagnostic logs.
- Photo-library input through the system picker, using the same storage/preprocessing/analysis pipeline.
- Original bytes retained, ImageIO EXIF extraction, orientation-correct JPEG up to 1600 px, and a latest-photo/feedback screen.
- Persistent SHA-256 deduplication, a serialized analysis queue, and protection against old feedback replacing a newer photo.
- Server-only OpenRouter credentials, app authentication, a vision request, and persistent SQLite idempotency.

Verified here: **13 Python backend tests pass**, including real loopback HTTP requests with a mocked AI provider. These verify validation/authentication, request/response shape, concurrency, duplicate suppression, persisted results, and uncertain outcomes after failure/restart. No paid API requests were made.

Not verified here: **iOS compilation, simulator execution, real OpenRouter responses, or Nikon/iPhone USB compatibility.** This Windows machine has no Swift toolchain, Apple SDK, or Xcode. Six iOS XCTest cases are included but have not been executed. The native source is a hardware probe, not a claim that the camera connection works.

## Landscape design preview on Windows

Open [design/landscape.html](design/landscape.html) in your browser. This interactive preview uses sample guidance and no hardware or API connection. The native source now supports both landscape orientations, one movement instruction per shot, and photos/settings behind explicit controls. See [design/DESIGN.md](design/DESIGN.md).

## 1. Run the app without a backend

1. Copy this entire `PhotoGENicImport` folder to a Mac with Xcode 16 or later and its iOS SDK.
2. Open `PhotoGENicImport.xcodeproj`. Select the `PhotoGENicImport` scheme.
3. In Signing & Capabilities, choose your development team and a unique bundle identifier. Deployment target is iOS 16; device family is iPhone.
4. Run on an iPhone simulator or a signed physical iPhone. On the physical device, enable Developer Mode if Xcode requests it.
5. Open **Setup** (the sliders icon), then tap **Import from photo library**. For the simulator, drag a JPEG into the simulator first to add it to Photos.
6. Confirm the latest photograph appears and open **Last shot → Camera settings**. ISO/aperture/exposure are shown only if supplied in the file.
7. Choose the same unmodified file again: the log should say it was skipped. No duplicate analysis is submitted.

USB discovery cannot be validated in the simulator. Library input is a selectable development mode and the manual fallback; it is not a simulated successful USB connection. AI is off by default, and there is no fabricated feedback.

## 2. Start the optional AI backend

Python 3.11+ is sufficient; no packages or database service need installing.

From this folder, on the Mac that will serve the phone:

```sh
python3 backend/dev.py --lan
```

The launcher asks for your OpenRouter key without echoing it, asks for a model ID that supports image input and text output, and prints a separate randomly generated **app access token**. It doesn't write credentials to disk. The server remains in this terminal until Ctrl-C.

For simulator-only use, omit `--lan`. On Windows, use `python` in place of `python3`; the backend tests and server also run there.

In the app, open **Setup → Coaching**:

- Simulator on the same Mac: `http://localhost:8787`.
- Physical iPhone on the same trusted Wi-Fi: `http://YOUR-MAC.local:8787`. Find the Mac's LocalHostName under System Settings → General → Sharing, or run `scutil --get LocalHostName`. Allow the app's local-network permission and Python's incoming connection if macOS asks.
- Hosted server: use an HTTPS origin. Hosting is not configured or deployed by this project.
- Enter the launcher's **app access token**. Never put the OpenRouter key into the app.

Tap **Get next-shot guidance** on the shooting screen, or turn on **Coach after every shot** in Setup. Automatic mode applies to future imports; enabling it does not bulk-upload existing photos. The backend sends only the derivative JPEG and selected camera metadata to OpenRouter. The app retains the full original locally. Backend requests may incur OpenRouter charges.

For unattended configuration, `backend/server.py` reads:

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | Server-side OpenRouter credential; required |
| `OPENROUTER_MODEL` | A currently available image-input/text-output model ID; required |
| `PHOTOGENIC_APP_TOKEN` | Separate random app credential, at least 24 characters; required |
| `PHOTOGENIC_HOST` | Defaults to `127.0.0.1`; `0.0.0.0` exposes the development server on your LAN |
| `PHOTOGENIC_PORT` | Defaults to `8787` |
| `PHOTOGENIC_DB` | Optional database path; defaults to `backend/analyses.sqlite3` |

The local server is a single-process development service. Do not expose Python's development HTTP server directly to the public internet. Public hosting needs HTTPS and appropriate deployment/authentication controls. Local HTTP is allowed only for localhost or `.local` names in this client; arbitrary remote HTTP is rejected. If a Windows hostname does not resolve via mDNS, use the backend on the Mac or an HTTPS host.

## 3. Test the real Nikon connection

Read `HARDWARE-TEST.md` before purchasing hardware or claiming compatibility. The first milestone is one physical-shutter photograph appearing in the app, independent of AI.

Candidate setup:

`iPhone 13 mini → Lightning to USB 3 Camera Adapter → USB-A/USB-C data cable → Nikon Z6II`

Have external adapter power available and a charged camera. Use **MTP/PTP** mode for this public API experiment. Nikon's separate **iPhone** mode and accessory cable are documented for NX MobileAir, not established as a PhotoGENic API.

Tap **Start USB import** while the phone is unlocked and the app foregrounded. On catalog readiness, the service chooses the newest JPEG by its camera-reported creation date, baselines the other existing files, and then listens for added JPEG objects. Incorrect/missing camera dates can make the initial latest-file selection ambiguous. Physical shutter operation during the session remains unverified.

If discovery/download works but newly taken images never appear, record the log and stop there. No unsupported PTP commands or macOS-only tethering methods are used. No timer pretends that rereading an unchanged cached catalog detects captures. A verified refresh mechanism would be required before adding polling.

## Architecture and storage

`USB / library → IncomingPhoto → ImportStore + ImageProcessor → preview / EXIF → BackendClient → Python backend → OpenRouter → feedback`

`PhotoSource` separates import from UI; `PhotoAnalyzing` separates analysis from import. Originals, derivatives, metadata, analysis state, and feedback live in the app's Application Support/PhotoGENicImports directory. Nothing is deleted from the camera. Library HEIC and PNG files are accepted and converted only for analysis; Nikon USB input is JPEG-only.

Deduplication is byte-based, not visual: edited or re-encoded copies have different hashes. A repeated original across sources or app restarts is skipped. The backend binds an import ID to its exact submitted payload and returns cached completed feedback for identical requests. One analysis request runs at a time in the app. The backend never reissues a request whose prior result is uncertain.

If the app terminates during analysis or a network/provider error occurs, the import becomes **uncertain** and automatic retries are disabled. This favors avoiding duplicate model calls over guaranteed delivery. There is no recovery/retry UI yet. Server results may already exist in the SQLite database after a phone timeout. Do not delete the database/history as a retry workaround if you need the no-duplicate guarantee.

The current prototype serially imports and analyzes new captures while keeping the latest imported photo visible. App backgrounding closes the camera session and foregrounding restarts it if enabled. Only the newest existing JPEG is selected on reconnection; it does not recover every shot taken while disconnected. First-catalog enumeration similarly imports only the newest existing JPEG, not the whole card. Full offline capture reconciliation is outside this probe.

Logs contain connection/progress information and short content hashes, not credentials or image payloads. Share them from **Connection log**. The server stores hashes, processing states, and feedback, not image bytes. Originals have no automatic retention cleanup in this prototype.

## Demo video

`video/PhotoGENic-demo.mp4` is rendered by `video/make_demo.py`. It needs Pillow and imageio-ffmpeg, which are not checked in (the bundled ffmpeg is over GitHub's file size limit):

```sh
python -m pip install pillow imageio-ffmpeg
python video/make_demo.py
```

## Tests

Backend (from this folder):

```sh
python3 -m unittest discover -s backend -v
```

On the Mac, use Xcode Product → Test, or choose an installed simulator:

```sh
xcodebuild -project PhotoGENicImport.xcodeproj -scheme PhotoGENicImport -showdestinations
xcodebuild -project PhotoGENicImport.xcodeproj -scheme PhotoGENicImport \
  -destination 'platform=iOS Simulator,id=YOUR-SIMULATOR-UDID' test
```

iOS tests cover exact original preservation, orientation/resizing, EXIF/GPS handling, duplicate/restart behavior, saved feedback, corrupt-history rejection, and invalid-image rejection. Run the hardware checklist separately; these tests cannot certify USB.

The Xcode project and shared scheme are checked in. If adding Swift files, regenerate them with `python3 tools/generate_project.py`. The generator has no dependencies. Regeneration resets manual project settings, so reselect your signing team afterward.

## API contract

`POST /analyze`, `Content-Type: application/json`, `Authorization: Bearer APP_ACCESS_TOKEN`

```json
{
  "importID": "64-character-lowercase-SHA256-of-original",
  "jpegBase64": "base64-encoded-resized-JPEG",
  "metadata": {"ISO": "400", "Aperture (f/)": "2.8"}
}
```

New feedback is a JSON-encoded string with `direction` and `reason`; the app renders one movement cue and its reason. Legacy prose remains readable in Last shot.

Feedback may also carry optional estimates, which the web v2 diagram draws: `move` (`distance_m` for a move, `angle_deg` for a tilt) and `scene` (`subject_distance_m`, `camera_height`, `camera_pitch_deg`, and up to two `light` entries with `source`, `from`, and `role`). These are the model's estimates from one photograph, never measurements. The server keeps only valid, in-range values and drops the rest instead of failing the request. Older clients, including the native app, read `direction` and `reason` and ignore the rest.

Success: `{"importID":"same-hash","feedback":"Actionable coaching text"}`.
Errors: `{"error":"message"}` with a non-200 status. A conflicting/in-progress/uncertain import is HTTP 409. Image limit: 4 MB JPEG; request limit: 6 MB. `GET /health` returns `{"status":"ok"}` but does not test the OpenRouter credential/model.

Official references: [ImageCaptureCore](https://developer.apple.com/documentation/imagecapturecore), [download API](https://developer.apple.com/documentation/imagecapturecore/iccamerafile/requestdownload(options:completion:)), [Nikon USB firmware modes](https://onlinemanual.nikonimglib.com/z7II_z6II/en/17_changes_made_via_firmware_updates_04.html), [OpenRouter vision request format](https://openrouter.ai/blog/tutorials/send-image-to-llm/). See the workspace's original `PHOTOGENIC-NIKON-IMPORT-PLAN.md` for the feasibility assessment and fallback options.
