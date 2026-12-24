// CHEX369 Snapshot: live camera filters drawn with WebGL. One shader, one row of settings per filter.
// c contrast, s saturation, e exposure, f fade, sh shadow tint, hi highlight tint, b bloom, g grain,
// v vignette, r RGB split, l scan lines, fl flash, hz haze, p floating 3D lights, m 1 glitch 2 prism 3 mirror
const P = (name, o = {}) => ({ name, ...o });
export const FILTERS = {
  none: P('Original'),
  y2016: P('2016', { c: .92, s: .9, f: .09, sh: [.09, 0, .06], hi: [1.06, .96, .98], b: .35, g: .06, v: .25 }),
  golden: P('Golden', { s: 1.1, e: 1.04, sh: [.05, .015, -.02], hi: [1.12, 1.01, .82], b: .3, v: .22, p: .25 }),
  vhs: P('VHS', { c: .95, s: 1.15, f: .06, sh: [.03, 0, .05], g: .12, r: .006, l: .22, v: .3, stamp: 'vhs' }),
  dream: P('Dream', { c: .86, s: .9, f: .08, sh: [.08, .03, .14], hi: [1.04, .95, 1.06], b: .55, hz: .14, p: .6 }),
  noir: P('Noir', { c: 1.45, s: 0, g: .11, v: .5 }),
  neon: P('Neon', { c: 1.18, s: 1.3, sh: [.08, -.02, .2], hi: [1.02, .88, 1.18], b: .45, r: .005, v: .35, p: .7 }),
  y2k: P('Y2K Digicam', { c: 1.18, s: 1.08, sh: [-.02, .01, .07], fl: .45, g: .09, v: .35, stamp: 'date' }),
  kodak: P('Kodak Film', { c: 1.05, s: .95, f: .06, sh: [.08, .03, -.02], hi: [1.06, 1, .9], g: .11, v: .25 }),
  cinema: P('Cinematic', { c: 1.3, s: .95, e: .95, sh: [-.07, .04, .09], hi: [1.14, .99, .83], v: .55 }),
  glow: P('Soft Glow', { c: .9, e: 1.05, f: .04, b: .7, hz: .08, p: .3 }),
  forest: P('Forest', { c: 1.08, sh: [-.02, .05, 0], hi: [.93, 1.07, .9], v: .25 }),
  ocean: P('Ocean', { s: 1.05, sh: [-.03, .03, .1], hi: [.88, 1.02, 1.12] }),
  sunset: P('Sunset', { c: 1.08, s: 1.2, sh: [.08, -.01, .05], hi: [1.16, .92, .82], v: .25 }),
  cream: P('Cream', { c: .9, s: .82, f: .08, hi: [1.06, 1.02, .92] }),
  mocha: P('Mocha', { s: .55, f: .05, sh: [.07, .03, 0], hi: [1.04, .94, .83], v: .3 }),
  lavender: P('Lavender', { c: .92, s: .85, f: .06, sh: [.06, .03, .13], hi: [1.02, .96, 1.1], b: .2 }),
  polaroid: P('Polaroid', { c: .9, s: .85, f: .1, sh: [0, .03, .04], hi: [1.06, 1.02, .9], g: .05, stamp: 'frame' }),
  film90: P('90s Film', { c: 1.08, s: 1.12, f: .05, sh: [0, .04, .02], g: .09, v: .3, stamp: 'date' }),
  glitch: P('Glitch', { c: 1.1, r: .012, l: .1, m: 1 }),
  prism: P('Prism', { s: 1.15, b: .25, m: 2 }),
  mirror: P('Mirror', { m: 3 }),
  clarendon: P('Clarendon', { c: 1.2, s: 1.3, sh: [-.02, .02, .06] }),
  valencia: P('Valencia', { c: 1.06, e: 1.06, f: .07, hi: [1.08, 1, .9] }),
  gingham: P('Gingham', { c: .9, s: .75, e: 1.05, f: .1, sh: [.02, .02, .05] }),
  juno: P('Juno', { c: 1.12, s: 1.35, hi: [1.07, 1.03, .92] }),
};
export const FILTER_GROUPS = {
  Snapshot: ['y2016', 'golden', 'vhs', 'dream', 'noir', 'neon'],
  Trending: ['y2k', 'kodak', 'cinema', 'glow'],
  Nature: ['forest', 'ocean', 'sunset'],
  Aesthetic: ['cream', 'mocha', 'lavender'],
  Retro: ['polaroid', 'film90', 'vhs'],
  Creative: ['glitch', 'prism', 'mirror'],
  Photography: ['clarendon', 'valencia', 'gingham', 'juno'],
};

