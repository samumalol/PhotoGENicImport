import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { preparePhoto, titles } from '../src/analysis.js';
import { LIGHT_DIRECTIONS, moveAmount, requestGuidance, sceneFacts, subjectTip } from './coach.js';
import { readCameraSettings, settingsSummary } from './exif.js';
import GuidanceMap from './GuidanceMap.jsx';
import EasyGuidance from './EasyGuidance.jsx';

// A shot-by-shot coach: each new photo from the camera gets one suggested move for the
// next shot. There is no live video. In this web preview, importing a photo stands in
// for the Nikon's shutter.
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const VIEW_KEY = 'photogenic-v2-view';
const AUTO_KEY = 'photogenic-v2-auto';

function Glyph({ name }) {
  const shapes = {
    photo: <><rect x="3.5" y="5" width="17" height="14" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="m4.5 17.5 4.5-4.5 3.5 3 3-3.5 4 5" /></>,
    settings: <><path d="M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2" /><circle cx="13" cy="6" r="2" /><circle cx="8" cy="12" r="2" /><circle cx="16" cy="18" r="2" /></>,
    camera: <><path d="M3.5 8.5h3.5l1.7-2.5h6.6L17 8.5h3.5v10h-17Z" /><circle cx="12" cy="13.2" r="3.4" /></>,
    alert: <><path d="M12 4.5 20.5 19h-17Z" /><path d="M12 10v4M12 16.6v.2" /></>,
    light: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>,
    distance: <><path d="M3.5 12h17M7 8.5 3.5 12 7 15.5M17 8.5l3.5 3.5-3.5 3.5" /></>,
    person: <><circle cx="12" cy="7.5" r="3.5" /><path d="M5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5" /></>,
  };
  return <svg className="glyph" viewBox="0 0 24 24" aria-hidden="true">{shapes[name]}</svg>;
}

// The suggestion's diagram, with the coach's scene estimates listed underneath.
function Visual({ guidance, view }) {
  const facts = sceneFacts(guidance);
  return <figure className="visual scene">
    <div className="map-area">
      {view === 'easy' ? <EasyGuidance direction={guidance.direction} amount={moveAmount(guidance)} /> : <GuidanceMap guidance={guidance} />}
    </div>
    {facts.length > 0 && <ul className="scene-facts" aria-label="Scene, estimated from your last shot">
      <li className="estimate">Estimated</li>
      {facts.map(fact => <li key={fact.text} className={`is-${fact.kind}`}><Glyph name={fact.kind} />{fact.text}</li>)}
    </ul>}
  </figure>;
}

// Sample suggestions for previewing the layout without a paid request.
const SAMPLE_DISTANCE = { left: 1, right: 1, closer: 1.5, back: 1.5, raise: 0.4, lower: 0.4 };
function sampleGuidance(direction, light) {
  return {
    direction,
    reason: 'A sample suggestion, not based on a photo.',
    distance: SAMPLE_DISTANCE[direction] ?? null,
    angle: direction.startsWith('tilt') ? 10 : null,
    scene: { subjectDistance: 3, cameraHeight: 'chest', cameraPitch: -4, lights: light === 'off' ? [] : [{ source: 'sun', from: light, role: 'key' }] },
    subject: { face: 'chin_down', step: 'closer', say: 'Lower your chin a little and take a step toward me.' },
  };
}

// What to tell the person in the photo, when the coach suggested something.
function SubjectTip({ guidance }) {
  const tip = subjectTip(guidance);
  if (!tip) return null;
  return <div className="subject-tip">
    <Glyph name="person" />
    <div>
      <p className="tip-label">Ask your subject</p>
      <p className="tip">{tip.say ? `“${tip.say}”` : tip.described}</p>
    </div>
  </div>;
}

// A label-wrapped file input: works from inside modal sheets and from the keyboard.
function ImportButton({ children, onFile, variant = 'prominent', disabled = false }) {
  return <label className={`button ${variant}${disabled ? ' is-disabled' : ''}`}>
    {children}
    <input className="visually-hidden" type="file" accept={ACCEPTED.join(',')} disabled={disabled}
      onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file); }} />
  </label>;
}

