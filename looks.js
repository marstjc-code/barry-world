// Looks for Barry's village (15 Dec 2026). Storybook (toon) is the village's look since John picked it that day: index.html applies it unless ?style=off.
// ?style=golden and ?style=night are the other two. (The word is `style` because ?look= is already the camera's aim point.)
// Each look is lighting + sky + post-processing on top of the same village, plus scenery that exists only in the look (grass tufts, clouds, mist).
// Nothing he built is moved or removed and world.json is never touched.
//   toon    the village's look: storybook by day (stepped shading, ink outlines, bright sky), lantern night after dark (John, 15 Dec: "1", then "and 3 at night")
//   golden  golden-hour miniature: low warm sun, long shadows, haze, sun rays, tilt-shift
//   night   lantern night: deep blue, glowing lamps, ground mist, fireflies (open with &night=1 so the lamps are lit)
import * as THREE from 'three';
import {Pass, FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';

const VERT = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

// colour grade + vignette, in display space (after the viewer's own OutputPass)
const grade = o => new ShaderPass({
  uniforms: {tDiffuse: {value: null}, sat: {value: o.sat ?? 1}, con: {value: o.con ?? 1}, lift: {value: new THREE.Color(o.lift ?? '#000000')},
             gain: {value: new THREE.Color(o.gain ?? '#ffffff')}, vig: {value: o.vig ?? 0}, steps: {value: o.steps ?? 0}},
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse;uniform float sat,con,vig,steps;uniform vec3 lift,gain;varying vec2 vUv;
    void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,sat);c=(c-.5)*con+.5;c=c*gain+lift*(1.-l);
      if(steps>0.){c=floor(c*steps+.5)/steps;}
      vec2 d=vUv-.5;c*=1.-vig*smoothstep(.25,.85,length(d)*1.25);gl_FragColor=vec4(clamp(c,0.,1.),1.);}`});

// tilt-shift: keeps a horizontal band sharp and blurs above and below it, so the village reads as a miniature
const tilt = (dir, o) => new ShaderPass({
  uniforms: {tDiffuse: {value: null}, dir: {value: new THREE.Vector2(...dir)}, focus: {value: o.focus ?? .5}, band: {value: o.band ?? .18}, amt: {value: o.amt ?? 1}},
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse;uniform vec2 dir;uniform float focus,band,amt;varying vec2 vUv;
    void main(){float r=smoothstep(band,band+.38,abs(vUv.y-focus))*amt;vec3 c=vec3(0.);float w=0.;
      for(int i=-6;i<=6;i++){float f=float(i),g=exp(-f*f/18.);c+=texture2D(tDiffuse,vUv+dir*f*r*.0022).rgb*g;w+=g;}
      gl_FragColor=vec4(c/w,1.);}`});