const VS = 'attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}';
const FS = `precision mediump float;
varying vec2 v;uniform sampler2D tex,over;uniform vec2 crop,px;uniform float t,amt,c,s,e,f,b,g,vg,r,l,fl,hz,p,m;uniform vec3 sh,hi;
float h(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}
vec3 cam(vec2 q){return texture2D(tex,(q-.5)*crop+.5).rgb;}
void main(){
 vec2 q=v;
 if(m==3.&&q.x>.5)q.x=1.-q.x;
 if(m==1.){float row=floor(q.y*24.),k=floor(t*8.);if(h(vec2(row,k))>.86)q.x+=(h(vec2(k,row))-.5)*.12;}
 vec3 col=cam(q);
 if(r>0.){vec2 d=vec2(r*(1.+.3*sin(t*3.)),0.);col.r=cam(q+d).r;col.b=cam(q-d).b;}
 if(m==2.){vec2 d=(q-.5)*.07;col=vec3(cam(q+d).r,col.g,cam(q-d).b);col=mix(col,cam((q-.5)*.9+.5+vec2(.06*sin(t),0.)),.25);}
 vec3 raw=cam(v);
 if(b+hz>0.){vec3 sum=vec3(0.);for(int i=0;i<12;i++){float an=float(i)*.5236,rad=(mod(float(i),2.)+1.)*7.;sum+=cam(q+vec2(cos(an),sin(an))*rad*px);}sum/=12.;
  col=1.-(1.-col)*(1.-max(sum-.4,0.)*b*1.4);col=mix(col,sum,b*.25);}
 col*=e;col=(col-.5)*c+.5;
 float y=dot(col,vec3(.299,.587,.114));col=mix(vec3(y),col,s);
 col+=sh*(1.-smoothstep(0.,.7,y));col*=mix(vec3(1.),hi,smoothstep(.25,.9,y));
 col=col*(1.-f)+f;col=mix(col,vec3(1.,.93,.97),hz);
 float d=distance(v,vec2(.5));
 col*=1.+fl*(1.-smoothstep(0.,.65,d));col*=1.-vg*smoothstep(.3,.75,d);
 for(int i=0;i<14;i++){float n=float(i),z=.4+h(vec2(n,3.));
  vec2 o=vec2(h(vec2(n,1.))+.04*sin(t*z+n),fract(h(vec2(n,2.))+t*.025*z));
  float dd=length((v-o)*vec2(px.y/px.x,1.));col+=p*.22*z*(1.-smoothstep(.004*z,.022*z,dd))*mix(vec3(1.,.8,.9),hi,.5);}
 col*=1.-l*step(.5,fract(v.y/px.y/4.+t*2.));
 col+=(h(floor(v/px/2.)+fract(t))-.5)*g;
 col=mix(raw,col,amt);
 vec4 o=texture2D(over,v);gl_FragColor=vec4(mix(col,o.rgb,o.a),1.);
}`;

function drawStamp(cv, kind) {
  const x = cv.getContext('2d'), w = cv.width, ht = cv.height, u = Math.min(w, ht);
  x.clearRect(0, 0, w, ht);
  if (!kind) return;
  const d = new Date(), two = (n) => String(n).padStart(2, '0');
  if (kind === 'frame') {
    const s = u * .045;
    x.fillStyle = '#f6f2e8';
    x.fillRect(0, 0, w, s); x.fillRect(0, 0, s, ht); x.fillRect(w - s, 0, s, ht); x.fillRect(0, ht - s * 4, w, s * 4);
    return;
  }
  x.font = `bold ${Math.round(u * .045)}px "Courier New", monospace`;
  x.shadowColor = '#000'; x.shadowBlur = 4;
  if (kind === 'vhs') {
    x.fillStyle = '#fff';
    x.fillText('PLAY ▶', u * .07, ht * .16);
    x.fillText(`${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`, u * .07, ht * .68);
    x.fillText(d.toDateString().slice(4).toUpperCase(), u * .07, ht * .72);
  } else {
    x.fillStyle = '#ff9a1f'; x.textAlign = 'right';
    x.fillText(`'${String(d.getFullYear()).slice(2)} ${two(d.getMonth() + 1)} ${two(d.getDate())}`, w - u * .07, ht * .72);
    x.textAlign = 'left';
  }
}

export function createFxRenderer(canvas) {
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
  if (!gl) return null;
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const [video, over] = [0, 1].map((i) => {
    const tx = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tx);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return tx;
  });
  const U = (n) => gl.getUniformLocation(prog, n);
  gl.uniform1i(U('over'), 1);
  const stamp = document.createElement('canvas');
  let stampKey = '';
  return {
    draw(src, id, { zoom = 1, amt = 1, lock = false } = {}) {
      const vw = src.videoWidth, vh = src.videoHeight;
      if (!vw) return;
      const F = FILTERS[id] || FILTERS.none;
      // Output has the screen's shape, so the saved shot matches the preview. Long edge capped at 1920.
      if (!lock) {
        const ar = (canvas.clientWidth || vw) / (canvas.clientHeight || vh);
        let w = Math.min(vw, vh * ar), ht = w / ar;
        const k = Math.min(1, 1920 / Math.max(w, ht));
        w = Math.round(w * k / 2) * 2; ht = Math.round(ht * k / 2) * 2;
        if (canvas.width !== w || canvas.height !== ht) { canvas.width = w; canvas.height = ht; }
      }
      const w = canvas.width, ht = canvas.height, cover = Math.max(w / vw, ht / vh);
      gl.viewport(0, 0, w, ht);
      const key = `${F.stamp}-${w}x${ht}-${Math.floor(Date.now() / 1000)}`;
      if (key !== stampKey) {
        stampKey = key; stamp.width = w; stamp.height = ht; drawStamp(stamp, F.stamp);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, over);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, stamp);
      }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, video);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
      gl.uniform2f(U('crop'), w / (vw * cover * zoom), ht / (vh * cover * zoom));
      gl.uniform2f(U('px'), 1 / w, 1 / ht);
      const set = { t: (performance.now() / 1000) % 1000, amt, c: F.c ?? 1, s: F.s ?? 1, e: F.e ?? 1, f: F.f || 0, b: F.b || 0, g: F.g || 0, vg: F.v || 0, r: F.r || 0, l: F.l || 0, fl: F.fl || 0, hz: F.hz || 0, p: F.p || 0, m: F.m || 0 };
      for (const n in set) gl.uniform1f(U(n), set[n]);
      gl.uniform3fv(U('sh'), F.sh || [0, 0, 0]); gl.uniform3fv(U('hi'), F.hi || [1, 1, 1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
