// CHEX369 arenas: live camera held sideways, GPS positions, compass aim. The server decides everything.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { connectSocket } from '../socket.js';
import { cameraHeading, turnTo } from './geoRules.js';
import Blaster from './Blaster.jsx';
import ArScene from './ArScene.jsx';
import { watchForPhone } from './phoneDetect.js';

const LOOT = { medkit: ['🩹', 'Medkit'], coin: ['🪙', 'Coin'], storm: ['🔫', 'Storm rifle'], lance: ['🎯', 'Lance sniper'] };
const GUN = { pulse: 'Pulse', storm: 'Storm', lance: 'Lance' };

function tone(ctx, from, to) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = 'square'; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + .15);
  g.gain.setValueAtTime(.08, t); g.gain.exponentialRampToValueAtTime(.001, t + .15);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .15);
}
export default function TagArena({ mode, onClose }) {
  const root = useRef(null), video = useRef(null);
  const ref = useRef({ pos: null, paused: false, code: null });
  const [on, setOn] = useState(false);
  const [safe, setSafe] = useState(false);
  const [code, setCode] = useState('');
  const [radius, setRadius] = useState(60);
  const [size, setSize] = useState(2);
  const [s, setState] = useState(null);
  const [heading, setHeading] = useState(null);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('');
  const [shot, setShot] = useState(0);
  const [hits, setHits] = useState(0);
  const [phone, setPhone] = useState(false);
  const [detector, setDetector] = useState('loading'); // loading | ready | failed
  const orient = useRef(null); // latest phone angles, read every frame by the 3D layer
  const socket = useRef(connectSocket()).current;

  const stop = () => {
    const r = ref.current;
    r.stream?.getTracks().forEach((t) => t.stop());
    if (r.watch !== undefined) navigator.geolocation.clearWatch(r.watch);
    clearInterval(r.timer);
    if (r.turn) { window.removeEventListener('deviceorientationabsolute', r.turn); window.removeEventListener('deviceorientation', r.turn); }
    r.wake?.release().catch(() => {}); r.audio?.close();
    window.screen.orientation?.unlock?.();
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    socket.emit('tag:leave');
    ref.current = { pos: null, paused: false, code: null };
  };
  useEffect(() => {
    const state = (v) => { ref.current.code = v.code; setState(v); };
    const again = () => { if (ref.current.code) socket.emit('tag:join', ref.current.code, (r) => r?.error && setMsg(r.error)); };
    const hide = () => { if (document.hidden && ref.current.stream) { ref.current.paused = true; setPaused(true); socket.emit('tag:pos', { paused: true }); } };
    socket.on('tag:state', state); socket.on('connect', again); document.addEventListener('visibilitychange', hide);
    return () => { socket.off('tag:state', state); socket.off('connect', again); document.removeEventListener('visibilitychange', hide); stop(); };
  }, []);
  useEffect(() => { if (on && video.current) { video.current.srcObject = ref.current.stream; video.current.play().catch(() => {}); } }, [on]);
  useEffect(() => {
    if (!on) return undefined;
    setDetector('loading'); setPhone(false);
    return watchForPhone(video.current, setPhone, () => setDetector('ready'), () => setDetector('failed'));
  }, [on]);
  const hurtKey = s ? s.you.health + s.you.shield : 150;

  async function enter(join) {
    setMsg('');
    try {
      if (window.DeviceOrientationEvent?.requestPermission) await window.DeviceOrientationEvent.requestPermission();
      await root.current.requestFullscreen?.().catch(() => {});
      window.screen.orientation?.lock?.('landscape').catch(() => {});
      const r = ref.current;
      r.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      r.audio = window.AudioContext ? new AudioContext() : null;
      navigator.wakeLock?.request('screen').then((w) => { r.wake = w; }).catch(() => {});
      r.turn = (e) => {
        let h = null;
        if (e.webkitCompassHeading != null) h = (e.webkitCompassHeading + (window.screen.orientation?.angle || window.orientation || 0) + 360) % 360;
        else if (e.absolute && e.alpha != null) h = cameraHeading(e.alpha, e.beta, e.gamma);
        if (h == null) return;
        if (e.beta != null) orient.current = { alpha: e.webkitCompassHeading != null ? 360 - e.webkitCompassHeading : e.alpha, beta: e.beta, gamma: e.gamma };
        r.heading = h;
        // the text and radar need far fewer updates than the 3D layer
        if (performance.now() - (r.drawn || 0) > 80) { r.drawn = performance.now(); setHeading(h); }
      };
      window.addEventListener('deviceorientationabsolute', r.turn);
      window.addEventListener('deviceorientation', r.turn);
      r.watch = navigator.geolocation.watchPosition(
        (p) => { r.pos = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, speed: p.coords.speed || 0 }; },
        () => setMsg('Location is not available. Allow it and turn on GPS.'), { enableHighAccuracy: true, maximumAge: 1000 });
      r.timer = setInterval(() => socket.emit('tag:pos', r.paused ? { paused: true } : r.pos || {}), 1000);
      const answer = (res) => { if (res?.error) { stop(); setOn(false); setState(null); setMsg(res.error); } };
      setOn(true);
      if (join) socket.emit('tag:join', code, answer); else socket.emit('tag:create', { mode, size, radius }, answer);
    } catch { stop(); setMsg('Camera permission was not given, or no camera was found.'); }
  }
  const exit = () => { stop(); setOn(false); setState(null); setPaused(false); setMsg(''); };
  const fire = () => {
    if (paused) return;
    if (!phone) return;
    socket.emit('tag:fire', ref.current.heading ?? null, phone, (res) => {
      if (!res) return;
      if (res.why && res.why.startsWith('Your GPS')) return setMsg(res.why);
      setShot((n) => n + 1); tone(ref.current.audio, 800, 100); navigator.vibrate?.(30);
      if (res.hit) { setHits((n) => n + 1); tone(ref.current.audio, 300, 1200); }
      setMsg(!res.hit ? res.why : res.down ? `You deactivated ${res.hit}` : `Hit ${res.hit} −${res.damage} HP. ${res.left} left`);
    });
  };

  const you = s?.you, playing = s?.phase === 'play', team = mode === 'team';
  const near = playing && you.gps ? [...s.items].sort((a, b) => a.distance - b.distance).find((i) => i.distance <= you.reach) : null;
  const downed = playing ? s.others.find((o) => o.mate && o.down && o.distance !== null && o.distance <= you.reach) : null;
  const outside = you?.zone && you.zone.distance > s.radius;
  // who a shot would count against: the nearby opponent closest to where you face
  const angle = (o) => (heading == null ? 0 : Math.abs(turnTo(o.bearing, heading)));
  const locked = playing && phone ? s.others.filter((o) => o.near).sort((a, b) => angle(a) - angle(b) || a.distance - b.distance)[0] : null;
  const turnWord = (b) => { const t = turnTo(b, heading ?? 0); return heading == null ? '' : Math.abs(t) < 30 ? 'ahead' : t > 0 ? 'to your right' : 'to your left'; };
  const dot = (o, color, key, r = 3) => { const a = ((o.bearing - (heading || 0)) * Math.PI) / 180, d = Math.min(42, (o.distance / s.radius) * 42); return <circle key={key} cx={Math.sin(a) * d} cy={-Math.cos(a) * d} r={r} fill={color} />; };

  return createPortal(
    <div ref={root} className="ar-root shoot" data-noswipe>
      {!on ? (
        <div className="ar-card glass-card">
          <h2>{team ? 'Duo and Squad Arena' : 'Battle Arena'}</h2>
          <p>{team ? 'Teams against teams. Revive fallen teammates.' : 'Everyone for themselves.'} Up to 20 players. Hold your phone sideways.</p>
          <p>Play only with people you know, in a safe open ground. Keep away from roads, water and private property. Walk, do not run.</p>
          <p>Players in your arena see your name, distance and direction. Your camera is never sent.</p>
          <label><input type="checkbox" checked={safe} onChange={(e) => setSafe(e.target.checked)} /> I am in a safe place and agree to share my position</label>
          {msg && <p role="alert">{msg}</p>}
          <label className="arena-pick">Play range {radius} m<input type="range" min="30" max="200" step="10" value={radius} onChange={(e) => setRadius(Number(e.target.value))} /></label>
          {team && <label className="arena-pick">Team size<select value={size} onChange={(e) => setSize(Number(e.target.value))}><option value={2}>Duo</option><option value={4}>Squad of 4</option></select></label>}
          <button type="button" className="btn-primary" disabled={!safe} onClick={() => enter(false)}>Create as leader</button>
          <label className="arena-pick">Arena code <input value={code} maxLength={6} inputMode="numeric" onChange={(e) => setCode(e.target.value)} /></label>
          <button type="button" className="btn-ghost" disabled={!safe || code.length !== 6} onClick={() => enter(true)}>Join arena</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Back to games</button>
        </div>
      ) : (
        <>
          <video ref={video} className="geo-video" playsInline muted />
          <div className={`shoot-hud${outside ? ' tag-out' : ''}`}>
            {playing && !paused && <ArScene items={s.items} others={s.others} shot={shot} hits={hits} orient={orient} />}
            <div className="shoot-top">
              <span>● Live · {s?.code}</span>
              {you && <><span>❤ {you.health}<progress max="100" value={you.health} /></span><span>🪙 {you.coins}</span><span>Score {you.score}</span></>}
              {playing && <span>{Math.floor(s.left / 60)}:{String(s.left % 60).padStart(2, '0')}</span>}
            </div>
            <div className={`shoot-cross${locked ? ' locked' : ''}`} aria-hidden="true">⊕</div>
            {locked && <div className="tag-lock">Phone detected · {locked.name}<progress max="100" value={locked.health} />♥ {locked.health}</div>}
            {playing && <Blaster shot={shot} hits={hits} />}
            {hurtKey < 150 && <i key={hurtKey} className="pov-hurt" aria-hidden="true" />}
            {playing && you.zone && (
              <svg className="tag-radar" viewBox="-45 -45 90 90" role="img" aria-label="Radar">
                <circle r="44" fill="rgba(0,0,0,.5)" stroke="#c77dff" /><circle r="3" fill="#fff" />
                {s.items.map((i) => dot(i, '#ffd166', i.id, 2))}
                {s.others.map((o) => o.bearing !== null && dot(o, o.mate ? '#4ade80' : '#ff3b6b', o.id))}
                {dot(you.zone, '#4cc9f0', 'zone', 4)}
              </svg>
            )}
            <div className="tag-info" role="status">
              {detector === 'failed' && playing ? 'Phone detector did not load. Check the internet, then Exit and rejoin.' : detector === 'loading' && playing ? 'Loading phone detector…' : paused ? 'Paused: you are hidden' : you?.down ? `Deactivated. Back in ${you.down} s` : outside ? `Outside the range! Go back ${you.zone.distance - s.radius} m ${turnWord(you.zone.bearing)}` : you && !you.gps ? 'Waiting for accurate GPS. Stand in the open.' : msg}
              {s && !playing && <div>{s.phase === 'end' && <b>Match over. </b>}{[you, ...s.others].sort((a, b) => b.score - a.score).map((p) => `${p.team !== null ? `Team ${p.team + 1} ` : ''}${p.name} ${p.score}`).join(' · ')}<br />{s.others.length + 1} of 20 players · range {s.radius} m{team && ` · teams of ${s.size}`}{!s.host && ' · waiting for the leader'}</div>}
              {s && !playing && s.host && <button type="button" className="btn-primary" onClick={() => socket.emit('tag:start', (r) => setMsg(r?.error || ''))}>Start 7 minute match here</button>}
            </div>
            {near && !you.down && !paused && <button type="button" className="tag-pick" onClick={() => socket.emit('tag:pick', near.id, (r) => setMsg(r?.error || `Picked up ${LOOT[near.type][1]}`))}>Pick {LOOT[near.type][0]} {LOOT[near.type][1]}</button>}
            {downed && !near && <button type="button" className="tag-pick" onClick={() => socket.emit('tag:revive', downed.id)}>Revive {downed.name}</button>}
            <div className="shoot-left">
              <button type="button" onClick={() => { ref.current.paused = !paused; setPaused(!paused); }}>{paused ? 'Resume' : 'Pause'}</button>
              <button type="button" onClick={exit}>Exit</button>
              <button type="button" disabled={!playing || !you?.medkits || you.health >= 100} onClick={() => socket.emit('tag:heal')}>Medkit {you?.medkits ?? 0}</button>
            </div>
            {playing && <button type="button" className="shoot-fire" disabled={paused || !!you.down || !phone} onClick={fire}>Fire<small>{GUN[you.gun]} {you.ammo ?? '∞'}</small></button>}
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
