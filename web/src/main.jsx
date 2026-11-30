import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { preparePhoto, submitPhoto, titles } from './analysis.js';
import GuidanceMap from './GuidanceMap.jsx';
import EasyGuidance from './EasyGuidance.jsx';

function Icon({ type }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">{type === 'photo' ? <><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m4 18 5-5 4 3 4-5 4 5"/></> : <><path d="M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/></>}</svg>;
}

function Sheet({ title, children, onClose }) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} onCancel={onClose} aria-label={title}>
    <header><h2>{title}</h2><button onClick={onClose}>Back to shooting</button></header>
    {children}
  </dialog>;
}

function App() {
  const [sheet, setSheet] = useState(null);
  const [background, setBackground] = useState(true);
  const [protection, setProtection] = useState(true);
  const [photo, setPhoto] = useState('/mock-portrait.png');
  const [imported, setImported] = useState(false);
  const [error, setError] = useState('');
  const [file, setFile] = useState(null);
  const [token, setToken] = useState('');
  const [guidance, setGuidance] = useState(null);
  const [mode, setMode] = useState(() => {
    try { return localStorage.getItem('photogenic-guidance-mode') === 'easy' ? 'easy' : 'map'; }
    catch { return 'map'; }
  });
  const [sampleDirection, setSampleDirection] = useState('left');
  useEffect(() => {
    try { localStorage.setItem('photogenic-guidance-mode', mode); } catch { /* Optional preference. */ }
  }, [mode]);
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState('Not checked');
  const inFlight = useRef(false);
  const history = useRef(new Map());
  async function checkBackend() {
    setHealth('Checking...');
    try {
      const response = await fetch('/api/health', { signal: AbortSignal.timeout(5000) });
      const value = await response.json();
      if (!response.ok || value.status !== 'ok') throw new Error();
      setHealth('Backend running');
    } catch { setHealth('Cannot reach backend. Start Python on port 8787 and use the Vite URL.'); }
  }
  async function analyze() {
    if (inFlight.current || !file) return;
    if (!token.trim()) { setError('Enter the app access token from your backend terminal in Settings.'); setSheet('setup'); return; }
    inFlight.current = true; setBusy(true); setError(''); setGuidance(null);
    let id;
    try {
      const payload = await preparePhoto(file); id = payload.importID;
      const saved = history.current.get(id);
      if (saved?.guidance) { setGuidance(saved.guidance); return; }
      if (saved) throw new Error('The previous analysis is uncertain. No second request was sent.');
      history.current.set(id, { uncertain: true });
      const result = await submitPhoto(payload, token.trim());
      history.current.set(id, { guidance: result }); setGuidance(result);
    } catch (failure) {
      if (id && failure.safeToRetry) history.current.delete(id);
      setError(failure.message || 'Analysis could not be confirmed. No automatic retry was made.');
    } finally { inFlight.current = false; setBusy(false); }
  }
  useEffect(() => () => { if (photo.startsWith('blob:')) URL.revokeObjectURL(photo); }, [photo]);
  const loadPhoto = event => {
    if (inFlight.current) return;
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPEG, PNG, or WebP image for this preview.'); return;
    }
    setPhoto(URL.createObjectURL(file)); setFile(file); setGuidance(null); setImported(true); setError('');
  };
  return <>
    <div className="context"><span>PhotoGENic</span><span>Photo coaching / Manual import</span></div>
    <main className={`phone ${background ? 'with-photo' : ''} ${protection ? 'protected' : ''}`}>
      {background && <img className="scene-photo" src={photo} alt="" onError={() => { setError('This image could not be displayed. Try another JPEG or PNG.'); setPhoto('/mock-portrait.png'); setImported(false); }} />}
      <div className="contrast-scrim" aria-hidden="true" />
      <header className="top"><span className="brand">PhotoGENic</span><span className="connection">{guidance ? "AI guidance" : imported ? "Local photo" : "Sample preview"}</span><button onClick={() => setSheet("setup")} aria-label="Preview settings"><Icon type="setup" /></button></header>
      <section className="stage" aria-label="Next-shot guidance">
        {!busy && (guidance || !imported) && (mode === 'easy'
          ? <EasyGuidance direction={guidance?.direction ?? sampleDirection} />
          : <GuidanceMap direction={guidance?.direction ?? sampleDirection} />)}
        <div className="copy" aria-live="polite"><p className="eyebrow">{busy ? 'ANALYZING YOUR PHOTO' : guidance ? 'FOR YOUR NEXT SHOT' : imported ? 'YOUR LAST SHOT' : 'SAMPLE GUIDANCE'}</p><h1>{busy ? 'Looking at your shot.' : guidance ? titles[guidance.direction] : imported ? 'Your shot is ready.' : titles[sampleDirection]}</h1><p className="reason">{busy ? 'Your next suggestion will appear here.' : guidance ? guidance.reason : imported ? 'Send this photo for next-shot guidance.' : sampleDirection === 'left' ? 'Give your subject a cleaner background.' : 'Sample movement preview. Import a photo for personalized advice.'}</p>
        {imported && !guidance && <button className="analyze-button" disabled={busy} onClick={analyze}>{busy ? 'Analyzing...' : 'Analyze photo'}</button>}
        </div>
      </section>
      <footer className="bottom"><button onClick={() => setSheet("review")}><Icon type="photo" />Last shot</button>
        <div className="mode-switch" role="group" aria-label="Guidance display">
          <button aria-pressed={mode === 'easy'} onClick={() => setMode('easy')}>Easy</button>
          <button aria-pressed={mode === 'map'} onClick={() => setMode('map')}>Map</button>
        </div>
        <p>{guidance ? "Use your camera shutter for the next shot" : "Import a photo in Last shot"}</p></footer>
    </main>
    <div className="comparison" aria-label="Readability controls"><button aria-pressed={background} onClick={() => setBackground(!background)}>Photo background: {background ? 'On' : 'Off'}</button><button aria-pressed={protection} onClick={() => setProtection(!protection)} disabled={!background}>Contrast protection: {protection ? 'On' : 'Off'}</button></div>
    <p className="note">{imported ? 'Analyze sends a resized photo to your backend and OpenRouter. Map positions are schematic.' : 'AI-generated sample photo and sample guidance. Import your own photo to get AI feedback.'}</p>
    {error && !sheet && <p className="note" role="alert">{error}</p>}
    {sheet && <Sheet title={sheet === 'review' ? 'Last shot' : 'Preview settings'} onClose={() => setSheet(null)}>
      {sheet === 'review' ? <>
        <img className="review-photo" src={photo} alt={imported ? 'Your locally selected photograph' : 'AI-generated sample portrait in a sunny park'} />
        <p>{imported ? (guidance ? guidance.reason : 'Local photo ready for analysis.') : 'AI-generated sample photo for the readability test.'}</p>
        <label className="file-label">Try your own photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={loadPhoto} disabled={busy}/></label>
        <p>Your original stays in this browser. Analyze sends a resized JPEG to your backend and OpenRouter; API charges may apply.</p>{imported && <button disabled={busy} onClick={analyze}>{busy ? 'Analyzing...' : 'Analyze photo'}</button>}
      </> : <>
        {!imported && <label className="setting"><span>Sample movement (demo only)</span><select value={sampleDirection} onChange={event => setSampleDirection(event.target.value)}>{Object.entries(titles).map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label>}
        <label className="file-label">App access token<input type="password" value={token} onChange={event => setToken(event.target.value)} autoComplete="off" placeholder="From the backend terminal" /></label>
        <p>Use the app access token, not your OpenRouter API key. It stays in memory until you reload.</p>
        <button onClick={checkBackend}>Check backend</button><p role="status">{health}</p>
        <label className="setting"><span>Photo behind guidance</span><input type="checkbox" checked={background} onChange={event => setBackground(event.target.checked)} /></label>
        <label className="setting"><span>Protect text and icon contrast</span><input type="checkbox" checked={protection} onChange={event => setProtection(event.target.checked)} disabled={!background}/></label>
        <p>The image is a static last-shot preview, not a live camera feed. Photos are imported manually; Nikon USB is not connected. Analysis uses your local Python backend.</p>
      </>}
      {error && <p role="alert">{error}</p>}
    </Sheet>}
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
