// Barry's "building" shape (15 Dec 2026): one world object becomes a finished storybook building.
// Walls, plinth, corner posts, a pitched roof with tile courses and barge boards, framed windows that light up after dark,
// a door with a step and a porch lantern, and optionally a shopfront, a striped awning and a smoking chimney.
// Everything is merged into one mesh per material, so a building costs about eight draw calls however many windows it has.
// index.html calls building(o, g, ctx) from make() and update(DAY) every frame. If this file fails to load, a building is drawn as a plain box.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const GLASS = new THREE.Color('#3d566e'), GLOW = new THREE.Color(1.12, .82, .42), DIM = new THREE.Color('#18212e');
const LIT = new THREE.MeshBasicMaterial({color: GLASS.clone()}), DARK = new THREE.MeshBasicMaterial({color: GLASS.clone()});
const LAMP_DAY = new THREE.Color('#f4e9c4'), LAMP = new THREE.MeshBasicMaterial({color: LAMP_DAY.clone()});   // porch lanterns: cream by day, glowing after dark
export function update(day) {                 // 1 = day, 0 = night; the windows come on as the lamps do
  const k = 1 - Math.min(1, Math.max(0, (day - .4) / .25));
  LIT.color.copy(GLASS).lerp(GLOW, k); DARK.color.copy(GLASS).lerp(DIM, k); LAMP.color.copy(LAMP_DAY).lerp(GLOW, k).multiplyScalar(1 + .5 * k);
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hex = c => '#' + c.getHexString();
const tone = (c, dl, ds = 0) => { const k = new THREE.Color(c), h = {}; k.getHSL(h); return hex(k.setHSL(h.h, clamp(h.s + ds, 0, 1), clamp(h.l + dl, .04, .96))); };
const safe = (c, d) => { try { const k = new THREE.Color(); if (typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c.trim())) { k.set(c.trim()); return hex(k); } } catch (e) {} return d; };
const hash = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
export const ROOFS = ['gable', 'hip', 'flat', 'lean'], FRONTS = ['house', 'shop', 'blank'];

// How tall the roof stands above the walls. filmcam.py mirrors this to frame the whole building.
export function roofHeight(o) {
  const w = Math.max(1.2, +o.w || 1.2), d = Math.max(1.2, +o.d || 1.2), roof = ROOFS.includes(o.roof) ? o.roof : 'gable';
  if (roof === 'flat') return .3;
  if (roof === 'lean') return clamp(d * .3, .5, 2.2);
  const span = roof === 'hip' ? Math.min(w, d) : ((o.ridge === 'z' || (o.ridge !== 'x' && d > w)) ? w : d);
  return clamp(span * .42, .7, 3.4);
}

