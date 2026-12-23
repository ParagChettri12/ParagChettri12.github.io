/* river.js: a falling blue current that flows around page elements.
 *
 * Any element with data-rock is a solid rectangle that the current goes around.
 *
 *   River.start(canvas)
 *   River.set({speed, turb, scale, orbit, calm})   change the current; it eases over
 *   River.scope(element)                           only rocks inside element count
 *   River.pause(true | false)
 *
 * Method: GPU particles advected through a vector field with fading trails, after
 *   fieldplay  (c) 2017-2026 Andrei Kashcha, MIT      github.com/anvaka/fieldplay
 *   webgl-wind (c) 2016 Mapbox, ISC                   github.com/mapbox/webgl-wind
 *   simplex noise (c) 2011 Ashima Arts, MIT           github.com/ashima/webgl-noise
 * See LICENSES.txt. The field is the curl of a stream function, so particles never
 * bunch up, and that function is constant along each rock, so nothing flows into it.
 */
(function () {
"use strict";
const MAX = 40, CELL = 4, PAD = 9;            // PAD: clear water kept around every box, in px

const QUAD = `#version 300 es
out vec2 uv;
void main(){ uv = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(uv*2.-1.,0,1); }`;

// Pass 1: velocity (xy) and distance to the nearest rock (z), on a coarse grid
const FIELD = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec2 size; uniform float time, scroll, speed, turb, scale, orbit;
uniform vec4 rock[${MAX}]; uniform float rad[${MAX}]; uniform int rocks;
uniform vec4 stir;                       // pointer: x, y, strength
vec3 mod289(vec3 x){return x-floor(x/289.)*289.;}
vec2 mod289(vec2 x){return x-floor(x/289.)*289.;}
vec3 permute(vec3 x){return mod289((x*34.+1.)*x);}
float snoise(vec2 v){
  const vec4 C=vec4(.211324865405187,.366025403784439,-.577350269189626,.024390243902439);
  vec2 i=floor(v+dot(v,C.yy)),x0=v-i+dot(i,C.xx),i1=x0.x>x0.y?vec2(1,0):vec2(0,1);
  vec4 x12=x0.xyxy+C.xxzz; x12.xy-=i1; i=mod289(i);
  vec3 p=permute(permute(i.y+vec3(0,i1.y,1))+i.x+vec3(0,i1.x,1));
  vec3 m=max(.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.); m*=m; m*=m;
  vec3 x=2.*fract(p*C.www)-1.,h=abs(x)-.5,a0=x-floor(x+.5);
  m*=1.79284291400159-.85373472095314*(a0*a0+h*h);
  vec3 g; g.x=a0.x*x0.x+h.x*x0.y; g.yz=a0.yz*x12.xz+h.yz*x12.yw;
  return 130.*dot(m,g);
}
float dist(vec2 p,int i){
  vec2 q=abs(p-rock[i].xy)-rock[i].zw+rad[i];
  return length(max(q,0.))+min(max(q.x,q.y),0.)-rad[i];
}
float psi(vec2 p,out float near){
  float wake=0.,wsum=0.,csum=0.,ring=0.; near=1e5;
  for(int i=0;i<${MAX};i++){ if(i>=rocks) break;
    float d=dist(p,i); near=min(near,d);
    float w=1./max(d*d,.25); wsum+=w; csum-=w*rock[i].x;
    vec2 q=p-rock[i].xy; float below=q.y-rock[i].w, u=q.x/(rock[i].z*1.1+10.);
    wake+=smoothstep(-110.,0.,below)*exp(-max(below,0.)/170.-u*u*u*u)*smoothstep(12.,70.,rock[i].z);
    ring+=(i%2==0?1.:-1.)*exp(-max(d,0.)/80.)*smoothstep(40.,120.,rock[i].z);
  }
  vec2 s=(p+vec2(0,scroll))/scale;
  float t=time;
  float n=26.*snoise(s/210.+vec2(0,-t*.10))+13.*snoise(s/118.+vec2(7.3,-t*.21))
         +6.*snoise(s/61.+vec2(-t*.05,-t*.34))+2.*snoise(s/29.+vec2(3.1,-t*.6));
  float free=-p.x+n*scale*turb*(1.+1.3*min(wake,1.5));
  float r=clamp(near/64.,0.,1.); r=r*(1.875+r*r*(-1.25+.375*r*r));
  float v=rocks>0?mix(csum/wsum,free,r):free;
  v+=orbit*95.*ring;
  vec2 e=p-stir.xy; v+=stir.z*exp(-dot(e,e)/7000.);
  return v*speed;
}
void main(){
  vec2 p=vec2(uv.x,1.-uv.y)*size; float d,x;
  float a=psi(p,d),b=psi(p+vec2(1,0),x),c=psi(p+vec2(0,1),x);
  vec2 v=vec2(c-a,a-b);
  v*=min(1.,speed*2.6/max(length(v),1e-3));
  o=vec4(v,d,1);
}`;

// Pass 2: move particles. State: position (xy), previous position (zw), in CSS px
const MOVE = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D state, field; uniform vec2 size; uniform float dt, shift, seed; uniform bool fresh;
float rand(vec2 c){ vec3 p=fract(vec3(c.xyx)*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
vec3 at(vec2 p){ return texture(field,vec2(p.x,size.y-p.y)/size).xyz; }
void main(){
  vec2 id=gl_FragCoord.xy; vec4 s=texelFetch(state,ivec2(id),0);
  vec2 p=s.xy-vec2(0,shift);
  vec3 f=at(p); vec2 q=p+dt*at(p+.5*dt*f.xy).xy;
  bool lost=fresh||q.x<-4.||q.x>size.x+4.||q.y<-4.||q.y>size.y+4.||rand(id+seed*917.)<.45*dt;
  if(at(q).z<0.) lost=true;
  if(lost){ q=vec2(rand(id+seed*331.),rand(id.yx+seed*577.+9.))*size; if(at(q).z<1.) q=vec2(-50); p=q; }
  o=vec4(q,p);
}`;

// Pass 3: each particle draws the short line it just travelled
const LINE = `#version 300 es
precision highp float;
uniform sampler2D state; uniform vec2 size; uniform int side; out float glow;
void main(){
  int i=gl_VertexID/2; vec4 s=texelFetch(state,ivec2(i%side,i/side),0);
  vec2 p=gl_VertexID%2==0?s.zw:s.xy, d=s.xy-s.zw;
  if(p.x<-20.) p=vec2(-999);
  glow=(.5+.5*fract(float(i)*.61803))/(.6+.75*length(d));   // fast water must not burn out
  gl_Position=vec4(p.x/size.x*2.-1.,1.-p.y/size.y*2.,0,1);
}`;
const INK = `#version 300 es
precision highp float; in float glow; out vec4 o; uniform float gain;
void main(){ o=vec4(glow*gain); }`;

const FADE = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D trail; uniform float keep, shift;
void main(){ vec2 p=uv-vec2(0,shift); o=(p.y<0.||p.y>1.)?vec4(0):max(texture(trail,p)*keep-.0004,0.); }`;

// Black, deep blue, azure, ice
const SHOW = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D trail; uniform float light;
void main(){
  float t=texture(trail,uv).r; t=t/(1.+.42*t);          // crowded narrow streams must not glare
  float a=1.-exp(-t*1.15);
  vec3 c=vec3(.010,.060,.25)*smoothstep(0.,.35,a)+vec3(.02,.19,.52)*smoothstep(.25,.85,a)+vec3(.34,.42,.24)*smoothstep(.8,1.,a);
  o=vec4(c*light,1);
}`;

let gl, canvas, prog = {}, field, fieldFb, state = [], trail = [], side = 0;
let W = 0, H = 0, dpr = 1, frame = 0, last = 0, lastScroll = 0, time = 40, fresh = true, slow = 0, density = 1;
let root = document, paused = false, raf = 0, settleTimer = 0;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const now = { speed: 60, turb: 1, scale: 1, orbit: 0, calm: 0 }, goal = { ...now };
const pointer = { x: -999, y: -999, push: 0, goal: 0 };
const boxes = new Float32Array(MAX * 4), radii = new Float32Array(MAX);

function compile(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace("[0]", ""); u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}

function target(w, h, fmt, filter) {
  const tex = gl.createTexture(), fb = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  return { tex, fb, w, h };
}
function drop(t) { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } }

function resize() {
  W = innerWidth; H = innerHeight;
  dpr = Math.min(devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  drop(field); field = target(Math.ceil(W / CELL), Math.ceil(H / CELL), gl.RGBA16F, gl.LINEAR);
  trail.forEach(drop); trail = [0, 1].map(() => target(canvas.width, canvas.height, gl.RGBA16F, gl.LINEAR));
  populate();
}
function populate() {
  side = Math.max(48, Math.round(Math.sqrt(W * H / 34 * density)));
  state.forEach(drop); state = [0, 1].map(() => target(side, side, gl.RGBA32F, gl.NEAREST));
  fresh = true;
}

function readRocks() {
  let n = 0;
  for (const el of root.querySelectorAll("[data-rock]")) {
    if (n === MAX) break;
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < -260 || r.top > H + 90) continue;
    const hx = r.width / 2 + PAD, hy = r.height / 2 + PAD;
    boxes.set([r.left + r.width / 2, r.top + r.height / 2, hx, hy], n * 4);
    radii[n++] = Math.min(hx, hy, 22);         // small enough that no corner of a picture sticks out
  }
  return n;
}

function use(pr, out) {
  gl.useProgram(pr.p);
  gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fb : null);
  gl.viewport(0, 0, out ? out.w : canvas.width, out ? out.h : canvas.height);
}
function bind(unit, t, loc) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform1i(loc, unit); }