// sun rays: bright pixels smeared away from the sun's place on screen
const rays = () => new ShaderPass({
  uniforms: {tDiffuse: {value: null}, sun: {value: new THREE.Vector2(.5, .7)}, amt: {value: 0}, tint: {value: new THREE.Color('#ffc890')}},
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse;uniform vec2 sun;uniform float amt;uniform vec3 tint;varying vec2 vUv;
    void main(){vec3 base=texture2D(tDiffuse,vUv).rgb;vec2 d=(vUv-sun)/40.*.92;vec2 p=vUv;float ill=1.;vec3 acc=vec3(0.);
      for(int i=0;i<40;i++){p-=d;vec3 s=texture2D(tDiffuse,clamp(p,0.,1.)).rgb;float b=smoothstep(.86,1.,dot(s,vec3(.3,.59,.11)));acc+=s*b*ill;ill*=.955;}
      float near=1.-smoothstep(0.,1.1,distance(vUv,sun));gl_FragColor=vec4(base+acc/40.*amt*tint*(.35+near),1.);}`});

// ink outlines: one extra draw of the scene as normals + depth, then edges where either jumps
class OutlinePass extends Pass {
  constructor(scene, cam, scale = 1) {
    super(); this.scene = scene; this.cam = cam; this.scale = scale;
    this.rt = new THREE.WebGLRenderTarget(4, 4, {minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});
    this.rt.depthTexture = new THREE.DepthTexture(4, 4); this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.normalMat = new THREE.MeshNormalMaterial();
    this.fsq = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: {tDiffuse: {value: null}, tNormal: {value: this.rt.texture}, tDepth: {value: this.rt.depthTexture}, res: {value: new THREE.Vector2(1, 1)},
                 near: {value: .1}, far: {value: 800}, ink: {value: new THREE.Color('#2a1d1a')}, thick: {value: 1.25}},
      vertexShader: VERT,
      fragmentShader: `#include <packing>
        uniform sampler2D tDiffuse,tNormal,tDepth;uniform vec2 res;uniform float near,far,thick;uniform vec3 ink;varying vec2 vUv;
        float dep(vec2 u){return -perspectiveDepthToViewZ(texture2D(tDepth,u).x,near,far);}
        void main(){vec2 e=thick/res;vec3 c=texture2D(tDiffuse,vUv).rgb;float d0=dep(vUv);vec3 n0=texture2D(tNormal,vUv).rgb;
          float dd=0.,nd=0.;
          vec2 o[4];o[0]=vec2(e.x,0.);o[1]=vec2(-e.x,0.);o[2]=vec2(0.,e.y);o[3]=vec2(0.,-e.y);
          for(int i=0;i<4;i++){dd+=abs(dep(vUv+o[i])-d0);nd+=distance(texture2D(tNormal,vUv+o[i]).rgb,n0);}
          float edge=max(smoothstep(.02,.06,dd/max(d0,1.)),smoothstep(.55,1.1,nd));
          edge*=1.-smoothstep(120.,260.,d0);                      // no scribble on the far hills
          gl_FragColor=vec4(mix(c,ink,edge*.9),1.);}`}));
    this.hide = []; this.tick = 0;
  }
  setSize(w, h) { const k = this.scale; this.rt.setSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))); this.fsq.material.uniforms.res.value.set(Math.round(w * k), Math.round(h * k)); }
  render(renderer, writeBuffer, readBuffer) {
    if (this.tick++ % 90 === 0) {            // things with no solid surface are left out of the ink pass
      this.hide = []; this.scene.traverse(o => { const m = o.material;
        if (o.isPoints || o.isSprite || o.isLine || o.userData.noInk || (m && !Array.isArray(m) && (m.transparent || m.side === THREE.BackSide || m.isShaderMaterial))) this.hide.push(o); });
    }
    const vis = this.hide.map(o => o.visible); this.hide.forEach(o => o.visible = false);
    const om = this.scene.overrideMaterial, bg = this.scene.background; this.scene.overrideMaterial = this.normalMat; this.scene.background = null;
    const sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt); renderer.setClearColor(0x8080ff, 1); renderer.clear(); renderer.render(this.scene, this.cam);
    renderer.shadowMap.autoUpdate = sh; this.scene.overrideMaterial = om; this.scene.background = bg; this.hide.forEach((o, i) => o.visible = vis[i]);
    const u = this.fsq.material.uniforms; u.tDiffuse.value = readBuffer.texture; u.near.value = this.cam.near; u.far.value = this.cam.far;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.fsq.render(renderer);
  }
}

function toonify(BW) {
  const steps = new THREE.DataTexture(new Uint8Array([70, 70, 70, 255, 150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 4, 1);
  steps.minFilter = steps.magFilter = THREE.NearestFilter; steps.needsUpdate = true;
  const ramp = new THREE.DataTexture(new Uint8Array(Array.from({length: 64}, (_, i) => { const v = Math.round(255 * i / 63); return [v, v, v, 255]; }).flat()), 64, 1);
  ramp.minFilter = ramp.magFilter = THREE.LinearFilter; ramp.needsUpdate = true;   // soft shading for the night: same cheap material, no cartoon bands
  let soft = false;
  const made = new Map();
  // sign faces glow a little by themselves; after dark, next to lit windows, that bloomed until the words could not be read, so they are held back
  const sign = t => { t.emissiveIntensity = soft ? .1 : 0; t.color.copy(t.userData.base).multiplyScalar(soft ? .6 : 1); };
  const conv = m => {
    if (!m || !m.isMeshStandardMaterial || m.transparent) return m;
    if (!made.has(m.uuid)) {
      const t = new THREE.MeshToonMaterial({color: m.color.clone(), map: m.map, gradientMap: soft ? ramp : steps, emissive: m.emissive.clone(), emissiveMap: m.emissiveMap,
                                           emissiveIntensity: m.emissiveIntensity, side: m.side, alphaTest: m.alphaTest});
      const hsl = {}; t.color.getHSL(hsl); t.color.setHSL(hsl.h, Math.min(1, hsl.s * 1.18), Math.min(.92, hsl.l * 1.06));
      t.userData.base = t.color.clone(); if (t.emissiveMap) sign(t);
      made.set(m.uuid, t);
    }
    return made.get(m.uuid);
  };
  const sweep = () => BW.scene.traverse(o => { if (o.isMesh && !o.userData.tooned) { o.userData.tooned = true; o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material); } });
  sweep(); let n = 0; BW.hooks.push(() => { if (n++ % 120 === 0) sweep(); });     // things he builds later get the look too
  // The plain materials cost about three times as much once his 64 lamps are lit (measured 15 Dec: 10 against 28 frames a second), so the night keeps these and only softens them.
  return on => { soft = !on; made.forEach(t => { t.gradientMap = soft ? ramp : steps; if (t.emissiveMap) sign(t); }); };
}

function mist(BW, color, n, opacity) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d');
  for (let i = 0; i < 26; i++) { const px = 40 + Math.random() * 176, py = 40 + Math.random() * 176, r = 30 + Math.random() * 60, g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }
  const tex = new THREE.CanvasTexture(cv); const sheets = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshBasicMaterial({map: tex, color, transparent: true, opacity, depthWrite: false, fog: false}));
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.random() * 6.28; m.position.set((Math.random() - .5) * 110, .35 + i * .28, (Math.random() - .5) * 110); m.renderOrder = 5;
    m.userData.v = (Math.random() - .5) * .6; BW.scene.add(m); sheets.push(m);
  }
  const show = on => sheets.forEach(m => m.visible = on);
  BW.hooks.push(dt => sheets.forEach(m => { m.position.x += m.userData.v * dt; if (Math.abs(m.position.x) > 80) m.userData.v *= -1; m.rotation.z += dt * .01; }));
  return show;
}

// grass tufts on open ground only: a coarse map of what he has built keeps them off floors, paths and out of buildings
function grass(BW, o) {
  const R = 62, CELL = .6, N = Math.ceil(R * 2 / CELL), occ = new Uint8Array(N * N), box = new THREE.Box3();
  const mark = ob => { box.setFromObject(ob); if (box.isEmpty() || box.max.x - box.min.x > 60 || box.max.z - box.min.z > 60) return;
    const x0 = Math.max(0, Math.floor((box.min.x - .4 + R) / CELL)), x1 = Math.min(N - 1, Math.floor((box.max.x + .4 + R) / CELL)),
          z0 = Math.max(0, Math.floor((box.min.z - .4 + R) / CELL)), z1 = Math.min(N - 1, Math.floor((box.max.z + .4 + R) / CELL));
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) occ[x * N + z] = 1; };
  BW.built.children.forEach(mark);
  const blade = new THREE.BufferGeometry(), P = [], NRM = [];
  for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283 + (k % 2) * .5, h = .2 + (k % 3) * .07, lean = .05 + (k % 2) * .07, w = .028, cx = Math.cos(a), cz = Math.sin(a), px = -cz * w, pz = cx * w;
    P.push(cx * .02 + px, 0, cz * .02 + pz, cx * .02 - px, 0, cz * .02 - pz, cx * (.02 + lean), h, cz * (.02 + lean)); NRM.push(0, 1, 0, 0, 1, 0, 0, 1, 0); }
  blade.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); blade.setAttribute('normal', new THREE.Float32BufferAttribute(NRM, 3));
  const uT = {value: 0}, mat = new THREE.MeshLambertMaterial({color: '#ffffff', side: THREE.DoubleSide}); mat.userData.own = true;
  mat.onBeforeCompile = sh => { sh.uniforms.uT = uT; sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    #ifdef USE_INSTANCING
      float ph=instanceMatrix[3][0]*.35+instanceMatrix[3][2]*.27;float k=transformed.y*transformed.y;
      transformed.x+=sin(uT*1.6+ph)*1.1*k;transformed.z+=cos(uT*1.2+ph*1.3)*.8*k;
    #endif`); };
  const n = o.n, mesh = new THREE.InstancedMesh(blade, mat, n), d = new THREE.Object3D(), c = new THREE.Color(); let i = 0, tries = 0;
  while (i < n && tries++ < n * 6) {
    const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * (R - 2), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (occ[Math.floor((x + R) / CELL) * N + Math.floor((z + R) / CELL)]) continue;
    const patch = Math.sin(x * .21) * Math.cos(z * .17) + Math.sin(x * .05 + z * .07);           // drifts of taller, lighter grass
    d.position.set(x, 0, z); d.rotation.set(0, Math.random() * 6.28, 0);
    const sc = .8 + Math.random() * .7 + Math.max(0, patch) * .7; d.scale.set(sc * 1.3, sc, sc * 1.3); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix);
    c.set(o.a).lerp(new THREE.Color(o.b), Math.random() * .6 + Math.max(0, patch) * .25); if (o.flowers && Math.random() < .05) c.set(o.flowers[(Math.random() * o.flowers.length) | 0]);
    mesh.setColorAt(i, c); i++;
  }
  mesh.count = i; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.userData.tooned = true; mesh.userData.noInk = true; BW.scene.add(mesh);
  BW.hooks.push((dt, t) => { uT.value = t; });
  return mesh;
}

