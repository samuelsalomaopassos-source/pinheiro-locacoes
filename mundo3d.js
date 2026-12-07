/* Pinheiro Locações · topo 3D (fase 1 do mundo 3D)
   Um bloco de terreno em vista isométrica, solto no azul da marca. A patrol vai até onde o mouse
   ou o dedo aponta e nivela o chão com a lâmina; onde o terreno fica plano, as curvas de nível
   se afastam e somem. A rolagem também nivela, e a barra de porcentagem soma as duas coisas.
   Só roda com a classe .m3d, posta no <head> quando há WebGL 2, sem movimento reduzido e sem
   economia de dados. Se algo falhar, a página volta ao relevo 2D com a foto (evento mundo:falhou). */

const raiz = document.documentElement;

// Tone mapping "PBR Neutral" (Khronos), o mesmo do estudo. O Three r160 ainda não tem, então entra como Custom.
const NEUTRAL = `vec3 CustomToneMapping( vec3 color ) {
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	color *= toneMappingExposure;
	float x = min( color.r, min( color.g, color.b ) );
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < StartCompression ) return color;
	float d = 1. - StartCompression;
	float newPeak = 1. - d * d / ( peak + d - StartCompression );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}`;

function falhar(err) {
  if (err) console.warn('[mundo3d]', err);
  if (window.__mundoFalhou) return;
  window.__mundoFalhou = true;
  raiz.classList.remove('m3d');
  dispatchEvent(new Event('mundo:falhou'));
}

if (raiz.classList.contains('m3d') && !window.__mundoFalhou) {
  import('./vendor/three.module.min.js')
    .then((THREE) => { if (!window.__mundoFalhou) montar(THREE); })
    .catch(falhar);
}

function montar(THREE) {
  /* ================= utilidades ================= */
  const $ = (s) => document.querySelector(s);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const backOut = (t) => { t = clamp(t, 0, 1); const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  const TAU = Math.PI * 2;
  const angWrap = (d) => ((((d + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  const toward = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
  function rngFactory(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rng = rngFactory(20261207);

  /* ================= página ================= */
  const hero = $('.hero'), canvas = $('#mundo'), nav = $('#nav'), ground = $('.hero .ground');
  const levelBox = $('#level'), lvl = $('#lvl'), lvlT = $('#lvl-t'), lvlN = $('#lvl-n'), lvlBtn = $('#lvl-btn'), cur = $('#cur');
  if (!hero || !canvas || !ground || !levelBox || !lvl || !lvlT || !lvlN || !lvlBtn) throw new Error('faltam elementos do topo');
  const fine = matchMedia('(pointer: fine)').matches;
  const SMALL = Math.min(innerWidth, innerHeight) < 720 || matchMedia('(pointer: coarse)').matches;
  const SHADOWS = !SMALL; // celular: sem sombra em tempo real (manchas de sombra no lugar)
  const HINT = fine ? 'Passe o mouse para nivelar' : 'Toque no terreno para nivelar';
  lvlT.textContent = HINT;

  /* ================= renderer, cena, luz ================= */
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', NEUTRAL);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  if (!renderer.capabilities.isWebGL2) { renderer.dispose(); throw new Error('sem WebGL 2'); }
  let DPR = Math.min(devicePixelRatio || 1, SMALL ? 1.5 : 1.75);
  renderer.setPixelRatio(DPR);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = SHADOWS;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; falhar(new Error('o navegador desligou o WebGL')); });

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);

  // ambiente para reflexos (pintura amarela, vidros, cromados)
  {
    const envScene = new THREE.Scene();
    const sg = new THREE.SphereGeometry(10, 32, 16); const p = sg.attributes.position; const cols = new Float32Array(p.count * 3);
    const top = new THREE.Color('#7F9BE0'), hor = new THREE.Color('#E6D3BA'), grd = new THREE.Color('#3B2A26'), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10; if (y > 0) c.copy(hor).lerp(top, Math.pow(y, 0.6)); else c.copy(hor).lerp(grd, Math.pow(-y, 0.5)); cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    sg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    envScene.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const panelMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); panelMat.color.setRGB(3, 2.8, 2.5);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), panelMat); panel.position.set(-5, 6.5, -3); panel.lookAt(0, 0, 0); envScene.add(panel);
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(envScene, 0.04).texture; pm.dispose();
  }
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ envMapIntensity: 0.5 }, o));

  const hemi = new THREE.HemisphereLight(0xC8D6FF, 0x5A3426, 0.74); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xFFE6C4, 2.7);
  {
    const az = -28 * Math.PI / 180, el = 40 * Math.PI / 180;
    sun.position.set(Math.cos(el) * Math.sin(az) * 25, Math.sin(el) * 25, Math.cos(el) * Math.cos(az) * 25);
  }
  if (SHADOWS) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6.6, right: 6.6, top: 6.6, bottom: -6.6, near: 1, far: 60 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  }
  scene.add(sun, sun.target);

  /* ================= terreno ================= */
  const HALF = 4, SIZE = 8, BD = 1.5;
  const N = SMALL ? 128 : 192, N1 = N + 1, NV = N1 * N1, DX = SIZE / N;
  const idx = (i, j) => j * N1 + i;
  const xs = new Float32Array(N1); for (let i = 0; i <= N; i++) xs[i] = -HALF + i * DX;

  // relevo bruto: morro, grota e morrotes (o mesmo do estudo)
  function g2(x, z, cx, cz, s) { const dx = x - cx, dz = z - cz; return Math.exp(-(dx * dx + dz * dz) / (2 * s * s)); }
  const valleyDist = (x, z) => (x + 4) * 0.371 + (z - 2.2) * 0.928 + 0.22 * Math.sin(x * 1.3 + 0.6);
  function rawH(x, z) {
    let h = 0.70 * g2(x, z, -1.7, -1.2, 1.35) + 0.48 * g2(x, z, 2.0, -0.6, 1.15) + 0.42 * g2(x, z, 3.4, 1.3, 0.95)
          + 0.30 * g2(x, z, -0.5, 1.8, 0.85) + 0.26 * g2(x, z, -3.3, 0.9, 0.8) + 0.24 * g2(x, z, 0.9, -2.6, 0.9);
    const d = valleyDist(x, z);
    h -= 0.34 * Math.exp(-d * d / (2 * 0.42 * 0.42));
    h += 0.045 * Math.sin(x * 2.7 + z * 1.3) * Math.sin(z * 3.1 - x * 0.7) + 0.02 * Math.sin(x * 6.3 + 1.1) * Math.sin(z * 5.7);
    return h * (1 - ss(2.9, 3.35, z)) * ss(-3.5, -3.0, z);
  }

  // F = relevo depois do nivelamento (raw × (1 − LV)); a altura na tela é F × amp (entrada e rolagem)
  const raw = new Float32Array(NV), F = new Float32Array(NV), LV = new Float32Array(NV);
  const pos = new Float32Array(NV * 3), grad = new Float32Array(NV * 2);
  const colRaw = new Float32Array(NV * 3), colEarth = new Float32Array(NV * 3);
  const inPct = new Uint8Array(NV); let nPct = 0;
  {
    const cG1 = new THREE.Color('#7E9C40'), cG2 = new THREE.Color('#57782F'), cDry = new THREE.Color('#A8A257'), cEro = new THREE.Color('#A9492B');
    const cRoad = new THREE.Color('#A24E2F'), cTrack = new THREE.Color('#7C3922'), cLit = new THREE.Color('#5F6236');
    const cE1 = new THREE.Color('#B5562F'), cE2 = new THREE.Color('#C9703B'), cE3 = new THREE.Color('#9E4529');
    const a = new THREE.Color(), b = new THREE.Color(), tmp = new THREE.Color();
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const k = idx(i, j), x = xs[i], z = xs[j];
      const h = rawH(x, z); raw[k] = h; F[k] = h;
      if (Math.abs(h) >= 0.012) { inPct[k] = 1; nPct++; }
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      const e = 0.03; const gx = (rawH(x + e, z) - rawH(x - e, z)) / (2 * e), gz = (rawH(x, z + e) - rawH(x, z - e)) / (2 * e);
      const slope = Math.hypot(gx, gz);
      const n1 = 0.5 + 0.5 * Math.sin(x * 1.9 + z * 0.7 + 1.3) * Math.sin(z * 2.3 - x * 1.1);
      const n2 = 0.5 + 0.5 * Math.sin(x * 4.1 - z * 3.3) * Math.sin(x * 1.7 + z * 4.9 + 0.4);
      const n3 = 0.5 + 0.5 * Math.sin(x * 9.3 + z * 7.7) * Math.sin(z * 8.9 - x * 6.1);
      a.copy(cG2).lerp(cG1, n1 * 0.85 + n3 * 0.15);
      a.lerp(cDry, ss(0.62, 0.95, n2) * 0.5);
      a.lerp(cEro, ss(0.3, 0.55, slope) * 0.75);
      b.copy(cE1).lerp(cE2, ss(0.4, 0.9, n2) * 0.55).lerp(cE3, ss(0.55, 0.95, n1) * 0.35);
      const road = ss(3.3, 3.42, z);
      if (road > 0) {
        const tr = Math.exp(-(((z - 3.57) / 0.03) ** 2)) + Math.exp(-(((z - 3.83) / 0.03) ** 2));
        tmp.copy(cRoad).lerp(cTrack, Math.min(1, tr) * 0.55 + n3 * 0.1);
        a.lerp(tmp, road); b.lerp(tmp, road);
      }
      const back = 1 - ss(-3.62, -3.42, z);
      if (back > 0) { tmp.copy(cLit).lerp(cG2, n3 * 0.4); a.lerp(tmp, back); b.lerp(tmp, back); }
      colRaw[k * 3] = a.r; colRaw[k * 3 + 1] = a.g; colRaw[k * 3 + 2] = a.b;
      colEarth[k * 3] = b.r; colEarth[k * 3 + 1] = b.g; colEarth[k * 3 + 2] = b.b;
    }
  }
  function gradRows(j0, j1) {
    j0 = Math.max(0, j0); j1 = Math.min(N, j1);
    for (let j = j0; j <= j1; j++) {
      const jd = j > 0 ? j - 1 : 0, ju = j < N ? j + 1 : N, dz = (ju - jd) * DX;
      for (let i = 0; i <= N; i++) {
        const il = i > 0 ? i - 1 : 0, ir = i < N ? i + 1 : N, k = j * N1 + i;
        grad[k * 2] = (F[j * N1 + ir] - F[j * N1 + il]) / ((ir - il) * DX);
        grad[k * 2 + 1] = (F[ju * N1 + i] - F[jd * N1 + i]) / dz;
      }
    }
  }
  gradRows(0, N);

  const uAmp = { value: 0 };
  const TU = {
    uAmp, uContour: { value: 0 }, uCI: { value: 0.08 }, uLineCol: { value: new THREE.Color('#F0BC2E') },
    uScanC: { value: new THREE.Vector2(3.62, 3.66) }, uScanR: { value: 0 }, uScanA: { value: 0 },
    uTgtC: { value: new THREE.Vector2(0, 0) }, uTgtA: { value: 0 },
  };
  const terrainMat = std({ vertexColors: true, roughness: 0.93, metalness: 0 });
  terrainMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, TU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 aGrad; attribute float aLV; attribute vec3 aEarth;
