/* =====================================================================
   NOOLIZHAI WORKS  |  visualiser.js
   Illustrative 3D saree preview (Three.js, loaded from a CDN only when needed).
   It shows a folded saree that unfolds, with your chosen colour, border, zari and design.
   It is an ILLUSTRATIVE preview, not an exact picture of the finished product.
   ===================================================================== */
const NWViz = (() => {
  const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js';
  const L = 5.6, W = 1.2;            // saree length and width in preview units
  const TEX_W = 2048, TEX_H = 440;   // texture size
  let threePromise = null;

  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (!threePromise) threePromise = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = THREE_URL; s.onload = () => res(window.THREE); s.onerror = () => { threePromise = null; rej(new Error('3D library could not load')); };
      document.head.appendChild(s);
    });
    return threePromise;
  }

  /* ---------- colour helpers ---------- */
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function rgb(h) { h = /^#[0-9a-f]{6}$/i.test(h) ? h : '#800000'; return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
  function mix(h, t, a) { return '#' + rgb(h).map(c => Math.round(c + (t - c) * a).toString(16).padStart(2, '0')).join(''); }
  const lighten = (h, a) => mix(h, 255, a), darken = (h, a) => mix(h, 0, a);

  /* ---------- the cloth texture (drawn with the canvas, no image files needed) ---------- */
  function drawSaree(canvas, st) {
    const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    const body = st.body || '#7a1f33', border = st.border || darken(body, .35), zari = st.zari || '#d4af37';
    const palluX = Math.round(w * 0.82), bh = Math.round(h * 0.15);
    c.fillStyle = body; c.fillRect(0, 0, w, h);
    // fine woven grain
    c.globalAlpha = .06; c.fillStyle = '#000';
    for (let x = 0; x < w; x += 4) c.fillRect(x, 0, 1, h);
    c.globalAlpha = .04; for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1);
    c.globalAlpha = 1;

    const d = (st.design || 'Traditional');
    const mx0 = 40, mx1 = palluX - 30, my0 = bh + 30, my1 = h - bh - 30;
    c.fillStyle = zari; c.strokeStyle = zari; c.lineWidth = 2;
    const dot = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    const diamond = (x, y, r) => { c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r * .7, y); c.lineTo(x, y + r); c.lineTo(x - r * .7, y); c.closePath(); c.fill(); };
    const flower = (x, y, r) => { for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; dot(x + Math.cos(a) * r, y + Math.sin(a) * r, r * .6); } c.fillStyle = body; dot(x, y, r * .5); c.fillStyle = zari; dot(x, y, r * .25); };
    if (d === 'Traditional' || d === 'Custom reference') {
      for (let y = my0 + 20, r = 0; y < my1; y += 62, r++) for (let x = mx0 + (r % 2 ? 40 : 0); x < mx1; x += 80) { diamond(x, y, 12); dot(x, y + 20, 3); }
    } else if (d === 'Royal') {
      for (let y = my0 + 30, r = 0; y < my1; y += 100, r++) for (let x = mx0 + (r % 2 ? 70 : 0); x < mx1; x += 140) { diamond(x, y, 30); c.fillStyle = body; diamond(x, y, 16); c.fillStyle = zari; dot(x, y, 5); }
    } else if (d === 'Temple-inspired') {
      for (let x = mx0; x < mx1; x += 90) { c.beginPath(); c.moveTo(x, my1); c.lineTo(x + 24, my0 + 30); c.lineTo(x + 48, my1); c.closePath(); c.globalAlpha = .85; c.fill(); c.globalAlpha = 1; dot(x + 24, my0 + 22, 6); }
    } else if (d === 'Floral') {
      for (let y = my0 + 30, r = 0; y < my1; y += 92, r++) for (let x = mx0 + (r % 2 ? 60 : 0); x < mx1; x += 120) flower(x, y, 12);
    } else if (d === 'Geometric') {
      for (let x = mx0; x < mx1; x += 70) { c.fillRect(x, my0, 3, my1 - my0); }
      for (let y = my0; y <= my1; y += 66) c.fillRect(mx0, y, mx1 - mx0, 3);
      for (let x = mx0 + 35; x < mx1; x += 140) for (let y = my0 + 33; y < my1; y += 132) { c.fillRect(x - 10, y - 10, 20, 20); }
    } else { // Contemporary
      for (let x = mx0; x < mx1; x += 150) { c.globalAlpha = .9; c.fillRect(x, my0 - 10, 6, my1 - my0 + 20); c.globalAlpha = .5; c.fillRect(x + 22, my0 - 10, 2, my1 - my0 + 20); }
      c.globalAlpha = 1;
    }
    // borders (top and bottom) with zari lines and small motifs
    for (const top of [true, false]) {
      const y0 = top ? 0 : h - bh;
      c.fillStyle = border; c.fillRect(0, y0, w, bh);
      c.fillStyle = zari; c.fillRect(0, top ? bh - 8 : y0, w, 8); c.fillRect(0, top ? 0 : h - 8, w, 8);
      c.fillRect(0, y0 + bh * .5 - 2, w, 4);
      for (let x = 14; x < w; x += 44) { diamond(x, y0 + bh * .25 + (top ? 0 : bh * .1), 9); diamond(x, y0 + bh * .75 - (top ? bh * .1 : 0), 9); }
    }
    // pallu (the decorative end)
    c.fillStyle = darken(body, .08); c.fillRect(palluX, bh, w - palluX, h - bh * 2);
    c.fillStyle = border; c.fillRect(palluX, bh, 26, h - bh * 2);
    c.fillStyle = zari; c.fillRect(palluX + 30, bh, 5, h - bh * 2); c.fillRect(palluX + 42, bh, 2, h - bh * 2);
    for (let y = bh + 34, r = 0; y < h - bh - 20; y += 52, r++) for (let x = palluX + 80 + (r % 2 ? 30 : 0); x < w - 20; x += 60) { diamond(x, y, 16); dot(x, y + 26, 4); }
    c.fillStyle = border; c.fillRect(w - 56, bh, 56, h - bh * 2);
    c.fillStyle = zari; for (let y = bh + 10; y < h - bh; y += 22) { c.fillRect(w - 50, y, 44, 4); }
  }

  /* ---------- the viewer ---------- */
  async function mount(container, initial) {
    const state = Object.assign({ body: '#7a1f33', border: '#4a0f1c', zari: '#d4af37', design: 'Traditional' }, initial || {});
    container.innerHTML = '';
    const texCanvas = document.createElement('canvas'); texCanvas.width = TEX_W; texCanvas.height = TEX_H;
    drawSaree(texCanvas, state);

    const fallback = (why) => {
      container.innerHTML = '<div class="viz-fallback"><canvas aria-label="Flat colour and design preview of the saree"></canvas><p class="small muted center">Flat preview shown (' + why + '). Illustrative only.</p></div>';
      const cv = container.querySelector('canvas'); cv.width = 1024; cv.height = 220; cv.getContext('2d').drawImage(texCanvas, 0, 0, 1024, 220);
      return { update(s) { Object.assign(state, s); drawSaree(texCanvas, state); cv.getContext('2d').drawImage(texCanvas, 0, 0, 1024, 220); }, destroy() {}, api: null };
    };

    let THREE;
    try { THREE = await loadThree(); } catch (e) { return fallback('3D could not load'); }
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { return fallback('3D is not supported on this device'); }
    if (!renderer.getContext()) return fallback('3D is not supported on this device');

    const small = Math.min(window.innerWidth, 900) < 700;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
    const canvas = renderer.domElement; canvas.setAttribute('aria-label', '3D saree preview. Drag to rotate.'); canvas.tabIndex = 0;
    container.appendChild(canvas);
    const note = document.createElement('div'); note.className = 'viz-note'; note.textContent = 'Illustrative preview. Not an exact picture of the finished saree.'; container.appendChild(note);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 16 / 10, 0.1, 100);
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x6b4a3a, 1.0));
    const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(3, 5, 4); scene.add(sun);
    const warm = new THREE.PointLight(0xffc77a, 14, 14); warm.position.set(-3, 2.5, 2); scene.add(warm);

    // table
    const table = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 1 }));
    table.rotation.x = -Math.PI / 2; table.position.y = -0.01; scene.add(table);

    const tex = new THREE.CanvasTexture(texCanvas);
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshPhysicalMaterial({ map: tex, side: THREE.DoubleSide, roughness: .5, metalness: .08, sheen: 1, sheenRoughness: .4, sheenColor: new THREE.Color(0xffe6b0) });
    const SX = small ? 150 : 240, SY = small ? 14 : 22;
    const geo = new THREE.PlaneGeometry(L, W, SX, SY);
    const mesh = new THREE.Mesh(geo, mat); mesh.rotation.x = -Math.PI / 2; scene.add(mesh);
    const pos = geo.attributes.position, base = new Float32Array(pos.array);   // base x in [-L/2, L/2], y in [-W/2, W/2]

    // ---- fold state ----
    let fold = 0, foldTarget = 0, time = 0;           // fold: 0 = folded, 1 = fully open
    const PLEATS = 14, FOLD_LEN = L / PLEATS * 0.95, THICK = 0.034;
    const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

    function shape() {
      const u = fold, K = 0.9, shift = u * (L / 2 - FOLD_LEN * 0.6);
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3], by = base[i * 3 + 1];
        const s = bx / L + 0.5;
        const p = s * PLEATS;
        // folded: layers stacked and zig-zagging
        const fx = -FOLD_LEN / 2 + shift + FOLD_LEN * (1 - Math.cos(p * Math.PI)) / 2 - 0.0;
        const fz = 0.03 + p * THICK + 0.012 * Math.sin(by * 9);
        const fy = by * 0.92;
        // open: flat with a gentle ripple
        const w = smooth(u * (1 + K) - s * K);
        const rip = 0.03 + 0.032 * Math.sin(s * 15 + time * 1.3) * Math.cos(by * 1.7) + 0.012 * Math.sin(s * 33 - time * 2) * Math.sin(by * 4);
        const x = fx + (bx - fx) * w, y = fy + (by - fy) * w, z = fz + (rip - fz) * w;
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true; geo.computeVertexNormals();
    }

    // ---- camera (drag to rotate, wheel / buttons to zoom) ----
    const cam = { theta: 0.35, phi: 0.95, r: 5.2, tx: 0, ty: 0.1, tz: 0 };
    const goal = Object.assign({}, cam);
    function place() {
      camera.position.set(cam.tx + cam.r * Math.sin(cam.phi) * Math.sin(cam.theta), cam.ty + cam.r * Math.cos(cam.phi), cam.tz + cam.r * Math.sin(cam.phi) * Math.cos(cam.theta));
      camera.lookAt(cam.tx, cam.ty, cam.tz);
    }
    const VIEWS = {
      front:  { theta: 0.0,  phi: 0.95, r: 5.2, tx: 0, ty: 0.1, tz: 0 },
      side:   { theta: 1.15, phi: 1.2,  r: 6.4, tx: 0, ty: 0.1, tz: 0 },
      top:    { theta: 0.0,  phi: 0.08, r: 7.4, tx: 0, ty: 0,   tz: 0 },
      pallu:  { theta: -0.25, phi: 0.9, r: 3.4, tx: L / 2 - 0.9, ty: 0.05, tz: 0 },
      border: { theta: 0.15, phi: 0.7,  r: 2.6, tx: -0.6, ty: 0.05, tz: W / 2 - 0.1 }
    };
    let dragging = false, lastX = 0, lastY = 0;
    canvas.style.touchAction = 'pan-y';
    canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!dragging) return;
      goal.theta -= (e.clientX - lastX) * 0.008; goal.phi = clamp(goal.phi - (e.clientY - lastY) * 0.006, 0.05, 1.45);
      lastX = e.clientX; lastY = e.clientY;
    });
    const stop = () => { dragging = false; };
    canvas.addEventListener('pointerup', stop); canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener('wheel', e => { e.preventDefault(); goal.r = clamp(goal.r * (1 + Math.sign(e.deltaY) * 0.1), 2, 11); }, { passive: false });
    canvas.addEventListener('keydown', e => {
      const k = { ArrowLeft: () => goal.theta -= .1, ArrowRight: () => goal.theta += .1, ArrowUp: () => goal.phi = clamp(goal.phi - .08, .05, 1.45), ArrowDown: () => goal.phi = clamp(goal.phi + .08, .05, 1.45), '+': () => goal.r = clamp(goal.r * .9, 2, 11), '-': () => goal.r = clamp(goal.r * 1.1, 2, 11) }[e.key];
      if (k) { e.preventDefault(); k(); }
    });

    function resize() {
      const r = container.getBoundingClientRect(); const w = Math.max(200, r.width), h = Math.max(200, r.height);
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    const ro = new ResizeObserver(resize); ro.observe(container); resize();

    let raf = 0, last = performance.now(), alive = true, frame = 0;
    function loop(now) {
      if (!alive) return;
      if (!container.isConnected) { destroy(); return; }
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
      const f0 = fold; fold += (foldTarget - fold) * Math.min(1, dt * 2.6); if (Math.abs(foldTarget - fold) < 0.0008) fold = foldTarget;
      for (const k of ['theta', 'phi', 'r', 'tx', 'ty', 'tz']) cam[k] += (goal[k] - cam[k]) * Math.min(1, dt * 7);
      place();
      if (fold !== f0 || (fold > 0.5 && (frame++ % 2 === 0)) || frame === 0) shape();
      renderer.render(scene, camera);
    }
    raf = requestAnimationFrame(loop);

    function destroy() {
      alive = false; cancelAnimationFrame(raf); ro.disconnect();
      geo.dispose(); mat.dispose(); tex.dispose(); table.geometry.dispose(); table.material.dispose(); renderer.dispose();
    }

    const api = {
      setFold(v, instant) { foldTarget = clamp(v, 0, 1); if (instant) fold = foldTarget; },
      get fold() { return foldTarget; },
      step() { const steps = [0, .25, .5, .75, 1]; const next = steps.find(s => s > foldTarget + 0.01); foldTarget = next === undefined ? 0 : next; return foldTarget; },
      view(name) { if (VIEWS[name]) Object.assign(goal, VIEWS[name]); },
      zoom(f) { goal.r = clamp(goal.r * f, 2, 11); },
      fullscreen() {
        const el = container;
        if (document.fullscreenElement) { document.exitFullscreen(); el.classList.remove('full'); return; }
        if (el.requestFullscreen) el.requestFullscreen().catch(() => el.classList.toggle('full'));
        else el.classList.toggle('full');
      }
    };
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) container.classList.remove('full'); setTimeout(resize, 50); });
    shape(); place();
    return {
      api,
      update(s) { Object.assign(state, s); drawSaree(texCanvas, state); tex.needsUpdate = true; },
      destroy,
      _debug: () => ({ fold, foldTarget, cam: Object.assign({}, cam) })
    };
  }

  /* Builds the buttons under a viewer. */
  function controls(host, viz) {
    host.innerHTML = '';
    if (!viz.api) return;
    const a = viz.api;
    const b = (t, fn, label) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'btn ghost sm'; x.textContent = t; if (label) x.setAttribute('aria-label', label); x.onclick = fn; host.appendChild(x); return x; };
    b('Fold', () => { a.setFold(0); range.value = 0; });
    b('Unfold step by step', () => { range.value = a.step(); });
    b('Open fully', () => { a.setFold(1); range.value = 1; });
    const range = document.createElement('input'); range.type = 'range'; range.min = 0; range.max = 1; range.step = 0.01; range.value = 0; range.setAttribute('aria-label', 'Fold and unfold');
    range.oninput = () => a.setFold(parseFloat(range.value)); host.appendChild(range);
    for (const [n, t] of [['front', 'Front'], ['side', 'Side'], ['top', 'Top'], ['pallu', 'Pallu'], ['border', 'Border']]) b(t, () => a.view(n), 'View: ' + t);
    b('+', () => a.zoom(0.85), 'Zoom in'); b('−', () => a.zoom(1.18), 'Zoom out');
    b('Full screen', () => a.fullscreen());
  }
  return { mount, controls, drawSaree, loadThree, lighten, darken };
})();
window.NWViz = NWViz;
