# PhotoGENic React frontend

## Run locally on Windows

Keep the Python backend running in its terminal:

```powershell
cd C:\260\PhotoGENicImport
python backend/dev.py
```

In a second terminal:

```powershell
cd C:\260\PhotoGENicImport\web
npm install
npm run dev
```

Open the Vite URL (normally http://127.0.0.1:5173). Open Preview settings, paste the app access token printed by Python, and select Check backend. This checks server availability, not provider credentials. Import a photo through Last shot, then choose Analyze photo. A resized JPEG goes through the existing backend to OpenRouter. The OpenRouter key never enters React. The app token is memory-only and must be reentered after reload.

Vite proxies /api to http://127.0.0.1:8787; no backend restart is required. The old Python static preview on port 8792 does not support this proxy. Use Vite. `npm run build` creates dist; `npm run preview` also supplies the local API proxy. A deployed static site needs its own API routing configuration and a hosted backend.

JPEG, PNG, and WebP imports are converted to JPEG with a maximum dimension of 1600px. The original stays in browser memory. EXIF extraction is not implemented in this web version; metadata is sent as an empty object. Exact original bytes are hashed for the existing backend idempotency contract. Completed requests are cached in this page session. Uncertain requests are not automatically retried, and backend deduplication remains authoritative across reloads. Nikon USB and live position tracking are not implemented.

Validation: `node --test src/analysis.test.js` exercises the request envelope, direction validation, response IDs, and error handling without a paid provider call. `npm run build` checks the production bundle.

## Design versions

- `/` (`index.html`, `src/`) is v1, kept unchanged for the record: white theme with the last photo behind the guidance.
- `/v2/` (`v2/`) is the Apple HIG redesign: one instruction, a true-size map, the photo in Last Shot, iOS-style sheets, and type that scales with the system text size. It reuses `src/analysis.js`, so both talk to the backend the same way.

v2 is a shot-by-shot coach, not live video: importing a photo stands in for the Nikon's shutter, and with **Coach After Every Shot** on (the default) each new shot is sent for one suggestion automatically. Each suggestion is a paid OpenRouter request. Turn the setting off to use **Get Guidance** manually.

v2 reads each JPEG's camera settings from EXIF (camera, lens, focal length and 35 mm equivalent, aperture, shutter speed, ISO, flash, and focus distance when recorded) and sends them as `metadata`, so the coach can judge distance. GPS and other personal tags are never read. The diagram also shows the coach's estimates (light, distances, tilt) and, when a person is the subject, a tip to tell them (head adjustment, where to step, one short sentence). A photo already coached without these settings returns a conflict if imported again, because its payload changed; use a new shot.

## Guidance display modes

Use Easy / Map beside Last shot. Easy shows a large labeled arrow or hold cue; Map shows the suggested positioning diagram. Both read the same validated AI direction and switching modes does not request another analysis. The mode preference is saved locally. Before importing a photo, Preview settings offers a clearly labeled sample movement selector for all nine directions. Height, tilt, and distance remain distinct instructions.

