// CHEX369 Live Arena: camera tag between up to 20 players, located by GPS and aimed by compass.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { connectSocket } from '../socket.js';
import { cameraHeading, turnTo } from './geoRules.js';
import Blaster from './Blaster.jsx';

export default function TagArena({ onClose }) {
  const video = useRef(null);
  const ref = useRef({ pos: null, paused: false });
  const [on, setOn] = useState(false);
  const [safe, setSafe] = useState(false);
  const [code, setCode] = useState('');
  const [state, setState] = useState(null);
  const [heading, setHeading] = useState(null);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('');
  const [shot, setShot] = useState(0);
  const [hits, setHits] = useState(0);
  const socket = useRef(connectSocket()).current;

  const stop = () => {
    const r = ref.current;
    r.stream?.getTracks().forEach((t) => t.stop());
    if (r.watch !== undefined) navigator.geolocation.clearWatch(r.watch);
    clearInterval(r.timer);
    if (r.turn) { window.removeEventListener('deviceorientationabsolute', r.turn); window.removeEventListener('deviceorientation', r.turn); }
    socket.emit('tag:leave');
    ref.current = { pos: null, paused: false };
  };
  useEffect(() => {
    socket.on('tag:state', setState);
    const hide = () => { if (document.hidden) { ref.current.paused = true; setPaused(true); socket.emit('tag:pos', { paused: true }); } };
    document.addEventListener('visibilitychange', hide);
    return () => { socket.off('tag:state', setState); document.removeEventListener('visibilitychange', hide); stop(); };
  }, []);
  useEffect(() => { if (on && video.current) { video.current.srcObject = ref.current.stream; video.current.play().catch(() => {}); } }, [on]);

  async function enter(join) {
    setMsg('');
    try {
      if (window.DeviceOrientationEvent?.requestPermission) await window.DeviceOrientationEvent.requestPermission();
      const r = ref.current;
      r.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      r.turn = (e) => {
        let h = null;
        if (e.webkitCompassHeading != null) h = (e.webkitCompassHeading + (window.screen.orientation?.angle || window.orientation || 0) + 360) % 360;
        else if (e.absolute && e.alpha != null) h = cameraHeading(e.alpha, e.beta, e.gamma);
        if (h != null) { r.heading = h; setHeading(h); }
      };
      window.addEventListener('deviceorientationabsolute', r.turn);
      window.addEventListener('deviceorientation', r.turn);
      r.watch = navigator.geolocation.watchPosition(
        (p) => { r.pos = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, speed: p.coords.speed || 0 }; },
        () => setMsg('Location is not available. Allow it and turn on GPS.'), { enableHighAccuracy: true, maximumAge: 1000 });
      r.timer = setInterval(() => socket.emit('tag:pos', r.paused ? { paused: true } : r.pos || {}), 1000);
      const answer = (res) => { if (res?.error) { setMsg(res.error); stop(); setOn(false); } };
      setOn(true);
      if (join) socket.emit('tag:join', code, answer); else socket.emit('tag:create', answer);
    } catch { stop(); setMsg('Camera permission was not given, or no camera was found.'); }
  }
  const exit = () => { stop(); setOn(false); setState(null); setPaused(false); };
  const pause = () => { ref.current.paused = !paused; setPaused(!paused); };
  const fire = () => {
    if (paused) return;
    if (ref.current.heading == null) return setMsg('No compass reading. Move the phone in a figure of eight.');
    socket.emit('tag:fire', ref.current.heading, (res) => { if (res) { setShot((n) => n + 1); if (res.hit) setHits((n) => n + 1); setMsg(res.hit ? `${res.down ? 'Deactivated' : 'Hit'} ${res.hit}` : 'Missed'); if (res.hit) navigator.vibrate?.(60); } });
  };

  const you = state?.you;
  const playing = state?.phase === 'play';
  return createPortal(
    <div className="ar-root shoot" data-noswipe>
      {!on ? (
        <div className="ar-card glass-card">
          <h2>Live Arena</h2>
          <p>Virtual tag with up to 20 players you invite by code. Uses your camera, GPS and compass.</p>
          <p>Everyone in the arena sees your name, distance and direction. Your camera is never sent. Join only people you know.</p>
          <p>Play in a safe open ground. Never near roads, water or private property. No touching or chasing into unsafe places.</p>
          <label><input type="checkbox" checked={safe} onChange={(e) => setSafe(e.target.checked)} /> I am in a safe place and agree to share my position with this arena</label>
          {msg && <p role="alert">{msg}</p>}
          <button type="button" className="btn-primary" disabled={!safe} onClick={() => enter(false)}>Create arena</button>
          <label className="arena-pick">Arena code <input value={code} maxLength={6} inputMode="numeric" onChange={(e) => setCode(e.target.value)} /></label>
          <button type="button" className="btn-ghost" disabled={!safe || code.length !== 6} onClick={() => enter(true)}>Join arena</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Back to games</button>
        </div>
      ) : (
        <>
          <video ref={video} className="geo-video" playsInline muted />
          <div className="shoot-hud">
            {playing && !paused && heading != null && state.others.map((o) => {
              if (o.bearing == null || o.down) return null;
              const t = turnTo(o.bearing, heading);
              return Math.abs(t) > 32 ? null : <span key={o.id} className="tag-foe" style={{ left: `${50 + (t / 32) * 45}%` }}>◎<small>{o.name} {o.distance} m</small></span>;
            })}
            <div className="shoot-top">
              <span>● Camera and location on</span><span>Arena {state?.code}</span>
              {you && <><span>Health {you.health}</span><span>Shield {you.shield}</span><span>Score {you.score}</span></>}
              {playing && <span>{Math.floor(state.left / 60)}:{String(state.left % 60).padStart(2, '0')}</span>}
            </div>
            <div className="shoot-cross" aria-hidden="true">⊕</div>
            <Blaster shot={shot} hits={hits} />
            <div className="tag-info" role="status">
              {paused ? 'Paused: you are hidden' : you?.down ? `Deactivated. Back in ${you.down} s` : you && !you.present ? 'Waiting for accurate GPS. Stand still in the open.' : msg}
              {state && !playing && <div>{state.phase === 'end' && 'Match over. '}{[{ id: 'me', name: 'You', score: you.score }, ...state.others].sort((x, y) => y.score - x.score).map((p) => `${p.name} ${p.score}`).join(' · ')}<br />{state.others.length + 1} of 20 players. {state.host ? '' : 'Waiting for the host to start.'}</div>}
              {state && !playing && state.host && <button type="button" className="btn-primary" disabled={!state.others.length} onClick={() => socket.emit('tag:start')}>Start 5 minute match</button>}
            </div>
            <div className="shoot-left">
              <button type="button" onClick={pause}>{paused ? 'Resume' : 'Pause'}</button>
              <button type="button" onClick={exit}>Exit</button>
              <button type="button" disabled={!you?.medkits || you.health >= 100} onClick={() => socket.emit('tag:heal')}>Medkit {you?.medkits ?? 0}</button>
            </div>
            <button type="button" className="shoot-fire" disabled={!playing || paused || !!you?.down} onClick={fire}>Fire</button>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
