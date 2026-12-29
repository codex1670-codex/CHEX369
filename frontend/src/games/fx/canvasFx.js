// Bloom + colour grading for the 2D canvas games. Draws a WebGL copy exactly over the game canvas.
// The game canvas itself is untouched, so input and game logic stay the same.
import { fxLevel } from './quality.js';

const VERT = 'attribute vec2 p; varying vec2 v; void main(){ v=p*0.5+0.5; gl_Position=vec4(p,0.0,1.0); }';
const FRAG = `precision mediump float; uniform sampler2D t; uniform vec2 px; varying vec2 v;
vec3 bright(vec2 uv){ vec3 c=texture2D(t,uv).rgb; return c*smoothstep(0.45,0.9,max(c.r,max(c.g,c.b))); }
void main(){
  vec3 c=texture2D(t,v).rgb, glow=vec3(0.0);
  for(int i=0;i<8;i++){ float a=float(i)*0.7854; vec2 d=vec2(cos(a),sin(a))*px;
    glow+=bright(v+d*3.0)+bright(v+d*8.0)*0.6; }
  c+=glow/12.8*0.75;
  float l=dot(c,vec3(0.2126,0.7152,0.0722));
  c=mix(vec3(l),c,1.15); c=(c-0.5)*1.06+0.5;
  c*=1.0-0.3*smoothstep(0.4,0.8,distance(v,vec2(0.5)));
  gl_FragColor=vec4(c,1.0);
}`;

export function attachCanvasFx(source) {
  if (!source || fxLevel() === 'off' || !window.WebGLRenderingContext) return () => {};
  const out = document.createElement('canvas');
  const gl = out.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) return () => {};
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return () => {};
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  out.className = 'gx-canvasfx';
  out.setAttribute('aria-hidden', 'true');
  const parent = source.parentElement;
  if (parent && getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  source.insertAdjacentElement('afterend', out);
  const px = gl.getUniformLocation(prog, 'px');

  let raf = 0, box = '';
  const frame = () => {
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    const w = source.clientWidth, h = source.clientHeight;
    const next = [source.offsetLeft + source.clientLeft, source.offsetTop + source.clientTop, w, h].join();
    if (next !== box) {
      box = next;
      const [x, y] = next.split(',');
      Object.assign(out.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
      out.width = source.width; out.height = source.height;
      gl.viewport(0, 0, out.width, out.height);
      gl.uniform2f(px, 1 / source.width, 1 / source.height);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); out.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
}
