// Le fond vivant de la première ouverture : une couleur liquide, et deux écrans de verre qui la déforment.
// Tout est calculé par la carte graphique. Rien ne tourne une fois l'écran fermé, ni quand la fenêtre est cachée.
import { useEffect, useRef } from 'react';

const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
const FRAG = `
precision highp float;
uniform vec2 uSize; uniform float uPx, uTime, uOpen, uText, uBack; uniform vec2 uFoot; uniform vec2 uMouse;
uniform vec4 uSee, uShow; uniform vec4 uOn; // présence de chaque écran, puis leur lumière

float box(vec2 p, vec4 b) { float r = min(30., b.w * .6); vec2 q = abs(p - b.xy) - b.zw + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }

// Des plis de soie : chaque passage tord le précédent
vec3 silk(vec2 p) {
  float t = uTime * .16; vec2 q = p;
  for (int i = 1; i < 6; i++) {
    float k = float(i);
    q += vec2(.62 / k * sin(k * 1.35 * q.y + t * (1.1 + k * .13) + k * 1.7), .62 / k * cos(k * 1.2 * q.x - t * 1.25 + k * 2.3));
  }
  return vec3(.5 + .5 * sin(q.x * 1.25 + q.y * .9), .5 + .5 * sin(q.y * 1.5 - q.x * .7 + 1.9), .5 + .5 * sin(q.x * 2.1 - q.y * 1.7 + t));
}
vec3 ink(vec3 s, float warm) {
  float w = smoothstep(.12, .88, s.x * .62 + warm);
  vec3 c = mix(vec3(.075, .085, .40), vec3(.36, .43, 1.), s.y * (1. - w));
  c = mix(c, vec3(.55, .07, .30), smoothstep(.25, .62, w));
  c = mix(c, vec3(1., .40, .26), smoothstep(.55, 1., w) * (.35 + .65 * s.y));
  return c + vec3(1., .62, .48) * pow(s.z, 7.) * .30 * (.4 + s.y);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y * uPx - gl_FragCoord.y) / uPx;
  float a = box(px, uSee), b = box(px, uShow);
  float inA = smoothstep(.8, -.8, a) * uOn.x, inB = smoothstep(.8, -.8, b) * uOn.y;
  // Le verre courbe ce qu'il y a derrière, surtout près des bords
  vec2 at = px;
  at += (uSee.xy - px) * inA * (.06 + .12 * exp(min(a, 0.) / 26.));
  at += (uShow.xy - px) * inB * (.06 + .12 * exp(min(b, 0.) / 26.));
  float m = min(uSize.x, uSize.y * 1.5);
  vec2 uv = (at - uSize * .5) / m * 3.3 + (uMouse - .5) * .22;
  vec3 s = silk(uv);
  float side = (px.x / uSize.x - .5) * .5;
  vec3 back = ink(s, side + .12);
  vec3 col = back * uBack + vec3(.012, .012, .03);
  float footA = smoothstep(uFoot.x - 120., uFoot.x + 6., px.y) * uText, footB = smoothstep(uFoot.y - 120., uFoot.y + 6., px.y) * uText;
  // Ombre portée des écrans
  col *= 1. - .55 * uOn.x * exp(-max(box(px - vec2(0., 26.), uSee), 0.) / 46.);
  col = mix(col, mix(ink(s, -.16) * uOn.z, vec3(.05, .05, .22) + ink(s, -.16) * .13, footA * .97), inA);
  col *= 1. - .5 * uOn.y * (1. - inB) * exp(-max(box(px - vec2(0., 26.), uShow), 0.) / 46.);
  col = mix(col, mix(ink(s, .13) * uOn.w, vec3(.20, .03, .11) + ink(s, .13) * .13, footB * .97), inB);
  // Comme dans le logo : là où ils se croisent, la lumière s'allume
  col = mix(col, vec3(1., .95, .94) * (.80 + .20 * s.y), inA * inB * .80 * (1. - .45 * footA));
  // Tranche du verre, éclairée par le haut
  float rim = inA * exp(min(a, 0.) / 1.3) * (1. - inB) + inB * exp(min(b, 0.) / 1.3);
  col += rim * vec3(.17, .16, .21);
  // Grain très fin : évite les bandes dans les dégradés
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 90.;
  gl_FragColor = vec4(col * uOpen, 1.);
}`;

// L'ouverture et le premier écran se suivent : le second reprend la couleur là où la première l'a laissée
let seen = -1e9, clock = 8, tick = 0;

