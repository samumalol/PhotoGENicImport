# Physical-device validation record

Status: not run. Fill this out on the real devices; do not mark pass based on simulator or backend tests.

## Record the setup

- Tester/date:
- iPhone model / iOS version:
- Z6II firmware:
- USB mode:
- Adapter / data cable / external power:
- Camera battery level:
- Card slots / format / JPEG or RAW+JPEG:
- Xcode version / build:

## Platform boundaries

Apple's framework documentation lists iOS support, but not a guarantee for the Nikon Z6II on a Lightning iPhone. `requestEnableTethering()` is documented as **macOS-only** and is deliberately absent from the iPhone code. If Nikon needs unsupported activation commands before the physical shutter generates importable files, that is a blocker for this minimal public-API implementation.

Nikon firmware 1.50 introduced MTP/PTP and iPhone USB modes. Its iPhone mode targets NX MobileAir and disables camera networking and USB charging/power. Do not treat that mode, its compatible accessory cable, or desktop Nikon SDK support as proof of third-party iOS access. Record the mode used rather than silently switching protocols.

Use an Apple Lightning camera adapter and data cable for the MTP/PTP experiment. Ordinary USB-C/Lightning charging cables are not equivalent to that host setup. Adapter power and camera battery behavior must be tested. No hardware or firmware changes are automated.

## Connectivity gate — AI disabled

| Test | Expected evidence | Result / log time |
| --- | --- | --- |
| Import a known EXIF JPEG through library picker | Upright preview, original retained, EXIF shown | Not run |
| Connect Nikon, start USB, allow permission | Discovery log and session open | Not run |
| Wait for catalog | JPEG count; existing card content baselined | Not run |
| Download existing newest JPEG | Preview matches the newest dated JPEG | Not run |
| Press physical shutter once while connected | Added-file event, new JPEG downloaded and displayed | Not run |
| Take five distinct photographs slowly | Each imported once; newest stays displayed | Not run |
| Take a short burst | No duplicate processing; queue drains | Not run |
| RAW+JPEG | JPEG imported once, NEF ignored | Not run |
| RAW-only | No fabricated JPEG; log reports no JPEG when catalog is empty of JPEGs | Not run |
| Both card slots with repeated filenames | Content hashes distinguish different images | Not run |
| Unplug during download | Error/disconnect without crash; original on camera intact | Not run |
| Reconnect | New session, latest JPEG; repeated original skipped | Not run |
| Camera sleep/wake | Recovers or gives actionable reconnect message | Not run |
| Permission denied / phone locked | Clear status/error; no crash | Not run |
| Background, take photo, foreground | Session resumes, newest existing photo recovered; no promise of full backlog | Not run |

If Photos can import but this probe cannot discover/download, record that distinction. If an existing JPEG imports but new physical-shutter captures do not, the automatic workflow is **not** verified. Do not claim a successful connection based solely on device detection.

## Analysis gate

1. Start the backend with a vision model and server-side OpenRouter key. Configure the app using the separate app access token.
2. Import one photo and tap Analyze latest. Confirm it reaches the server and returns actionable feedback in the app.
3. Import the same original again; verify no second provider request. Reconnect USB and relaunch the app; repeat.
4. Capture a new image while the prior one is analyzing. An older response must not replace the newer photo's feedback.
5. Turn off networking during analysis. The app must show an uncertain outcome and must not automatically reissue it. Repeat with a backend restart during an in-flight request.
6. Test a photo without EXIF: feedback must not invent missing exposure settings.
7. Retain the diagnostic log, observed latency, and pass/fail outcomes. Do not include API keys or access tokens in the record.

## Decision

- [ ] Native build/tests passed on Mac.
- [ ] Library pipeline passed on phone.
- [ ] Existing Nikon JPEG download passed.
- [ ] New physical-shutter capture passed on the exact connection above.
- [ ] Disconnect/reconnect passed.
- [ ] Real backend/AI feedback passed.
- [ ] Duplicate prevention passed.

If USB cannot pass, use Apple Photos camera import (or a Lightning SD reader), then PhotoGENic's library picker. That is a manual iPhone-only fallback and must be described as such. SnapBridge is another transfer path, with Z6II auto-download size/metadata limits and background behavior to verify separately.

Sources: [Apple adapters](https://support.apple.com/en-in/118280), [Apple tethering API availability](https://developer.apple.com/documentation/imagecapturecore/iccameradevice/requestenabletethering()), [Nikon firmware 1.50 modes](https://onlinemanual.nikonimglib.com/z7II_z6II/en/17_changes_made_via_firmware_updates_04.html).