// a few fat storybook clouds, drifting
function clouds(BW, color, n, glow) {
  const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({color, emissive: color, emissiveIntensity: glow, fog: false}); mat.userData.own = true;
  const ball = new THREE.SphereGeometry(1, 14, 10);
  for (let i = 0; i < n; i++) {
    const cl = new THREE.Group(), a = i / n * 6.283 + Math.random() * .5, r = 230 + Math.random() * 170; let x = 0;
    for (let k = 0, m = 4 + (Math.random() * 3 | 0); k < m; k++) { const b = new THREE.Mesh(ball, mat), s = 9 + Math.random() * 10; b.scale.set(s * 1.25, s * .62, s); b.position.set(x, Math.random() * 3, (Math.random() - .5) * 8); x += s * .95; b.userData.tooned = true; cl.add(b); }
    cl.position.set(Math.cos(a) * r, 58 + Math.random() * 60, Math.sin(a) * r); cl.rotation.y = Math.random() * 3; g.add(cl);
  }
  BW.scene.add(g); BW.hooks.push(dt => { g.rotation.y += dt * .004; }); g.userData.mat = mat;
  return g;
}

export function apply(name, BW) {
  const {scene, composer, bloom, sun, hemi, fill, dome, orb, renderer} = BW, U = dome.material.uniforms;
  const cam = BW.cam, px = renderer.getPixelRatio(), add = p => { composer.addPass(p); return p; };
  const sky = (top, hor, glow, glowCol) => { U.top.value.set(top); U.hor.value.set(hor); U.glow.value = glow; if (glowCol) U.glowCol.value.set(glowCol); };
  let keep = () => {};                       // the viewer resets sky and sun when the weather or his sky changes, so each look re-states its own
  if (name === 'toon') {
    const setToon = toonify(BW);
    const cl = clouds(BW, '#ffffff', 11, .55), gr = grass(BW, {n: BW.MOBILE ? 14000 : 42000, a: '#4f9a3a', b: '#9fd45a', flowers: ['#ffffff', '#ffd23a', '#ff6f91']});
    const showMist = mist(BW, '#4a5fa8', 5, .07); showMist(false);
    const op = add(new OutlinePass(scene, cam, 1));   // a smaller ink buffer on phones was tried 15 Dec and looked blocky; the safety valve below covers slow ones
    { const s = renderer.getDrawingBufferSize(new THREE.Vector2()); op.setSize(s.x, s.y); }
    const gDay = add(grade({sat: 1.22, con: 1.06, vig: .12}));
    const tH = add(tilt([1, 0], {focus: .48, band: .24, amt: .7})), tV = add(tilt([0, 1], {focus: .48, band: .24, amt: .7}));
    const gNight = add(grade({sat: 1.15, con: 1.12, lift: '#04081a', gain: '#fff0dc', vig: .42}));
    let wasDay = null, shed = 0;
    const mode = day => {                     // one switch for everything that differs between the storybook day and the lantern night
      setToon(day); op.enabled = day && shed < 1; gDay.enabled = day; tH.enabled = tV.enabled = !day && shed < 1; gNight.enabled = !day;
      cl.visible = day && shed < 2; gr.visible = shed < 2; showMist(!day && shed < 2); gr.material.color.set(day ? '#ffffff' : '#5f86d2');
      if (day) { bloom.strength = .18; bloom.radius = .7; bloom.threshold = .82; } else { bloom.strength = .68; bloom.radius = .85; bloom.threshold = .64; }
      window.LOOK_MODE = day ? 'day' : 'night';
    };
    keep = () => {
      const day = BW.DAY >= .6;                 // the same line the viewer uses to light the lamps
      if (day !== wasDay) { wasDay = day; mode(day); }
      if (day) { sky('#1668ea', '#8ccbff', 0); sun.color.set('#fff6e0'); sun.intensity = 2.7; sun.position.set(34, 42, 18); hemi.intensity = 1.25; hemi.color.set('#ffffff'); hemi.groundColor.set('#9aa7d8');
                 fill.intensity = .3; if (scene.fog) { scene.fog.color.set('#dff1ff'); scene.fog.near = 140; scene.fog.far = 460; } U.sunDir.value.copy(sun.position).normalize(); }
      else { sky('#050a1e', '#1b2c5c', .55, '#7f9cff'); sun.color.set('#8fa8ff'); sun.intensity = .62; hemi.color.set('#8ea2ff'); hemi.groundColor.set('#1a1430'); hemi.intensity = .5; fill.intensity = .1;
             if (scene.fog) { scene.fog.color.set('#16224a'); scene.fog.near = 55; scene.fog.far = 300; } BW.stars.material.opacity = 1; BW.stars.material.size = 2.6;
             const hi = Math.min(1, Math.max(.1, (cam.position.y - 3) / 9));   // the miniature soft focus is for looking down on the village; at street level it would smear the buildings
             tH.uniforms.amt.value = tV.uniforms.amt.value = .7 * hi; bloom.strength = .3 + .38 * hi; }   // and less glow, so signs and windows stay readable close up
    };
    // slow-device safety valve (visitors only): if the look can't hold about 27 frames a second, shed the costly parts instead of juddering
    if (!/[?&]shot/.test(location.search)) {
      let n = 0, sum = 0, done = false;
      BW.hooks.push(dt => {
        if (done || shed > 1 || document.hidden) { n = 0; sum = 0; return; }
        if (++n <= 90) return;                                         // let shaders compile and the page settle first
        sum += dt; if (n < 90 + 150) return;
        const fps = 150 / sum; n = 0; sum = 0;
        if (fps >= 27) { done = true; return; }                        // fine: stop measuring (27, not 38: iPhones in low-power mode are capped at 30 and are not slow)
        shed++; if (shed === 1) gr.count = Math.floor(gr.count / 2);
        mode(BW.DAY >= .6); window.LOOK_SHED = shed;
      });
    }
  } else if (name === 'golden') {
    const dir = new THREE.Vector3(-70, 24, -34);
    scene.fog = new THREE.FogExp2('#e9b79c', .0032);
    clouds(BW, '#ffb99a', 9, .45); grass(BW, {n: BW.MOBILE ? 14000 : 42000, a: '#4d7a2c', b: '#c8b14a', flowers: ['#fff1c4', '#ff9a5a']});
    keep = () => { sky('#3f66c4', '#f7c7a0', .7, '#ff9a4a'); sun.color.set('#ffc38a'); sun.intensity = 3.1; sun.position.copy(dir); hemi.color.set('#b9ccff'); hemi.groundColor.set('#8a6c50'); hemi.intensity = 1.05;
                   fill.intensity = .18; if (!scene.fog.isFogExp2) scene.fog = new THREE.FogExp2('#e9b79c', .0032); U.sunDir.value.copy(dir).normalize();
                   orb.position.copy(dir).normalize().multiplyScalar(560); orb.material.color.set('#ffe2b0'); };
    bloom.strength = .34; bloom.radius = .8; bloom.threshold = .92;
    const r = add(rays()), v = new THREE.Vector3();
    BW.hooks.push(() => { v.copy(orb.position).project(cam); const on = v.z < 1 ? 1 : 0; r.uniforms.sun.value.set(v.x * .5 + .5, v.y * .5 + .5);
                          r.uniforms.amt.value = on * .75 * (1 - Math.min(1, Math.max(0, Math.hypot(v.x, v.y) - 1.1))); });
    add(tilt([1, 0], {focus: .46, band: .17})); add(tilt([0, 1], {focus: .46, band: .17}));
    add(grade({sat: 1.2, con: 1.08, lift: '#0a0818', gain: '#fff6ec', vig: .3}));
  } else if (name === 'night') {
    keep = () => { sky('#050a1e', '#1b2c5c', .55, '#7f9cff'); sun.color.set('#8fa8ff'); sun.intensity = .62; hemi.color.set('#8ea2ff'); hemi.groundColor.set('#1a1430'); hemi.intensity = .5; fill.intensity = .1;
                   if (scene.fog) { scene.fog.color.set('#16224a'); scene.fog.near = 55; scene.fog.far = 300; } BW.stars.material.opacity = 1; BW.stars.material.size = 2.6; };
    bloom.strength = .8; bloom.radius = .85; bloom.threshold = .62;
    mist(BW, '#4a5fa8', 5, .07); grass(BW, {n: BW.MOBILE ? 14000 : 42000, a: '#23406a', b: '#3d6a78'});
    add(tilt([1, 0], {focus: .48, band: .24, amt: .7})); add(tilt([0, 1], {focus: .48, band: .24, amt: .7}));
    add(grade({sat: 1.15, con: 1.12, lift: '#04081a', gain: '#fff0dc', vig: .42}));
  } else { console.warn('no such look', name); return; }
  keep(); BW.hooks.push(keep);
  window.LOOK = name;
}