function step(dt) {
  const y = scrollY, shift = y - lastScroll; lastScroll = y;
  for (const k in now) now[k] += (goal[k] - now[k]) * Math.min(1, dt * 1.8);
  pointer.goal *= Math.exp(-dt * 2.5); pointer.push += (pointer.goal - pointer.push) * Math.min(1, dt * 5);
  const speed = now.speed * (1 - .6 * now.calm);
  time += dt * (.35 + speed / 110);
  const n = readRocks();
  gl.disable(gl.BLEND);

  let p = prog.field; use(p, field);
  gl.uniform2f(p.u.size, W, H); gl.uniform1f(p.u.time, time); gl.uniform1f(p.u.scroll, y);
  gl.uniform1f(p.u.speed, speed); gl.uniform1f(p.u.turb, now.turb); gl.uniform1f(p.u.scale, now.scale); gl.uniform1f(p.u.orbit, now.orbit);
  gl.uniform4fv(p.u.rock, boxes); gl.uniform1fv(p.u.rad, radii); gl.uniform1i(p.u.rocks, n);
  gl.uniform4f(p.u.stir, pointer.x, pointer.y, pointer.push, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  p = prog.move; use(p, state[1]);
  bind(0, state[0], p.u.state); bind(1, field, p.u.field);
  gl.uniform2f(p.u.size, W, H); gl.uniform1f(p.u.dt, dt); gl.uniform1f(p.u.shift, shift);
  gl.uniform1f(p.u.seed, Math.random()); gl.uniform1i(p.u.fresh, fresh ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3); state.reverse(); fresh = false;

  p = prog.fade; use(p, trail[1]); bind(0, trail[0], p.u.trail);
  gl.uniform1f(p.u.keep, Math.exp(-dt * 1.55)); gl.uniform1f(p.u.shift, shift / H);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  p = prog.line; gl.useProgram(p.p); bind(0, state[0], p.u.state);
  gl.uniform2f(p.u.size, W, H); gl.uniform1i(p.u.side, side); gl.uniform1f(p.u.gain, .62 / Math.sqrt(density));
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.drawArrays(gl.LINES, 0, side * side * 2);
  gl.disable(gl.BLEND); trail.reverse();
}
function show() {
  const p = prog.show; use(p, null); bind(0, trail[0], p.u.trail);
  gl.uniform1f(p.u.light, 1 - .45 * now.calm);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function loop(t) {
  raf = 0;
  const gap = (t - last) / 1000; last = t;
  step(Math.min(Math.max(gap, .004), .034)); show();
  // Fewer particles on machines that cannot keep up
  if (++frame > 40) { slow = gap > .028 ? slow + 1 : Math.max(0, slow - .5); if (slow > 50 && density > .3) { density *= .65; slow = 0; frame = 0; populate(); } }
  run();
}
function moving() { return !paused && !still.matches && !document.hidden; }
function run() { if (!raf && moving()) raf = requestAnimationFrame(loop); }

// Paused or reduced motion: redraw a finished still whenever the page changes
function settle() {
  if (moving()) return;
  Object.assign(now, goal);
  for (let i = 0; i < 110; i++) step(.03);
  show();
}
function nudge() { clearTimeout(settleTimer); if (gl && !moving()) settleTimer = setTimeout(settle, 90); }

window.River = {
  start(el) {
    canvas = el;
    gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl || !gl.getExtension("EXT_color_buffer_float")) { gl = null; canvas.classList.add("no-river"); return false; }
    try {
      prog = { field: compile(QUAD, FIELD), move: compile(QUAD, MOVE), line: compile(LINE, INK), fade: compile(QUAD, FADE), show: compile(QUAD, SHOW) };
    } catch (e) { console.error(e); gl = null; canvas.classList.add("no-river"); return false; }
    gl.bindVertexArray(gl.createVertexArray());
    lastScroll = scrollY; resize();
    for (let i = 0; i < 45; i++) step(.03);
    show();
    let w = W;
    addEventListener("resize", () => { if (innerWidth !== w || Math.abs(innerHeight - H) > 120) { w = innerWidth; resize(); nudge(); } });
    addEventListener("scroll", nudge, { passive: true });
    document.addEventListener("visibilitychange", () => { last = performance.now(); run(); });
    still.addEventListener("change", () => { run(); nudge(); });
    addEventListener("pointermove", e => {
      if (e.pointerType === "touch") return;
      const dx = e.clientX - pointer.x; pointer.x = e.clientX; pointer.y = e.clientY;
      if (Math.abs(dx) < 300) pointer.goal = Math.max(-75, Math.min(75, pointer.goal + dx * .9));
    }, { passive: true });
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); gl = null; canvas.classList.add("no-river"); cancelAnimationFrame(raf); raf = 1; });
    last = performance.now(); run(); nudge();
    return true;
  },
  set(o) { Object.assign(goal, o); nudge(); },
  scope(el) { root = el || document; nudge(); },
  refresh() { nudge(); },                      // boxes moved: redraw if the river is still
  jump() { lastScroll = scrollY; },            // after a page swap: do not smear the trails
  pause(p) { paused = p; last = performance.now(); run(); nudge(); },
  get paused() { return paused; }, get still() { return still.matches; },
};
})();
