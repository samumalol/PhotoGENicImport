# PhotoGENic landscape coaching

Native camera utility, not a marketing website. Updated November 23, 2026.

## Selected overlay layout

The user selected the overlay alternative. The native shooting screen now layers guidance on the left over a full-width stage, with the schematic subject and suggested camera position on the right. Photos remain in the Last shot sheet. `ShootingMapView.swift` derives its diagram only from the validated direction of completed feedback. It does not infer measured subject locations, distances, or live camera movement.

Left/right and closer/back use a top view. Raise/lower and tilt use a side view. Tilt rotates the camera cue without implying a change in position; hold shows one stationary cue. Receiving, submitting, uncertain, and error states suppress the map. Accessibility text sizes show the scrollable instruction without the diagram. Xcode previews cover all nine directions.

The two HTML design studies are `map-overlay.html` and `map-split.html`; the overlay is selected. Their connection and guidance are sample data. Their Last shot sheets open/close and allow local photo selection. The native implementation still requires an Xcode build and device visual check; Windows cannot verify SwiftUI rendering or compile the iOS target.

The Nikon takes photographs using its physical shutter. The mounted iPhone shows one camera-position suggestion based on the last imported image. Primary task: glance, reposition, take the next shot. There is no remote shutter, live view, motion tracking, target-distance meter, or completion claim.

## Design decisions

- Both landscape orientations supported in Info.plist, with safe-area-aware SwiftUI layout.
- Quiet near-black background, system typography, white text, one soft green accent for the directional cue and real connection status. No looping animation, decorative imagery, cards, gradients, or coaching score.
- The central view shows a canonical movement instruction and one reason, capped at 140 characters by the backend. Left/right, height, distance, and tilt are separate direction values. Hold is a legitimate outcome.
- The cue uses a validated direction rather than matching words in arbitrary model prose. Unsupported/legacy prose is available in Last shot, never converted into a potentially wrong arrow.
- Last shot is a small explicit button. It opens the image and available metadata in a separate review sheet; images occupy none of the default coaching view.
- Setup is separate from shooting: camera connection, backend credentials, automatic coaching, library simulation, and diagnostic logs remain available there.
- Clear first-shot, receiving, analyzing, ready, uncertain, and attention states. Only a completed content catalog produces the connected device label.
- Tap targets are at least 44 pt; text accompanies state colors. VoiceOver identifies the map as a suggested diagram, not measured positions. At accessibility text sizes, the diagram is omitted to preserve room for the instruction; content can scroll rather than clip.

## Taste skill application

Read the requested [Taste skill](https://github.com/Leonxlnx/taste-skill/blob/main/skills/taste-skill/SKILL.md), version 2.5.1 retrieved November 22. A local reference is in TASTE-SKILL.md. Applied its plain copy, one consistent type/color/spacing system, explicit controls, keyboard/focus handling, minimum tap targets, and rendered visual review principles.

Its current scope is company/marketing websites. Website-specific hero/footer recipes, random palette/font dealing, stock photos, shaders, decorative moments, and landing-page gate scripts do not apply to this native camera screen and conflict with the user's explicit minimal-distraction brief. No website gate PASS is claimed. The HTML file is a small interaction preview of the native design, not a replacement website or USB implementation.

## Preview and verification

Open landscape.html locally on Windows. It has no dependencies, no network requests, and no API keys. The selector outside the app frame shows five representative states. Setup and Last shot open/close; the setup's demo controls switch states. All connection/guidance content is explicitly sample data, not a live camera connection. For landscape screenshots, query values `?state=left`, `lower`, `hold`, `analyzing`, and `disconnected` select a state.

Browser checks cover 812×375 (iPhone 13 mini), 667×375 compact landscape, portrait fallback, and the setup/review controls. The native UI cannot be rendered or compiled on this Windows machine; native Dynamic Type, VoiceOver, system photo-picker rotation, and hardware behavior require an Xcode/device pass.

The existing backend API envelope remains unchanged. Its feedback string now contains JSON with direction/reason for new provider responses. Original files, metadata, duplicate prevention, session lifecycle, and server credentials are retained. Existing stored plain-text feedback is readable in the review sheet. Real provider compliance with the new prompt still needs a credentialed test; invalid responses fail closed rather than fabricating instructions.
