/* Pinheiro Locações · frota 3D (fase 2 do mundo 3D)
   A máquina escolhida gira num pedestal de terra: um testemunho de sondagem com as camadas do solo da região,
   as mesmas do corte do topo. "Próxima máquina" (ou uma aba) chama o caminhão prancha pela BR-101: ele para em
   frente ao pedestal, a máquina em exposição sobe na prancha, a nova desce para o pedestal e o caminhão vai embora
   levando a anterior. Na aba Prancha, o próprio caminhão fica parado em exposição, carregado.
   O montador de orçamento não muda: ele só avisa a troca de máquina (evento frota:maquina).
   Só roda com a classe .m3d, a mesma do topo. Se algo falhar, volta a foto da máquina (classe .f2d no <html>). */

const raiz = document.documentElement;
const KIT_URL = './maquinas3d.js?v=20261207d';

let desligar = null;
function falhar(err) {
  if (err) console.warn('[frota3d]', err);
  if (window.__frotaFalhou) return;
  window.__frotaFalhou = true;
  raiz.classList.add('f2d');
  if (desligar) { try { desligar(); } catch (e) { /* já estava desligada */ } }
  dispatchEvent(new Event('frota:falhou'));
}

{
  const secao = document.getElementById('frota'), tela = document.getElementById('frota3d');
  if (secao && tela && raiz.classList.contains('m3d') && !window.__mundoFalhou) {
    addEventListener('mundo:falhou', () => falhar(), { once: true });
    // só carrega quando a seção se aproxima da tela
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const limite = setTimeout(() => { if (!window.__frotaPronta) falhar(new Error('a frota 3D não ficou pronta a tempo')); }, 9000);
      Promise.all([import('./vendor/three.module.min.js'), import(KIT_URL)])
        .then(([THREE, KIT]) => { if (!window.__frotaFalhou && raiz.classList.contains('m3d')) return montar(THREE, KIT, tela); })
        .then(() => clearTimeout(limite), (err) => { clearTimeout(limite); falhar(err); });
    }, { rootMargin: '150% 0px' });
    // montar a frota trava a página por quase 1 s num celular: só começa depois da abertura e da entrada do topo
    const observar = () => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(() => io.observe(secao), { timeout: 1500 }) : io.observe(secao)), 1800);
    if (window.__introFim || !document.getElementById('intro')) observar(); else addEventListener('intro:fim', observar, { once: true });
  }
}

