/* Pinheiro Locações · kit das máquinas em maquete (mundo 3D)
   Materiais, peças e as máquinas feitas em código, usados pelo topo (mundo3d.js) e pela frota (frota3d.js).
   Em cada máquina a frente é +x local e o chão é y = 0. Logos de fabricantes ficam de fora: na cabine vai o P e L
   da Pinheiro, e os caminhões têm a cabine branca com a faixa azul, como os da empresa. */

// Tone mapping "PBR Neutral" (Khronos). O Three r160 ainda não tem, então entra como Custom.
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

// troca o tone mapping "Custom" vazio pelo Neutral (pode ser chamado mais de uma vez)
export function tonsNeutros(THREE) {
  const c = THREE.ShaderChunk;
  c.tonemapping_pars_fragment = c.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', NEUTRAL);
}

// ambiente para reflexos (pintura amarela, vidros, cromados): céu azul, horizonte claro e chão de terra
export function ambiente(THREE, renderer) {
  const envScene = new THREE.Scene();
  const sg = new THREE.SphereGeometry(10, 32, 16); const p = sg.attributes.position; const cols = new Float32Array(p.count * 3);
  const top = new THREE.Color('#7F9BE0'), hor = new THREE.Color('#E6D3BA'), grd = new THREE.Color('#3B2A26'), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10; if (y > 0) c.copy(hor).lerp(top, Math.pow(y, 0.6)); else c.copy(hor).lerp(grd, Math.pow(-y, 0.5)); cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
  sg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(sg, skyMat));
  const panelMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); panelMat.color.setRGB(3, 2.8, 2.5);
  const pg = new THREE.PlaneGeometry(7, 3.5);
  const panel = new THREE.Mesh(pg, panelMat); panel.position.set(-5, 6.5, -3); panel.lookAt(0, 0, 0); envScene.add(panel);
  const pm = new THREE.PMREMGenerator(renderer); const tex = pm.fromScene(envScene, 0.04).texture; pm.dispose();
  sg.dispose(); pg.dispose(); skyMat.dispose(); panelMat.dispose();
  return tex;
}