uniform float uAmp;
varying vec3 vEarth; varying float vLV; varying vec3 vWPos;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(-uAmp * aGrad.x, 1.0, -uAmp * aGrad.y));')
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, position.y * uAmp, position.z);')
      .replace('#include <project_vertex>', `#include <project_vertex>
vEarth = aEarth; vLV = aLV; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vEarth; varying float vLV; varying vec3 vWPos;
uniform float uContour; uniform float uCI; uniform vec3 uLineCol;
uniform vec2 uScanC; uniform float uScanR; uniform float uScanA;
uniform vec2 uTgtC; uniform float uTgtA;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float lv = clamp(vLV, 0.0, 1.0);
  vec3 earth = vEarth;
  float strip = 0.5 + 0.5 * sin(vWPos.z * 38.0 + sin(vWPos.x * 1.3) * 1.2);
  earth *= 1.0 - 0.07 * strip * smoothstep(0.8, 1.0, lv);
  diffuseColor.rgb = mix(diffuseColor.rgb, earth, smoothstep(0.05, 0.95, lv));
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // curvas de nível: uma a cada uCI de altura, mais forte a cada 5; somem onde o chão foi nivelado
  float cf = vWPos.y / uCI - 0.5;
  float cw = max(fwidth(cf), 1e-4);
  float cd = abs(fract(cf + 0.5) - 0.5) / cw;
  float cLine = 1.0 - smoothstep(0.3, 1.2, cd);
  float cfM = cf / 5.0;
  float cwM = max(fwidth(cfM), 2e-5);
  float cdM = abs(fract(cfM + 0.5) - 0.5) / cwM;
  float cMaj = 1.0 - smoothstep(0.7, 1.7, cdM);
  float cm = uContour * (1.0 - smoothstep(0.45, 0.9, vLV));
  float c = max(cLine * 0.8, cMaj) * cm;
  diffuseColor.rgb = mix(diffuseColor.rgb, uLineCol, c * 0.75);
  totalEmissiveRadiance += uLineCol * c * 0.5;
  // onda que sai da RN quando o terreno fica pronto
  float rd = length(vWPos.xz - uScanC);
  float q = (rd - uScanR) / 0.07;
  float trail = smoothstep(uScanR - 2.2, uScanR, rd) * step(rd, uScanR) * 0.16;
  totalEmissiveRadiance += uLineCol * (exp(-q * q) + trail) * uScanA;
  // piquete: aonde a patrol está indo
  float td = length(vWPos.xz - uTgtC);
  float tq = (td - 0.17) / 0.022;
  float tg = (exp(-tq * tq) + 1.0 - smoothstep(0.028, 0.045, td)) * uTgtA;
  diffuseColor.rgb = mix(diffuseColor.rgb, uLineCol, clamp(tg, 0.0, 1.0) * 0.7);
  totalEmissiveRadiance += uLineCol * tg * 0.8;
}`);
  };

  const tgeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const gradAttr = new THREE.BufferAttribute(grad, 2).setUsage(THREE.DynamicDrawUsage);
  const lvAttr = new THREE.BufferAttribute(LV, 1).setUsage(THREE.DynamicDrawUsage);
  tgeo.setAttribute('position', posAttr);
  tgeo.setAttribute('aGrad', gradAttr);
  tgeo.setAttribute('aLV', lvAttr);
  tgeo.setAttribute('color', new THREE.BufferAttribute(colRaw, 3));
  tgeo.setAttribute('aEarth', new THREE.BufferAttribute(colEarth, 3));
  {
    const ind = new (NV > 65535 ? Uint32Array : Uint16Array)(N * N * 6); let o = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = idx(i, j), b = idx(i + 1, j), c = idx(i, j + 1), d = idx(i + 1, j + 1);
      ind[o++] = a; ind[o++] = c; ind[o++] = b; ind[o++] = b; ind[o++] = c; ind[o++] = d;
    }
    tgeo.setIndex(new THREE.BufferAttribute(ind, 1));
  }
  tgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 6.5);
  const terrain = new THREE.Mesh(tgeo, terrainMat);
  terrain.receiveShadow = SHADOWS;
  if (SHADOWS) {
    terrain.castShadow = true;
    const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depthMat.onBeforeCompile = (sh) => {
      sh.uniforms.uAmp = uAmp;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uAmp;')
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, position.y * uAmp, position.z);');
    };
    terrain.customDepthMaterial = depthMat;
  }
  scene.add(terrain);

  function fAt(x, z) {
    const u = clamp((x + HALF) / DX, 0, N - 1e-4), v = clamp((z + HALF) / DX, 0, N - 1e-4);
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, k = j * N1 + i;
    return lerp(lerp(F[k], F[k + 1], fu), lerp(F[k + N1], F[k + N1 + 1], fu), fv);
  }
  let amp = 0;
  const heightAt = (x, z) => fAt(x, z) * amp;
  const lvAt = (x, z) => LV[idx(clamp(Math.round((x + HALF) / DX), 0, N), clamp(Math.round((z + HALF) / DX), 0, N))];

  /* ---------- laterais: o corte do terreno (formação Barreiras) ---------- */
  const WU = {
    uAmp, uKaolin: { value: new THREE.Color('#E4CDB2') }, uPurple: { value: new THREE.Color('#8A5A66') }, uClay: { value: new THREE.Color('#D9A75A') },
    uOchre: { value: new THREE.Color('#C2733A') }, uRed: { value: new THREE.Color('#A3402A') },
  };
  const wallMat = std({ roughness: 0.95, metalness: 0 });
  wallMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, WU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aTop; attribute float aH; attribute vec3 aTopCol; uniform float uAmp;