async function montar(THREE, KIT, tela) {
  /* ================= utilidades ================= */
  const $ = (s) => document.querySelector(s);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const TAU = Math.PI * 2;
  const angWrap = (d) => ((((d + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  const toward = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
  function rngFactory(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rng = rngFactory(20261208);

  /* ================= página ================= */
  const sq = $('#f-sq'), dica = $('#f-dica'), titulo = $('#m-t');
  const abas = [...document.querySelectorAll('.frota .tabs button')];
  if (!sq) throw new Error('falta o quadro da frota');
  const SMALL = Math.min(innerWidth, innerHeight) < 720 || matchMedia('(pointer: coarse)').matches;
  const SHADOWS = !SMALL; // celular: sem sombra em tempo real (manchas de sombra no lugar)

  /* ================= renderer, cena, luz ================= */
  KIT.tonsNeutros(THREE);
  const renderer = new THREE.WebGLRenderer({ canvas: tela, antialias: true, alpha: true, powerPreference: 'high-performance' });
  if (!renderer.capabilities.isWebGL2) { renderer.dispose(); throw new Error('sem WebGL 2'); }
  let DPR = Math.min(devicePixelRatio || 1, SMALL ? 1.5 : 1.75);
  renderer.setPixelRatio(DPR);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = SHADOWS;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  let dead = false, raf = 0, pronta = false;
  tela.addEventListener('webglcontextlost', (e) => { e.preventDefault(); falhar(new Error('o navegador desligou o WebGL da frota')); });
  desligar = () => {
    dead = true; if (raf) cancelAnimationFrame(raf); raf = 0;
    tela.classList.remove('on'); if (dica) dica.classList.remove('on');
    sq.dataset.cursor = 'Frota';
    renderer.dispose();
  };

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  scene.environment = KIT.ambiente(THREE, renderer);
  const K = KIT.criarKit(THREE, { SHADOWS });
  const { std, canvasTex } = K;

  scene.add(new THREE.HemisphereLight(0xC8D6FF, 0x5A3426, 0.74));
  const sun = new THREE.DirectionalLight(0xFFE6C4, 2.7);
  {
    const az = -28 * Math.PI / 180, el = 40 * Math.PI / 180;
    sun.target.position.set(-0.45, 0, 0.45);
    sun.position.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).multiplyScalar(25).add(sun.target.position);
  }
  if (SHADOWS) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -2.9, right: 2.9, top: 2.9, bottom: -2.9, near: 15, far: 36 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  }
  scene.add(sun, sun.target);

  const _v = new THREE.Vector3();
  const NAVY = '#1E2C66';
  const blobTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return canvasTex(c);
  })();
  function mancha(w, d, op) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: op }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = 1; return m;
  }
  function filete(pts) { // linha amarela fina, como a borda da base do topo
    return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#F0BC2E', transparent: true, opacity: 0.55 }));
  }
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  /* ================= pedestal: testemunho de sondagem ================= */
  const PR = 0.66, PT = 0.36, PB = 0.8;
  {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(PB - 0.02, PB, 0.1, 72), std({ color: NAVY, roughness: 0.55, metalness: 0.1 }));
    base.position.y = -0.05; base.receiveShadow = SHADOWS; scene.add(base);
    const pts = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * TAU; pts.push(new THREE.Vector3(Math.cos(a) * (PB - 0.05), 0.002, Math.sin(a) * (PB - 0.05))); }
    scene.add(filete(pts));
  }
  // laterais: as camadas da formação Barreiras (as mesmas do corte do topo), em escala
  function texSolo() {
    const W = SMALL ? 512 : 1024, H = SMALL ? 128 : 192, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), img = g.createImageData(W, H), px = img.data;
    const top = hex('#B5562F'), red = hex('#A3402A'), och = hex('#C2733A'), clay = hex('#D9A75A'), pur = hex('#8A5A66'), kao = hex('#E4CDB2');
    for (let x = 0; x < W; x++) {
      const th = x / W * TAU;
      const wav = 0.011 * Math.sin(th * 3 + 0.6) + 0.006 * Math.sin(th * 11 + 1.3) + 0.003 * Math.sin(th * 29);
      for (let y = 0; y < H; y++) {
        const d = y / (H - 1) * PT, dd = d + wav;
        const t1 = ss(0.098, 0.11, dd), t2 = ss(0.172, 0.186, dd), t3 = ss(0.244, 0.252, dd), t4 = ss(0.28, 0.292, dd);
        const f = (0.93 + 0.07 * Math.sin(th * 96 + dd * 50) * Math.sin(th * 71 - dd * 130)) * (0.965 + 0.035 * Math.sin(dd * 600)) * lerp(0.62, 1, ss(PT, PT * 0.6, d));
        const a1 = (1 - ss(0.01, 0.02, d)) * 0.85, a2 = 1 - ss(0, 0.004, d);
        const i = (y * W + x) * 4;
        for (let q = 0; q < 3; q++) {
          let v = red[q]; v += (och[q] - v) * t1; v += (clay[q] - v) * t2; v += (pur[q] - v) * t3; v += (kao[q] - v) * t4;
          v *= f; v += (top[q] * 0.55 - v) * a1; v += (top[q] - v) * a2;
          px[i + q] = v;
        }
        px[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return canvasTex(c);
  }
  {
    const side = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR, PT, 96, 1, true), std({ map: texSolo(), roughness: 0.95 }));
    side.position.y = PT / 2; side.castShadow = SHADOWS; side.receiveShadow = SHADOWS; scene.add(side);
  }
  // topo que gira: terra nivelada, com as passadas da patrol e uma régua amarela de graus
  function texTopo() {
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
    g.fillStyle = '#B5562F'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? 'rgba(255,214,180,.055)' : 'rgba(70,24,12,.07)'; g.fillRect(0, i * S / 7, S, S / 7 + 1); }
    g.lineWidth = 1.2;
    for (let i = 0; i < 46; i++) { const y = i * S / 46 + (rng() - 0.5) * 3; g.strokeStyle = `rgba(70,24,12,${0.08 + rng() * 0.1})`; g.beginPath(); g.moveTo(0, y); g.lineTo(S, y + (rng() - 0.5) * 5); g.stroke(); }
    for (let i = 0; i < 2600; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(60,20,10,.2)' : 'rgba(255,228,200,.13)'; const r = 0.6 + rng() * 1.5; g.fillRect(rng() * S, rng() * S, r, r); }
    g.translate(S / 2, S / 2);
    const R = S / 2;
    g.strokeStyle = 'rgba(240,188,46,.9)'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, R * 0.9, 0, TAU); g.stroke();
    for (let i = 0; i < 36; i++) {
      const a = i / 36 * TAU, l = i % 3 === 0 ? 0.075 : 0.04;
      g.lineWidth = i % 3 === 0 ? 3.5 : 2; g.beginPath();
      g.moveTo(Math.cos(a) * R * 0.905, Math.sin(a) * R * 0.905); g.lineTo(Math.cos(a) * R * (0.905 + l), Math.sin(a) * R * (0.905 + l)); g.stroke();
    }
    g.strokeStyle = 'rgba(40,14,8,.5)'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, R - 3, 0, TAU); g.stroke();
    return canvasTex(c);
  }
  const turn = new THREE.Group(); turn.position.y = PT; scene.add(turn);
  {
    const geo = new THREE.CircleGeometry(PR, 96); geo.rotateX(-Math.PI / 2);
    const top = new THREE.Mesh(geo, std({ map: texTopo(), roughness: 0.92 }));
    top.receiveShadow = SHADOWS; turn.add(top);
  }

  /* ================= BR-101 ================= */
  const ZR = 1.25, WR = 0.62, SH = 0.15, RL = 26;
  function texAsfalto() {
    const W = 512, H = 160, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.fillStyle = '#30333B'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 1800; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.06)'; const r = 0.6 + rng() * 1.6; g.fillRect(rng() * W, rng() * H, r, r); }
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, H * 0.2, W, H * 0.12); g.fillRect(0, H * 0.68, W, H * 0.12); // trilhas dos pneus
    g.fillStyle = '#E9E9E4'; g.fillRect(0, H * 0.06, W, 4); g.fillRect(0, H * 0.94 - 4, W, 4);
    g.fillStyle = '#F0BC2E'; g.fillRect(0, H / 2 - 2.5, W * 0.36, 5);
    const t = canvasTex(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(RL / 2, 1); return t;
  }
  {
    const base = new THREE.Mesh(new THREE.BoxGeometry(RL, 0.1, WR + 2 * SH + 0.06), std({ color: NAVY, roughness: 0.55, metalness: 0.1 }));
    base.position.set(0, -0.08, ZR); base.receiveShadow = SHADOWS; scene.add(base);
    const earth = new THREE.Mesh(new THREE.BoxGeometry(RL, 0.03, WR + 2 * SH), std({ color: '#A24E2F', roughness: 0.95 }));
    earth.position.set(0, -0.015, ZR); earth.receiveShadow = SHADOWS; scene.add(earth);
    const asf = new THREE.Mesh(new THREE.PlaneGeometry(RL, WR), std({ map: texAsfalto(), roughness: 0.82 }));
    asf.rotation.x = -Math.PI / 2; asf.position.set(0, 0.0015, ZR); asf.receiveShadow = SHADOWS; scene.add(asf);
    const y = -0.028, e = WR / 2 + SH + 0.015;
    for (const z of [ZR - e, ZR + e]) scene.add(filete([new THREE.Vector3(-RL / 2, y, z), new THREE.Vector3(RL / 2, y, z)]));
  }
  // placa da BR-101 no acostamento (a base da Pinheiro fica na BR-101)
  const desenhos = [];
  {
    const g = new THREE.Group(); g.position.set(1.62, 0, ZR - WR / 2 - SH * 0.55); g.rotation.y = 0.45; scene.add(g);
    K.addCyl(g, 0.0075, 0.0075, 0.27, 8, K.MAT.steel, 0, 0.135, 0);
    const c = document.createElement('canvas'); c.width = 128; c.height = 148; const tex = canvasTex(c);
    const draw = () => {
      const x = c.getContext('2d'); x.clearRect(0, 0, 128, 148);
      const p = new Path2D('M10 10H118V72Q118 118 64 140Q10 118 10 72Z');
      x.fillStyle = '#FFFFFF'; x.fill(p); x.lineWidth = 7; x.strokeStyle = '#15171C'; x.stroke(p);
      x.fillStyle = '#15171C'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '700 30px Unbounded, system-ui, sans-serif'; x.fillText('BR', 64, 42);
      x.font = '800 40px Unbounded, system-ui, sans-serif'; x.fillText('101', 64, 88);
      tex.needsUpdate = true;
    };
    draw(); desenhos.push(draw);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.15), std({ map: tex, transparent: true, roughness: 0.4, side: THREE.DoubleSide }));
    m.position.set(0, 0.31, 0.01); g.add(m);
  }
  if (document.fonts && document.fonts.load) {
    Promise.race([document.fonts.load('800 40px Unbounded'), new Promise((r) => setTimeout(r, 3000))]).then(() => desenhos.forEach((d) => d())).catch(() => {});
  }

  /* ================= caminhão prancha ================= */
  const TR = K.makeTruck();
  TR.root.rotation.y = Math.PI; // anda para −x, na faixa da direita (a do lado do pedestal)
  TR.root.visible = false; scene.add(TR.root);
  if (!SHADOWS) { const b = mancha(3.55, 0.6, 0.85); b.position.set(-1.2, 0.004, 0); TR.root.add(b); }
  const Z_LANE = ZR - WR / 4, X_STOP = -1.65, X_IN = 3.6, X_OUT = -5.8;
  const T = { x: X_IN, xAnt: X_IN, v: 0, a: 0, dist: 0, fumo: 0, estado: 'fora' };

  /* ================= máquinas ================= */
  function vertices(root, fn) {
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) fn(_v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)); });
  }
  function unidade(k, m) {
    const u = { k, root: m.root, pose: m.pose, smoke: m.smoke, d: 0, dAlvo: 0, t: rng() * 6, yawOff: 0, blob: null, fumo: rng() };
    u.root.position.set(0, 0, 0); u.root.rotation.set(0, 0, 0);
    // de transporte (d = 0): comprimento e centro, para assentar no meio da vaga da prancha
    u.pose(0, 0);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = 0;
    vertices(u.root, (v) => { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); y1 = Math.max(y1, v.y); });
    u.cx = (x0 + x1) / 2; u.len = x1 - x0; u.wid = z1 - z0; u.topT = y1;
    // em exposição (d = 1): o centro fica no eixo do pedestal; raio de giro e altura para o enquadramento
    u.pose(1, 0);
    x0 = 1e9; x1 = -1e9; z0 = 1e9; z1 = -1e9;
    vertices(u.root, (v) => { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); });
    u.dcx = (x0 + x1) / 2; u.dcz = (z0 + z1) / 2;
    let rad = 0, top = 0;
    for (let i = 0; i < 6; i++) { u.pose(1, i * 1.7); vertices(u.root, (v) => { rad = Math.max(rad, Math.hypot(v.x - u.dcx, v.z - u.dcz)); top = Math.max(top, v.y); }); }
    u.rad = rad; u.top = top;
    u.pose(0, 0);
    if (!SHADOWS) { u.blob = mancha(u.len * 1.1, u.wid * 1.4, 0.8); u.blob.position.set(u.cx, 0.004, 0); u.root.add(u.blob); }
    u.root.visible = false; scene.add(u.root);
    return u;
  }
  const EXC = K.makeExcavator();
  const escavadeira = {
    root: EXC.root,
    pose(d, t) {
      K.poseExcavatorArm(EXC, lerp(0.56, 0.5, d), lerp(-0.23, 0.32 + 0.035 * Math.sin(t * 0.9), d), lerp(-2.0, -0.95 + 0.12 * Math.sin(t * 0.7 + 0.4), d));
      EXC.house.rotation.y = d * 0.2 * Math.sin(t * 0.35);
    },
    smoke: { obj: EXC.house, p: new THREE.Vector3(-0.16, 0.23, 0.12) },
  };
  // mesma ordem do montador de orçamento (M): 0 escavadeira, 1 pá, 2 retro, 3 prancha (o caminhão), 4 Munck
  const UN = [escavadeira, K.makeLoader(), K.makeBackhoe(), null, K.makeMunck()].map((m, k) => (m ? unidade(k, m) : null));

  /* ================= poeira e fumaça ================= */
  const MAXP = SMALL ? 110 : 170;
  const pPos = new Float32Array(MAXP * 3), pSize = new Float32Array(MAXP), pAlpha = new Float32Array(MAXP), pCol = new Float32Array(MAXP * 3);
  const pVel = new Float32Array(MAXP * 3), pAge = new Float32Array(MAXP), pLife = new Float32Array(MAXP), pS0 = new Float32Array(MAXP), pS1 = new Float32Array(MAXP), pA0 = new Float32Array(MAXP);
  let pHead = 0, pAlive = false;
  const DUST = new THREE.Color('#C98D62'), SMOKE = new THREE.Color('#8E95A6');
  function emitir(x, y, z, vx, vy, vz, life, s0, s1, a0, col) {
    const k = pHead; pHead = (pHead + 1) % MAXP;
    pPos[k * 3] = x; pPos[k * 3 + 1] = y; pPos[k * 3 + 2] = z; pVel[k * 3] = vx; pVel[k * 3 + 1] = vy; pVel[k * 3 + 2] = vz;
    pAge[k] = 0; pLife[k] = life; pS0[k] = s0; pS1[k] = s1; pA0[k] = a0;
    pCol[k * 3] = col.r; pCol[k * 3 + 1] = col.g; pCol[k * 3 + 2] = col.b;
  }
  function poeira(x, y, z, n) { for (let q = 0; q < n; q++) emitir(x + (rng() - 0.5) * 0.32, y + 0.03, z + (rng() - 0.5) * 0.32, (rng() - 0.5) * 0.5, 0.14 + rng() * 0.26, (rng() - 0.5) * 0.5, 1.2, 0.09, 0.36, 0.3, DUST); }
  function fumaca(p, forte) { emitir(p.x, p.y, p.z, (rng() - 0.5) * 0.06, 0.24 + rng() * 0.12, (rng() - 0.5) * 0.06, 1.5, 0.035, forte ? 0.22 : 0.17, 0.22, SMOKE); }
  const pgeo = new THREE.BufferGeometry();
  pgeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pgeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
  pgeo.setAttribute('aAlpha', new THREE.BufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage));
  pgeo.setAttribute('aCol', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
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
  const points = new THREE.Points(pgeo, pMat); points.frustumCulled = false; points.renderOrder = 2; scene.add(points);
  function passoParticulas(dt) {
    let alive = false;
    for (let k = 0; k < MAXP; k++) {
      if (pLife[k] <= 0) { pAlpha[k] = 0; continue; }
      pAge[k] += dt;
      if (pAge[k] >= pLife[k]) { pLife[k] = 0; pAlpha[k] = 0; continue; }
      alive = true;
      const u = pAge[k] / pLife[k], drag = Math.max(0, 1 - 1.3 * dt);
      pVel[k * 3] *= drag; pVel[k * 3 + 1] = pVel[k * 3 + 1] * drag + 0.04 * dt; pVel[k * 3 + 2] *= drag;
      pPos[k * 3] += pVel[k * 3] * dt; pPos[k * 3 + 1] += pVel[k * 3 + 1] * dt; pPos[k * 3 + 2] += pVel[k * 3 + 2] * dt;
      pSize[k] = lerp(pS0[k], pS1[k], 1 - (1 - u) * (1 - u));
      pAlpha[k] = pA0[k] * ss(0, 0.12, u) * (1 - ss(0.4, 1, u));
    }
    if (alive || pAlive) { const at = pgeo.attributes; at.position.needsUpdate = true; at.aSize.needsUpdate = true; at.aAlpha.needsUpdate = true; at.aCol.needsUpdate = true; }
    pAlive = alive;
  }

  /* ================= lugares: pedestal, prancha e garagem ================= */
  const giro = { yaw: 0.6, v: 0.32 };
  const AUTO = 0.32;   // rad/s: uma volta a cada ~20 s
  const LAND = -0.35;  // a máquina pousa de frente para a direita, em três quartos
  let ped = null, pedAlvo = null;
  const deck = [null, null]; // vaga da frente (perto da cabine) e de trás
  function noPedestal(u, o) { const c = Math.cos(LAND), s = Math.sin(LAND); o.x = -u.dcx * c - u.dcz * s; o.y = PT; o.z = u.dcx * s - u.dcz * c; o.yaw = LAND; return o; }
  function naPrancha(u, s, o) { o.x = T.x - (TR.slots[s] - u.cx); o.y = TR.deckY; o.z = Z_LANE; o.yaw = Math.PI; return o; }
  function ondeEsta(u, o) {
    const p = u.root.parent;
    if (p === turn) { const th = giro.yaw + u.yawOff, c = Math.cos(th), s = Math.sin(th); o.x = -u.dcx * c - u.dcz * s; o.y = PT; o.z = u.dcx * s - u.dcz * c; o.yaw = th; }
    else if (p === TR.root) { o.x = T.x - u.root.position.x; o.y = TR.deckY; o.z = Z_LANE; o.yaw = Math.PI; }
    else { o.x = u.root.position.x; o.y = u.root.position.y; o.z = u.root.position.z; o.yaw = u.root.rotation.y; }
    return o;
  }
  function soltar(u) {
    if (ped === u) ped = null;
    if (pedAlvo === u) pedAlvo = null;
    for (let s = 0; s < 2; s++) if (deck[s] === u) deck[s] = null;
  }
  function guardar(u) { // volta para a garagem (fora da cena visível)
    soltar(u); scene.add(u.root); u.root.visible = false; u.root.scale.set(1, 1, 1); u.d = u.dAlvo = 0;
  }
  function carregar(u, s) {
    soltar(u); TR.root.add(u.root); u.root.visible = true;
    u.root.position.set(TR.slots[s] - u.cx, TR.deckY, 0); u.root.rotation.set(0, 0, 0); u.root.scale.set(1, 1, 1);
    u.d = u.dAlvo = 0; u.pose(0, u.t); if (u.blob) u.blob.visible = true;
    deck[s] = u;
  }
  function porNoPedestal(u, d) {
    soltar(u); turn.add(u.root); u.root.visible = true;
    u.yawOff = LAND - giro.yaw;
    const c = Math.cos(u.yawOff), s = Math.sin(u.yawOff);
    u.root.position.set(-u.dcx * c - u.dcz * s, 0, u.dcx * s - u.dcz * c); u.root.rotation.set(0, u.yawOff, 0); u.root.scale.set(1, 1, 1);
    u.d = d; u.dAlvo = 1; u.pose(easeIO(d), u.t); if (u.blob) u.blob.visible = true;
    ped = u;
  }

  /* ================= sequências (geradores: cada yield é um quadro) ================= */
  function* esperar(s) { let t = 0; while (t < s) t += yield; }
  function* tween(s, fn) { if (s <= 0) { fn(1); return; } let t = 0; fn(0); while (t < s) { t += yield; fn(Math.min(1, t / s)); } }
  function* juntos(...gs) {
    let vivos = gs.filter(Boolean).filter((g) => !g.next().done);
    while (vivos.length) { const dt = yield; vivos = vivos.filter((g) => !g.next(dt).done); }
  }
  function* depois(s, g) { yield* esperar(s); if (g) yield* g; }

  let modo = 'perto'; // perto: pedestal e máquina; longe: também o caminhão parado
  function* chegar() {
    T.estado = 'chegando'; T.x = T.xAnt = X_IN; TR.root.visible = true; modo = 'longe';
    yield* tween(2.1, (t) => { T.x = lerp(X_IN, X_STOP, 1 - (1 - t) * (1 - t)); });
    T.estado = 'parado';
  }
  function* sair() {
    T.estado = 'saindo';
    yield* tween(1.9, (t) => { T.x = lerp(X_STOP, X_OUT, t * t); if (t > 0.1) modo = 'perto'; });
    for (let s = 0; s < 2; s++) if (deck[s]) guardar(deck[s]);
    T.estado = 'fora'; TR.root.visible = false; T.x = T.xAnt = X_IN;
  }
  // salto de brinquedo: agacha, pula girando e assenta com poeira
  function* salto(u, para) {
    if (!u) return;
    const A = ondeEsta(u, {}), B = para === 'pedestal' ? noPedestal(u, {}) : naPrancha(u, para, {});
    soltar(u); if (para === 'pedestal') pedAlvo = u;
    scene.add(u.root); u.root.position.set(A.x, A.y, A.z); u.root.rotation.set(0, A.yaw, 0);
    u.dAlvo = 0; if (u.blob) u.blob.visible = false;
    const yaw1 = A.yaw + angWrap(B.yaw - A.yaw), H = 0.42 + 0.3 * Math.abs(B.y - A.y);
    yield* tween(0.16, (t) => { const q = Math.sin(Math.PI * t); u.root.scale.set(1 + 0.05 * q, 1 - 0.14 * q, 1 + 0.05 * q); });
    poeira(A.x, A.y, A.z, SMALL ? 7 : 11);
    yield* tween(0.8, (t) => {
      u.root.position.set(lerp(A.x, B.x, t), lerp(A.y, B.y, t) + H * 4 * t * (1 - t), lerp(A.z, B.z, t));
      u.root.rotation.y = lerp(A.yaw, yaw1, easeIO(t));
      const q = Math.sin(Math.PI * t); u.root.scale.set(1 - 0.03 * q, 1 + 0.08 * q, 1 - 0.03 * q);
    });
    if (para === 'pedestal') porNoPedestal(u, 0); else carregar(u, para);
    poeira(B.x, B.y, B.z, SMALL ? 9 : 15);
    yield* tween(0.34, (t) => { const q = Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t); u.root.scale.set(1 + 0.07 * q, 1 - 0.16 * q, 1 + 0.07 * q); });
    u.root.scale.set(1, 1, 1);
  }
  // a próxima da fila vai na vaga da frente quando a prancha fica em exposição
  const proximaCarga = (A) => { for (const k of [4, 0, 1, 2]) if (!A || A.k !== k) return UN[k]; return null; };
  function* entregar(B) {
    if (T.estado === 'parado') { // a prancha estava em exposição
      const s = deck.indexOf(B);
      if (s >= 0) { yield* salto(B, 'pedestal'); yield* esperar(0.3); yield* sair(); return; }
      yield* sair();
    }
    carregar(B, 0);
    yield* chegar();
    const A = ped;
    pedAlvo = B; // o enquadramento já mira a máquina que vai descer
    yield* juntos(A ? salto(A, 1) : null, depois(A ? 0.35 : 0.05, salto(B, 'pedestal')));
    yield* esperar(0.35);
    yield* sair();
  }
  function* mostrarPrancha() {
    if (T.estado === 'parado') return;
    const A = ped, N = proximaCarga(A);
    if (N) carregar(N, 0);
    yield* chegar();
    if (A) yield* salto(A, 1);
  }
  let mostrando = -1, alvo = -1, seq = null, usou = false;
  function* troca(k) {
    if (k === 3) yield* mostrarPrancha(); else yield* entregar(UN[k]);
    mostrando = k;
    if (!usou && dica) dica.classList.add('on');
  }
  // sem ninguém olhando, a troca é direta (sem animação)
  function assentar(k) {
    seq = null;
    const anterior = mostrando >= 0 && mostrando !== 3 ? UN[mostrando] : null;
    for (const u of UN) if (u) guardar(u);
    if (k === 3) {
      T.estado = 'parado'; T.x = T.xAnt = X_STOP; TR.root.visible = true;
      const N = proximaCarga(anterior); if (N) carregar(N, 0);
      if (anterior) carregar(anterior, 1);
      modo = 'longe';
    } else {
      T.estado = 'fora'; T.x = T.xAnt = X_IN; TR.root.visible = false;
      porNoPedestal(UN[k], 1);
      modo = 'perto';
    }
    mostrando = alvo = k; snap = true;
    if (!usou && dica) dica.classList.add('on');
  }

  /* ================= câmera: enquadra o pedestal (e o caminhão, quando ele está na cena) ================= */
  const AZ0 = 38 * Math.PI / 180, EL0 = 31 * Math.PI / 180;
  let W = 1, H = 1, snap = true, az = AZ0;
  const FR = { cx: 0, cy: 0, s: 0 }, B4 = [0, 0, 0, 0];
  function aim() {
    const R = 30;
    camera.position.set(R * Math.cos(EL0) * Math.sin(az), R * Math.sin(EL0), R * Math.cos(EL0) * Math.cos(az));
    camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  }
  function ponto(x, y, z) {
    _v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    B4[0] = Math.min(B4[0], _v.x); B4[1] = Math.max(B4[1], _v.x); B4[2] = Math.min(B4[2], _v.y); B4[3] = Math.max(B4[3], _v.y);
  }
  function cilindro(R, y0, y1) { for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, x = Math.cos(a) * R, z = Math.sin(a) * R; ponto(x, y0, z); ponto(x, y1, z); } }
  function quadro(dt) {
    aim();
    B4[0] = B4[2] = 1e9; B4[1] = B4[3] = -1e9;
    cilindro(PB, -0.1, PT);
    const u = ped || pedAlvo;
    if (u) cilindro(Math.max(0.3, u.rad), PT, PT + u.top); else cilindro(PR, PT, PT + 0.2);
    if (modo === 'longe') {
      let top = 0.54; for (const c of deck) if (c) top = Math.max(top, TR.deckY + c.topT);
      for (const x of [X_STOP - TR.len[0], X_STOP - TR.len[1]]) for (const y of [0, top]) for (const z of [Z_LANE - 0.19, Z_LANE + 0.19]) ponto(x, y, z);
    }
    const pad = W * 0.07, padB = pad + Math.min(46, W * 0.09);
    const s = Math.min((W - 2 * pad) / (B4[1] - B4[0]), (H - pad - padB) / (B4[3] - B4[2]));
    const cx = (B4[0] + B4[1]) / 2, cy = (B4[2] + B4[3]) / 2 + (pad - padB) / (2 * s);
    if (snap || !FR.s) { FR.cx = cx; FR.cy = cy; FR.s = s; snap = false; }
    else {
      const k = 1 - Math.exp(-dt * 2.4);
      FR.cx += (cx - FR.cx) * k; FR.cy += (cy - FR.cy) * k; FR.s = Math.exp(lerp(Math.log(FR.s), Math.log(s), k));
    }
    camera.left = FR.cx - W / (2 * FR.s); camera.right = FR.cx + W / (2 * FR.s);
    camera.top = FR.cy + H / (2 * FR.s); camera.bottom = FR.cy - H / (2 * FR.s);
    camera.updateProjectionMatrix();
    pUni.uScale.value = FR.s * renderer.getPixelRatio();
  }

  /* ================= girar com o mouse ou o dedo ================= */
  let arr = null;
  tela.addEventListener('pointerdown', (e) => {
    if (dead || (e.pointerType === 'mouse' && e.button !== 0)) return;
    arr = { id: e.pointerId, x: e.clientX, t: performance.now(), v: 0 };
    tela.classList.add('arrasta');
    if (e.pointerType === 'mouse') { try { tela.setPointerCapture(e.pointerId); } catch (er) { /* sem captura */ } }
  });
  tela.addEventListener('pointermove', (e) => {
    if (!arr || e.pointerId !== arr.id) return;
    const now = performance.now(), dx = e.clientX - arr.x, dts = Math.max(8, now - arr.t) / 1000;
    arr.x = e.clientX; arr.t = now;
    const da = dx / Math.max(220, W) * 4.2; // arrastar a largura do quadro dá ~2/3 de volta
    giro.yaw += da; giro.v = 0; arr.v = lerp(arr.v, da / dts, 0.45);
    if (!usou && Math.abs(dx) > 1) { usou = true; if (dica) dica.classList.remove('on'); }
  }, { passive: true });
  const solta = (e) => {
    if (!arr || (e && e.pointerId !== undefined && e.pointerId !== arr.id)) return;
    if (performance.now() - arr.t > 90) arr.v = 0; // segurou parado antes de soltar
    giro.v = clamp(arr.v, -6, 6); arr = null; tela.classList.remove('arrasta');
  };
  tela.addEventListener('pointerup', solta); tela.addEventListener('pointercancel', solta); tela.addEventListener('lostpointercapture', solta);

  /* ================= quadro a quadro ================= */
  let relogio = 0;
  let want = Math.max(0, abas.findIndex((b) => b.getAttribute('aria-selected') === 'true'));
  let vis = false, seen = false;
  function caminhao(dt) {
    if (!TR.root.visible) return;
    const dx = T.xAnt - T.x; T.xAnt = T.x; // positivo = para a frente (−x)
    const v = dt > 0 ? dx / dt : 0;
    T.a = lerp(T.a, dt > 0 ? (v - T.v) / dt : 0, 0.15); T.v = v; T.dist += dx;
    for (const w of TR.wheels) w.w.rotation.z = -T.dist / w.r;
    TR.cab.rotation.z = clamp(T.a * 0.006, -0.04, 0.04); // a cabine embica na freada
    TR.root.position.set(T.x, 0, Z_LANE); TR.root.updateMatrixWorld();
    const f = 0.5 + 0.5 * Math.sin(relogio * (T.estado === 'parado' ? 3 : 10));
    TR.beacon.emissiveIntensity = 0.25 + 1.1 * f * f; // giroflex de carga larga
    T.fumo -= dt * (Math.abs(v) > 0.3 ? 7 : 1.3);
    if (T.fumo <= 0) { T.fumo = 1; _v.copy(TR.smoke.p).applyMatrix4(TR.root.matrixWorld); fumaca(_v, Math.abs(v) > 0.3); }
  }
  function tick(dt) {
    relogio += dt;
    // pedidos de troca
    if (!seq && want !== mostrando) {
      if (seen) { alvo = want; seq = troca(want); }
      else if (mostrando !== -1) assentar(want); // a primeira entrega espera alguém olhar
    }
    if (seq && seq.next(dt * (want !== alvo ? 2.4 : 1)).done) seq = null;
    // pedestal
    if (!arr) { giro.v += (AUTO - giro.v) * (1 - Math.exp(-dt * 0.9)); giro.yaw += giro.v * dt; }
    turn.rotation.y = giro.yaw;
    // máquinas fora da prancha: abrem para a exposição ou recolhem para viajar
    for (const u of UN) {
      if (!u || !u.root.visible || u.root.parent === TR.root) continue;
      u.t += dt; u.d = toward(u.d, u.dAlvo, dt / (u.dAlvo > u.d ? 1.0 : 0.55));
      u.pose(easeIO(u.d), u.t);
    }
    if (ped && ped.smoke) {
      ped.fumo -= dt;
      if (ped.fumo <= 0) { ped.fumo = 0.9 + rng() * 0.6; ped.smoke.obj.updateWorldMatrix(true, false); _v.copy(ped.smoke.p).applyMatrix4(ped.smoke.obj.matrixWorld); fumaca(_v, false); }
    }
    caminhao(dt);
    passoParticulas(dt);
    // a câmera gira um pouco com a rolagem (movimento em camadas)
    const r = tela.getBoundingClientRect();
    const par = r.height ? clamp((r.top + r.height / 2 - innerHeight / 2) / innerHeight, -1, 1) : 0;
    az = AZ0 + par * 0.07;
    quadro(dt);
  }

  function tamanho() {
    const w = Math.max(1, sq.clientWidth), h = Math.max(1, sq.clientHeight);
    if (w !== W || h !== H || renderer.getPixelRatio() !== DPR) { W = w; H = h; renderer.setPixelRatio(DPR); renderer.setSize(W, H, false); }
  }
  let last = 0, nF = 0, accF = 0, adapted = false;
  function frame(now) {
    raf = 0;
    if (dead || window.__frotaFalhou) return;
    if (!vis || document.hidden) return;
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
    try { tick(dt); renderer.render(scene, camera); } catch (err) { falhar(err); return; }
    // celular ou PC fraco: reduz a resolução uma vez se o quadro passar de ~27 ms
    if (!adapted && relogio > 2) { nF++; accF += dt; if (nF === 90) { adapted = true; if (accF / nF > 0.027 && DPR > 1) { DPR = Math.max(1, DPR * 0.75); tamanho(); } } }
    raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (dead || raf || !pronta) return;
    if (vis && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  new IntersectionObserver((es) => { const e = es[es.length - 1]; vis = e.isIntersecting; seen = e.intersectionRatio >= 0.3; kick(); }, { threshold: [0, 0.3, 0.6] }).observe(tela);
  document.addEventListener('visibilitychange', kick);
  if ('ResizeObserver' in window) new ResizeObserver(() => { if (dead) return; tamanho(); snap = true; if (pronta && !raf) { quadro(0); renderer.render(scene, camera); } }).observe(sq);

  function rotular(k) {
    const nome = (titulo && titulo.textContent.trim()) || 'Máquina';
    tela.setAttribute('aria-label', k === 3 ? `${nome} em maquete 3D, carregado e parado na BR-101` : `${nome} em maquete 3D, num pedestal de terra que gira`);
  }
  function pedir(k) {
    want = k; rotular(k);
    if (!seen && mostrando !== -1) assentar(k);
    kick();
  }
  addEventListener('frota:maquina', (e) => { const k = e.detail && e.detail.k; if (Number.isInteger(k) && k >= 0 && k < UN.length) pedir(k); });

  /* ================= início ================= */
  tamanho();
  rotular(want);
  aim();
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera);
  if (dead || window.__frotaFalhou) return;
  tick(0);
  renderer.render(scene, camera);
  tela.classList.add('on');
  sq.dataset.cursor = 'Girar';
  pronta = true; window.__frotaPronta = true;
  dispatchEvent(new Event('frota:pronta'));
  kick();

  // gancho de teste, só no localhost (o painel do navegador fica oculto e segura o requestAnimationFrame)
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) window.__frota = {
    get estado() {
      return { mostrando, pedido: want, pedestal: ped ? ped.k : null, prancha: deck.map((u) => (u ? u.k : null)), caminhao: T.estado, x: +T.x.toFixed(2), sequencia: !!seq, modo, visivel: vis, visto: seen, dpr: DPR, escala: +FR.s.toFixed(1), giro: +giro.yaw.toFixed(2), sombras: SHADOWS, relogio: +relogio.toFixed(2) };
    },
    passo(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) tick(dt); renderer.render(scene, camera); return this.estado; },
    ver(v = true) { vis = seen = v; return this.estado; },
    girar(a) { giro.yaw += a; return this.estado; },
    medidas() { return UN.map((u) => u && { k: u.k, comp: +u.len.toFixed(3), larg: +u.wid.toFixed(3), cx: +u.cx.toFixed(3), raio: +u.rad.toFixed(3), alto: +u.top.toFixed(3), altoT: +u.topT.toFixed(3) }); },
  };
}