function Sheet({ title, onClose, children }) {
  const ref = useRef(null);
  const dragStart = useRef(null);
  const [offset, setOffset] = useState(0);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  const start = event => {
    if (event.target.closest('button')) return;
    dragStart.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = event => { if (dragStart.current !== null) setOffset(Math.max(0, event.clientY - dragStart.current)); };
  const end = () => {
    if (dragStart.current === null) return;
    dragStart.current = null;
    if (offset > 80) onClose(); else setOffset(0);
  };
  return <dialog ref={ref} className="sheet" aria-label={title}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === ref.current) onClose(); }}
    style={offset ? { transform: `translateY(${offset}px)` } : undefined}>
    <div className="sheet-head" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <span className="grabber" aria-hidden="true" />
      <header><h2>{title}</h2><button className="done" onClick={onClose}>Done</button></header>
    </div>
    <div className="sheet-body">{children}</div>
  </dialog>;
}

function Instruction({ eyebrow, title, text, tone, extra, children }) {
  return <div className={`instruction${tone ? ` ${tone}` : ''}`} aria-live="polite">
    {eyebrow && <p className="eyebrow">{eyebrow}</p>}
    <h1>{tone === 'alert' && <Glyph name="alert" />}<span>{title}</span></h1>
    {text && <p className="reason">{text}</p>}
    {extra}
    {children && <div className="actions">{children}</div>}
  </div>;
}

