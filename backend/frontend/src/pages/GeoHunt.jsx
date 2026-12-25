// CHEX369 Location Hunt: live camera + GPS + compass. Walk to items placed around you.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ITEMS, chime } from './ArSurvival.jsx';
import { REACH, MAX_SPEED, distance, bearing, offset, turnTo, cameraHeading } from './geoRules.js';
import { api } from '../api.js';

const ICON = { medkit: '🩹', shield: '🛡️', energy: '⚡', coin: '🪙', supply: '📦', star: '⭐' };
const BAG = ['coin', 'medkit', 'coin', 'energy', 'supply', 'shield', 'coin', 'star'];
const scatter = (from) => BAG.map((type, i) => ({ id: i, type, ...offset(from, 12 + Math.random() * 28, i * 45 + Math.random() * 30) }));

export default function GeoHunt({ onClose }) {
  const video = useRef(null);
  const [on, setOn] = useState(false);
  const [safe, setSafe] = useState(false);
  const [pos, setPos] = useState(null);
  const [heading, setHeading] = useState(null);
  const [items, setItems] = useState([]);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('');
  const ref = useRef({ counts: {} });

  const stop = () => {
    const r = ref.current;
    r.stream?.getTracks().forEach((t) => t.stop());
    if (r.watch !== undefined) navigator.geolocation.clearWatch(r.watch);
    if (r.turn) { window.removeEventListener('deviceorientationabsolute', r.turn); window.removeEventListener('deviceorientation', r.turn); }
    const { run, counts, audio } = r;
    run?.then((id) => id && api.arFinish(id, counts)).catch(() => {});
    audio?.close();
    ref.current = { counts: {} };
  };
  useEffect(() => () => stop(), []);

  async function start() {
    setMsg('');
    try {
      // iPhone asks for compass permission, and only straight after a tap
      if (window.DeviceOrientationEvent?.requestPermission) await window.DeviceOrientationEvent.requestPermission();
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      const r = ref.current;
      r.stream = stream;
      r.audio = window.AudioContext ? new AudioContext() : null;
      r.run = api.arStart('hunt').then((x) => x.runId).catch(() => null);
      r.turn = (e) => {
        if (e.webkitCompassHeading != null) setHeading(e.webkitCompassHeading);
        else if (e.absolute && e.alpha != null) setHeading(cameraHeading(e.alpha, e.beta, e.gamma));
      };
      window.addEventListener('deviceorientationabsolute', r.turn);
      window.addEventListener('deviceorientation', r.turn);
      let placed = false;
      r.watch = navigator.geolocation.watchPosition((p) => {
        const here = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, speed: p.coords.speed || 0 };
        setPos(here);
        if (!placed && here.accuracy <= 25) { placed = true; setItems(scatter(here)); }
      }, () => setMsg('Location is not available. Allow it in site settings and turn on GPS.'), { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
      setOn(true);
    } catch {
      stop();
      setMsg('Camera permission was not given, or no camera was found.');
    }
  }
  useEffect(() => { if (on && video.current) { video.current.srcObject = ref.current.stream; video.current.play().catch(() => {}); } }, [on]);
  useEffect(() => {
    const hide = () => { if (document.hidden) setPaused(true); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);

  const tooFast = pos?.speed > MAX_SPEED;
  const weak = pos && pos.accuracy > 25;
  const list = pos ? items.map((i) => ({ ...i, d: distance(pos, i), to: bearing(pos, i) })).sort((a, b) => a.d - b.d) : [];
  const near = list[0];
  const collect = (i) => {
    if (paused || tooFast || weak || i.d > REACH) return;
    ref.current.counts[i.type] = (ref.current.counts[i.type] || 0) + 1;
    chime(ref.current.audio, ITEMS[i.type].rarity);
    setItems((all) => all.filter((x) => x.id !== i.id));
    setMsg(`${ITEMS[i.type].name} collected.`);
  };
  const exit = () => { stop(); setOn(false); setPos(null); setItems([]); setHeading(null); };

  const status = paused ? 'Paused' : tooFast ? 'Moving too fast. Play only on foot, at walking pace.'
    : !pos ? 'Finding your location…' : weak ? `GPS is weak (±${Math.round(pos.accuracy)} m). Move to open sky.`
    : !items.length ? 'All items collected. Well done.' : near.d <= REACH ? `Tap the ${ITEMS[near.type].name} to collect it.`
    : `${ITEMS[near.type].name}: ${Math.round(near.d)} m ${heading == null ? 'away' : turnTo(near.to, heading) > 20 ? 'to your right' : turnTo(near.to, heading) < -20 ? 'to your left' : 'ahead'}`;

  return createPortal(
    <div className="ar-root" data-noswipe>
      {!on ? (
        <div className="ar-card glass-card">
          <h2>Location Hunt</h2>
          <p>Walk to items hidden 12 to 40 m around you. Uses your camera, GPS and compass. Nothing is recorded, and your location stays on this phone.</p>
          <p>Play only in a safe open place such as a park or ground. Never near roads or water, never on private property, and look up while walking.</p>
          <label><input type="checkbox" checked={safe} onChange={(e) => setSafe(e.target.checked)} /> I am in a safe open place</label>
          {msg && <p role="alert">{msg}</p>}
          <button type="button" className="btn-primary" disabled={!safe} onClick={start}>Allow camera and location</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Back to games</button>
        </div>
      ) : (
        <>
          <video ref={video} className="geo-video" autoPlay playsInline muted />
          {!paused && !tooFast && list.map((i) => {
            // shown where the camera faces it; without a compass, items in reach sit in a row
            const turn = heading == null ? (i.d <= REACH ? (i.id - 4) * 7 : null) : turnTo(i.to, heading);
            if (turn == null || Math.abs(turn) > 32) return null;
            return (
              <button key={i.id} type="button" className="geo-item" aria-label={`${ITEMS[i.type].name}, ${Math.round(i.d)} metres`}
                style={{ left: `${50 + (turn / 32) * 45}%`, top: `${40 + Math.min(20, 160 / Math.max(i.d, 8))}%`, fontSize: Math.max(24, 80 - i.d), opacity: i.d <= REACH ? 1 : .7 }}
                onClick={() => collect(i)}>{ICON[i.type]}<small>{Math.round(i.d)} m</small></button>
            );
          })}
          <div className="ar-bar geo-top">
            <span className="ar-live">● Camera and location on</span>
            <span role="status">{status}</span>
          </div>
          <div className="ar-bar geo-bottom">
            {/* radar: the top is where you face, or north without a compass */}
            <svg viewBox="-45 -45 90 90" width="110" height="110" role="img" aria-label="Item radar">
              <circle r="44" fill="rgba(0,0,0,.4)" stroke="#c77dff" /><circle r="3" fill="#4cc9f0" />
              {list.map((i) => { const a = ((i.to - (heading || 0)) * Math.PI) / 180, d = Math.min(42, i.d); return <circle key={i.id} cx={Math.sin(a) * d} cy={-Math.cos(a) * d} r="3" fill="#ffd166" />; })}
            </svg>
            <span>{items.length} left</span>
            <button type="button" className="btn-ghost" onClick={() => setPaused((p) => !p)}>{paused ? 'Resume' : 'Pause'}</button>
            <button type="button" className="btn-ghost" onClick={exit}>Exit</button>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