export function criarKit(THREE, { SHADOWS = false } = {}) {
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ envMapIntensity: 0.5 }, o));
  function canvasTex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
  const lerp = (a, b, t) => a + (b - a) * t;

  const MAT = {
    yellow: std({ color: '#F0BC2E', roughness: 0.4, metalness: 0.1 }),
    dark: std({ color: '#1F2128', roughness: 0.88 }),
    trim: std({ color: '#30343E', roughness: 0.6, metalness: 0.2 }),
    steel: std({ color: '#80858F', roughness: 0.35, metalness: 0.8 }),
    chrome: std({ color: '#E3E7EE', roughness: 0.15, metalness: 1 }),
    glass: std({ color: '#1C2A58', roughness: 0.06, metalness: 0.35 }),
    // pneus com garras (faceados, para a rotação aparecer), caminhões e detalhes
    tire: std({ color: '#1F2128', roughness: 0.9, flatShading: true }),
    white: std({ color: '#EEF0F3', roughness: 0.32, metalness: 0.05 }),
    navy: std({ color: '#253982', roughness: 0.4, metalness: 0.1 }),
    deck: std({ color: '#B4B9C3', roughness: 0.55, metalness: 0.35 }),
    wood: std({ color: '#9A6B43', roughness: 0.85 }),
    basket: std({ color: '#D2552E', roughness: 0.45 }),
    orange: std({ color: '#F08A24', roughness: 0.35, emissive: '#B04A00', emissiveIntensity: 0.25 }),
    amber: std({ color: '#FFB21E', roughness: 0.3, emissive: '#FF9A00', emissiveIntensity: 0.5 }),
    lamp: std({ color: '#F4F1E6', roughness: 0.2, emissive: '#FFF4D6', emissiveIntensity: 0.35 }),
    red: std({ color: '#B3221B', roughness: 0.35, emissive: '#7A0E0A', emissiveIntensity: 0.4 }),
  };

  /* ---------- peças ---------- */
  function shade(m) { m.castShadow = SHADOWS; m.receiveShadow = SHADOWS; return m; }
  function addBox(parent, w, h, d, mat, x, y, z) { const m = shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)); m.position.set(x, y, z); parent.add(m); return m; }
  function addCyl(parent, rt, rb, h, seg, mat, x, y, z, axis) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    if (axis === 'z') g.rotateX(Math.PI / 2); else if (axis === 'x') g.rotateZ(Math.PI / 2);
    const m = shade(new THREE.Mesh(g, mat)); m.position.set(x, y, z); parent.add(m); return m;
  }
  // caixa que começa no pino (x = 0) e vai até x = L: braços, lanças e hastes
  function addArm(parent, L, h, d, mat, z = 0, y = 0) { const g = new THREE.BoxGeometry(L, h, d); g.translate(L / 2, 0, 0); const m = shade(new THREE.Mesh(g, mat)); m.position.set(0, y, z); parent.add(m); return m; }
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

  // pneu: cilindro deitado no eixo z; com "garras" (raio alternado) a rotação fica visível
  const tireCache = new Map();
  function tireGeo(r, w, lug) {
    const key = r + '|' + w + '|' + lug; if (tireCache.has(key)) return tireCache.get(key);
    const seg = lug < 1 ? (lug < 0.93 ? 24 : 32) : 20;
    const g = new THREE.CylinderGeometry(r, r, w, seg, 1); g.rotateX(Math.PI / 2);
    if (lug < 1) {
      const p = g.attributes.position, step = Math.PI * 2 / seg;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), rr = Math.hypot(x, y); if (rr < r * 0.999) continue;
        const k = Math.round(Math.atan2(y, x) / step); if (((k % 2) + 2) % 2) { p.setX(i, x * lug); p.setY(i, y * lug); }
      }
      g.computeVertexNormals();
    }
    tireCache.set(key, g); return g;
  }
  function addWheel(parent, list, x, z, r, w, rimMat, lug) {
    const g = new THREE.Group(); g.position.set(x, r, z); parent.add(g);
    const t = shade(new THREE.Mesh(tireGeo(r, w, lug), MAT.tire)); g.add(t);
    const rg = new THREE.CylinderGeometry(r * 0.56, r * 0.56, w + 0.006, 9); rg.rotateX(Math.PI / 2);
    t.add(new THREE.Mesh(rg, rimMat));
    const hg = new THREE.CylinderGeometry(r * 0.2, r * 0.2, w + 0.012, 8); hg.rotateX(Math.PI / 2);
    t.add(new THREE.Mesh(hg, MAT.trim));
    list.push({ g, w: t, r });
    return g;
  }
  // haste hidráulica entre dois pontos do plano xy do pai
  const rodGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  function makeRod(parent, r, mat) { const m = shade(new THREE.Mesh(rodGeo, mat)); m.userData.r = r; parent.add(m); return m; }
  function placeRod(m, ax, ay, bx, by, z) { const dx = bx - ax, dy = by - ay, r = m.userData.r || 0.016; m.position.set((ax + bx) / 2, (ay + by) / 2, z); m.rotation.set(0, 0, Math.atan2(dy, dx) - Math.PI / 2); m.scale.set(r, Math.hypot(dx, dy), r); }
  // ponto (x, y) de um grupo filho, visto no plano do pai (só rotação em z)
  const inParent = (grp, x, y) => { const c = Math.cos(grp.rotation.z), s = Math.sin(grp.rotation.z); return [grp.position.x + x * c - y * s, grp.position.y + x * s + y * c]; };
  // cilindro hidráulico: camisa amarela mais grossa + haste cromada
  function makeJack(parent, rb, rr) { return { barrel: makeRod(parent, rb, MAT.yellow), rod: makeRod(parent, rr, MAT.chrome) }; }
  function placeJack(j, ax, ay, bx, by, z, f = 0.55) { const mx = lerp(ax, bx, f), my = lerp(ay, by, f); placeRod(j.barrel, ax, ay, mx, my, z); placeRod(j.rod, mx, my, bx, by, z); }
  // caçamba de carregadeira: pino atrás, no alto; a boca aponta para +x
  function loaderBucket(parent, wd, dp, ht, mat) {
    addBox(parent, dp, 0.012, wd, mat, dp * 0.47, -ht * 0.68, 0);
    { const m = addBox(parent, 0.012, ht, wd, mat, 0.004, -ht * 0.22, 0); m.rotation.z = -0.3; }
    for (const z of [-wd / 2, wd / 2]) addBox(parent, dp, ht * 0.82, 0.01, mat, dp * 0.42, -ht * 0.3, z);
    addBox(parent, 0.022, 0.012, wd + 0.006, MAT.steel, dp * 0.98, -ht * 0.68, 0);
    const n = wd > 0.3 ? 5 : 4;
    for (let q = 0; q < n; q++) addBox(parent, 0.026, 0.01, 0.016, MAT.trim, dp * 0.98 + 0.02, -ht * 0.69, (q - (n - 1) / 2) * wd / n);
  }

  /* ---------- escavadeira hidráulica ---------- */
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
    { const g = new THREE.BoxGeometry(L1, 0.075, 0.062); g.translate(L1 / 2, 0, 0); boom.add(shade(new THREE.Mesh(g, MAT.yellow))); }
    const stick = new THREE.Group(); stick.position.x = L1; boom.add(stick);
    addCyl(stick, 0.03, 0.03, 0.075, 12, MAT.trim, 0, 0, 0, 'z');
    { const g = new THREE.BoxGeometry(L2 + 0.1, 0.06, 0.05); g.translate((L2 - 0.1) / 2, 0, 0); stick.add(shade(new THREE.Mesh(g, MAT.yellow))); }
    const bucket = new THREE.Group(); bucket.position.x = L2; stick.add(bucket);
    addBox(bucket, 0.13, 0.085, 0.125, MAT.steel, 0.075, 0.01, 0);
    addBox(bucket, 0.04, 0.05, 0.06, MAT.yellow, 0.01, 0.04, 0);
    for (const tz of [-0.045, 0, 0.045]) addBox(bucket, 0.03, 0.014, 0.016, MAT.trim, 0.152, -0.02, tz);
    const rodA = makeRod(house, 0.016, MAT.chrome), rodB = makeRod(house, 0.016, MAT.chrome);
    return { root, house, boom, stick, bucket, rodA, rodB };
  }
  function ik(wx, wy) {
    let D = Math.hypot(wx, wy); const a = Math.atan2(wy, wx); D = Math.min(L1 + L2 - 0.004, Math.max(0.2, D));
    const cb = Math.min(1, Math.max(-1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))); const th1 = a + Math.acos(cb);
    const ex = L1 * Math.cos(th1), ey = L1 * Math.sin(th1);
    return [th1, Math.atan2(D * Math.sin(a) - ey, D * Math.cos(a) - ex)];
  }
  const rot = (th, a, b) => [a * Math.cos(th) - b * Math.sin(th), a * Math.sin(th) + b * Math.cos(th)];
  // braço da escavadeira: (u, v) é a ponta da caçamba em relação ao pino da lança; g é o ângulo da caçamba
  function poseExcavatorArm(E, u, v, g) {
    const [th1, th2] = ik(u - BK * Math.cos(g), v - BK * Math.sin(g));
    E.boom.rotation.z = th1; E.stick.rotation.z = th2 - th1; E.bucket.rotation.z = g - th2;
    const pvx = 0.16, pvy = 0.1;
    const B = rot(th1, 0.36, -0.05), C = rot(th1, 0.44, 0.055), Ee = rot(th1, L1, 0), Dd = rot(th2, -0.09, 0.035);
    placeRod(E.rodA, 0.1, 0.02, pvx + B[0], pvy + B[1], 0.04);
    placeRod(E.rodB, pvx + C[0], pvy + C[1], pvx + Ee[0] + Dd[0], pvy + Ee[1] + Dd[1], 0.04);
  }

  /* ---------- patrol (motoniveladora) ---------- */
  function makeGrader() {
    const root = new THREE.Group();
    const wheelGeo = new THREE.CylinderGeometry(0.078, 0.078, 0.052, 18); wheelGeo.rotateX(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.056, 10); hubGeo.rotateX(Math.PI / 2);
    const wheels = [];
    const mkWheel = (x, z, steer) => { const g = new THREE.Group(); g.position.set(x, 0.078, z); root.add(g); const w = shade(new THREE.Mesh(wheelGeo, MAT.dark)); g.add(w); w.add(new THREE.Mesh(hubGeo, MAT.yellow)); wheels.push({ g, w, steer }); };
    mkWheel(0.52, -0.135, true); mkWheel(0.52, 0.135, true);
    for (const x of [-0.235, -0.405]) { mkWheel(x, -0.142, false); mkWheel(x, 0.142, false); }
    addBox(root, 0.09, 0.08, 0.22, MAT.yellow, 0.575, 0.12, 0);
    addBox(root, 0.6, 0.055, 0.075, MAT.yellow, 0.27, 0.205, 0);
    const blade = new THREE.Group(); blade.position.set(0.1, 0.052, 0); blade.rotation.y = 0.42; root.add(blade);
    addBox(blade, 0.034, 0.072, 0.5, MAT.steel, 0, 0, 0);
    addBox(blade, 0.012, 0.014, 0.5, MAT.trim, 0.02, -0.03, 0);
    const ring = shade(new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.011, 6, 22), MAT.trim)); ring.rotation.x = Math.PI / 2; ring.position.set(0.13, 0.125, 0); root.add(ring);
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

  /* ---------- pá carregadeira (XCMG LW300KV da frota) ---------- */
  function makeLoader() {
    const root = new THREE.Group(), wheels = [];
    for (const x of [0.18, -0.18]) for (const z of [-0.128, 0.128]) addWheel(root, wheels, x, z, 0.094, 0.068, MAT.yellow, 0.88);
    // chassi dianteiro e traseiro, articulados no meio
    addBox(root, 0.3, 0.07, 0.13, MAT.yellow, 0.14, 0.12, 0);
    addBox(root, 0.44, 0.08, 0.15, MAT.yellow, -0.22, 0.125, 0);
    addCyl(root, 0.026, 0.026, 0.1, 10, MAT.trim, 0, 0.13, 0);
    addBox(root, 0.07, 0.17, 0.16, MAT.yellow, 0.06, 0.2, 0); // torre dos braços
    for (const z of [-0.128, 0.128]) {
      addBox(root, 0.19, 0.014, 0.078, MAT.yellow, 0.18, 0.2, z);
      addBox(root, 0.2, 0.014, 0.078, MAT.yellow, -0.18, 0.2, z);
      addBox(root, 0.014, 0.06, 0.078, MAT.yellow, -0.277, 0.17, z);
    }
    // capô do motor, grade e contrapeso
    addBox(root, 0.29, 0.12, 0.2, MAT.yellow, -0.3, 0.22, 0);
    addBox(root, 0.26, 0.026, 0.17, MAT.yellow, -0.3, 0.292, 0);
    addBox(root, 0.012, 0.09, 0.15, MAT.trim, -0.448, 0.225, 0);
    addBox(root, 0.05, 0.085, 0.27, MAT.yellow, -0.465, 0.115, 0);
    for (const z of [-0.1, 0.1]) addBox(root, 0.006, 0.022, 0.03, MAT.red, -0.49, 0.14, z);
    addCyl(root, 0.011, 0.011, 0.085, 8, MAT.trim, -0.37, 0.33, 0.055);
    addDecal(root, 0.07, -0.3, 0.215, 0.1011, 1); addDecal(root, 0.07, -0.3, 0.215, -0.1011, -1);
    // cabine (moldura escura, como a da foto)
    const cab = new THREE.Group(); cab.position.set(-0.05, 0.165, 0); root.add(cab);
    addBox(cab, 0.15, 0.18, 0.17, MAT.glass, 0, 0.09, 0);
    addBox(cab, 0.176, 0.022, 0.192, MAT.trim, 0, 0.19, 0);
    for (const x of [-0.07, 0.07]) for (const z of [-0.081, 0.081]) addBox(cab, 0.016, 0.18, 0.016, MAT.trim, x, 0.09, z);
    addBox(cab, 0.162, 0.024, 0.18, MAT.trim, 0, 0.012, 0);
    addBox(cab, 0.028, 0.014, 0.05, MAT.amber, -0.04, 0.208, 0);
    // braços e caçamba
    const LA = 0.4;
    const arms = new THREE.Group(); arms.position.set(0.06, 0.27, 0); root.add(arms);
    for (const z of [-0.1, 0.1]) addArm(arms, LA, 0.052, 0.03, MAT.yellow, z);
    addCyl(arms, 0.016, 0.016, 0.2, 10, MAT.yellow, LA * 0.56, -0.012, 0, 'z');
    addCyl(arms, 0.02, 0.02, 0.23, 10, MAT.trim, 0, 0, 0, 'z');
    const bucket = new THREE.Group(); bucket.position.x = LA; arms.add(bucket);
    loaderBucket(bucket, 0.34, 0.16, 0.12, MAT.yellow);
    addCyl(bucket, 0.014, 0.014, 0.22, 8, MAT.trim, 0, 0, 0, 'z');
    const lift = [makeJack(root, 0.019, 0.011), makeJack(root, 0.019, 0.011)];
    const tilt = makeJack(root, 0.02, 0.012);
    const A0 = Math.asin((0.088 - 0.27) / LA);
    function pose(d, t) {
      const idle = d * Math.sin(t * 0.8) * 0.06;
      const a = lerp(A0, 0.2, d) + idle;
      arms.rotation.z = a; bucket.rotation.z = lerp(0.02, -0.62, d) - idle * 0.6 - a;
      for (let s = 0; s < 2; s++) { const p = inParent(arms, LA * 0.42, -0.03); placeJack(lift[s], 0.17, 0.11, p[0], p[1], s ? 0.07 : -0.07, 0.5); }
      const top = inParent(arms, LA, 0), bt = rotZ(bucket.rotation.z + a, -0.01, 0.05);
      placeJack(tilt, 0.1, 0.31, top[0] + bt[0], top[1] + bt[1], 0, 0.5);
    }
    pose(0, 0);
    return { root, wheels, pose, smoke: { obj: root, p: new THREE.Vector3(-0.37, 0.38, 0.055) } };
  }
  const rotZ = (th, x, y) => [x * Math.cos(th) - y * Math.sin(th), x * Math.sin(th) + y * Math.cos(th)];

  /* ---------- retroescavadeira (John Deere e JCB 3CX da frota) ---------- */
  function makeBackhoe() {
    const root = new THREE.Group(), wheels = [];
    for (const z of [-0.128, 0.128]) addWheel(root, wheels, -0.15, z, 0.1, 0.075, MAT.yellow, 0.88);
    for (const z of [-0.122, 0.122]) addWheel(root, wheels, 0.2, z, 0.07, 0.055, MAT.yellow, 0.88);
    addBox(root, 0.62, 0.06, 0.13, MAT.dark, 0.02, 0.115, 0);
    // capô na frente
    addBox(root, 0.26, 0.12, 0.16, MAT.yellow, 0.215, 0.2, 0);
    { const m = addBox(root, 0.21, 0.03, 0.15, MAT.yellow, 0.205, 0.268, 0); m.rotation.z = -0.12; }
    addBox(root, 0.01, 0.095, 0.13, MAT.trim, 0.347, 0.19, 0);
    addBox(root, 0.03, 0.05, 0.2, MAT.trim, 0.36, 0.11, 0);
    addCyl(root, 0.011, 0.011, 0.16, 8, MAT.trim, 0.1, 0.34, 0.058);
    addDecal(root, 0.065, 0.215, 0.2, 0.0811, 1); addDecal(root, 0.065, 0.215, 0.2, -0.0811, -1);
    // cabine alta, toda envidraçada, teto amarelo
    const cab = new THREE.Group(); cab.position.set(-0.1, 0.16, 0); root.add(cab);
    addBox(cab, 0.26, 0.03, 0.25, MAT.yellow, 0, 0, 0);
    addBox(cab, 0.21, 0.25, 0.2, MAT.glass, 0, 0.14, 0);
    addBox(cab, 0.25, 0.022, 0.23, MAT.yellow, 0, 0.275, 0);
    for (const x of [-0.1, 0.1]) for (const z of [-0.096, 0.096]) addBox(cab, 0.016, 0.25, 0.016, MAT.trim, x, 0.14, z);
    addBox(cab, 0.026, 0.014, 0.05, MAT.amber, -0.07, 0.293, 0.06);
    for (const z of [-0.128, 0.128]) addBox(root, 0.21, 0.016, 0.088, MAT.yellow, -0.15, 0.215, z);
    addBox(root, 0.09, 0.11, 0.22, MAT.yellow, -0.31, 0.17, 0); // suporte da retro
    // carregadeira da frente (braços escuros)
    const LA = 0.48;
    const arms = new THREE.Group(); arms.position.set(0.0, 0.27, 0); root.add(arms);
    for (const z of [-0.1, 0.1]) addArm(arms, LA, 0.04, 0.022, MAT.trim, z);
    addCyl(arms, 0.014, 0.014, 0.2, 10, MAT.trim, LA * 0.6, -0.01, 0, 'z');
    const fb = new THREE.Group(); fb.position.x = LA; arms.add(fb);
    loaderBucket(fb, 0.3, 0.13, 0.1, MAT.yellow);
    const lift = [makeJack(root, 0.016, 0.009), makeJack(root, 0.016, 0.009)];
    // retro: coluna que gira, lança curva, braço e caçamba (o grupo olha para trás)
    const swing = new THREE.Group(); swing.position.set(-0.37, 0.2, 0); root.add(swing);
    addBox(swing, 0.05, 0.1, 0.07, MAT.yellow, 0.0, 0.0, 0);
    const bm = new THREE.Group(); bm.position.set(0.02, 0.04, 0); swing.add(bm);
    addArm(bm, 0.21, 0.046, 0.04, MAT.yellow);
    const bm2 = new THREE.Group(); bm2.position.x = 0.2; bm2.rotation.z = -0.55; bm.add(bm2);
    addArm(bm2, 0.17, 0.042, 0.038, MAT.yellow);
    addCyl(bm2, 0.02, 0.02, 0.05, 10, MAT.trim, 0, 0, 0, 'z');
    const E = [0.2 + 0.17 * Math.cos(-0.55), 0.17 * Math.sin(-0.55)];
    const stick = new THREE.Group(); stick.position.set(E[0], E[1], 0); bm.add(stick);
    addArm(stick, 0.28, 0.034, 0.03, MAT.yellow);
    addCyl(stick, 0.017, 0.017, 0.045, 10, MAT.trim, 0, 0, 0, 'z');
    const hb = new THREE.Group(); hb.position.x = 0.28; stick.add(hb);
    addBox(hb, 0.075, 0.055, 0.09, MAT.steel, 0.032, -0.02, 0);
    for (const z of [-0.03, 0, 0.03]) addBox(hb, 0.02, 0.012, 0.014, MAT.trim, 0.078, -0.04, z);
    const jBoom = makeJack(swing, 0.017, 0.01), jStick = makeJack(swing, 0.015, 0.009);
    // sapatas estabilizadoras
    const legs = [-1, 1].map((s) => {
      const g = new THREE.Group(); g.position.set(-0.37, 0.15, s * 0.11); root.add(g);
      addBox(g, 0.03, 0.17, 0.03, MAT.trim, 0, -0.085, 0);
      addBox(g, 0.06, 0.012, 0.05, MAT.dark, 0, -0.17, 0);
      return { g, s };
    });
    function pose(d, t) {
      const idle = d * Math.sin(t * 0.7);
      const a = lerp(-0.3, -0.12, d) + idle * 0.04;
      arms.rotation.z = a; fb.rotation.z = lerp(-0.25, -0.55, d) - a;
      for (let s = 0; s < 2; s++) { const p = inParent(arms, LA * 0.45, -0.025); placeJack(lift[s], 0.13, 0.15, p[0], p[1], s ? 0.1 : -0.1, 0.5); }
      swing.rotation.y = Math.PI + d * 0.35 * Math.sin(t * 0.3);
      bm.rotation.z = lerp(1.2, 0.75, d);
      stick.rotation.z = lerp(-3.0, -1.85 + 0.25 * Math.sin(t * 0.8), d);
      hb.rotation.z = lerp(-1.2, -0.9 + 0.5 * Math.sin(t * 0.8 + 1.2), d);
      const b1 = inParent(bm, 0.12, 0.03);
      placeJack(jBoom, 0.03, -0.07, b1[0], b1[1], 0, 0.5);
      const s0 = inParent(bm, 0.16, 0.05), sT = inParent(bm, E[0] + rotZ(stick.rotation.z, -0.06, 0.03)[0], E[1] + rotZ(stick.rotation.z, -0.06, 0.03)[1]);
      placeJack(jStick, s0[0], s0[1], sT[0], sT[1], 0, 0.5);
      for (const L of legs) L.g.rotation.x = -L.s * lerp(2.7, 0.62, d);
    }
    pose(0, 0);
    return { root, wheels, pose, smoke: { obj: root, p: new THREE.Vector3(0.1, 0.43, 0.058) } };
  }

  /* ---------- placa com texto (letreiro do caminhão) ---------- */
  function textPlate(w, h, draw) {
    const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
    const tex = canvasTex(c);
    const paint = () => { draw(c.getContext('2d'), c.width, c.height); tex.needsUpdate = true; };
    paint();
    if (document.fonts && document.fonts.load) Promise.race([document.fonts.load('800 40px Unbounded'), new Promise((r) => setTimeout(r, 3000))]).then(paint).catch(() => {});
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), std({ map: tex, roughness: 0.45 }));
  }
  const drawLogo = (g, x, y, s) => {
    g.save(); g.translate(x, y); g.scale(s, s); g.translate(-76.5, -72.5); g.lineWidth = 15; g.lineJoin = 'miter';
    g.strokeStyle = '#253982'; g.stroke(new Path2D('M35 106V47l41-24 42 24v26L77 96'));
    g.strokeStyle = '#F0BC2E'; g.stroke(new Path2D('M53 49v60l23 13 42-24V84')); g.restore();
  };
  // faixa refletiva vermelha e branca das laterais (obrigatória nos caminhões)
  const reflexTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 8; const g = c.getContext('2d');
    g.fillStyle = '#C8231C'; g.fillRect(0, 0, 32, 8); g.fillStyle = '#F2F2F2'; g.fillRect(32, 0, 32, 8);
    const t = canvasTex(c); t.wrapS = THREE.RepeatWrapping; return t;
  })();
  function reflex(parent, len, x, y, z, faceZ) {
    const t = reflexTex.clone(); t.repeat.set(len / 0.1, 1); t.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.014), std({ map: t, roughness: 0.3, emissive: '#3A0A08', emissiveIntensity: 0.3 }));
    m.position.set(x, y, z); if (faceZ < 0) m.rotation.y = Math.PI; parent.add(m); return m;
  }
  // cabine avançada branca com a faixa azul e o P e L na porta
  function truckCab(parent, x, w, h, d, opts) {
    const cab = new THREE.Group(); cab.position.set(x, 0.135, 0); parent.add(cab);
    const fx = w / 2;
    addBox(cab, w, h, d, MAT.white, 0, h / 2, 0);
    addBox(cab, 0.004, h * 0.42, d - 0.04, MAT.glass, fx + 0.001, h * 0.7, 0);
    for (const z of [-1, 1]) addBox(cab, w * 0.36, h * 0.33, 0.004, MAT.glass, fx - w * 0.24, h * 0.72, z * (d / 2 + 0.001));
    if (opts.band) { addBox(cab, w + 0.004, h * 0.19, d + 0.004, MAT.navy, 0, h * 0.095, 0); addBox(cab, w + 0.005, 0.008, d + 0.005, MAT.yellow, 0, h * 0.2, 0); }
    addBox(cab, 0.006, h * 0.24, d * 0.6, MAT.dark, fx + 0.002, h * 0.33, 0);
    for (const z of [-1, 1]) addBox(cab, 0.006, 0.024, 0.048, MAT.lamp, fx + 0.002, h * 0.17, z * d * 0.37);
    addBox(cab, 0.034, 0.045, d + 0.012, MAT.dark, fx + 0.004, -0.01, 0);
    for (const z of [-1, 1]) { addBox(cab, 0.01, 0.07, 0.01, MAT.dark, fx - 0.02, h * 0.78, z * (d / 2 + 0.024)); addBox(cab, 0.02, 0.006, 0.03, MAT.dark, fx - 0.02, h * 0.92, z * (d / 2 + 0.01)); }
    addDecal(cab, Math.min(0.085, h * 0.29), -w * 0.05, h * 0.4, d / 2 + 0.0012, 1); addDecal(cab, Math.min(0.085, h * 0.29), -w * 0.05, h * 0.4, -(d / 2 + 0.0012), -1);
    if (opts.marker) for (const z of [-1, 1]) addBox(cab, 0.03, 0.018, 0.006, MAT.orange, fx - 0.02, h * 0.22, z * (d / 2 + 0.002));
    return cab;
  }

  /* ---------- caminhão prancha: cavalo 6x4 e prancha que leva duas máquinas, como na foto ---------- */
  function makeTruck() {
    const root = new THREE.Group(), wheels = [];
    addBox(root, 0.92, 0.05, 0.15, MAT.dark, -0.02, 0.1, 0);
    for (const z of [-0.128, 0.128]) addWheel(root, wheels, 0.27, z, 0.068, 0.058, MAT.chrome, 0.965);
    for (const x of [-0.2, -0.335]) for (const z of [-0.118, 0.118]) addWheel(root, wheels, x, z, 0.068, 0.1, MAT.steel, 0.965);
    const cab = truckCab(root, 0.33, 0.27, 0.29, 0.33, { band: true });
    addBox(cab, 0.23, 0.075, 0.322, MAT.white, -0.015, 0.325, 0); // teto alto
    const visor = textPlate(0.3, 0.05, (g, W, H) => {
      g.fillStyle = '#EEF0F3'; g.fillRect(0, 0, W, H);
      drawLogo(g, H * 0.62, H / 2, H / 150 * 0.9);
      g.fillStyle = '#253982'; g.font = `800 ${Math.round(H * 0.56)}px Unbounded, system-ui, sans-serif`; g.textBaseline = 'middle';
      try { g.letterSpacing = '3px'; } catch (e) { /* opcional */ }
      g.fillText('PINHEIRO', H * 1.25, H * 0.54);
    });
    visor.rotation.y = Math.PI / 2; visor.position.set(0.1012, 0.325, 0); cab.add(visor);
    const beacon = std({ color: '#FFB21E', roughness: 0.3, emissive: '#FF9A00', emissiveIntensity: 0.4 });
    addBox(cab, 0.03, 0.02, 0.07, beacon, -0.07, 0.373, 0);
    addCyl(root, 0.013, 0.013, 0.22, 10, MAT.chrome, 0.165, 0.33, -0.13);
    addCyl(root, 0.04, 0.04, 0.15, 14, MAT.chrome, 0.06, 0.12, -0.152, 'x');
    addBox(root, 0.1, 0.07, 0.05, MAT.dark, 0.06, 0.12, 0.14);
    addCyl(root, 0.07, 0.07, 0.016, 20, MAT.dark, -0.27, 0.168, 0);
    for (const z of [-0.118, 0.118]) addBox(root, 0.3, 0.012, 0.108, MAT.dark, -0.27, 0.158, z);
    // prancha (semirreboque): o pino-rei fica sobre a quinta roda
    const trailer = new THREE.Group(); trailer.position.x = -0.5; root.add(trailer);
    addBox(trailer, 0.38, 0.06, 0.3, MAT.white, 0.17, 0.215, 0);
    { const m = addBox(trailer, 0.17, 0.05, 0.3, MAT.white, -0.06, 0.165, 0); m.rotation.z = 0.62; }
    addBox(trailer, 2.2, 0.04, 0.34, MAT.deck, -1.15, 0.11, 0);
    for (const z of [-0.173, 0.173]) addBox(trailer, 2.2, 0.035, 0.012, MAT.dark, -1.15, 0.1, z);
    for (const z of [-1, 1]) reflex(trailer, 2.16, -1.15, 0.1, z * 0.1795, z);
    for (let q = 0; q < 9; q++) for (const z of [-0.176, 0.176]) addBox(trailer, 0.012, 0.012, 0.008, MAT.trim, -0.15 - q * 0.25, 0.123, z); // ganchos de amarração
    for (const x of [-1.78, -1.93, -2.08]) for (const z of [-0.118, 0.118]) addWheel(trailer, wheels, x, z, 0.048, 0.09, MAT.steel, 0.965);
    // rampas traseiras levantadas para viajar
    for (const z of [-0.105, 0.105]) {
      const r = new THREE.Group(); r.position.set(-2.25, 0.13, z); r.rotation.z = -1.22; trailer.add(r);
      addBox(r, 0.3, 0.012, 0.1, MAT.yellow, -0.15, 0, 0);
      for (let q = 1; q < 6; q++) addBox(r, 0.008, 0.008, 0.1, MAT.trim, -q * 0.05, 0.009, 0);
    }
    addBox(trailer, 0.012, 0.03, 0.3, MAT.red, -2.256, 0.1, 0);
    return { root, cab, trailer, wheels, beacon, slots: [-1.1, -2.2], deckY: 0.13, len: [0.47, -2.86], smoke: { obj: root, p: new THREE.Vector3(0.165, 0.45, -0.13) } };
  }

  /* ---------- caminhão Munck: guindaste articulado com o cesto da poda e carroceria de madeira ---------- */
  function makeMunck() {
    const root = new THREE.Group(), wheels = [];
    addBox(root, 1.0, 0.05, 0.15, MAT.dark, -0.03, 0.1, 0);
    for (const z of [-0.128, 0.128]) addWheel(root, wheels, 0.3, z, 0.066, 0.055, MAT.steel, 0.965);
    for (const z of [-0.118, 0.118]) addWheel(root, wheels, -0.28, z, 0.066, 0.095, MAT.steel, 0.965);
    const cab = truckCab(root, 0.385, 0.23, 0.27, 0.32, { marker: true });
    addBox(cab, 0.05, 0.014, 0.3, MAT.white, 0.1, 0.276, 0);
    addCyl(root, 0.012, 0.012, 0.16, 10, MAT.dark, 0.25, 0.31, -0.13);
    addCyl(root, 0.034, 0.034, 0.1, 12, MAT.steel, 0.07, 0.11, -0.148, 'x');
    // carroceria de madeira com fueiros
    addBox(root, 0.6, 0.025, 0.31, MAT.wood, -0.2, 0.157, 0);
    for (const z of [-0.149, 0.149]) for (const y of [0.183, 0.213]) addBox(root, 0.6, 0.024, 0.012, MAT.wood, -0.2, y, z);
    for (const y of [0.183, 0.213]) addBox(root, 0.012, 0.024, 0.31, MAT.wood, -0.497, y, 0);
    for (const x of [-0.46, -0.2, 0.06]) for (const z of [-0.149, 0.149]) addBox(root, 0.014, 0.07, 0.014, MAT.dark, x, 0.2, z);
    for (const z of [-0.118, 0.118]) addBox(root, 0.2, 0.01, 0.1, MAT.dark, -0.28, 0.145, z);
    for (const z of [-1, 1]) reflex(root, 0.56, -0.2, 0.13, z * 0.1561, z);
    addBox(root, 0.012, 0.025, 0.26, MAT.red, -0.505, 0.14, 0);
    // guindaste: base com sapatas que abrem, coluna que gira e lança em duas partes
    addBox(root, 0.12, 0.07, 0.24, MAT.yellow, 0.19, 0.17, 0);
    const outs = [-1, 1].map((s) => {
      const beam = new THREE.Group(); beam.position.set(0.19, 0.165, 0); root.add(beam);
      addBox(beam, 0.05, 0.035, 0.2, MAT.yellow, 0, 0, s * -0.03);
      const leg = new THREE.Group(); beam.add(leg);
      addBox(leg, 0.034, 0.2, 0.034, MAT.yellow, 0, 0, 0);
      addBox(leg, 0.07, 0.012, 0.07, MAT.dark, 0, -0.1, 0);
      return { beam, leg, s };
    });
    const slew = new THREE.Group(); slew.position.set(0.19, 0.205, 0); root.add(slew);
    addBox(slew, 0.08, 0.17, 0.08, MAT.yellow, 0, 0.085, 0);
    addBox(slew, 0.03, 0.05, 0.05, MAT.dark, -0.055, 0.06, 0.03);
    const LB1 = 0.36, LB2 = 0.3;
    const b1 = new THREE.Group(); b1.position.set(0, 0.165, 0); slew.add(b1);
    addArm(b1, LB1, 0.05, 0.045, MAT.yellow);
    addCyl(b1, 0.024, 0.024, 0.06, 10, MAT.trim, 0, 0, 0, 'z');
    const b2 = new THREE.Group(); b2.position.x = LB1; b1.add(b2);
    addArm(b2, LB2, 0.042, 0.038, MAT.yellow);
    addCyl(b2, 0.022, 0.022, 0.056, 10, MAT.trim, 0, 0, 0, 'z');
    const tele = new THREE.Group(); b2.add(tele);
    addArm(tele, 0.2, 0.03, 0.028, MAT.yellow, 0, 0);
    const basket = new THREE.Group(); tele.add(basket);
    addBox(basket, 0.012, 0.03, 0.03, MAT.trim, 0, -0.015, 0);
    addBox(basket, 0.08, 0.075, 0.08, MAT.basket, 0.0, -0.068, 0);
    addBox(basket, 0.086, 0.01, 0.086, MAT.trim, 0.0, -0.028, 0);
    const j1 = makeJack(slew, 0.019, 0.011), j2 = makeJack(slew, 0.016, 0.009);
    function pose(d, t) {
      for (const o of outs) { o.beam.position.z = o.s * (0.04 + 0.13 * d); o.leg.position.set(0, lerp(0.07, -0.065, d), o.s * 0.13); }
      slew.rotation.y = lerp(Math.PI, Math.PI * 0.5 + 0.7 * Math.sin(t * 0.32), d);
      b1.rotation.z = lerp(0.13, 0.95 + 0.08 * Math.sin(t * 0.5), d);
      b2.rotation.z = lerp(-0.1, -0.55 + 0.16 * Math.sin(t * 0.6 + 1), d);
      tele.position.x = LB2 - 0.2 + d * (0.08 + 0.05 * Math.sin(t * 0.45));
      basket.position.x = 0.2; basket.rotation.z = -(b1.rotation.z + b2.rotation.z);
      const p1 = inParent(b1, LB1 * 0.45, -0.03);
      placeJack(j1, 0.03, 0.03, p1[0], p1[1], 0, 0.5);
      const a0 = inParent(b1, LB1 * 0.62, 0.035), k = rotZ(b1.rotation.z, LB1, 0), k2 = rotZ(b1.rotation.z + b2.rotation.z, 0.08, 0.03);
      placeJack(j2, a0[0], a0[1], b1.position.x + k[0] + k2[0], b1.position.y + k[1] + k2[1], 0, 0.5);
    }
    pose(0, 0);
    return { root, wheels, pose, smoke: { obj: root, p: new THREE.Vector3(0.25, 0.4, -0.13) } };
  }

  return { std, canvasTex, MAT, addBox, addCyl, addDecal, logoMat, L1, L2, BK, poseExcavatorArm, makeExcavator, makeGrader, makeLoader, makeBackhoe, makeTruck, makeMunck };
}