function App() {
  const [sheet, setSheet] = useState(null);
  const [file, setFile] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [settings, setSettings] = useState({});
  const [token, setToken] = useState('');
  const [guidance, setGuidance] = useState(null);
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState({ label: 'Not checked' });
  const [preview, setPreview] = useState('off');
  const [previewLight, setPreviewLight] = useState('back_left');
  const [view, setView] = useState(() => {
    try { return localStorage.getItem(VIEW_KEY) === 'easy' ? 'easy' : 'map'; } catch { return 'map'; }
  });
  const [auto, setAuto] = useState(() => {
    try { return localStorage.getItem(AUTO_KEY) !== 'off'; } catch { return true; }
  });
  const inFlight = useRef(false);
  const history = useRef(new Map());
  const attempted = useRef(null); // the shot automatic coaching last ran for
  const latestShot = useRef(null);

  useEffect(() => { try { localStorage.setItem(VIEW_KEY, view); } catch { /* Optional preference. */ } }, [view]);
  useEffect(() => { try { localStorage.setItem(AUTO_KEY, auto ? 'on' : 'off'); } catch { /* Optional preference. */ } }, [auto]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  function chooseShot(next) {
    if (inFlight.current) return;
    if (!ACCEPTED.includes(next.type)) {
      setProblem({ title: 'This file isn’t supported.', text: 'Choose a JPEG, PNG, or WebP photo.' });
      setSheet(null);
      return;
    }
    setPhoto(URL.createObjectURL(next)); setFile(next); setGuidance(null); setProblem(null); setSheet(null);
    setSettings({});
    readCameraSettings(next).then(result => { if (latestShot.current === next) setSettings(result); });
    latestShot.current = next;
  }

  async function checkConnection() {
    setHealth({ label: 'Checking…' });
    try {
      const response = await fetch('/api/health', { signal: AbortSignal.timeout(5000) });
      const value = await response.json();
      if (!response.ok || value.status !== 'ok') throw new Error();
      setHealth({ label: 'Connected' });
    } catch { setHealth({ label: 'Not reachable', failed: true }); }
  }

  async function coach() {
    if (inFlight.current || !file) return;
    if (!token.trim()) { setSheet('settings'); return; }
    inFlight.current = true; setBusy(true); setProblem(null); setGuidance(null); setSheet(null);
    let id;
    try {
      const payload = await preparePhoto(file); id = payload.importID;
      payload.metadata = await readCameraSettings(file); // focal length etc. help it judge distance
      const saved = history.current.get(id);
      if (saved?.guidance) { setGuidance(saved.guidance); return; }
      if (saved) throw new Error('The last attempt didn’t finish, so it wasn’t sent again.');
      history.current.set(id, { uncertain: true });
      const result = await requestGuidance(payload, token.trim());
      history.current.set(id, { guidance: result }); setGuidance(result);
    } catch (failure) {
      if (id && failure.safeToRetry) history.current.delete(id);
      const tokenRejected = failure.safeToRetry && /token/i.test(failure.message || '');
      const message = tokenRejected ? 'The access token doesn’t match the one your coaching server printed.'
        : /different payload/i.test(failure.message || '') ? 'This photo was already coached with different camera details, so it wasn’t sent again. Try a new shot.'
        : failure.message || 'The result couldn’t be confirmed, so it wasn’t retried.';
      setProblem({ title: 'Couldn’t get a suggestion.', text: message, settings: tokenRejected });
    } finally { inFlight.current = false; setBusy(false); }
  }

  // Coach after every shot: each new photo is coached once, as soon as a token is set
  // and no sheet is covering the screen.
  const autoReady = auto && file && token.trim() && !sheet && attempted.current !== file;
  useEffect(() => {
    if (!autoReady || inFlight.current) return;
    attempted.current = file;
    coach();
  });

  const coaching = busy || Boolean(autoReady && !guidance && !problem);
  const needsToken = file && !guidance && !coaching && !problem && !token.trim();
  const sample = !file && preview !== 'off' ? sampleGuidance(preview, previewLight) : null;
  const shown = !coaching && !problem ? guidance ?? sample : null;
  const getGuidance = () => (token.trim() ? coach() : setSheet('settings'));

  let stage;
  if (shown) {
    stage = <div className="stage-grid">
      <Instruction eyebrow={guidance ? 'AI suggestion' : 'Sample'} title={titles[shown.direction]} text={shown.reason} extra={<SubjectTip guidance={shown} />} />
      <Visual guidance={shown} view={view} />
    </div>;
  } else if (file) {
    let instruction;
    if (problem) {
      instruction = <Instruction tone="alert" title={problem.title} text={problem.text}>
        {problem.settings && <button className="button secondary" onClick={() => setSheet('settings')}>Open Settings</button>}
      </Instruction>;
    } else if (coaching) {
      instruction = <Instruction title="Looking at your shot…" text="Checking composition and light." />;
    } else if (needsToken) {
      instruction = <Instruction title="Add your access token." text="The coach needs the token your coaching server printed.">
        <button className="button prominent" onClick={() => setSheet('settings')}>Open Settings</button>
      </Instruction>;
    } else {
      instruction = <Instruction title="Shot imported." text="Get one move for the next shot.">
        <button className="button prominent" onClick={getGuidance}>Get Guidance</button>
      </Instruction>;
    }
    stage = <div className="stage-grid">
      {instruction}
      <figure className={`visual shot${coaching ? ' is-busy' : ''}`}><img src={photo} alt="Your last shot" /></figure>
    </div>;
  } else {
    stage = <div className="empty-state" aria-live="polite">
      <Glyph name={problem ? 'alert' : 'camera'} />
      <h1>{problem ? problem.title : 'Take your first shot.'}</h1>
      <p>{problem ? problem.text : 'Then import it here. The coach suggests one move for the next shot.'}</p>
      <ImportButton onFile={chooseShot}>Import Photo</ImportButton>
    </div>;
  }

  return <>
    <main className="phone">
      <section className="stage" aria-label="Next-shot coaching">{stage}</section>
      <nav className="toolbar" aria-label="Controls">
        <button className="tool" onClick={() => setSheet('shot')}><Glyph name="photo" /><span>Last Shot</span></button>
        {shown
          ? <div className="segmented" role="group" aria-label="Guidance view">
              {[['map', 'Map'], ['easy', 'Easy']].map(([value, label]) =>
                <button key={value} aria-pressed={view === value} onClick={() => setView(value)}>{label}</button>)}
            </div>
          : <span />}
        <div className="tool-group">
          {file && <ImportButton variant="tool" onFile={chooseShot} disabled={coaching}>Import Next Shot</ImportButton>}
          <button className="tool round" aria-label="Settings" onClick={() => setSheet('settings')}><Glyph name="settings" /></button>
        </div>
      </nav>
    </main>
    <p className="frame-note">iPhone screen preview. Importing a photo stands in for the Nikon’s shutter; there is no live video. <a href="/">Previous design</a></p>

    {sheet === 'shot' && <Sheet title="Last Shot" onClose={() => setSheet(null)}>
      {photo
        ? <div className="shot-sheet">
            <img src={photo} alt="Your last shot" />
            <div className="shot-side">
              <p className="eyebrow">{guidance ? 'AI suggestion' : coaching ? 'Looking at it…' : 'Not coached yet'}</p>
              <h3>{guidance ? titles[guidance.direction] : 'No suggestion yet.'}</h3>
              {guidance && <p>{guidance.reason}</p>}
              {guidance && <SubjectTip guidance={guidance} />}
              {settingsSummary(settings) && <p className="camera-settings">
                <span>{settingsSummary(settings)}</span>
                {(settings.Lens || settings.Camera) && <span>{settings.Lens || settings.Camera}</span>}
              </p>}
              <div className="actions">
                {!guidance && !coaching && <button className="button prominent" onClick={getGuidance}>Get Guidance</button>}
                <ImportButton variant="secondary" onFile={chooseShot} disabled={coaching}>Import Next Shot</ImportButton>
              </div>
              <p className="fine">The original stays on this device. Coaching sends a smaller copy and its camera settings, never its location, to your coaching server.</p>
            </div>
          </div>
        : <div className="sheet-empty">
            <Glyph name="photo" />
            <h3>No shots yet</h3>
            <p>Import the photo you just took.</p>
            <ImportButton onFile={chooseShot}>Import Photo</ImportButton>
          </div>}
    </Sheet>}

    {sheet === 'settings' && <Sheet title="Settings" onClose={() => setSheet(null)}>
      <section className="group">
        <h3>Coaching</h3>
        <div className="list">
          <label className="row"><span>Coach After Every Shot</span>
            <input className="switch" type="checkbox" role="switch" checked={auto} onChange={event => setAuto(event.target.checked)} />
          </label>
        </div>
        <p className="group-note">{auto
          ? 'Each new shot is sent to your coaching server for one suggestion. OpenRouter charges apply.'
          : 'Tap Get Guidance when you want a suggestion for a shot.'}</p>
      </section>
      <section className="group">
        <h3>Coaching Server</h3>
        <div className="list">
          <label className="row"><span>Access Token</span>
            <input type="password" value={token} placeholder="Required" autoComplete="off"
              onChange={event => {
                setToken(event.target.value);
                if (problem?.settings) { setProblem(null); attempted.current = null; }
              }} />
          </label>
          <div className="row"><span>Connection</span><span className="value">{health.label}</span>
            <button className="button secondary small" onClick={checkConnection}>Check</button>
          </div>
        </div>
        <p className={`group-note${problem?.settings ? ' alert' : ''}`}>
          {problem?.settings ? problem.text : 'Use the token your coaching server prints, not your OpenRouter key. It’s kept only until you reload.'}
        </p>
        {health.failed && <p className="group-note">Start the coaching server on port 8787, then open this page through Vite.</p>}
      </section>
      <section className="group">
        <h3>Developer</h3>
        <div className="list">
          <label className="row"><span>Preview Direction</span>
            <select value={preview} onChange={event => setPreview(event.target.value)} disabled={Boolean(file)}>
              <option value="off">Off</option>
              {Object.entries(titles).map(([value, title]) => <option key={value} value={value}>{title.replace(/\.$/, '')}</option>)}
            </select>
          </label>
          <label className="row"><span>Preview Sunlight</span>
            <select value={previewLight} onChange={event => setPreviewLight(event.target.value)} disabled={Boolean(file)}>
              <option value="off">None</option>
              {Object.entries(LIGHT_DIRECTIONS).map(([value, label]) => <option key={value} value={value}>{label[0].toUpperCase() + label.slice(1)}</option>)}
            </select>
          </label>
        </div>
        <p className="group-note">{file ? 'Unavailable while a shot is loaded.' : 'Shows a sample suggestion without a photo.'}</p>
      </section>
    </Sheet>}
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