export function building(o, g, ctx) {
  const {mat} = ctx, fin = (x, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(+x) ? +x : lo)),   // sizes he can change by hand: kept finite and within what the window loops can draw
        w = fin(o.w, 1.2, 80), d = fin(o.d, 1.2, 80), H = fin(o.h, 1.6, 40), y0 = -(Number.isFinite(+o.h) && +o.h ? +o.h : H) / 2;
  const storeys = clamp(Math.round(+o.storeys || H / 3), 1, 6), sh = H / storeys, s = clamp(Math.min(sh / 3, w / 3.6, d / 3.2), .5, 1.15);
  const wallC = safe(o.color, '#d9c7a3'), light = new THREE.Color(wallC).getHSL({}).l > .42;
  const trimC = safe(o.trim, light ? '#5b4334' : '#efe4cc'), roofC = safe(o.roofcolor, '#8a4a36'), accC = safe(o.accent, tone(roofC, -.06, .08));
  const roof = ROOFS.includes(o.roof) ? o.roof : 'gable', front = FRONTS.includes(o.front) ? o.front : 'house';
  const B = {}, put = (k, geo) => { (B[k] = B[k] || []).push(geo.index ? geo.toNonIndexed() : geo); return geo; };
  const box = (k, sx, sy, sz, x, y, z) => put(k, new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z));
  // a part on one of the four faces: u runs along the face, out is how far it stands proud of the wall
  const FACES = [{ry: 0, half: d / 2, len: w, front: true}, {ry: Math.PI, half: d / 2, len: w}, {ry: Math.PI / 2, half: w / 2, len: d}, {ry: -Math.PI / 2, half: w / 2, len: d}];
  const on = (f, k, sx, sy, sz, u, y, out) => put(k, new THREE.BoxGeometry(sx, sy, sz).translate(u, y, f.half + out + sz / 2).rotateY(f.ry));

  // walls
  put('wall', new RoundedBoxGeometry(w, H, d, 2, .05).translate(0, y0 + H / 2, 0));
  box('base', w + .14, .34 * s, d + .14, 0, y0 + .17 * s, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('trim', .2 * s, H, .2 * s, sx * (w / 2 - .06 * s), y0 + H / 2, sz * (d / 2 - .06 * s));
  for (let i = 1; i < storeys; i++) box('trim', w + .1, .1 * s, d + .1, 0, y0 + i * sh, 0);
  box('trim', w + .16, .14 * s, d + .16, 0, y0 + H - .07 * s, 0);

  const lift = fin(o.y, 0, 12);
  if (lift > .6) {                              // a building he has raised off the ground stands on stilts, so whatever he keeps underneath stays in view
    const px = w / 2 - .3 * s, pz = d / 2 - .3 * s, xs = w > 5.5 ? [-px, 0, px] : [-px, px];
    for (const x of xs) for (const z of [-pz, pz]) box('base', .26 * s, lift, .26 * s, x, y0 - lift / 2, z);
    box('base', w + .12, .18, d + .12, 0, y0 - .09, 0);
    for (const x of [-px, px]) put('base', new THREE.BoxGeometry(.1 * s, Math.hypot(lift, 2 * pz) * .98, .1 * s).rotateX(Math.atan2(2 * pz, lift)).translate(x, y0 - lift / 2, 0));   // a brace each side
    if (o.door !== false) { const n = Math.max(2, Math.ceil(lift / .23)), run = .3 * s;
      for (let i = 0; i < n; i++) box('base', .95 * s + .55 * s, .09, run, 0, y0 - (i + .5) * lift / n, d / 2 + .52 * s + (i + .5) * run);
      for (const sd of [-1, 1]) put('trim', new THREE.BoxGeometry(.07 * s, .07 * s, Math.hypot(lift, n * run)).rotateX(Math.atan2(lift, n * run)).translate(sd * (.95 * s + .55 * s) / 2, y0 - lift / 2 + .75 * s, d / 2 + .52 * s + n * run / 2)); }
  }
  const win = (f, u, y, ww, wh, key, shut) => {
    on(f, 'trim', ww + .2 * s, wh + .2 * s, .07, u, y, 0);
    on(f, hash(key) < (f.front ? .9 : .62) ? 'lit' : 'dark', ww, wh, .05, u, y, .05);   // most front windows are lit after dark
    on(f, 'trim', .06 * s, wh, .04, u, y, .09); on(f, 'trim', ww, .06 * s, .04, u, y + wh * .12, .09);
    on(f, 'trim', ww + .36 * s, .09 * s, .2 * s, u, y - wh / 2 - .1 * s, 0);
    if (shut) for (const sd of [-1, 1]) on(f, 'acc', ww * .34, wh, .05, u + sd * (ww / 2 + .1 * s + ww * .17), y, .02);
    if (f.front && o.flowers !== false) {
      const by = y - wh / 2 - .26 * s; on(f, 'base', ww + .1 * s, .17 * s, .2 * s, u, by, .05); on(f, 'plant', ww, .12 * s, .16 * s, u, by + .13 * s, .07);
      for (let i = 0; i < 4; i++) on(f, i % 2 ? 'bloomB' : 'bloomA', .11 * s, .11 * s, .11 * s, u + (i - 1.5) * ww * .24, by + .21 * s + (i % 2) * .03, .1 + (i % 2) * .03);
    }
  };
  const doorW = .95 * s, doorH = 2.05 * s;
  FACES.forEach((f, fi) => {
    for (let st = 0; st < storeys; st++) {
      const ground = st === 0, yc = y0 + st * sh + sh * .56, wh = Math.min(1.35 * s, sh * .5);
      if (f.front && ground && front !== 'house') continue;                  // the shopfront or the blank front is drawn below
      if (f.front && !ground && front === 'blank') continue;
      let slots = [];
      if (f.front && ground) {                                               // a door in the middle, windows either side of it
        const room = f.len / 2 - doorW / 2 - .5 * s, n = Math.max(0, Math.floor(room / (1.55 * s)));
        for (let i = 0; i < n; i++) for (const sd of [-1, 1]) slots.push(sd * (doorW / 2 + .45 * s + (i + .5) * room / n));
      } else { const n = Math.max(1, Math.floor((f.len - .6 * s) / (1.75 * s))); for (let i = 0; i < n; i++) slots.push((i + .5) / n * f.len - f.len / 2); }
      const gap = slots.length > 1 ? Math.abs(slots[1] - slots[0]) : f.len, ww = Math.min(.95 * s, f.len * .5);
      slots.forEach((u, i) => win(f, u, yc, ww, wh, `${o.id}|${fi}|${st}|${i}`, o.shutters !== false && (f.front || !ground) && gap > ww * 1.95 && f.len / 2 - Math.abs(u) > ww * 1.05));
    }
  });
  const F = FACES[0];
  if (o.door !== false) {
    on(F, 'trim', doorW + .22 * s, doorH + .14 * s, .08, 0, y0 + (doorH + .14 * s) / 2, 0);
    on(F, 'acc', doorW, doorH, .06, 0, y0 + doorH / 2, .05);
    on(F, 'trim', .07 * s, .07 * s, .06, doorW * .32, y0 + doorH * .48, .11);
    on(F, 'lit', doorW * .62, .26 * s, .03, 0, y0 + doorH * .84, .11);        // a little light over the door
    on(F, 'base', doorW + .7 * s, .14 * s, .5 * s, 0, y0 + .07 * s, 0);
    on(F, 'trim', .07 * s, .07 * s, .2 * s, doorW / 2 + .34 * s, y0 + doorH * .96, 0);
    on(F, 'lamp', .17 * s, .24 * s, .17 * s, doorW / 2 + .34 * s, y0 + doorH * .96 - .2 * s, .1 * s);   // porch lantern
    on(F, 'trim', .23 * s, .05 * s, .23 * s, doorW / 2 + .34 * s, y0 + doorH * .96 - .06 * s, .07 * s);
  }
  if (front === 'shop') {                                                     // two big panes, a stall riser, a fascia board
    const nodoor = o.door === false, pw = nodoor ? w / 2 - .34 * s : w / 2 - doorW / 2 - .62 * s, ph = 1.45 * s, py = y0 + .62 * s + ph / 2;
    if (pw > .5) for (const sd of [-1, 1]) {
      const u = sd * (nodoor ? pw / 2 + .05 * s : doorW / 2 + .3 * s + pw / 2);
      on(F, 'trim', pw + .18 * s, ph + .18 * s, .08, u, py, 0); on(F, 'lit', pw, ph, .05, u, py, .06);
      on(F, 'trim', .06 * s, ph, .04, u, py, .1); on(F, 'trim', pw, .06 * s, .04, u, py + ph * .28, .1);
      on(F, 'acc', pw + .18 * s, .5 * s, .1, u, y0 + .34 * s + .08 * s, 0);
    }
    on(F, 'acc', w * .94, .5 * s, .1, 0, y0 + Math.min(sh - .3 * s, 2.72 * s), .02);
  }
  const awn = o.awning === true || o.awning === 'true' ? '#b5403a' : safe(o.awning, front === 'shop' && o.awning !== false && o.awning !== 'false' ? '#b5403a' : null);
  if (awn) {                                                                  // striped canvas over the ground floor
    const aw = front === 'shop' ? w * .96 : Math.min(w * .9, doorW + 2.2 * s), n = Math.max(3, Math.round(aw / (.42 * s))), sw = aw / n, run = 1.15 * s, a = .38;
    const ay = y0 + Math.min(sh - .55 * s, 2.42 * s);
    for (let i = 0; i < n; i++) {
      const u = -aw / 2 + (i + .5) * sw, k = i % 2 ? 'awnB' : 'awnA';
      put(k, new THREE.BoxGeometry(sw, .05, run).rotateX(a).translate(u, ay - Math.sin(a) * run / 2, d / 2 + Math.cos(a) * run / 2));
      put(k, new THREE.BoxGeometry(sw, .2 * s, .04).translate(u, ay - Math.sin(a) * run - .08 * s, d / 2 + Math.cos(a) * run));
    }
  }

  // roof, built with its ridge along x and turned afterwards if the ridge runs front to back
  const R = [], rput = (k, geo) => { R.push([k, geo]); return geo; }, over = .34 * s, rh = roofHeight(o), t = .13;
  let turn = false;
  if (roof === 'gable') {
    turn = o.ridge === 'z' || (o.ridge !== 'x' && d > w);
    const span = turn ? w : d, len = turn ? d : w, a = Math.atan2(rh, span / 2), Ls = (span / 2 + over) / Math.cos(a), L = len + 2 * over;
    for (const sd of [-1, 1]) {
      const slab = (k, sx, sy, sz, q, lift, x = 0) => rput(k, new THREE.BoxGeometry(sx, sy, sz).rotateX(sd * a).translate(x, rh - q * Ls * Math.sin(a) + lift * Math.cos(a), sd * (q * Ls * Math.cos(a) + lift * Math.sin(a))));
      slab('roof', L, t, Ls, .5, t / 2);
      for (const q of [.24, .46, .68, .9]) slab('roof2', L + .02, .05, .1 * s, q, t + .02);
      for (const ex of [-1, 1]) slab('trim', .1 * s, .2 * s, Ls + .04, .5, t / 2 - .03, ex * (L / 2 + .02));   // barge boards
    }
    rput('roof2', new THREE.BoxGeometry(L + .08, .13, .26 * s).translate(0, rh + t + .02, 0));
    const tri = new THREE.Shape(); tri.moveTo(-span / 2, 0); tri.lineTo(span / 2, 0); tri.lineTo(0, rh); tri.closePath();
    rput('wall', new THREE.ExtrudeGeometry(tri, {depth: len, bevelEnabled: false}).translate(0, 0, -len / 2).rotateY(Math.PI / 2));
    if (rh > 1.1 * s) for (const ex of [-1, 1]) {                             // a small attic window in each gable end
      const ww = Math.min(.55 * s, span * .16), y = rh * .36;
      rput('trim', new THREE.BoxGeometry(.07, ww + .16 * s, ww + .16 * s).translate(ex * (len / 2 + .035), y, 0));
      rput(hash(o.id + '|attic|' + ex) < .6 ? 'lit' : 'dark', new THREE.BoxGeometry(.05, ww, ww).translate(ex * (len / 2 + .08), y, 0));
    }
  } else if (roof === 'hip') {
    const pyr = new THREE.ConeGeometry(1, rh, 4, 1).rotateY(Math.PI / 4).toNonIndexed(); pyr.scale((w / 2 + over) / Math.SQRT1_2, 1, (d / 2 + over) / Math.SQRT1_2); pyr.computeVertexNormals();
    rput('roof', pyr.translate(0, rh / 2 + .06, 0));
    rput('roof2', new THREE.BoxGeometry(w + 2 * over + .06, .1, d + 2 * over + .06).translate(0, .04, 0));
    rput('trim', new THREE.BoxGeometry(.16 * s, .34 * s, .16 * s).translate(0, rh + .2 * s, 0));
  } else if (roof === 'lean') {
    const a = Math.atan2(rh, d), Ls = (d + 2 * over) / Math.cos(a);
    rput('roof', new THREE.BoxGeometry(w + 2 * over, t, Ls).rotateX(a).translate(0, rh / 2 + t, 0));
    for (const q of [-.3, 0, .3]) rput('roof2', new THREE.BoxGeometry(w + 2 * over + .02, .05, .1 * s).rotateX(a).translate(0, rh / 2 + t + .09 - q * Ls * Math.sin(a), q * Ls * Math.cos(a)));
    const tri = new THREE.Shape(); tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(-d / 2, rh); tri.closePath();
    rput('wall', new THREE.ExtrudeGeometry(tri, {depth: w, bevelEnabled: false}).translate(0, 0, -w / 2).rotateY(-Math.PI / 2));
  } else {
    rput('roof2', new THREE.BoxGeometry(w + .3, .2, d + .3).translate(0, .1, 0));
    rput('roof', new THREE.BoxGeometry(w - .2, .12, d - .2).translate(0, .24, 0));
  }
  for (const [k, geo] of R) { if (turn) geo.rotateY(Math.PI / 2); put(k, geo.translate(0, y0 + H, 0)); }

  if (o.chimney === true || o.chimney === 'true') {
    const cw = .62 * s, ch = rh + .95 * s, cx = w * .27, cz = -d * .16, cy = y0 + H + ch / 2 - .15;
    box('brick', cw, ch, cw, cx, cy, cz); box('trim', cw + .16 * s, .12 * s, cw + .16 * s, cx, cy + ch / 2, cz);
    put('roof2', new THREE.CylinderGeometry(.13 * s, .16 * s, .3 * s, 10).translate(cx, cy + ch / 2 + .2 * s, cz));
    if (ctx.SMOKE && ctx.SMOKE.length < 10 && ctx.glowTex) {
      const pg = new THREE.BufferGeometry(), N = 18, arr = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { arr[i * 3] = (Math.random() - .5) * .3; arr[i * 3 + 1] = Math.random() * 4; arr[i * 3 + 2] = (Math.random() - .5) * .3; }
      pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const pts = new THREE.Points(pg, new THREE.PointsMaterial({map: ctx.glowTex, color: 0xd9d4cc, size: 1.1, transparent: true, opacity: .35, depthWrite: false}));
      pts.position.set(cx, cy + ch / 2 + .3 * s, cz); g.add(pts); ctx.SMOKE.push(pts);
    }
  }

  const M = {wall: mat(wallC, .9), base: mat(tone(wallC, light ? -.16 : -.05), .95), trim: mat(trimC, .8), acc: mat(accC, .7), roof: mat(roofC, .85), roof2: mat(tone(roofC, -.08), .85),
             brick: mat('#8c4a3a', .9), plant: mat('#4f9a3a', .9), bloomA: mat('#ff6f91', .8), bloomB: mat('#ffd23a', .8), lamp: LAMP, awnA: mat(awn || '#b5403a', .9), awnB: mat('#f3ead8', .9), lit: LIT, dark: DARK};
  let parts = 0;
  for (const k in B) {
    const geo = mergeGeometries(B[k], false); B[k].forEach(x => x.dispose()); if (!geo) continue;
    const m = new THREE.Mesh(geo, M[k]); m.castShadow = k !== 'lit' && k !== 'dark' && k !== 'lamp'; m.receiveShadow = m.castShadow; m.userData.part = k; g.add(m); parts++;
  }
  return parts;
}