/** Les deux écrans sont ceux du document (.see, .show). `light` : lumière du second, de 0 à 1. `back` : lumière du fond.
    `run` : le fond bouge. Sinon il ne coûte rien : une seule image est dessinée, puis une autre quand `kick` change. */
export function Fluide({ root, light = 1, back = .4, run = true, kick }) {
  const host = useRef(null), want = useRef({}), poke = useRef(() => {});
  want.current = { light, back, run };
  useEffect(() => {
    const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) { root.current.dataset.simple = ''; return; } // sans carte graphique : dégradé fixe et écrans unis, dans le style
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error('fluide', gl.getProgramInfoLog(prog)); return; }
    gl.useProgram(prog); host.current.append(canvas);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(['uSize', 'uPx', 'uTime', 'uOpen', 'uText', 'uBack', 'uFoot', 'uMouse', 'uSee', 'uShow', 'uOn'].map(n => [n, gl.getUniformLocation(prog, n)]));

    const again = performance.now() - seen < 500;
    let raf = 0, last = 0, words = 0, quality = 1, slow = 0, open = again || !want.current.run ? 1 : 0, W = 0, H = 0, px = 1;
    const aim = [.5, .5], mouse = [.5, .5], lit = [1, want.current.light], here = [open, open], foot = [1e5, 1e5];
    const size = () => {
      W = innerWidth; H = innerHeight; px = Math.min(devicePixelRatio, Math.sqrt(1.5e6 / (W * H))) * quality;
      canvas.width = Math.round(W * px); canvas.height = Math.round(H * px); gl.viewport(0, 0, canvas.width, canvas.height);
    };
    const alive = () => want.current.run && !document.hidden && document.hasFocus();
    const draw = now => {
      const moving = alive(), gap = now - last;
      raf = moving ? requestAnimationFrame(draw) : 0;
      if (moving && gap < 15) return; // 60 images par seconde suffisent, même sur un écran 144 Hz
      last = now;
      const dt = Math.min(.05, gap / 1000), near = k => (moving ? 1 - Math.exp(-dt * k) : 1); // à l'arrêt, tout est déjà à sa place
      // Petit PC : on calcule moins de points plutôt que de saccader
      if (moving && gap > 24 && gap < 200) { if (++slow > 20 && quality > .4) { quality *= .75; slow = 0; size(); } } else slow = Math.max(0, slow - .25);
      if (W !== innerWidth || H !== innerHeight) size();
      if (moving && tick !== now) { clock += dt; tick = now; }
      seen = now; open += (1 - open) * near(2.6);
      for (const i of [0, 1]) mouse[i] += (aim[i] - mouse[i]) * near(2);
      let text = 0;
      ['see', 'show'].forEach((name, i) => {
        const el = root.current?.querySelector('.' + name), r = el?.getBoundingClientRect(), t = el?.querySelector('h2, .say')?.getBoundingClientRect();
        if (r) gl.uniform4f(i ? u.uShow : u.uSee, r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2);
        if (t) { text = el.matches('.act') ? .7 : 1; foot[i] = t.y; } // petites cartes : on garde plus de couleur
        here[i] = !moving ? +!!r : r ? Math.min(1, here[i] + dt * 3) : Math.max(0, here[i] - dt * 4);
        lit[i] += ((i ? want.current.light : 1) * (moving && el?.matches(':hover, :focus-visible') ? 1.18 : 1) - lit[i]) * near(4);
      });
      words += (text - words) * near(5);
      gl.uniform2f(u.uSize, W, H); gl.uniform1f(u.uPx, px); gl.uniform1f(u.uTime, clock); gl.uniform1f(u.uOpen, open); gl.uniform1f(u.uText, words);
      gl.uniform1f(u.uBack, want.current.back); gl.uniform2f(u.uFoot, ...foot); gl.uniform2f(u.uMouse, ...mouse); gl.uniform4f(u.uOn, here[0], here[1], lit[0], lit[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const move = e => { aim[0] = e.clientX / W; aim[1] = e.clientY / H; };
    const wake = () => { cancelAnimationFrame(raf); if (!document.hidden) raf = requestAnimationFrame(draw); };
    size(); wake(); poke.current = wake;
    const on = [[window, 'pointermove', move], [window, 'resize', wake], [window, 'focus', wake], [document, 'visibilitychange', wake]];
    on.forEach(([t, e, f]) => t.addEventListener(e, f));
    return () => {
      cancelAnimationFrame(raf); poke.current = () => {}; on.forEach(([t, e, f]) => t.removeEventListener(e, f));
      gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove();
    };
  }, []);
  useEffect(() => { poke.current(); }, [run, light, back, kick]);
  return <div className="fluide" ref={host} aria-hidden="true" />;
}
