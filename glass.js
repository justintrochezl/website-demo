/* =========================================================
   Speed Mobile Auto Glass: glass effects (WebGL2, no library)
   1. entrance  a sheet of glass over the page; one tap breaks it, and it is back after every time you leave
   2. car       the 3D sedan; tap a window to break it
   3. rain      a wet, foggy windshield you can wipe
   Everything falls back to the normal page if WebGL is missing.
   ========================================================= */
(() => {
  'use strict';
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ---------- small WebGL helpers ---------- */
  function begin(gl, vs, fs) {
    const p = gl.createProgram(), shaders = [];
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + src);
      gl.compileShader(s);
      gl.attachShader(p, s); shaders.push(s);
    });
    gl.linkProgram(p);
    return { p, shaders };
  }
  function finish(gl, { p, shaders }) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(shaders.map(s => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  const program = (gl, vs, fs) => finish(gl, begin(gl, vs, fs));
  const rest = ms => new Promise(r => setTimeout(r, ms));
  // compiles in the background so scrolling never waits for it
  async function programSoon(gl, vs, fs) {
    const ext = gl.getExtension('KHR_parallel_shader_compile'), b = begin(gl, vs, fs);
    if (ext) for (let i = 0; i < 400 && !gl.isContextLost() && !gl.getProgramParameter(b.p, ext.COMPLETION_STATUS_KHR); i++) await rest(25);
    return finish(gl, b);
  }
  // one interleaved buffer: layout = [[location, size], ...]
  function mesh(gl, data, layout, index) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    const stride = layout.reduce((s, l) => s + l[1], 0);
    let off = 0;
    layout.forEach(([loc, size]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4);
      off += size;
    });
    let count = data.length / stride;
    if (index) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW);
      count = index.length;
    }
    gl.bindVertexArray(null);
    return { vao, draw() { gl.bindVertexArray(vao); if (index) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0); else gl.drawArrays(gl.TRIANGLES, 0, count); } };
  }
  function texture(gl, src, mip) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  // draws only while the canvas is near the screen and the tab is open
  function loop(el, frame) {
    let seen = false, id = 0, last = 0;
    const tick = now => {
      id = 0;
      const dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now;
      if (frame(dt, now / 1000) !== false) ask();
    };
    const ask = () => { if (!id && seen && !document.hidden) id = requestAnimationFrame(tick); };
    const wake = () => { if (!id) last = 0; ask(); };
    new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; if (seen) wake(); }, { rootMargin: '80px' }).observe(el);
    document.addEventListener('visibilitychange', wake);
    return wake;
  }
  function fit(canvas, maxDpr) {
    const d = Math.min(maxDpr, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(canvas.clientWidth * d)), h = Math.max(1, Math.round(canvas.clientHeight * d));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return d;
  }

  /* =========================================================
     1. THE ENTRANCE: a sheet of glass over the page, one tap breaks it
     ========================================================= */
  let openUp;
  const opened = new Promise(r => { openUp = r; });
  let works = true, dropGate = null;                   // works: false once this device turns out not to draw the glass
  async function initGate() {
    const root = document.documentElement, gate = document.getElementById('gate'), off = new AbortController(), on = { signal: off.signal };
    let done = false;
    const leave = () => { done = true; off.abort(); root.classList.remove('gated'); if (gate) gate.remove(); openUp(); };
    if (!gate || !root.classList.contains('gated')) return leave();
    dropGate = leave;
    const watch = setInterval(() => { if (!root.classList.contains('gated') && !gate.classList.contains('open')) openUp(); if (!gate.isConnected || gate.classList.contains('open')) clearInterval(watch); }, 1000);
    const canvas = gate.querySelector('canvas');
    let early = null;                                  // a tap before the glass is ready still counts
    gate.querySelector('button').addEventListener('click', e => { early = early || e; });
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) { works = false; return leave(); }
    let pr;
    try {
      pr = program(gl, `
        layout(location=0) in vec2 aP; layout(location=1) in vec2 aC; layout(location=2) in vec4 aDir;
        layout(location=3) in vec4 aRot; layout(location=4) in vec2 aE;
        uniform vec2 uView, uV; uniform float uB;
        out vec2 vUv, vPx; out vec3 vN; out vec2 vE; out float vB;
        void main(){
          float b = smoothstep(aDir.w, 1., uB), m = pow(b, 1.35);
          float a = aRot.w * m, s = sin(a), k = cos(a);
          vec3 ax = normalize(aRot.xyz), q = vec3(aP - aC, 0.);
          if (aE.y > .5) q *= smoothstep(0., .06, b);
          q = q * k + cross(ax, q) * s + ax * dot(ax, q) * (1. - k);
          vN = vec3(0,0,1) * k + cross(ax, vec3(0,0,1)) * s + ax * ax.z * (1. - k);
          vec3 w = vec3(aC, 0.) + q + vec3(aDir.xy * m, 0.) + vec3(0., uView.y * .75 * m * m, aDir.z * m);
          float f = 1000., d = (f - w.z) / f; vec2 sc = uV * d + (w.xy - uV);
          gl_Position = vec4(sc.x / uView.x * 2. - d, d - sc.y / uView.y * 2., 0., d);
          vUv = aP / uView; vPx = aP; vE = aE; vB = b;
        }`, `
        in vec2 vUv, vPx; in vec3 vN; in vec2 vE; in float vB; out vec4 o;
        uniform sampler2D uTex; uniform vec2 uV, uView, uGlare; uniform float uCrack;
        void main(){
          vec3 n = normalize(vN);
          float loose = smoothstep(0., .10, vB), near = smoothstep(uCrack, uCrack * .82 - 1., distance(vPx, uV));
          vec4 t = texture(uTex, vUv + n.xy * .02 * loose);
          vec3 c = t.rgb; float a = t.a;
          // a soft window reflection that follows the visitor's hand
          float g = dot(vPx / uView.y, normalize(vec2(1., .42))) - uGlare.x;
          c += vec3(.95, .97, 1.) * (.085 * smoothstep(.16, .0, abs(g)) + .05 * smoothstep(.05, .02, abs(g - .27))) * (1. - loose);
          float w = fwidth(vE.x) * 1.25;
          float edge = smoothstep(1. - w, 1. - w * .3, vE.x);
          float g1 = pow(max(dot(n, normalize(vec3(-.45, -.6, .66))), 0.), 20.), g2 = pow(max(dot(-n, normalize(vec3(.6, -.2, .77))), 0.), 14.);
          c += loose * (vec3(1., .97, .92) * g1 * .8 + vec3(1., .72, .42) * g2 * .6);
          a = mix(a, a * .72, loose);
          vec3 ice = vec3(.80, .98, .93);
          float e = edge * max(near * mix(.95, .34, smoothstep(.05, .75, distance(vPx, uV) / uView.y)), loose * .75);
          c = mix(c, ice, e); a = max(a, e);
          if (vE.y > .5) { c = mix(vec3(.55, .78, .73), vec3(1.), g1 + g2); a = smoothstep(0., .05, vB); }
          float fade = 1. - smoothstep(.70, 1., vB);
          o = vec4(c * (vE.y > .5 ? a : 1.), a) * fade;
        }`);
    } catch (e) { console.warn('entrance off', e); works = false; return leave(); }

    // the pane itself: dark glass with the name on it, painted once
    const face = document.createElement('canvas'), ctx = face.getContext('2d');
    try { await Promise.race([Promise.all([document.fonts.load('900 60px Archivo', 'SPEED'), document.fonts.load('700 20px Archivo', 'MOBILE')]), rest(1500)]); } catch (_) {}
    if (done) return;
    let W, H, D, geo, tex = null;
    const paint = () => {
      D = fit(canvas, 2); W = canvas.clientWidth; H = canvas.clientHeight;
      face.width = canvas.width; face.height = canvas.height; ctx.setTransform(D, 0, 0, D, 0, 0);
      const sky = ctx.createLinearGradient(0, 0, W * .5, H);
      sky.addColorStop(0, 'rgba(34,36,41,.95)'); sky.addColorStop(.5, 'rgba(15,16,18,.95)'); sky.addColorStop(1, 'rgba(24,21,18,.95)');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      const big = Math.min(W * .148, H * .2, 168), y = H * .47;
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      if ('fontStretch' in ctx) ctx.fontStretch = 'expanded';
      if ('letterSpacing' in ctx) ctx.letterSpacing = big * .06 + 'px';
      ctx.fillStyle = '#fff'; ctx.font = `900 ${big}px Archivo, sans-serif`; ctx.fillText('SPEED', W / 2 + big * .03, y);
      const half = ctx.measureText('SPEED').width / 2 + big * .24, bar = Math.min(big * .95, W / 2 - half - 16);
      if (bar > 14) { ctx.fillStyle = '#e02424'; [W / 2 - half - bar, W / 2 + half].forEach(x => { ctx.beginPath(); ctx.roundRect(x, y - big * .41, bar, big * .1, big * .05); ctx.fill(); }); }
      if ('letterSpacing' in ctx) ctx.letterSpacing = big * .055 + 'px';
      ctx.fillStyle = '#ffd9a1'; ctx.font = `700 ${big * .262}px Archivo, sans-serif`; ctx.fillText('MOBILE AUTO GLASS', W / 2 + big * .03, y + big * .42);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      if ('fontStretch' in ctx) ctx.fontStretch = 'normal';
      ctx.fillStyle = '#e8e3da'; ctx.font = '600 18px Archivo, sans-serif'; ctx.fillText('Tap to break the glass', W / 2, y + big * .42 + 64);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      if (tex) gl.deleteTexture(tex);
      tex = texture(gl, face);
      build([W * .5, H * .4]);
    };
    const inside = poly => {
      [[0, 0, 1], [0, W, -1], [1, 0, 1], [1, H, -1]].forEach(([ax, v, s]) => {
        const out = [];
        poly.forEach((p, i) => {
          const q = poly[(i + 1) % poly.length], a = (p[ax] - v) * s, b = (q[ax] - v) * s;
          if (a >= 0) out.push(p);
          if (a * b < 0) { const t = a / (a - b); out.push([mix(p[0], q[0], t), mix(p[1], q[1], t)]); }
        });
        poly = out;
      });
      return poly;
    };
    let hit = [0, 0], glare = [.7, 0], want = .7;
    function build(at) {
      hit = at;
      const rnd = Math.random, D0 = Math.hypot(W, H), small = W < 700, rays = small ? 15 : 22;
      const rings = small ? [0, .035, .085, .15, .24, .36, .54, 1.6] : [0, .022, .055, .10, .16, .235, .33, .46, .66, 1.6];
      const ang = Array.from({ length: rays }, (_, i) => (i + (rnd() - .5) * .75) / rays * Math.PI * 2);
      const P = ang.map(a => rings.map(r => {
        const rr = r * D0 * (r > 1 ? 1 : .78 + rnd() * .44), aa = a + (rnd() - .5) * .15;
        return [hit[0] + Math.cos(aa) * rr, hit[1] + Math.sin(aa) * rr];
      }));
      const data = [];
      const add = (poly, dust, far) => {
        const c = poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length], [0, 0]);
        const dx = c[0] - hit[0], dy = c[1] - hit[1], d = Math.hypot(dx, dy) || 1, push = (.22 + far * .55) * D0 * (.5 + rnd() * .9) * (dust ? 1.5 : 1);
        const rec = [dx / d * push, dy / d * push - (dust ? rnd() * 240 : 0), (1 - far) * 640 + rnd() * 420 - 40, far * .26 + rnd() * .1, rnd() - .5, rnd() - .5, (rnd() - .5) * .5, (rnd() - .5) * (dust ? 26 : 8)];
        poly.forEach((p, i) => [[c, 0], [p, 1], [poly[(i + 1) % poly.length], 1]].forEach(([v, e]) => data.push(v[0], v[1], c[0], c[1], ...rec, e, dust ? 1 : 0)));
      };
      for (let i = 0; i < rays; i++) for (let k = 0; k < rings.length - 1; k++) {
        const n = (i + 1) % rays, cut = inside(k ? [P[i][k], P[n][k], P[n][k + 1], P[i][k + 1]] : [P[i][0], P[i][1], P[n][1]]);
        if (cut.length > 2) add(cut, false, Math.min(1, k / (rings.length - 2)));
      }
      for (let i = 0; i < (small ? 180 : 420); i++) {
        const a = rnd() * 6.283, r = Math.pow(rnd(), 1.5) * D0 * .4, s = 2 + rnd() * 5, x = hit[0] + Math.cos(a) * r, y = hit[1] + Math.sin(a) * r;
        add([0, 1, 2].map(k => [x + Math.cos(a + k * 2.1) * s, y + Math.sin(a + k * 2.1) * s * (.5 + rnd() * .5)]), true, rnd() * .6);
      }
      geo = mesh(gl, data, [[0, 2], [1, 2], [2, 4], [3, 4], [4, 2]]);
    }
    paint();
    let t0 = 0, intro = 0;
    const frame = now => {
      if (done) return;
      const s = t0 ? (now - t0) / 1000 : 0, crack = t0 ? Math.pow(clamp(s / .34, 0, 1), .6) * Math.hypot(W, H) * .8 : 0;
      const b = t0 ? 1 - Math.pow(1 - clamp((s - .36) / 1.5, 0, 1), 1.6) : 0;
      intro = Math.min(1, intro + .012); glare[0] += (want - glare[0]) * .06;
      const k = t0 && s < .3 ? (1 - s / .3) * 9 : 0;
      canvas.style.transform = k > .2 ? `translate(${(Math.sin(now * .9) * k).toFixed(1)}px,${(Math.cos(now * 1.1) * k * .7).toFixed(1)}px)` : '';
      if (b > 0 && !gate.classList.contains('open')) { gate.classList.add('open'); root.classList.remove('gated'); openUp(); }
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(pr.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(pr.u.uView, W, H); gl.uniform2f(pr.u.uV, hit[0], hit[1]); gl.uniform2f(pr.u.uGlare, mix(-.4, glare[0], sstep(0, 1, intro)), 0);
      gl.uniform1f(pr.u.uB, b); gl.uniform1f(pr.u.uCrack, crack);
      geo.draw();
      gate.classList.add('ready');
      if (s > 1.9) { leave(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return; }
      requestAnimationFrame(frame);
    };
    const resized = () => { if (!t0) paint(); };
    addEventListener('resize', resized, on);
    const smash = e => {
      if (t0 || done) return;
      const real = e && e.type === 'click' && e.detail > 0;
      build(real ? [e.clientX, e.clientY] : [W * .5, H * .4]);
      if (navigator.vibrate && real) navigator.vibrate(25);
      t0 = performance.now(); gate.classList.add('hit');
    };
    gate.querySelector('button').addEventListener('click', smash);
    if (early) smash(early);
    ['wheel', 'touchmove'].forEach(n => addEventListener(n, smash, { passive: true, once: true, signal: off.signal }));
    addEventListener('keydown', e => { if (!t0 && (e.key === 'Escape' || e.key.startsWith('Arrow') || e.key === 'PageDown')) smash(e); }, on);
    gate.addEventListener('pointermove', e => { want = (e.clientX * .92 + e.clientY * .39) / H - .13; }, { passive: true });
    canvas.addEventListener('webglcontextlost', () => { if (!done) leave(); });
    requestAnimationFrame(frame);
  }

  // leaving the tab or the app puts the glass back up, so it is already there on the way back in
  function keepLocked() {
    const root = document.documentElement, first = document.getElementById('gate');
    if (!first || REDUCED) return;
    const fresh = first.cloneNode(true);
    let waiting = false, back = null;
    const lock = () => {
      const up = document.getElementById('gate');
      if (!works || waiting || (up && root.classList.contains('gated') && !up.classList.contains('hit'))) return;
      if (up) { if (dropGate) dropGate(); up.remove(); } // left while the glass was still falling
      const gate = fresh.cloneNode(true), was = document.activeElement;
      back = was && was !== document.body ? was : null;
      document.body.prepend(gate); root.classList.add('gated');
      gate.querySelector('button').focus({ preventScroll: true });
      waiting = true;
    };
    const show = () => {
      lock();
      if (!waiting) return;
      waiting = false;
      const gate = document.getElementById('gate'), field = back;
      new MutationObserver((_, o) => {
        if (root.classList.contains('gated')) return;
        o.disconnect();
        if (field && field.isConnected) field.focus({ preventScroll: true });   // back to the box they were typing in
      }).observe(root, { attributes: true, attributeFilter: ['class'] });
      setTimeout(() => { if (gate.isConnected && !gate.classList.contains('ready')) dropGate(); }, 6000);   // never trap anyone
      initGate();
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) lock(); else show(); });
    addEventListener('pageshow', e => { if (e.persisted) show(); });
  }

  /* =========================================================
     2. THE CAR: every window can be tapped and broken
     ========================================================= */
  const V = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  };
  // models/sedan.bin: the sedan, quantised, delta coded and gzipped (4.3 MB down to 0.36 MB)
  async function loadCar(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('car ' + res.status);
    let buf = await res.arrayBuffer();
    const head = new Uint8Array(buf, 0, 2);
    if (head[0] === 0x1f && head[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const b = new Uint8Array(buf), n = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n)));
    let o = 4 + n;
    const un = z => (z >>> 1) ^ -(z & 1);
    for (const p of meta.parts) {
      const N = p.v, raw = new ArrayBuffer(N * 12), P = new Int16Array(raw), B = new Int8Array(raw), U = new Uint8Array(raw);
      for (let c = 0; c < 3; c++) { let a = 0; for (let i = 0; i < N; i++) { a += un(b[o + i] | b[o + N + i] << 8 | b[o + 2 * N + i] << 16); P[i * 6 + c] = a; } o += 3 * N; }
      for (let c = 0; c < 3; c++) { let a = 0; for (let i = 0; i < N; i++) { a = (a + b[o + i]) & 255; B[i * 12 + 8 + c] = a; } o += N; }
      for (let i = 0; i < N; i++) U[i * 12 + 6] = b[o + i];
      o += N;
      const I = new Uint32Array(p.i), M = p.i; let a = 0;
      for (let i = 0; i < M; i++) { a += un(b[o + i] | b[o + M + i] << 8 | b[o + 2 * M + i] << 16); I[i] = a; }
      o += 3 * M;
      p.raw = raw; p.P = P; p.I = I;
      await rest(0);
    }
    return meta;
  }
  function packed(gl, p) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, p.raw, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 12, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 12, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribIPointer(2, 1, gl.UNSIGNED_BYTE, 12, 6);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.I, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { draw() { gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, p.i, gl.UNSIGNED_INT, 0); } };
  }

  const CAR_VS = `
    layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in uint aM;
    uniform mat4 uVP; uniform float uFlip, uScale; uniform vec4 uOff; uniform vec4 uMat[105];
    out vec3 vP, vN; flat out vec4 vA, vB; flat out vec3 vE; flat out int vM;
    void main(){
      vec3 p = aP * uScale; p.z *= uOff.w; p += uOff.xyz; vP = p; vN = aN * vec3(1., 1., uOff.w);
      int m = int(aM); vM = m; vA = uMat[m * 3]; vB = uMat[m * 3 + 1]; vE = uMat[m * 3 + 2].rgb;
      p.y *= uFlip; gl_Position = uVP * vec4(p, 1.);
    }`;
  const CAR_FS = `
    in vec3 vP, vN; flat in vec4 vA, vB; flat in vec3 vE; flat in int vM; out vec4 o;
    uniform vec3 uEye, uC, uU, uW; uniform int uPane; uniform float uFlip, uCrack, uSel, uHover, uShine, uLight, uTint; uniform vec2 uHalf, uHit;
    float hash(float n){ return fract(sin(n * 127.1) * 43758.5453); }
    float band(float v, float c, float w, float s){ return smoothstep(w + s, max(w - s * .3, 0.), abs(v - c)); }
    vec3 env(vec3 r, float k){                         // the studio: long softboxes over a dark room
      vec3 c = mix(vec3(.012, .012, .014), vec3(.075, .078, .088), smoothstep(-.1, 1., r.y));
      float s = .06 + k * .9, g = 1. / (1. + k * 2.2);
      if (r.y > .01) {
        vec2 p = r.xz / (r.y + .04);
        c += vec3(1., .97, .93) * 3.6 * g * band(p.y, .10, .26, s) * band(p.x, 0., 2.1, .5 + s);
        c += vec3(.86, .92, 1.) * 1.5 * g * band(p.y, 1.35, .14, s) * band(p.x, 0., 2.8, .6 + s);
        c += vec3(1., .74, .44) * 1.9 * g * band(p.y, -1.35, .14, s) * band(p.x, 0., 2.8, .6 + s);
      }
      float side = smoothstep(.2, .7, abs(r.z)), sh = .03 + k * .3;
      c += side * band(r.y, .20, .045, sh) * mix(vec3(1., .80, .56), vec3(.86, .92, 1.), step(0., r.z)) * 2.2 * g;
      c += smoothstep(.70, .95, abs(r.x)) * band(r.y, .28, .06, .05 + k * .3) * vec3(1., .93, .84) * 1.7 * g;
      c += smoothstep(.10, -.25, r.y) * vec3(.075, .070, .066);          // light off the floor
      return c;
    }
    vec2 cracks(vec2 p, float grow){
      float r = length(p), a = atan(p.y, p.x) / 6.28318 + .5, N = 19., reach = grow * 1.5, w = fwidth(r) * .8;
      float i = floor(a * N), l = 0.;
      for (float k = -1.; k <= 1.; k++) {
        float id = mod(i + k, N);
        float c = (i + k + .5 + (hash(id + 3.) - .5) * .7) / N + (hash(floor(r * 16.) + id * 7.) - .5) * .008;
        float d = abs(a - c) * 6.28318 * r, len = reach * (.30 + .85 * hash(id + 9.));
        l = max(l, smoothstep(.0026 + w, .0004, d) * step(r, len) * smoothstep(0., .02, r));
      }
      float sec = floor(a * N + .5);
      for (float k = 1.; k <= 6.; k++) {
        float rad = .012 * k * k + .022 + (hash(sec + k * 31.) - .5) * .016 * k;
        l = max(l, smoothstep(.0024 + w, .0004, abs(r - rad)) * step(rad, reach * .8) * step(.25, hash(sec * 3. + k)));
      }
      l = max(l, smoothstep(.028, .0, r) * step(.01, grow) * .9);
      return vec2(l, (hash(sec + floor(r * 10.) * 13.) - .5) * step(r, reach));
    }
    vec3 tone(vec3 c){ c = c / (c + .60) * 1.36; return pow(max(c, 0.), vec3(1. / 2.1)); }
    void main(){
      vec3 eye = uFlip < 0. ? vec3(uEye.x, -uEye.y, uEye.z) : uEye;
      vec3 v = normalize(eye - vP), n = normalize(vN); if (dot(n, v) < 0.) n = -n;
      float nv = max(dot(n, v), 0.); vec3 r = reflect(-v, n), c; float al = 1.;
      if (uPane == 0) {
        vec3 base = vA.rgb; float metal = vA.a, rough = vB.x, coat = vB.y;
        float inside = smoothstep(.98, .80, abs(vP.z)) * smoothstep(1.55, 1.2, vP.x) * smoothstep(-1.75, -1.4, vP.x) * step(.2, vP.y);
        vec3 soft = mix(vec3(.06), vec3(.80, .78, .75), smoothstep(-.6, 1., n.y)) + vec3(1., .82, .6) * .30 * max(-n.z, 0.) + vec3(.8, .88, 1.) * .30 * max(n.z, 0.) + .16 * abs(n.x);
        soft *= mix(1., .55 + .75 * smoothstep(.35, 1.15, vP.y), inside);
        vec3 f0 = mix(vec3(.04), base, metal), f = f0 + (1. - f0) * pow(1. - nv, 5.) * (1. - rough * .8);
        c = base * soft * (1. - metal) * 1.25 + env(r, rough) * f * mix(1., .55, inside * (1. - metal));
        c += env(r, .06) * coat * (.055 + .945 * pow(1. - nv, 5.)) * mix(1., .4, inside);
        c += vE * (dot(vE, vec3(1.)) > 3. ? uLight : .85) * .8;
        if (vM == 25) { al = .16; c = env(r, .05) * (.1 + .9 * pow(1. - nv, 4.)); }
      } else {
        vec2 q = vec2(dot(vP - uC, uU), dot(vP - uC, uW));
        vec2 k = uCrack > .002 ? cracks(q - uHit, uCrack) : vec2(0.);
        vec3 g = normalize(n + (uU * k.y + uW * k.y * .6) * .16 * min(1., uCrack * 2.));
        float f = .07 + .93 * pow(1. - max(dot(g, v), 0.), 4.);
        c = env(reflect(-v, g), .02) * f * .95;
        al = clamp(uTint + f * .5, 0., .95);
        float frost = smoothstep(.55, .0, length(q - uHit)) * uCrack;
        c += vec3(.20, .26, .25) * frost * (.5 + k.y); al = mix(al, .8, frost * .45);
        vec2 e2 = abs(q) / uHalf; float rim = smoothstep(.80, 1., max(e2.x, e2.y));
        vec3 gold = vec3(1., .62, .26);
        float glow = uHover * (.20 + .35 * rim) + uSel * (.10 + .30 * rim);
        c += gold * glow; al = clamp(al + glow * .5, 0., .96);
        c += vec3(.84, .99, .94) * k.x * 1.5; al = max(al, k.x * .95);
        float sw = dot(q / uHalf, vec2(.7, .5)), sh = uShine * exp(-pow((sw - mix(-1.5, 1.5, 1. - uShine)) * 4., 2.));
        c += vec3(1., .88, .66) * sh * 2.; al = max(al, sh);
      }
      c = tone(c);
      if (uFlip < 0.) { float fade = .30 * smoothstep(1.1, .0, vP.y); o = vec4(c * fade, fade) * al; } else o = vec4(c * al, al);
    }`;

  function perspective(fov, asp, n, f, sx) {
    const t = 1 / Math.tan(fov / 2);
    return [t / asp, 0, 0, 0, 0, t, 0, 0, sx, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0];
  }
  function lookAt(e, c) {
    const z = V.norm(V.sub(e, c)), x = V.norm(V.cross([0, 1, 0], z)), y = V.cross(z, x);
    return { m: [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, e), -V.dot(y, e), -V.dot(z, e), 1], x, y, z };
  }
  const mul = (a, b) => { const o = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o.push(a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3]); return o; };

  async function initCar(section) {
    const canvas = section.querySelector('canvas'), stage = section.querySelector('.car-stage'), off = () => section.classList.add('no-gl');
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl || !window.DecompressionStream) return off();
    let car, floor, car3, floorMesh, body, wheel, clear, mats;
    const panes = [], phone = innerWidth < 700;
    try {
      const file = loadCar(canvas.dataset.model);
      car = await programSoon(gl, CAR_VS, CAR_FS);
      floor = await programSoon(gl, `layout(location=0) in vec2 aP; uniform mat4 uVP; out vec2 p; void main(){ p = aP * 6.; gl_Position = uVP * vec4(p.x, 0., p.y, 1.); }`,
        `in vec2 p; out vec4 o; uniform float uLight;
         void main(){
           vec2 q = abs(p) - vec2(2.12, .70); float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
           float sh = .92 * smoothstep(.55, -.22, d), pool = exp(-dot(p * vec2(.30, .46), p * vec2(.30, .46)) * 1.1) * .30;
           float beam = smoothstep(2.4, 2.9, p.x) * exp(-max(p.x - 2.4, 0.) * .8) * exp(-pow(abs(p.y) - .62, 2.) * 4.) * .30 * uLight;
           float tail = smoothstep(-2.4, -2.7, p.x) * exp(-max(-p.x - 2.4, 0.) * 1.6) * exp(-p.y * p.y * .9) * .14 * uLight;
           vec3 c = vec3(.86, .84, .82) * pool * (1. - sh) + vec3(.86, .93, 1.) * beam + vec3(1., .10, .06) * tail;
           float edge = smoothstep(6., 3.4, length(p)); o = vec4(c * edge, sh * edge);
         }`);
      floorMesh = mesh(gl, [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], [[0, 2]]);
      car3 = await file;
      mats = new Float32Array(105 * 4);
      car3.mats.forEach((m, i) => { mats.set([m[0], m[1], m[2], m[4], m[5], m[6], 0, 0, m[8], m[9], m[10], 0], i * 12); });
      const k = car3.scale;
      car3.parts.forEach(p => {
        const m = packed(gl, p);
        if (p.name === 'body') body = m; else if (p.name === 'wheel') wheel = m; else if (p.name === 'clear') clear = m;
        else {
          let lo = [9, 9, 9], hi = [-9, -9, -9], nn = [0, 0, 0]; const N = new Int8Array(p.raw);
          for (let i = 0; i < p.v; i++) for (let c = 0; c < 3; c++) { const x = p.P[i * 6 + c] * k; lo[c] = Math.min(lo[c], x); hi[c] = Math.max(hi[c], x); }
          const c = lo.map((x, i) => (x + hi[i]) / 2);
          for (let i = 0; i < p.v; i++) { const w = [0, 1, 2].map(q => N[i * 12 + 8 + q]); const d = V.dot(w, V.sub(c, [-.3, .7, 0])) > 0 ? 1 : -1; for (let q = 0; q < 3; q++) nn[q] += w[q] * d; }
          nn = V.norm(nn);
          const flat = p.name === 'pane2' || p.name === 'pane5', side = p.name === 'pane2' ? -1 : 1;
          let U = flat ? [1, 0, 0] : [0, 0, 1]; const t = V.dot(U, nn); U = V.norm(U.map((x, i) => x - nn[i] * t)); const W = V.cross(nn, U);
          const half = [0, 0]; for (let i = 0; i < p.v; i++) { const x = V.sub([0, 1, 2].map(q => p.P[i * 6 + q] * k), c); half[0] = Math.max(half[0], Math.abs(V.dot(x, U))); half[1] = Math.max(half[1], Math.abs(V.dot(x, W))); }
          const id = p.name === 'pane10' ? 'Windshield' : p.name === 'pane4' ? 'Rear Window' : p.name === 'pane3' ? 'Sunroof / Moonroof' : c[0] < -1.2 ? 'Quarter Glass' : side < 0 ? 'Driver Side Window' : 'Passenger Side Window';
          panes.push({ id, m, p, c, U, W, half, tint: id === 'Windshield' ? .16 : c[0] < -.1 ? .40 : .24, hit: [half[0] * .3, half[1] * .1], sel: 0, hov: 0, shine: 0, crack: 0 });
        }
      });
    } catch (e) { console.warn('car off', e); return off(); }
    let dead = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; off(); });

    /* yaw 0 looks at the nose; the driver side is on the car's own left */
    const HOME = [-.92, .15];
    const VIEW = { 'Windshield': [-.40, .34], 'Rear Window': [Math.PI + .5, .36], 'Driver Side Window': [-1.35, .14], 'Passenger Side Window': [1.35, .14], 'Quarter Glass': [-2.15, .18], 'Sunroof / Moonroof': [-.80, .72] };
    const cam = { yaw: HOME[0] - 1.5, pitch: .06, by: HOME[0], ty: HOME[0], tp: HOME[1], vy: 0, idle: 9, light: 0, sway: 0, near: 1.12 };
    const picked = new Set();
    let hover = null, dragging = false, moved = 0, last = null, F = null, entered = false;

    function setCam() {
      const w = canvas.clientWidth, h = canvas.clientHeight, asp = w / h, fov = .46, wide = w > 860;
      const shift = wide ? clamp(.42 - (1.5 - asp) * .2, .3, .46) : 0, tan = Math.tan(fov / 2);
      const along = sstep(.72, .98, Math.abs(Math.sin(cam.yaw))), above = sstep(.3, .75, cam.pitch);      // step back when the car is side on
      const need = Math.max((wide ? 4.45 + along * .55 + above * .7 : 2.74 + along * .42 + above * .3) / (tan * asp), (wide ? 1.5 + above * .45 : 1.35) / tan) * cam.near, c = [0, wide ? .66 : .62, 0];
      const e = [need * Math.cos(cam.pitch) * Math.cos(cam.yaw), c[1] + need * Math.sin(cam.pitch), need * Math.cos(cam.pitch) * Math.sin(cam.yaw)], view = lookAt(e, c);
      F = { e, view, tan, asp, shift, vp: mul(perspective(fov, asp, 1, 40, -shift), view.m) };
    }
    function hitTest(ev) {
      if (!F) return null;
      const b = canvas.getBoundingClientRect(), k = car3.scale;
      const x = ((ev.clientX - b.left) / b.width * 2 - 1 - F.shift) * F.tan * F.asp, y = (1 - (ev.clientY - b.top) / b.height * 2) * F.tan;
      const { x: X, y: Y, z: Z } = F.view, d = V.norm([0, 1, 2].map(i => X[i] * x + Y[i] * y - Z[i]));
      let best = null;
      panes.forEach(g => {
        const P = g.p.P, I = g.p.I, at = i => [P[i * 6] * k, P[i * 6 + 1] * k, P[i * 6 + 2] * k];
        for (let i = 0; i < I.length; i += 3) {
          const a = at(I[i]), e1 = V.sub(at(I[i + 1]), a), e2 = V.sub(at(I[i + 2]), a), p = V.cross(d, e2), det = V.dot(e1, p);
          if (Math.abs(det) < 1e-9) continue;
          const s = V.sub(F.e, a), u = V.dot(s, p) / det; if (u < 0 || u > 1) continue;
          const q = V.cross(s, e1), v = V.dot(d, q) / det; if (v < 0 || u + v > 1) continue;
          const t = V.dot(e2, q) / det;
          if (t > 0 && (!best || t < best.t)) best = { t, g };
        }
      });
      if (best) { const w = V.sub(F.e.map((x0, i) => x0 + d[i] * best.t), best.g.c); best.at = [V.dot(w, best.g.U), V.dot(w, best.g.W)]; }
      return best;
    }
    const turnTo = (yaw, pitch) => {
      const two = Math.PI * 2;
      cam.ty = cam.by = cam.yaw + ((((yaw - cam.yaw) % two) + two * 1.5) % two - Math.PI);
      cam.tp = pitch; cam.vy = 0; cam.idle = -4; cam.sway = 0;
    };
    const u = car.u;
    const solid = flip => {
      gl.uniform1f(u.uFlip, flip); gl.uniform1i(u.uPane, 0);
      gl.uniform4f(u.uOff, 0, 0, 0, 1); body.draw();
      [[1.526, -1], [-1.434, -1], [1.526, 1], [-1.434, 1]].forEach(([x, s]) => { gl.uniform4f(u.uOff, x, .357, s * .813, -s); wheel.draw(); });
      gl.uniform4f(u.uOff, 0, 0, 0, 1);
    };
    const glazing = flip => {
      gl.uniform1f(u.uFlip, flip);
      gl.depthMask(false);
      if (flip > 0) clear.draw();
      gl.uniform1i(u.uPane, 1); gl.enable(gl.CULL_FACE); gl.cullFace(flip > 0 ? gl.BACK : gl.FRONT);
      const far = g => Math.hypot(...V.sub(g.c, F.e));
      [...panes].sort((a, b) => far(b) - far(a)).forEach(g => {
        gl.uniform3fv(u.uC, g.c); gl.uniform3fv(u.uU, g.U); gl.uniform3fv(u.uW, g.W); gl.uniform2fv(u.uHalf, g.half); gl.uniform2fv(u.uHit, g.hit);
        gl.uniform1f(u.uTint, g.tint); gl.uniform1f(u.uCrack, g.crack); gl.uniform1f(u.uSel, g.sel); gl.uniform1f(u.uHover, g.hov); gl.uniform1f(u.uShine, g.shine);
        g.m.draw();
      });
      gl.disable(gl.CULL_FACE); gl.depthMask(true); gl.uniform1i(u.uPane, 0);
    };
    const wake = loop(stage, dt => {
      if (dead) return false;
      const ease = k => 1 - Math.exp(-dt * k);
      if (entered) {
        if (!REDUCED) {
          cam.idle += dt;
          if (!dragging && Math.abs(cam.vy) > .0005) { cam.by += cam.vy * dt * 60; cam.vy *= Math.exp(-dt * 4); }
          if (!dragging && cam.idle > 1) cam.sway += dt;
          cam.ty = cam.by + Math.sin(cam.sway * .32) * .26;
        }
        const k = REDUCED ? 1 : ease(dragging ? 18 : 2.6);
        cam.yaw += (cam.ty - cam.yaw) * k; cam.pitch += (cam.tp - cam.pitch) * k; cam.near += (1 - cam.near) * k;
        cam.light = REDUCED ? 1 : Math.min(1, cam.light + dt * .62);
      }
      panes.forEach(g => {
        const on = picked.has(g.id), h = hover === g.id ? 1 : 0;
        if (REDUCED) { g.sel = +on; g.crack = +on; g.hov = h; g.shine = 0; return; }
        g.sel += (on - g.sel) * ease(9); g.hov += (h - g.hov) * ease(14);
        g.crack = on ? g.crack + (1 - g.crack) * ease(8) : Math.max(0, g.crack - dt * 1.7);
        g.shine = Math.max(0, g.shine - dt * .95);
      });
      fit(canvas, phone ? 2 : 1.75); setCam();
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(car.p);
      gl.uniformMatrix4fv(u.uVP, false, F.vp); gl.uniform3fv(u.uEye, F.e); gl.uniform1f(u.uScale, car3.scale); gl.uniform4fv(u['uMat[0]'], mats);
      const l = cam.light, flick = l < .25 ? .06 : l < .34 ? .9 : l < .42 ? .15 : mix(.15, 1, sstep(.42, .8, l));
      gl.uniform1f(u.uLight, flick);
      if (!phone) { solid(-1); gl.clear(gl.DEPTH_BUFFER_BIT); }
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(floor.p); gl.uniformMatrix4fv(floor.u.uVP, false, F.vp); gl.uniform1f(floor.u.uLight, flick); floorMesh.draw();
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(car.p); solid(1); glazing(1);
      section.classList.add('live');
      return !REDUCED || dragging;
    });
    window.addEventListener('resize', wake);
    opened.then(() => { entered = true; wake(); });

    /* ----- drag to turn, tap to break ----- */
    canvas.addEventListener('pointerdown', e => { if (e.button) return; dragging = true; moved = 0; last = [e.clientX, e.clientY]; cam.vy = 0; if (e.pointerType === 'mouse') canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (dragging && last) {
        const dx = e.clientX - last[0], dy = e.clientY - last[1];
        moved += Math.abs(dx) + Math.abs(dy); last = [e.clientX, e.clientY];
        if (moved > 6) {
          stage.classList.add('turned');
          const s = 4.6 / Math.max(420, canvas.clientWidth * .8);
          cam.by += dx * s; cam.vy = dx * s * .5; cam.idle = -2;
          if (e.pointerType === 'mouse') cam.tp = clamp(cam.tp + dy * .004, .04, .9);
          hover = null;
        }
      } else if (e.pointerType === 'mouse') { const h = hitTest(e); hover = h ? h.g.id : null; canvas.style.cursor = h ? 'pointer' : 'grab'; }
      wake();
    });
    const up = e => {
      if (dragging && e.type === 'pointerup' && moved <= 6) {
        const h = hitTest(e);
        if (h) { h.g.hit = h.at; window.GlassPick.toggle(h.g.id, 'car'); }
      }
      dragging = false; last = null; cam.idle = Math.min(cam.idle, 0); wake();
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { hover = null; wake(); });

    window.GlassPick.listen((set, changed, from) => {
      panes.forEach(g => { if (g.id === changed && !set.has(g.id)) g.shine = 1; });
      picked.clear(); set.forEach(s => picked.add(s));
      if (changed && set.has(changed) && VIEW[changed] && from !== 'car' && from !== 'form') turnTo(...VIEW[changed]);
      else if (changed) cam.idle = -3;
      wake();
    });
  }

  /* =========================================================
     3. RAIN ON THE WINDSHIELD
     ========================================================= */
  async function initRain(section) {
    const canvas = section.querySelector('canvas');
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      let pr;
      try {
        pr = await programSoon(gl, `layout(location=0) in vec2 aP; out vec2 uv; void main(){ uv = aP * .5 + .5; gl_Position = vec4(aP, 0., 1.); }`, `
          in vec2 uv; out vec4 o; uniform sampler2D uTex, uMask; uniform vec2 uRes, uImg; uniform float uTime, uWipe, uPx;
          vec3 h3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
          // small drops that sit still and dry off
          vec3 still(vec2 p, float cell, float t){
            vec2 id = floor(p / cell), f = (fract(p / cell) - .5) * cell; vec3 h = h3(id);
            float life = fract(t * .05 * (.5 + h.z) + h.x), r = cell * (.10 + .24 * h.y) * smoothstep(0., .08, life) * smoothstep(1., .45, life) * step(.45, h.z);
            vec2 d = f - (h.xy - .5) * cell * .5; float l = length(d);
            float m = smoothstep(r, r * .82, l); return vec3(d / max(r, .5) * m, m);
          }
          // heavier drops that run down and leave a clear trail
          vec4 run(vec2 p, float cell, float t){
            vec2 g = vec2(cell, cell * 5.); float col = floor(p.x / g.x), h0 = h3(vec2(col, 7.)).x;
            p.y += t * cell * (.25 + h0 * .45) + h0 * 900.;
            vec2 id = floor(p / g), f = fract(p / g); vec3 h = h3(id);
            if (h.z < .35) return vec4(0.);
            float tt = fract(t * (.10 + h.y * .1) + h.x), slide = smoothstep(0., .75, tt) - smoothstep(.75, 1., tt) * .98;
            float y = mix(.85, .15, slide), wig = sin(f.y * 14. + h.x * 30.) * .10;
            vec2 c = vec2((.5 + (h.x - .5) * .4 + wig) * g.x, y * g.y), d = f * g - c;
            float r = cell * (.12 + .10 * h.y), l = length(d * vec2(1., .8)), m = smoothstep(r, r * .85, l);
            float trail = smoothstep(r * .7, r * .3, abs(d.x)) * step(0., d.y) * smoothstep(g.y * .95, 0., f.y * g.y - c.y) * .9;
            return vec4(d / r * m, m, trail);
          }
          vec3 photo(vec2 u, float lod){
            float a = uRes.x / uRes.y, b = uImg.x / uImg.y; vec2 s = a > b ? vec2(1., b / a) : vec2(a / b, 1.);
            u = (u - .5) * s * .94 + .5; return textureLod(uTex, vec2(u.x, 1. - u.y), lod).rgb;
          }
          void main(){
            vec2 px = uv * uRes / uPx; float t = uTime;
            float clear = texture(uMask, vec2(uv.x, 1. - uv.y)).r;
            vec4 a = run(px, 58., t), b = run(px * 1.6 + 300., 62., t * 1.15);
            vec3 s = still(px, 30., t), s2 = still(px + 91., 17., t * 1.3);
            float wet = 1. - clear * .92;
            vec2 off = (a.xy + b.xy + s.xy * .8 + s2.xy * .7) * wet; float drop = clamp(a.z + b.z + s.z + s2.z, 0., 1.) * wet;
            float dry = clamp(max(clear, max(a.w, b.w) * .85), 0., 1.);
            float fog = (1. - dry) * (1. - drop);
            vec3 c = photo(uv - off * .11, mix(.6, 5.2, fog));
            c = mix(c, c * .72 + vec3(.13, .135, .15), fog * .62);
            c += drop * pow(max(dot(normalize(vec3(off, .55)), normalize(vec3(-.5, .7, .5))), 0.), 18.) * .55;
            c *= mix(.50, .66, clear);
            // the wiper blade
            vec2 piv = vec2(.5 * uRes.x, -.12 * uRes.y), d = uv * uRes - piv; float R = length(d), ang = atan(d.x, d.y);
            float reach = length(vec2(.5 * uRes.x, 1.05 * uRes.y));
            if (uWipe > -5.) { float e = abs(ang - uWipe) * R / uPx;
              c = mix(c, vec3(.012), smoothstep(5.5, 4., e) * step(R, reach)); c += vec3(.30, .28, .25) * smoothstep(1.2, .2, abs(e - 3.)) * step(R, reach) * step(uWipe, ang); }
            c = mix(vec3(.0392, .0392, .0431), c, smoothstep(0., .16, uv.y) * smoothstep(1., .84, uv.y));
            o = vec4(c, 1.);
          }`);
      } catch (e) { return console.warn('rain off', e); }
      const quad = mesh(gl, [-1, -1, 3, -1, -1, 3], [[0, 2]]);
      const tex = texture(gl, img, true);
      const mask = document.createElement('canvas'), M = mask.getContext('2d', { willReadFrequently: true });
      mask.width = 256; mask.height = 144; M.fillStyle = '#000'; M.fillRect(0, 0, 256, 144);
      const mtex = texture(gl, mask);
      let sweep = -1, prev = null, fade = 0, start = Math.random() * 40, dead = false, still = false;
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; section.classList.remove('wet'); });
      const LIM = 1.25;
      const wiper = s => {              // 0..1 out, 1..2 back
        const e = s < 1 ? sstep(0, 1, s) : 1 - sstep(1, 2, s);
        return mix(-LIM, LIM, e);
      };
      const wipeArc = (a0, a1) => {
        const w = canvas.clientWidth, h = canvas.clientHeight, sx = 256 / w, sy = 144 / h, px = .5 * w, py = 1.12 * h, R = Math.hypot(.5 * w, 1.05 * h);
        M.fillStyle = '#fff'; M.beginPath(); M.moveTo(px * sx, py * sy);
        const lo = Math.min(a0, a1) - .015, hi = Math.max(a0, a1) + .015;
        for (let i = 0; i <= 6; i++) { const a = mix(lo, hi, i / 6); M.lineTo((px + Math.sin(a) * R) * sx, (py - Math.cos(a) * R) * sy); }
        M.fill();
      };
      const wake = loop(canvas, (dt, now) => {
        if (dead || still) return false;
        const d = fit(canvas, 1.25);
        fade += dt;
        if (fade > .12) { M.fillStyle = `rgba(0,0,0,${REDUCED ? 0 : .012})`; M.fillRect(0, 0, 256, 144); fade = 0; }
        let ang = -10;
        if (sweep >= 0) {
          const a0 = wiper(sweep); sweep += dt / 1.05; ang = wiper(Math.min(2, sweep)); wipeArc(a0, ang);
          if (sweep >= 2) { sweep = -1; ang = -10; }
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(pr.p);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mtex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(pr.u.uTex, 0); gl.uniform1i(pr.u.uMask, 1);
        gl.uniform2f(pr.u.uRes, canvas.width, canvas.height); gl.uniform2f(pr.u.uImg, img.naturalWidth, img.naturalHeight);
        gl.uniform1f(pr.u.uTime, REDUCED ? 12 : (now + start) % 4000); gl.uniform1f(pr.u.uWipe, ang); gl.uniform1f(pr.u.uPx, d);
        quad.draw();
        section.classList.add('wet');
        if (REDUCED) return false;
      });
      window.addEventListener('resize', wake);
      if (!REDUCED) new IntersectionObserver(e => { if (e[0].isIntersecting && sweep < 0) { sweep = 0; wake(); } }, { threshold: .45 }).observe(section);
      section.addEventListener('pointermove', e => {
        const b = canvas.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 256, y = (e.clientY - b.top) / b.height * 144;
        if (prev) {
          M.strokeStyle = 'rgba(255,255,255,.75)'; M.lineCap = 'round'; M.lineWidth = Math.max(9, 34 / b.width * 256 * 1.6);
          M.beginPath(); M.moveTo(...prev); M.lineTo(x, y); M.stroke();
          if (REDUCED) wake();
        }
        prev = [x, y];
      }, { passive: true });
      ['pointerleave', 'pointerup', 'pointercancel'].forEach(n => section.addEventListener(n, () => { prev = null; }));
    };
    img.src = canvas.dataset.src;
  }

  // build the scenes quietly once the page has loaded and the visitor is idle
  window.startGlass = () => {
    const idle = () => new Promise(r => window.requestIdleCallback ? requestIdleCallback(r, { timeout: 2500 }) : setTimeout(r, 300));
    const go = async () => {
      const rain = document.querySelector('#areas');
      await opened; await rest(1800); await idle();
      if (rain && rain.querySelector('canvas')) initRain(rain);
    };
    keepLocked();
    initGate();
    const home = document.querySelector('#home');
    if (home && home.querySelector('canvas')) initCar(home);
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
  };
})();