varying float vDepth; varying vec3 vTop; varying vec3 vWPos;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, mix(position.y, position.y * uAmp, aTop), position.z);')
      .replace('#include <project_vertex>', `#include <project_vertex>
vDepth = (1.0 - aTop) * (aH * uAmp + ${BD.toFixed(2)}); vTop = aTopCol; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vDepth; varying vec3 vTop; varying vec3 vWPos;
uniform vec3 uKaolin; uniform vec3 uPurple; uniform vec3 uClay; uniform vec3 uOchre; uniform vec3 uRed;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float y = vWPos.y + 0.04 * sin(vWPos.x * 2.3 + vWPos.z * 1.7) + 0.018 * sin(vWPos.x * 8.1 - vWPos.z * 6.3);
  vec3 c = uKaolin;
  c = mix(c, uPurple, smoothstep(-1.22, -1.18, y) * (1.0 - smoothstep(-1.08, -1.04, y)));
  c = mix(c, uClay, smoothstep(-1.06, -1.0, y));
  c = mix(c, uOchre, smoothstep(-0.78, -0.72, y));
  c = mix(c, uRed, smoothstep(-0.46, -0.40, y));
  float mott = sin(vWPos.x * 23.0 + y * 11.0) * sin(vWPos.z * 19.0 - y * 31.0);
  c *= 0.93 + 0.07 * mott;
  c *= 0.965 + 0.035 * sin(y * 140.0);
  float topBand = 1.0 - smoothstep(0.035, 0.075, vDepth);
  c = mix(c, vTop * 0.55, topBand * 0.85);
  c = mix(c, vTop, 1.0 - smoothstep(0.0, 0.016, vDepth));
  c *= mix(0.62, 1.0, smoothstep(-1.5, -0.9, vWPos.y));
  diffuseColor.rgb = c;
}`);
  };
  const walls = [];
  function makeWall(edge) {
    const P = new Float32Array(N1 * 6), Nn = new Float32Array(N1 * 6), T = new Float32Array(N1 * 2), Hh = new Float32Array(N1 * 2), C = new Float32Array(N1 * 6);
    const ids = new Int32Array(N1);
    const nv = { front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0] }[edge];
    for (let c = 0; c < N1; c++) {
      ids[c] = edge === 'front' ? idx(c, N) : edge === 'back' ? idx(c, 0) : edge === 'right' ? idx(N, c) : idx(0, c);
      const x = edge === 'right' ? HALF : edge === 'left' ? -HALF : xs[c];
      const z = edge === 'front' ? HALF : edge === 'back' ? -HALF : xs[c];
      P.set([x, 0, z, x, -BD, z], c * 6); Nn.set([...nv, ...nv], c * 6); T[c * 2] = 1; T[c * 2 + 1] = 0;
    }
    const ind = []; const flip = edge === 'back' || edge === 'right';
    for (let c = 0; c < N1 - 1; c++) {
      const T0 = c * 2, B0 = c * 2 + 1, T1 = c * 2 + 2, B1 = c * 2 + 3;
      if (!flip) ind.push(B0, B1, T0, T0, B1, T1); else ind.push(B0, T0, B1, T0, T1, B1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('aTop', new THREE.BufferAttribute(T, 1));
    g.setAttribute('aH', new THREE.BufferAttribute(Hh, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aTopCol', new THREE.BufferAttribute(C, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(ind);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.7, 0), 6.5);
    const m = new THREE.Mesh(g, wallMat); m.receiveShadow = SHADOWS; scene.add(m);
    walls.push({ g, P, Hh, C, ids });
  }
  ['front', 'right', 'back', 'left'].forEach(makeWall);
  function updateWalls() {
    for (const w of walls) {
      for (let c = 0; c < N1; c++) {
        const k = w.ids[c], h = F[k], L = ss(0.05, 0.95, LV[k]);
        w.P[c * 6 + 1] = h; w.Hh[c * 2] = h; w.Hh[c * 2 + 1] = h;
        for (let q = 0; q < 3; q++) { const v = lerp(colRaw[k * 3 + q], colEarth[k * 3 + q], L); w.C[c * 6 + q] = v; w.C[c * 6 + 3 + q] = v; }
      }
      const at = w.g.attributes; at.position.needsUpdate = true; at.aH.needsUpdate = true; at.aTopCol.needsUpdate = true;
    }
  }
  updateWalls();

  /* ---------- base da maquete ---------- */
  function canvasTex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
  {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.16, 8.6), std({ color: '#1E2C66', roughness: 0.55, metalness: 0.1 }));
    plate.position.y = -BD - 0.08; plate.receiveShadow = SHADOWS; scene.add(plate);
    const r = 4.16, y = -BD + 0.003;
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-r, y, -r), new THREE.Vector3(r, y, -r), new THREE.Vector3(r, y, r), new THREE.Vector3(-r, y, r)]);
    scene.add(new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: '#F0BC2E', transparent: true, opacity: 0.55 })));
  }
  const labels = [];
  function plateLabel(text, side) {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 38;
    const tex = canvasTex(c);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 0.16), std({ map: tex, roughness: 0.6 }));
    if (side === 'front') m.position.set(0, -BD - 0.08, 4.301); else { m.position.set(4.301, -BD - 0.08, 0); m.rotation.y = Math.PI / 2; }
    scene.add(m);
    const draw = () => {
      const g = c.getContext('2d');
      g.fillStyle = '#1E2C66'; g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = 'rgba(205,210,228,.9)'; g.font = '500 17px Unbounded, sans-serif'; g.textBaseline = 'middle';
      try { g.letterSpacing = '5px'; } catch (e) { /* opcional */ }
      g.fillText(text, 30, c.height / 2 + 1);
      g.fillStyle = '#F0BC2E'; g.fillRect(c.width - 44, c.height / 2 - 5, 10, 10);
      tex.needsUpdate = true;
    };
    draw(); labels.push(draw);
  }
  plateLabel('PINHEIRO LOCAÇÕES  ·  TERRAPLENAGEM E LOCAÇÃO DE MÁQUINAS', 'front');
  plateLabel('TEIXEIRA DE FREITAS  ·  EXTREMO SUL DA BAHIA', 'right');
  if (document.fonts && document.fonts.load) {
    Promise.race([document.fonts.load('500 17px Unbounded'), new Promise((r) => setTimeout(r, 3000))]).then(() => labels.forEach((d) => d())).catch(() => {});
  }
  // sombra macia da maquete sobre o fundo
  const blobTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return canvasTex(c);
  })();
  {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.filter = 'blur(22px)'; g.fillStyle = 'rgba(2,4,14,0.9)';
    g.beginPath(); if (g.roundRect) g.roundRect(48, 48, 160, 160, 26); else g.rect(48, 48, 160, 160); g.fill();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: true, depthWrite: false, opacity: 0.85 }));
    m.rotation.x = -Math.PI / 2; m.position.y = -BD - 0.19; scene.add(m);
  }
  // marco RN (referência de nível), na beira da estrada
  const RN_POS = [3.62, 3.66];
  {
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.07), std({ color: '#CFCBC2', roughness: 0.9 })); a.position.set(RN_POS[0], 0.025, RN_POS[1]); a.castShadow = SHADOWS; scene.add(a);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.006, 16), std({ color: '#D2A84E', roughness: 0.3, metalness: 0.9 })); b.position.set(RN_POS[0], 0.053, RN_POS[1]); scene.add(b);
  }

  /* ================= máquinas ================= */
  const MAT = {
    yellow: std({ color: '#F0BC2E', roughness: 0.4, metalness: 0.1 }),
    dark: std({ color: '#1F2128', roughness: 0.88 }),
    trim: std({ color: '#30343E', roughness: 0.6, metalness: 0.2 }),
    steel: std({ color: '#80858F', roughness: 0.35, metalness: 0.8 }),
    chrome: std({ color: '#E3E7EE', roughness: 0.15, metalness: 1 }),
    glass: std({ color: '#1C2A58', roughness: 0.06, metalness: 0.35 }),
  };
  function addBox(parent, w, h, d, mat, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = SHADOWS; m.receiveShadow = SHADOWS; parent.add(m); return m; }
  function addCyl(parent, rt, rb, h, seg, mat, x, y, z, axis) { const g = new THREE.CylinderGeometry(rt, rb, h, seg); if (axis === 'z') g.rotateX(Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = SHADOWS; m.receiveShadow = SHADOWS; parent.add(m); return m; }
  const logoMat = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
    g.translate(64, 64); g.scale(0.78, 0.78); g.translate(-76.5, -72.5);
    g.lineWidth = 15; g.lineJoin = 'miter';
    g.strokeStyle = '#253982'; g.stroke(new Path2D('M35 106V47l41-24 42 24v26L77 96'));
    g.strokeStyle = '#F0BC2E'; g.stroke(new Path2D('M53 49v60l23 13 42-24V84'));
    return std({ map: canvasTex(c), roughness: 0.5 });
  })();
  function addDecal(parent, size, x, y, z, faceZ) { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), logoMat); m.position.set(x, y, z); if (faceZ < 0) m.rotation.y = Math.PI; parent.add(m); }

  // escavadeira (frente = +x local)
  const L1 = 0.78, L2 = 0.62, BK = 0.15;
  function makeExcavator() {
    const root = new THREE.Group();
    for (const sz of [-0.165, 0.165]) {
      addBox(root, 0.46, 0.08, 0.105, MAT.dark, 0, 0.05, sz);
      addCyl(root, 0.046, 0.046, 0.105, 16, MAT.dark, -0.23, 0.05, sz, 'z');
      addCyl(root, 0.046, 0.046, 0.105, 16, MAT.dark, 0.23, 0.05, sz, 'z');
      addBox(root, 0.4, 0.024, 0.06, MAT.trim, 0, 0.098, sz);
      for (let q = -3; q <= 3; q++) addBox(root, 0.012, 0.01, 0.108, MAT.trim, q * 0.065, 0.006, sz);
    }
    addBox(root, 0.24, 0.05, 0.2, MAT.trim, 0, 0.1, 0);
    addCyl(root, 0.11, 0.11, 0.03, 20, MAT.trim, 0, 0.135, 0);
    const house = new THREE.Group(); house.position.y = 0.15; root.add(house);
    addBox(house, 0.36, 0.12, 0.34, MAT.yellow, -0.02, 0.06, 0);
    addBox(house, 0.12, 0.135, 0.352, MAT.yellow, -0.24, 0.0675, 0);
    addBox(house, 0.2, 0.022, 0.24, MAT.trim, -0.12, 0.131, 0.04);
    addCyl(house, 0.012, 0.012, 0.09, 8, MAT.trim, -0.16, 0.17, 0.12);
    addDecal(house, 0.08, -0.24, 0.07, 0.1771, 1); addDecal(house, 0.08, -0.24, 0.07, -0.1771, -1);
    const cab = new THREE.Group(); cab.position.set(0.07, 0.12, -0.09); house.add(cab);
    addBox(cab, 0.15, 0.15, 0.12, MAT.glass, 0, 0.075, 0);
    addBox(cab, 0.165, 0.018, 0.135, MAT.yellow, 0, 0.159, 0);
    addBox(cab, 0.158, 0.03, 0.128, MAT.yellow, 0, 0.015, 0);
    addBox(cab, 0.02, 0.15, 0.128, MAT.yellow, -0.07, 0.075, 0);
    const pivot = new THREE.Group(); pivot.position.set(0.16, 0.1, 0.04); house.add(pivot);
    addCyl(pivot, 0.035, 0.035, 0.09, 12, MAT.trim, 0, 0, 0, 'z');
    const boom = new THREE.Group(); pivot.add(boom);
    { const g = new THREE.BoxGeometry(L1, 0.075, 0.062); g.translate(L1 / 2, 0, 0); const m = new THREE.Mesh(g, MAT.yellow); m.castShadow = SHADOWS; m.receiveShadow = SHADOWS; boom.add(m); }
    const stick = new THREE.Group(); stick.position.x = L1; boom.add(stick);
    addCyl(stick, 0.03, 0.03, 0.075, 12, MAT.trim, 0, 0, 0, 'z');
    { const g = new THREE.BoxGeometry(L2 + 0.1, 0.06, 0.05); g.translate((L2 - 0.1) / 2, 0, 0); const m = new THREE.Mesh(g, MAT.yellow); m.castShadow = SHADOWS; m.receiveShadow = SHADOWS; stick.add(m); }
    const bucket = new THREE.Group(); bucket.position.x = L2; stick.add(bucket);
    addBox(bucket, 0.13, 0.085, 0.125, MAT.steel, 0.075, 0.01, 0);
    addBox(bucket, 0.04, 0.05, 0.06, MAT.yellow, 0.01, 0.04, 0);
    for (const tz of [-0.045, 0, 0.045]) addBox(bucket, 0.03, 0.014, 0.016, MAT.trim, 0.152, -0.02, tz);
    const rodGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 8);
    const rodA = new THREE.Mesh(rodGeo, MAT.chrome), rodB = new THREE.Mesh(rodGeo, MAT.chrome);
    rodA.castShadow = SHADOWS; rodB.castShadow = SHADOWS; house.add(rodA, rodB);
    return { root, house, boom, stick, bucket, rodA, rodB };
  }
  // patrol / motoniveladora (frente = +x local)
  function makeGrader() {
    const root = new THREE.Group();
    const wheelGeo = new THREE.CylinderGeometry(0.078, 0.078, 0.052, 18); wheelGeo.rotateX(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.056, 10); hubGeo.rotateX(Math.PI / 2);
    const wheels = [];
    const mkWheel = (x, z, steer) => { const g = new THREE.Group(); g.position.set(x, 0.078, z); root.add(g); const w = new THREE.Mesh(wheelGeo, MAT.dark); w.castShadow = SHADOWS; w.receiveShadow = SHADOWS; g.add(w); w.add(new THREE.Mesh(hubGeo, MAT.yellow)); wheels.push({ g, w, steer }); };
    mkWheel(0.52, -0.135, true); mkWheel(0.52, 0.135, true);
    for (const x of [-0.235, -0.405]) { mkWheel(x, -0.142, false); mkWheel(x, 0.142, false); }
    addBox(root, 0.09, 0.08, 0.22, MAT.yellow, 0.575, 0.12, 0);
    addBox(root, 0.6, 0.055, 0.075, MAT.yellow, 0.27, 0.205, 0);
    const blade = new THREE.Group(); blade.position.set(0.1, 0.052, 0); blade.rotation.y = 0.42; root.add(blade);
    addBox(blade, 0.034, 0.072, 0.5, MAT.steel, 0, 0, 0);
    addBox(blade, 0.012, 0.014, 0.5, MAT.trim, 0.02, -0.03, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.011, 6, 22), MAT.trim); ring.rotation.x = Math.PI / 2; ring.position.set(0.13, 0.125, 0); ring.castShadow = SHADOWS; root.add(ring);
    addBox(root, 0.04, 0.09, 0.03, MAT.trim, 0.13, 0.165, 0);
    addBox(root, 0.5, 0.1, 0.24, MAT.yellow, -0.3, 0.17, 0);
    const cab = new THREE.Group(); cab.position.set(-0.08, 0.22, 0); root.add(cab);
    addBox(cab, 0.17, 0.17, 0.2, MAT.glass, 0, 0.085, 0);
    addBox(cab, 0.19, 0.02, 0.22, MAT.yellow, 0, 0.18, 0);
    addBox(cab, 0.18, 0.035, 0.21, MAT.yellow, 0, 0.017, 0);
    addBox(cab, 0.02, 0.17, 0.21, MAT.yellow, -0.075, 0.085, 0);
    addBox(root, 0.3, 0.13, 0.22, MAT.yellow, -0.345, 0.285, 0);
    addBox(root, 0.012, 0.1, 0.18, MAT.trim, -0.497, 0.285, 0);
    addCyl(root, 0.011, 0.011, 0.1, 8, MAT.trim, -0.3, 0.39, 0.07);
    addDecal(root, 0.075, -0.33, 0.29, 0.1111, 1); addDecal(root, 0.075, -0.33, 0.29, -0.1111, -1);
    return { root, wheels };
  }
  const EXC = makeExcavator(); scene.add(EXC.root);
  const GRD = makeGrader(); scene.add(GRD.root);
  EXC.root.rotation.order = 'YZX'; GRD.root.rotation.order = 'YZX';
  EXC.root.visible = false; GRD.root.visible = false;
  // no celular, sem sombra em tempo real: uma mancha macia sob cada máquina
  const blobs = SHADOWS ? null : [1.25, 1.05].map((s) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 0.75), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.rotation.order = 'YXZ'; m.visible = false; scene.add(m); return m;
  });

  /* ================= vegetação ================= */
  const trees = [];
  function farFromAll(x, z, d) { for (const t of trees) if ((t.x - x) ** 2 + (t.z - z) ** 2 < d * d) return false; return true; }
  {
    let tries = 0, nat = 0;
    while (nat < 30 && tries < 4000) {
      tries++;
      const x = -3.72 + rng() * 7.44, z = -3.2 + rng() * 6.2;
      if (z > 3.02 || !farFromAll(x, z, 0.36)) continue;
      const p = 0.3 + 0.7 * ss(0.12, 0.5, rawH(x, z));
      if (rng() > p) continue;
      trees.push({ type: 0, x, z, s: 0.78 + rng() * 0.5, yaw: rng() * TAU, tint: 0.85 + rng() * 0.3 }); nat++;
    }
    let palms = 0; tries = 0;
    while (palms < 9 && tries < 4000) {
      tries++;
      const x = -3.6 + rng() * 7.2, z = -3 + rng() * 6;
      if (z > 3.0 || Math.abs(valleyDist(x, z)) > 0.55 || !farFromAll(x, z, 0.34)) continue;
      trees.push({ type: 1, x, z, s: 0.85 + rng() * 0.35, yaw: rng() * TAU, tint: 0.9 + rng() * 0.2 }); palms++;
    }
    for (const zr of [-3.58, -3.8]) for (let x = -3.84; x <= 3.85; x += 0.22) {
      trees.push({ type: 2, x: x + (rng() - 0.5) * 0.06 + (zr < -3.7 ? 0.11 : 0), z: zr + (rng() - 0.5) * 0.05, s: 0.85 + rng() * 0.3, yaw: rng() * TAU, tint: 0.88 + rng() * 0.24 });
    }
    for (const t of trees) { t.fall = -1; t.g0 = null; t.hx = 1; t.hz = 0; }
  }
  function colorGeo(g, hex) { const c = new THREE.Color(hex); const n = g.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
  function mergeGeos(list) {
    const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
    let n = 0; for (const g of parts) n += g.attributes.position.count;
    const P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
    for (const g of parts) { P.set(g.attributes.position.array, o * 3); Nn.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3));
    return out;
  }
  function blob(r, sy, seed, hex) {
    const g = new THREE.IcosahedronGeometry(r, 1); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const f = 0.86 + 0.28 * (0.5 + 0.5 * Math.sin(x * 37.1 + y * 23.7 + z * 41.3 + seed)); p.setXYZ(i, x * f, y * f * sy, z * f); }
    g.computeVertexNormals(); return colorGeo(g, hex);
  }
  const gNative = mergeGeos([
    colorGeo(new THREE.CylinderGeometry(0.016, 0.024, 0.2, 6).translate(0, 0.1, 0), '#6B5038'),
    blob(0.15, 0.82, 1.0, '#3F6B2C').translate(0, 0.3, 0),
    blob(0.1, 0.85, 2.0, '#4C7A33').translate(0.07, 0.36, 0.04),
  ]);
  const gPalm = (() => {
    const parts = [];
    const tr = new THREE.CylinderGeometry(0.011, 0.017, 0.44, 5, 6); tr.translate(0, 0.22, 0);
    const p = tr.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + 0.06 * (y / 0.44) ** 2); }
    tr.computeVertexNormals(); parts.push(colorGeo(tr, '#8A7254'));
    for (let k = 0; k < 8; k++) { const lf = new THREE.BoxGeometry(0.22, 0.008, 0.04); lf.translate(0.11, 0, 0); lf.rotateZ(-0.42 - (k % 2) * 0.18); lf.rotateY(k * TAU / 8 + 0.2); lf.translate(0.06, 0.44, 0); parts.push(colorGeo(lf, k % 2 ? '#5C8A36' : '#6C9A40')); }
    parts.push(colorGeo(new THREE.SphereGeometry(0.03, 6, 5).translate(0.06, 0.42, 0), '#6A4A2A'));
    return mergeGeos(parts);
  })();
  const gEuc = mergeGeos([
    colorGeo(new THREE.CylinderGeometry(0.009, 0.015, 0.5, 5).translate(0, 0.25, 0), '#D6CDB9'),
    blob(0.085, 2.5, 3.0, '#5E7E5E').translate(0, 0.52, 0),
  ]);
  const treeMat = std({ vertexColors: true, roughness: 0.85 });
  const treeMeshes = [gNative, gPalm, gEuc].map((g, type) => {
    const list = trees.filter((t) => t.type === type);
    const m = new THREE.InstancedMesh(g, treeMat, Math.max(1, list.length)); m.castShadow = SHADOWS; m.receiveShadow = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    list.forEach((t, q) => { t.mesh = m; t.slot = q; m.setColorAt(q, new THREE.Color(t.tint, t.tint, t.tint)); });
    m.count = list.length; m.frustumCulled = false; scene.add(m); return m;
  });
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _ax = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function updateTrees() {
    for (const t of trees) {
      const kf = t.fall < 0 ? 0 : ss(t.fall, t.fall + 0.42, clock);
      const gone = t.fall < 0 ? 0 : ss(t.fall + 0.16, t.fall + 0.46, clock);
      const gr = t.g0 === null ? 0 : backOut((clock - t.g0) / 0.55);
      const sc = Math.max(0, t.s * (1 - gone) * gr);
      _ax.set(t.hz, 0, -t.hx);
      _q.setFromAxisAngle(_ax, kf * 1.45); _qy.setFromAxisAngle(_up, t.yaw); _q.multiply(_qy);
      _v.set(t.x, heightAt(t.x, t.z) - 0.08 * kf, t.z); _s.set(sc, sc, sc);
      _m4.compose(_v, _q, _s); t.mesh.setMatrixAt(t.slot, _m4);
    }
    for (const m of treeMeshes) m.instanceMatrix.needsUpdate = true;
  }

  /* ================= poeira, torrões e fumaça ================= */
  const MAXP = SMALL ? 320 : 640;
  const pPos = new Float32Array(MAXP * 3), pSize = new Float32Array(MAXP), pAlpha = new Float32Array(MAXP), pCol = new Float32Array(MAXP * 3);
  const pVel = new Float32Array(MAXP * 3), pAge = new Float32Array(MAXP), pLife = new Float32Array(MAXP), pS0 = new Float32Array(MAXP), pS1 = new Float32Array(MAXP), pA0 = new Float32Array(MAXP), pGrav = new Uint8Array(MAXP);
  let pHead = 0;
  const DUST = new THREE.Color('#C98D62'), CLOD = new THREE.Color('#8E3E22'), SMOKE = new THREE.Color('#8E95A6');
  function spawn(x, y, z, vx, vy, vz, life, s0, s1, a0, col, grav) {
    const k = pHead; pHead = (pHead + 1) % MAXP;
    pPos[k * 3] = x; pPos[k * 3 + 1] = y; pPos[k * 3 + 2] = z; pVel[k * 3] = vx; pVel[k * 3 + 1] = vy; pVel[k * 3 + 2] = vz;
    pAge[k] = 0; pLife[k] = life; pS0[k] = s0; pS1[k] = s1; pA0[k] = a0; pGrav[k] = grav ? 1 : 0;
    pCol[k * 3] = col.r; pCol[k * 3 + 1] = col.g; pCol[k * 3 + 2] = col.b;
  }
  const emitDust = (x, y, z, vx, vy, vz, life, s0, s1, a0, col) => spawn(x, y, z, vx, vy, vz, life, s0, s1, a0, col, false);
  const emitClod = (x, y, z, vx, vy, vz, col) => spawn(x, y, z, vx, vy, vz, 1.2, 0.03, 0.026, 0.95, col, true);
  function burst(x, z, n) { const y = heightAt(x, z) + 0.04; for (let q = 0; q < n; q++) emitDust(x + (rng() - 0.5) * 0.24, y, z + (rng() - 0.5) * 0.24, (rng() - 0.5) * 0.35, 0.2 + rng() * 0.3, (rng() - 0.5) * 0.35, 1.3, 0.1, 0.42, 0.32, DUST); }
  const pgeo = new THREE.BufferGeometry();
  pgeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pgeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
  pgeo.setAttribute('aAlpha', new THREE.BufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage));
  pgeo.setAttribute('aCol', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
  pgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 9);
  const pUni = { uScale: { value: 100 } };
  const pMat = new THREE.ShaderMaterial({
    uniforms: pUni, transparent: true, depthWrite: false,
    vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 aCol; uniform float uScale; varying float vA; varying vec3 vC;
void main(){ vA = aAlpha; vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * uScale, 1.0, 256.0); }`,
    fragmentShader: `varying float vA; varying vec3 vC;
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); float a = 1.0 - smoothstep(0.1, 0.5, d); if (vA * a < 0.004) discard; gl_FragColor = vec4(vC, a * vA);
#include <colorspace_fragment>
}`,
  });
  const points = new THREE.Points(pgeo, pMat); points.frustumCulled = false; scene.add(points);
  let pAlive = false;
  function stepParticles(dt) {
    let alive = false;
    for (let k = 0; k < MAXP; k++) {
      if (pLife[k] <= 0) { pAlpha[k] = 0; continue; }
      pAge[k] += dt;
      if (pAge[k] >= pLife[k]) { pLife[k] = 0; pAlpha[k] = 0; continue; }
      alive = true;
      const u = pAge[k] / pLife[k];
      if (pGrav[k]) {
        pVel[k * 3 + 1] -= 3.2 * dt;
        pPos[k * 3] += pVel[k * 3] * dt; pPos[k * 3 + 1] += pVel[k * 3 + 1] * dt; pPos[k * 3 + 2] += pVel[k * 3 + 2] * dt;
        if (pPos[k * 3 + 1] < -0.05 && pVel[k * 3 + 1] < 0) { pLife[k] = 0; pAlpha[k] = 0; continue; }
        pSize[k] = pS0[k]; pAlpha[k] = pA0[k];
      } else {
        const drag = Math.max(0, 1 - 1.3 * dt);
        pVel[k * 3] *= drag; pVel[k * 3 + 1] = pVel[k * 3 + 1] * drag + 0.04 * dt; pVel[k * 3 + 2] *= drag;
        pPos[k * 3] += pVel[k * 3] * dt; pPos[k * 3 + 1] += pVel[k * 3 + 1] * dt; pPos[k * 3 + 2] += pVel[k * 3 + 2] * dt;
        pSize[k] = lerp(pS0[k], pS1[k], 1 - (1 - u) * (1 - u));
        pAlpha[k] = pA0[k] * ss(0, 0.12, u) * (1 - ss(0.4, 1, u));
      }
    }
    if (alive || pAlive) { const at = pgeo.attributes; at.position.needsUpdate = true; at.aSize.needsUpdate = true; at.aAlpha.needsUpdate = true; at.aCol.needsUpdate = true; }
    pAlive = alive;
  }

  /* ================= caminho do botão Nivelar: passadas em zigue-zague ================= */
  const gp = [];
  const pushPt = (x, z) => gp.push(x, z);
  function addLine(x0, z0, x1, z1) { const L = Math.hypot(x1 - x0, z1 - z0); const n = Math.max(2, Math.ceil(L / 0.02)); for (let i = 1; i <= n; i++) { const u = i / n; pushPt(x0 + (x1 - x0) * u, z0 + (z1 - z0) * u); } }
  function addArc(cx, cz, r, a0, a1) { const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) * r / 0.02)); for (let i = 1; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pushPt(cx + r * Math.cos(a), cz + r * Math.sin(a)); } }
  pushPt(-1.5, 3.70);
  addLine(-1.5, 3.70, -3.1, 3.70);
  addArc(-3.1, 3.21, 0.49, Math.PI / 2, 3 * Math.PI / 2);
  addLine(-3.1, 2.72, 3.1, 2.72);
  addArc(3.1, 2.04, 0.68, Math.PI / 2, -Math.PI / 2);
  addLine(3.1, 1.36, -3.1, 1.36);
  addArc(-3.1, 0.68, 0.68, Math.PI / 2, 3 * Math.PI / 2);
  addLine(-3.1, 0, 3.1, 0);
  addArc(3.1, -0.68, 0.68, Math.PI / 2, -Math.PI / 2);
  addLine(3.1, -1.36, -3.1, -1.36);
  addArc(-3.1, -2.04, 0.68, Math.PI / 2, 3 * Math.PI / 2);
  addLine(-3.1, -2.72, 3.3, -2.72);
  const gn = gp.length / 2;
  const gcum = new Float64Array(gn);
  for (let i = 1; i < gn; i++) gcum[i] = gcum[i - 1] + Math.hypot(gp[i * 2] - gp[i * 2 - 2], gp[i * 2 + 1] - gp[i * 2 - 1]);
  const pathLen = gcum[gn - 1];
  function pathPt(s) { s = clamp(s, 0, pathLen); let lo = 0, hi = gn - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (gcum[m] <= s) lo = m; else hi = m; } const f = (s - gcum[lo]) / Math.max(1e-9, gcum[hi] - gcum[lo]); return [lerp(gp[lo * 2], gp[hi * 2], f), lerp(gp[lo * 2 + 1], gp[hi * 2 + 1], f)]; }
  function pathHead(s) { const a = pathPt(s - 0.06), b = pathPt(s + 0.06); const dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }
  const PATH0 = pathPt(0);

  /* ================= estado ================= */
  let clock = 0, heroP = 0, entT0 = null, dead = false, done = false;
  let tgt = null, auto = null, anim = null, scanT0 = null;
  const WB = 0.84, VMAX = 2.4, SMAX = 0.8, VA = 9, SMAX_A = 1.0;
  // patrol estacionada na estrada, de frente para o começo das passadas
  const G = { x: -1.3, z: 3.66, psi: Math.PI, v: 0, steer: 0, dist: 0, bx: null, bz: null, puff: 0.6, landed: false, stuck: 0, rev: 0, revDir: -1 };
  // escavadeira estacionada na estrada; a casa acompanha a patrol
  const EX = { x: 2.35, z: 3.62, psi: Math.PI, yaw: Math.PI, salT0: null, puff: 1.1, landed: false };
  const G_TRAVEL = -Math.PI / 2 + 1.05, G_DUMP = -Math.PI / 2 - 0.6;

  function clampArea(x, z) {
    x = clamp(x, -3.55, 3.55); z = clamp(z, -3.55, 3.74);
    const dx = x - EX.x, dz = z - EX.z, d = Math.hypot(dx, dz), R = 1.15;
    if (d < R) { if (d < 1e-3) return [x, EX.z - R]; return [EX.x + dx / d * R, EX.z + dz / d * R]; }
    return [x, z];
  }
  function setTarget(x, z) { tgt = clampArea(x, z); }

  /* ---------- nivelamento pela lâmina ---------- */
  let sumLV = 0, dirtyJ0 = 1e9, dirtyJ1 = -1, cutAcc = 0;
  function levelAt(cx, cz, rin, rout) {
    const i0 = Math.max(0, Math.ceil((cx - rout + HALF) / DX)), i1 = Math.min(N, Math.floor((cx + rout + HALF) / DX));
    const j0 = Math.max(0, Math.ceil((cz - rout + HALF) / DX)), j1 = Math.min(N, Math.floor((cz + rout + HALF) / DX));
    if (i0 > i1 || j0 > j1) return;
    const r2 = rout * rout;
    for (let j = j0; j <= j1; j++) {
      const dz = -HALF + j * DX - cz;
      for (let i = i0; i <= i1; i++) {
        const dx = -HALF + i * DX - cx, d2 = dx * dx + dz * dz; if (d2 >= r2) continue;
        const K = 1 - ss(rin, rout, Math.sqrt(d2)), k = j * N1 + i;
        if (K > LV[k] + 1e-4) {
          const dl = K - LV[k];
          if (inPct[k]) sumLV += dl;
          cutAcc += dl * Math.abs(raw[k]);
          LV[k] = K; F[k] = raw[k] * (1 - K);
          if (j < dirtyJ0) dirtyJ0 = j; if (j > dirtyJ1) dirtyJ1 = j;
        }
      }
    }
  }
  function markAll(attrs) { for (const a of attrs) { a.clearUpdateRanges(); a.needsUpdate = true; } }
  function flushRows() {
    const r0 = Math.max(0, dirtyJ0 - 1), r1 = Math.min(N, dirtyJ1 + 1);
    for (let k = dirtyJ0 * N1; k < (dirtyJ1 + 1) * N1; k++) pos[k * 3 + 1] = F[k];
    gradRows(r0, r1);
    const n = r1 - r0 + 1;
    posAttr.clearUpdateRanges(); posAttr.addUpdateRange(r0 * N1 * 3, n * N1 * 3); posAttr.needsUpdate = true;
    gradAttr.clearUpdateRanges(); gradAttr.addUpdateRange(r0 * N1 * 2, n * N1 * 2); gradAttr.needsUpdate = true;
    lvAttr.clearUpdateRanges(); lvAttr.addUpdateRange(r0 * N1, n * N1); lvAttr.needsUpdate = true;
    updateWalls();
    dirtyJ0 = 1e9; dirtyJ1 = -1;
  }
  function fullUpdate() {
    let s = 0;
    for (let k = 0; k < NV; k++) { F[k] = raw[k] * (1 - LV[k]); pos[k * 3 + 1] = F[k]; if (inPct[k]) s += LV[k]; }
    sumLV = s;
    gradRows(0, N);
    markAll([posAttr, gradAttr, lvAttr]);
    updateWalls();
    dirtyJ0 = 1e9; dirtyJ1 = -1;
  }
  function checkTrees() {
    const hx = Math.cos(G.psi), hz = Math.sin(G.psi);
    for (const t of trees) {
      if (t.fall >= 0 || t.g0 === null || clock < t.g0 + 0.55) continue;
      if (lvAt(t.x, t.z) >= 0.5) { t.fall = clock; t.hx = hx; t.hz = hz; burst(t.x, t.z, SMALL ? 6 : 9); }
    }
  }
  // terreno quase todo nivelado: completa o resto e derruba o que sobrou de mata
  function startFill() {
    anim = { tipo: 'encher', t0: clock, LV0: LV.slice() };
    for (const t of trees) {
      if (t.type === 2 || t.fall >= 0 || t.g0 === null) continue;
      const d = Math.hypot(t.x, t.z) || 1;
      t.fall = clock + rng() * 0.5; t.hx = t.x / d; t.hz = t.z / d;
    }
  }
  function startReset() {
    anim = { tipo: 'refazer', t0: clock, LV0: LV.slice() };
    done = false; scanT0 = null; auto = null;
    for (const t of trees) if (t.fall >= 0) { t.fall = -1; t.g0 = clock + 0.35 + rng() * 0.6; }
  }
  function concluir() { done = true; scanT0 = clock; EX.salT0 = clock + 0.3; }

  /* ---------- patrol: vai até o alvo (modelo de bicicleta) ---------- */
  function control(tx, tz, vmax, smax, dt) {
    const dx = tx - G.x, dz = tz - G.z, d = Math.hypot(dx, dz);
    const a = angWrap(Math.atan2(dz, dx) - G.psi);
    const R = WB / Math.tan(smax), s = Math.sin(G.psi), c = Math.cos(G.psi);
    // alvo dentro do círculo de giro: dá ré virando para o lado dele (manobra de três pontos)
    const inside = d > 0.15 && (Math.hypot(tx - (G.x - s * R), tz - (G.z + c * R)) < R * 0.97 || Math.hypot(tx - (G.x + s * R), tz - (G.z - c * R)) < R * 0.97);
    let vT, sT;
    // presa na borda do bloco ou junto da escavadeira: manobra para o outro lado por um instante
    if (G.stuck > 0.2 && G.rev <= 0) { G.rev = 0.7; G.revDir = G.v > 0 ? -1 : 1; G.stuck = 0; }
    if (G.rev > 0) { G.rev -= dt; vT = 0.8 * G.revDir; sT = Math.sign(a || 1) * smax * G.revDir; }
    else if (inside) { vT = -0.75; sT = -Math.sign(a) * smax; }
    else {
      sT = clamp(a * 1.6, -smax, smax);
      vT = d < 0.12 ? 0 : Math.min(vmax, Math.sqrt(2 * 2.4 * Math.max(0, d - 0.1))) * (1 - 0.5 * ss(0.5, 1.8, Math.abs(a)));
    }
    const braking = vT === 0 || Math.sign(vT) !== Math.sign(G.v) || Math.abs(vT) < Math.abs(G.v);
    G.v = toward(G.v, vT, (braking ? 4.2 : 2.6) * dt);
    G.steer = toward(G.steer, sT, 3.4 * dt);
  }
  function integrate(dt) {
    G.psi = angWrap(G.psi + (G.v / WB) * Math.tan(G.steer) * dt);
    const nx = G.x + Math.cos(G.psi) * G.v * dt, nz = G.z + Math.sin(G.psi) * G.v * dt;
    const c = clampArea(nx, nz);
    const want = Math.hypot(nx - G.x, nz - G.z), got = Math.hypot(c[0] - G.x, c[1] - G.z);
    if (want > 1e-4 && got < want * 0.5) G.stuck += dt; else G.stuck = Math.max(0, G.stuck - dt);
    G.dist += Math.sign(G.v) * got; G.x = c[0]; G.z = c[1];
  }
  function autoDrive(dt) {
    if (auto.fase === 'ir') {
      control(PATH0[0], PATH0[1], 3.4, SMAX_A, dt); integrate(dt);
      if (Math.hypot(PATH0[0] - G.x, PATH0[1] - G.z) < 0.32) Object.assign(auto, { fase: 'passar', s: 0, v: Math.max(0.6, Math.abs(G.v)), fx: G.x, fz: G.z, fpsi: G.psi, blend: 0 });
      return;
    }
    auto.v = Math.min(VA, auto.v + 5.5 * dt);
    const left = pathLen - auto.s; if (left < 1.4) auto.v = Math.min(auto.v, Math.max(0.9, left * 3.2));
    auto.s = Math.min(pathLen, auto.s + auto.v * dt);
    auto.blend = Math.min(1, auto.blend + dt / 0.35);
    const p = pathPt(auto.s), hd = pathHead(auto.s), b = easeIO(auto.blend), psiP = Math.atan2(hd[1], hd[0]);
    const nx = lerp(auto.fx, p[0], b), nz = lerp(auto.fz, p[1], b);
    const ah = pathHead(auto.s + 0.25), k = angWrap(Math.atan2(ah[1], ah[0]) - psiP) / 0.25;
    G.steer = toward(G.steer, clamp(Math.atan(WB * k), -SMAX_A, SMAX_A), 6 * dt);
    G.dist += Math.hypot(nx - G.x, nz - G.z); G.x = nx; G.z = nz; G.psi = angWrap(auto.fpsi + angWrap(psiP - auto.fpsi) * b); G.v = auto.v;
    if (auto.s >= pathLen - 1e-4) { auto = null; G.v = 0.9; startFill(); }
  }
  // queda das máquinas na entrada (maquete: elas "pousam" no bloco)
  function dropY(p) { return p < 0.75 ? 1.6 * (1 - (p / 0.75) ** 2) : 0.1 * Math.sin(Math.PI * (p - 0.75) / 0.25); }
  function placeGrader() {
    const pg = entT0 === null ? 0 : clamp((clock - entT0 - 0.45) / 0.7, 0, 1);
    GRD.root.visible = pg > 0;
    if (!G.landed && pg >= 0.75) { G.landed = true; burst(G.x, G.z, SMALL ? 8 : 14); }
    const hx = Math.cos(G.psi), hz = Math.sin(G.psi);
    const fx = G.x + hx * 0.52, fz = G.z + hz * 0.52, rx = G.x - hx * 0.32, rz = G.z - hz * 0.32;
    const sx = -hz * 0.14, sz = hx * 0.14;
    const hf = heightAt(fx, fz), hr = heightAt(rx, rz), hl = heightAt(G.x - sx, G.z - sz), hR = heightAt(G.x + sx, G.z + sz);
    const y = (hf + hr + hl + hR) / 4 + dropY(pg) + (G.landed ? 0.0018 * Math.sin(clock * 47) : 0);
    GRD.root.position.set(G.x, y, G.z);
    GRD.root.rotation.set(Math.atan2(hl - hR, 0.28), -G.psi, Math.atan2(hf - hr, 0.84));
    for (const w of GRD.wheels) { w.w.rotation.z = -G.dist / 0.078; if (w.steer) w.g.rotation.y = -G.steer; }
    if (blobs) { const b = blobs[0]; b.visible = pg > 0; b.position.set(G.x, (hf + hr) / 2 + 0.006, G.z); b.rotation.y = -G.psi; b.material.opacity = ss(0, 1, pg); }
  }
  /* ---------- escavadeira ---------- */
  function ik(wx, wy) {
    let D = Math.hypot(wx, wy); const a = Math.atan2(wy, wx); D = clamp(D, 0.2, L1 + L2 - 0.004);
    const cb = clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1); const th1 = a + Math.acos(cb);
    const ex = L1 * Math.cos(th1), ey = L1 * Math.sin(th1);
    return [th1, Math.atan2(D * Math.sin(a) - ey, D * Math.cos(a) - ex)];
  }
  function placeRod(m, ax, ay, bx, by, z) { const dx = bx - ax, dy = by - ay; m.position.set((ax + bx) / 2, (ay + by) / 2, z); m.rotation.set(0, 0, Math.atan2(dy, dx) - Math.PI / 2); m.scale.set(1, Math.hypot(dx, dy), 1); }
  const rot = (th, a, b) => [a * Math.cos(th) - b * Math.sin(th), a * Math.sin(th) + b * Math.cos(th)];
  const CAM_DIR = Math.atan2(Math.cos(38 * Math.PI / 180), Math.sin(38 * Math.PI / 180)); // da máquina para a câmera
  function placeExcavator(dt) {
    const pe = entT0 === null ? 0 : clamp((clock - entT0 - 0.7) / 0.7, 0, 1);
    EXC.root.visible = pe > 0;
    if (!EX.landed && pe >= 0.75) { EX.landed = true; burst(EX.x, EX.z, SMALL ? 8 : 14); }
    const cx = Math.cos(EX.psi) * 0.3, cz = Math.sin(EX.psi) * 0.3;
    const gy = Math.max(heightAt(EX.x, EX.z), heightAt(EX.x + cx, EX.z + cz), heightAt(EX.x - cx, EX.z - cz)) + dropY(pe);
    EXC.root.position.set(EX.x, gy, EX.z); EXC.root.rotation.set(0, -EX.psi, 0);
    // a casa olha para a patrol; no fim, vira para quem visita e acena com a caçamba
    const sal = EX.salT0 === null ? -1 : clock - EX.salT0;
    const w = sal > 0 && sal < 2.6 ? Math.sin(Math.PI * sal / 2.6) : 0;
    const want = w > 0 ? CAM_DIR : Math.atan2(G.z - EX.z, G.x - EX.x);
    EX.yaw += angWrap(want - EX.yaw) * Math.min(1, dt * (w > 0 ? 3 : 1.4));
    const r = lerp(0.72, 0.96, w);
    const p = { x: EX.x + Math.cos(EX.yaw) * r, z: EX.z + Math.sin(EX.yaw) * r, y: gy + lerp(0.3, 0.86, w) + 0.018 * Math.sin(clock * 1.3) * (1 - w), g: lerp(G_TRAVEL, G_DUMP, w) + 0.06 * Math.sin(clock * 0.9) * (1 - w) + 0.45 * Math.sin(Math.max(0, sal) * 10) * w };
    EXC.house.rotation.y = -angWrap(EX.yaw - EX.psi);
    const u = r - 0.16, v = p.y - (gy + 0.25);
    const [th1, th2] = ik(u - BK * Math.cos(p.g), v - BK * Math.sin(p.g));
    EXC.boom.rotation.z = th1; EXC.stick.rotation.z = th2 - th1; EXC.bucket.rotation.z = p.g - th2;
    const pvx = 0.16, pvy = 0.1;
    const B = rot(th1, 0.36, -0.05), C = rot(th1, 0.44, 0.055), E = rot(th1, L1, 0), Dd = rot(th2, -0.09, 0.035);
    placeRod(EXC.rodA, 0.1, 0.02, pvx + B[0], pvy + B[1], 0.04);
    placeRod(EXC.rodB, pvx + C[0], pvy + C[1], pvx + E[0] + Dd[0], pvy + E[1] + Dd[1], 0.04);
    if (blobs) { const b = blobs[1]; b.visible = pe > 0; b.position.set(EX.x, gy - dropY(pe) + 0.006, EX.z); b.rotation.y = -EX.psi; b.material.opacity = ss(0, 1, pe); }
  }

  /* ================= câmera: encaixa o bloco no espaço livre do topo ================= */
  const AZ0 = 38 * Math.PI / 180, EL0 = 31 * Math.PI / 180;
  const FIT = []; for (const x of [-4.3, 4.3]) for (const z of [-4.3, 4.3]) FIT.push(new THREE.Vector3(x, 0.62, z), new THREE.Vector3(x, -BD - 0.16, z));
  let W = 0, H = 0, heroH = 1, S = 60, OX = 0, OY = 0;
  function aim(az, el) {
    const R = 30;
    camera.position.set(R * Math.cos(el) * Math.sin(az), R * Math.sin(el), R * Math.cos(el) * Math.cos(az));
    camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  }
  // posição de layout dentro do topo, sem os transforms das animações de entrada
  function caixa(el) {
    let x = 0, y = 0, e = el;
    while (e && e !== hero) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
    return [x, y, x + el.offsetWidth, y + el.offsetHeight];
  }
  // a linha do título ocupa a coluna inteira; aqui a caixa vai só até a última letra
  function caixaTexto(ln) {
    const b = caixa(ln);
    let e = ln.lastElementChild; while (e && e.lastElementChild) e = e.lastElementChild;
    if (e) { b[2] = caixa(e)[2]; return b; }
    const g = document.createRange(); g.selectNodeContents(ln);
    const r = g.getBoundingClientRect(), hr = hero.getBoundingClientRect();
    if (r.width) b[2] = r.right - hr.left;
    return b;
  }
  // casco convexo dos cantos do bloco na tela (cadeia monotônica)
  function casco(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    lo.pop(); up.pop(); return lo.concat(up);
  }
  // polígono convexo × retângulo [x0, y0, x1, y1] (eixos separadores)
  function cruza(P, r) {
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (const q of P) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); d = Math.max(d, q[1]); }
    if (b <= r[0] || a >= r[2] || d <= r[1] || c >= r[3]) return false;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], q = P[(i + 1) % P.length], nx = q[1] - p[1], ny = p[0] - q[0];
      let pmin = 1e18, pmax = -1e18, rmin = 1e18, rmax = -1e18;
      for (const v of P) { const t = v[0] * nx + v[1] * ny; pmin = Math.min(pmin, t); pmax = Math.max(pmax, t); }
      for (const t of [r[0] * nx + r[1] * ny, r[2] * nx + r[1] * ny, r[2] * nx + r[3] * ny, r[0] * nx + r[3] * ny]) { rmin = Math.min(rmin, t); rmax = Math.max(rmax, t); }
      if (pmax <= rmin || rmax <= pmin) return false;
    }
    return true;
  }
  /* No PC o bloco cresce: procura a maior escala em que a silhueta (o hexágono do bloco) não encosta
     no menu, na barra de nivelamento nem nos textos. A ponta da frente pode descer no vão entre o
     título e o texto ao lado. Devolve a escala e o centro do bloco na tela, ou null. */
  function encaixePC(x0, x1, y0, y1) {
    const hull = casco(FIT.map((p) => { _v.copy(p).applyMatrix4(camera.matrixWorldInverse); return [_v.x, _v.y]; }));
    const pad = Math.round(clamp(W * 0.014, 16, 28)), obs = [];
    const add = (b, extra = 0) => { if (b[2] > b[0] && b[3] > b[1]) obs.push([b[0] - pad, b[1] - pad, b[2] + pad + extra, b[3] + pad]); };
    add(caixa(levelBox), 60); // a barra alarga quando o texto muda
    hero.querySelectorAll('.ground .ln').forEach((ln) => add(caixaTexto(ln)));
    const mid = $('#hero-mid'); if (mid) add(caixa(mid));
    const topo = (nav ? nav.offsetHeight : 76) + 6, fundo = H - Math.max(20, H * 0.03), lado = Math.max(24, W * 0.03);
    const bw = x1 - x0, bh = y1 - y0, mx = (x0 + x1) / 2;
    const cabe = (s, cx, ty) => {
      const P = hull.map((q) => [cx + (q[0] - mx) * s, ty + (y1 - q[1]) * s]);
      for (const q of P) if (q[0] < lado || q[0] > W - lado || q[1] > fundo) return false;
      for (const r of obs) if (cruza(P, r)) return false;
      return true;
    };
    // o topo do bloco encosta no menu ou começa logo abaixo da barra de nivelamento (o que der mais escala)
    const tops = [topo], lv = caixa(levelBox); if (lv[3] > topo) tops.push(lv[3] + pad + 4);
    let best = 0, bx = W / 2, bt = topo;
    const tenta = (cx, t) => {
      const sMax = Math.min((W - 2 * lado) / bw, (fundo - t) / bh, 0.7 * W / bw);
      let lo = sMax * 0.2, hi = sMax;
      if (!(lo > 0) || !cabe(lo, cx, t)) return;
      if (cabe(hi, cx, t)) lo = hi;
      else for (let k = 0; k < 14; k++) { const s = (lo + hi) / 2; if (cabe(s, cx, t)) lo = s; else hi = s; }
      if (lo > best) { best = lo; bx = cx; bt = t; }
    };
    const passo = W * 0.6 / 36;
    for (const t of tops) for (let i = 0; i <= 36; i++) tenta(W * 0.2 + passo * i, t);
    if (!best) return null;
    { const c0 = bx, t0 = bt; for (let j = -6; j <= 6; j++) tenta(c0 + passo * j / 6, t0); } // refina em volta da melhor
    // com uma folga pequena, centraliza o bloco no espaço que sobra dos lados e embaixo
    const s = best * 0.97, st = Math.max(2, W * 0.003);
    if (!cabe(s, bx, bt)) return { s: best, cx: bx, cy: bt + bh * best / 2 };
    let a = bx, b = bx;
    while (a - st > 0 && cabe(s, a - st, bt)) a -= st;
    while (b + st < W && cabe(s, b + st, bt)) b += st;
    let cx = (a + b) / 2; if (!cabe(s, cx, bt)) cx = bx;
    let d = 0; while (bt + d + 4 < fundo && cabe(s, cx, bt + d + 4)) d += 4;
    let ty = bt + d / 2; if (!cabe(s, cx, ty)) ty = bt;
    return { s, cx, cy: ty + bh * s / 2 };
  }
  function fit() {
    const w = Math.max(1, hero.clientWidth), h = Math.max(1, hero.clientHeight);
    if (w !== W || h !== H || renderer.getPixelRatio() !== DPR) { W = w; H = h; renderer.setPixelRatio(DPR); renderer.setSize(W, H, false); }
    heroH = hero.offsetHeight || H;
    aim(AZ0, EL0);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of FIT) { _v.copy(p).applyMatrix4(camera.matrixWorldInverse); x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y); }
    const mob = innerWidth <= 860;
    const top = Math.max(nav ? nav.offsetHeight : 76, levelBox.offsetTop + levelBox.offsetHeight) + (mob ? 10 : 14);
    const bot = Math.min(H - 40, ground.offsetTop - (mob ? 8 : 14));
    const side = mob ? 10 : Math.max(24, W * 0.05);
    const rw = Math.max(100, W - 2 * side), rh = Math.max(110, bot - top);
    // faixa livre entre a barra e o título (no celular é o encaixe; no PC é o mínimo garantido)
    S = Math.min(rw / (x1 - x0), rh / (y1 - y0), (mob ? 1 : 0.62) * W / (x1 - x0));
    let rcx = W / 2, rcy = top + rh / 2;
    if (!mob) { const m = encaixePC(x0, x1, y0, y1); if (m && m.s > S) { S = m.s; rcx = m.cx; rcy = m.cy; } }
    OX = rcx - (x0 + x1) / 2 * S; OY = rcy + (y0 + y1) / 2 * S;
    hero.style.setProperty('--mundo-x', (rcx / W * 100).toFixed(1) + '%');
    hero.style.setProperty('--mundo-y', (rcy / H * 100).toFixed(1) + '%');
    pUni.uScale.value = S * renderer.getPixelRatio();
  }
  function placeCamera() {
    aim(AZ0 + heroP * 0.2, EL0 + heroP * 0.09);
    camera.left = -OX / S; camera.right = (W - OX) / S; camera.top = OY / S; camera.bottom = (OY - H) / S;
    camera.updateProjectionMatrix();
  }

  /* ================= mouse e dedo ================= */
  const ptr = { x: 0, y: 0, on: false };
  let touch = null, curOn = false;
  const _o = new THREE.Vector3(), _d = new THREE.Vector3();
  function hitTerrain(cx, cy) {
    const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return null;
    const nx = (cx - r.left) / r.width * 2 - 1, ny = 1 - (cy - r.top) / r.height * 2;
    if (nx < -1 || nx > 1 || ny < -1 || ny > 1) return null;
    _o.set(nx, ny, -1).unproject(camera); _d.set(0, 0, -1).transformDirection(camera.matrixWorld);
    const top = 0.9 * Math.max(amp, 0.02) + 0.05;
    let t0 = -1e9, t1 = 1e9;
    const slabs = [[_o.x, _d.x, -HALF, HALF], [_o.y, _d.y, -BD, top], [_o.z, _d.z, -HALF, HALF]];
    for (const [o, d, lo, hi] of slabs) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return null; continue; }
      let a = (lo - o) / d, b = (hi - o) / d; if (a > b) { const tt = a; a = b; b = tt; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
    if (t0 > t1) return null;
    const f = (t) => _o.y + _d.y * t - heightAt(_o.x + _d.x * t, _o.z + _d.z * t);
    if (f(t0) <= 0) return [_o.x + _d.x * t0, _o.z + _d.z * t0]; // bateu na lateral do bloco
    const step = 0.025;
    for (let t = t0 + step; t <= t1 + step; t += step) {
      if (f(t) <= 0) { let a = t - step, b = t; for (let q = 0; q < 8; q++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; } return [_o.x + _d.x * b, _o.z + _d.z * b]; }
    }
    return null;
  }
  function setCur(on) {
    if (!cur || !fine) return;
    if (on && !curOn) { cur.classList.add('big'); curOn = true; }
    else if (!on && curOn) { cur.classList.remove('big'); curOn = false; }
  }
  const ready = () => !dead && !window.__mundoFalhou && entT0 !== null && clock > entT0 + 1;
  const isUi = (el) => el && el.closest && el.closest('a,button,input,label,select,textarea');
  hero.addEventListener('pointermove', (e) => {
    if (dead) return;
    if (e.pointerType === 'mouse') {
      ptr.x = e.clientX; ptr.y = e.clientY;
      const ui = isUi(e.target); ptr.on = !ui;
      if (ui) curOn = false; // o cursor do site cuida de links e botões
    } else if (touch && e.pointerId === touch.id && ready() && !auto && !anim) {
      const h = hitTerrain(e.clientX, e.clientY); if (h) setTarget(h[0], h[1]);
    }
  }, { passive: true });
  hero.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { ptr.on = false; setCur(false); } });
  hero.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && !isUi(e.target)) touch = { id: e.pointerId }; }, { passive: true });
  hero.addEventListener('pointerup', (e) => {
    if (!touch || e.pointerId !== touch.id) return;
    touch = null;
    if (!ready() || auto || anim) return;
    const h = hitTerrain(e.clientX, e.clientY); if (h) setTarget(h[0], h[1]);
  });
  hero.addEventListener('pointercancel', () => { touch = null; });

  /* ================= barra de nivelamento ================= */
  let shown = -1, lastT = '', lastRef = null;
  const avgLV = () => sumLV / Math.max(1, nPct);
  function updLevel() {
    const a = avgLV(), pct = 1 - (1 - heroP) * (1 - a), p = Math.round(pct * 100);
    lvl.style.transform = `scaleX(${pct.toFixed(4)})`;
    if (p !== shown) { lvlN.textContent = p + '%'; shown = p; }
    const fin = pct > 0.985; levelBox.classList.toggle('done', fin);
    const t = fin ? 'Terreno nivelado' : (a > 0.005 || heroP > 0.01 || auto) ? 'Terraplenando…' : HINT;
    if (t !== lastT) { lvlT.textContent = t; lastT = t; }
    const ref = a > 0.97;
    if (ref !== lastRef) { lvlBtn.textContent = ref ? 'Refazer' : 'Nivelar'; lvlBtn.setAttribute('aria-label', ref ? 'Refazer o terreno' : 'Nivelar o terreno automaticamente'); lastRef = ref; }
  }
  lvlBtn.addEventListener('click', () => {
    if (dead || window.__mundoFalhou || entT0 === null || anim) return;
    if (avgLV() > 0.97) { startReset(); return; }
    if (!auto) { auto = { fase: 'ir' }; tgt = null; }
  });

  /* ================= quadro a quadro ================= */
  function emitters(dt, fwd, bx, bz) {
    // poeira da lâmina, proporcional à terra cortada
    const cut = cutAcc * DX * DX;
    if (cut > 0) {
      const n = Math.min(SMALL ? 4 : 7, Math.floor(cut * (SMALL ? 80 : 130) + rng()));
      const px = -Math.sin(G.psi), pz = Math.cos(G.psi);
      for (let q = 0; q < n; q++) {
        const side = (rng() - 0.5) * 0.7, y = heightAt(bx, bz) + 0.03;
        emitDust(bx + px * side + (rng() - 0.5) * 0.1, y, bz + pz * side + (rng() - 0.5) * 0.1, -Math.cos(G.psi) * 0.25 * Math.min(1, fwd / 3) + (rng() - 0.5) * 0.2, 0.18 + rng() * 0.25, -Math.sin(G.psi) * 0.25 * Math.min(1, fwd / 3) + (rng() - 0.5) * 0.2, 1.4 + rng() * 0.7, 0.1, 0.46 + rng() * 0.2, 0.3, DUST);
      }
      if (rng() < cut * 40) emitClod(bx + px * 0.26, heightAt(bx, bz) + 0.05, bz + pz * 0.26, px * 0.4 + (rng() - 0.5) * 0.3, 0.6 + rng() * 0.4, pz * 0.4 + (rng() - 0.5) * 0.3, CLOD);
    }
    // fumaça do escapamento, mais forte quando a patrol acelera
    if (G.landed) {
      G.puff -= dt * (Math.abs(G.v) > 0.2 ? 2.2 : 1);
      if (G.puff <= 0) { G.puff = 0.45 + rng() * 0.3; _v.set(-0.3, 0.45, 0.07).applyMatrix4(GRD.root.matrixWorld); emitDust(_v.x, _v.y, _v.z, (rng() - 0.5) * 0.06, 0.26 + rng() * 0.1, (rng() - 0.5) * 0.06, 1.6, 0.035, 0.2, 0.22, SMOKE); }
    }
    if (EX.landed) {
      EX.puff -= dt;
      if (EX.puff <= 0) { EX.puff = 0.7 + rng() * 0.5; _v.set(-0.16, 0.22, 0.12).applyMatrix4(EXC.house.matrixWorld); emitDust(_v.x, _v.y, _v.z, (rng() - 0.5) * 0.06, 0.24 + rng() * 0.1, (rng() - 0.5) * 0.06, 1.6, 0.035, 0.2, 0.2, SMOKE); }
    }
  }
  function tick(dt) {
    clock += dt;
    heroP = clamp(scrollY / (heroH * 0.75), 0, 1);
    const e = entT0 === null ? 0 : easeOut((clock - entT0) / 1.7);
    amp = e * (1 - heroP);
    uAmp.value = amp;
    TU.uContour.value = ss(0.15, 0.95, e);

    // terreno inteiro: completar no fim ou refazer
    if (anim) {
      const dur = anim.tipo === 'encher' ? 0.75 : 1.3, u = easeIO(clamp((clock - anim.t0) / dur, 0, 1));
      if (anim.tipo === 'encher') for (let k = 0; k < NV; k++) LV[k] = anim.LV0[k] + (1 - anim.LV0[k]) * u;
      else for (let k = 0; k < NV; k++) LV[k] = anim.LV0[k] * (1 - u);
      fullUpdate();
      if (u >= 1) { const tipo = anim.tipo; anim = null; if (tipo === 'encher') concluir(); }
    }

    // mouse: o ponto do terreno embaixo dele vira o alvo da patrol
    if (ptr.on && fine && ready() && !auto && !anim) {
      const h = hitTerrain(ptr.x, ptr.y);
      if (h) { setTarget(h[0], h[1]); setCur(true); } else setCur(false);
    }

    // patrol
    if (auto && !anim) autoDrive(dt);
    else if (tgt && !anim && G.landed) {
      control(tgt[0], tgt[1], VMAX, SMAX, dt); integrate(dt);
      if (Math.hypot(tgt[0] - G.x, tgt[1] - G.z) < 0.16 && Math.abs(G.v) < 0.05) tgt = null;
    } else { G.v = toward(G.v, 0, 4 * dt); G.steer = toward(G.steer, 0, 1.5 * dt); integrate(dt); G.stuck = 0; G.rev = 0; }

    // a lâmina nivela por onde passa (só andando para a frente)
    cutAcc = 0;
    const bx = G.x + Math.cos(G.psi) * 0.1, bz = G.z + Math.sin(G.psi) * 0.1;
    const fwd = G.v;
    if (fwd > 0.08 && G.bx !== null && !anim && G.landed) {
      const rin = auto ? 0.72 : 0.4, rout = auto ? 0.95 : 0.66;
      const d = Math.hypot(bx - G.bx, bz - G.bz), n = Math.min(60, Math.max(1, Math.ceil(d / 0.05)));
      for (let q = 1; q <= n; q++) levelAt(lerp(G.bx, bx, q / n), lerp(G.bz, bz, q / n), rin, rout);
    }
    G.bx = bx; G.bz = bz;
    if (dirtyJ1 >= 0) { flushRows(); checkTrees(); }

    updateTrees();
    placeGrader();
    placeExcavator(dt);
    GRD.root.updateMatrixWorld(); EXC.root.updateMatrixWorld();
    emitters(dt, fwd, bx, bz);
    stepParticles(dt);

    // piquete do alvo e onda da RN
    const showT = tgt && !auto && Math.hypot(tgt[0] - G.x, tgt[1] - G.z) > 0.3;
    if (tgt) TU.uTgtC.value.set(tgt[0], tgt[1]);
    TU.uTgtA.value = toward(TU.uTgtA.value, showT ? 1 : 0, dt * 5);
    if (scanT0 !== null) { const s = clock - scanT0; TU.uScanR.value = easeOut(s / 1.9) * 11.5; TU.uScanA.value = ss(0, 0.2, s) * (1 - ss(1.3, 2.1, s)); if (s > 2.2) scanT0 = null; }
    else TU.uScanA.value = 0;

    placeCamera();
    updLevel();
    if (!anim && !done && !auto && avgLV() > 0.965) startFill();
  }

  let raf = 0, last = 0, heroVis = true, nF = 0, accF = 0, adapted = false;
  function frame(now) {
    raf = 0;
    if (dead || window.__mundoFalhou) { dead = true; setCur(false); return; }
    if (!heroVis || document.hidden) return;
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
    try { tick(dt); renderer.render(scene, camera); } catch (err) { dead = true; falhar(err); return; }
    // celular ou PC fraco: reduz a resolução uma vez se o quadro passar de ~27 ms
    if (!adapted && clock > entT0 + 2.2) { nF++; accF += dt; if (nF === 90) { adapted = true; if (accF / nF > 0.027 && DPR > 1) { DPR = Math.max(1, DPR * 0.75); fit(); } } }
    raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (dead || entT0 === null || raf) return;
    if (heroVis && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function entrar() {
    if (entT0 !== null || dead) return;
    entT0 = clock + 0.25;
    for (const t of trees) t.g0 = entT0 + 0.15 + Math.hypot(t.x, t.z) / 5.7 * 0.8 + rng() * 0.15;
    kick();
  }
  new IntersectionObserver((es) => { heroVis = es[es.length - 1].isIntersecting; kick(); }).observe(hero);
  document.addEventListener('visibilitychange', kick);
  let fitQueued = false;
  const queueFit = () => {
    if (fitQueued || dead) return; fitQueued = true;
    requestAnimationFrame(() => { fitQueued = false; if (dead) return; fit(); if (!raf) { placeCamera(); renderer.render(scene, camera); } });
  };
  if ('ResizeObserver' in window) { const ro = new ResizeObserver(queueFit); ro.observe(hero); ro.observe(ground); }
  addEventListener('resize', queueFit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueFit);

  /* ================= início ================= */
  fit();
  tick(0);
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  canvas.classList.add('on');
  window.__mundoPronto = true;
  dispatchEvent(new Event('mundo:pronto'));
  if (window.__introFim || !document.getElementById('intro')) entrar(); else addEventListener('intro:fim', entrar, { once: true });

  // gancho de teste, só no localhost (o painel do navegador fica oculto e segura o requestAnimationFrame)
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) window.__mundo = {
    get estado() { return { amp: +amp.toFixed(3), nivelado: +avgLV().toFixed(3), heroP: +heroP.toFixed(3), auto: auto ? auto.fase : null, anim: anim ? anim.tipo : null, feito: done, patrol: [+G.x.toFixed(2), +G.z.toFixed(2), +G.v.toFixed(2)], alvo: tgt && tgt.map((v) => +v.toFixed(2)), dpr: DPR, escala: +S.toFixed(1), relogio: +clock.toFixed(2), sombras: SHADOWS, grade: N }; },
    passo(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) tick(dt); renderer.render(scene, camera); return this.estado; },
    alvo(x, z) { setTarget(x, z); return tgt; },
    tocar(cx, cy) { const h = hitTerrain(cx, cy); if (h) setTarget(h[0], h[1]); return h; },
  };
}
