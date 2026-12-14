/* =========================================================
   Speed Mobile Auto Glass — site script
   ========================================================= */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- Navbar background on scroll ---------- */
const navbar = document.getElementById('navbar');
const onNavScroll = () => navbar.classList.toggle('scrolled', window.scrollY > 40);
window.addEventListener('scroll', onNavScroll, { passive: true });
onNavScroll();

/* ---------- Mobile menu ---------- */
const hamburger = document.querySelector('.hamburger');
const navLinks = document.querySelector('.nav-links');
hamburger.addEventListener('click', () => {
  const open = navLinks.classList.toggle('open');
  hamburger.classList.toggle('open', open);
  hamburger.setAttribute('aria-expanded', String(open));
});
navLinks.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => {
    navLinks.classList.remove('open');
    hamburger.classList.remove('open');
    hamburger.setAttribute('aria-expanded', 'false');
  });
});

/* ---------- Reveal on scroll ---------- */
const revealIO = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (e.isIntersecting) {
      e.target.classList.add('in');
      revealIO.unobserve(e.target);
    }
  });
}, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
document.querySelectorAll('.reveal').forEach(el => revealIO.observe(el));

/* =========================================================
   Cinematic scroll film
   1) The intro windshield cracks from an impact, then shatters
      into 3D glass shards that fly past the camera.
   2) Each later scene rushes toward the camera with a light sweep
      and dissolves into the next one.
   ========================================================= */

// split a heading into words that can rise into view one by one
function splitWords(el) {
  if (!el || el.dataset.split) return [];
  el.dataset.split = '1';
  const words = el.textContent.trim().split(/\s+/);
  el.innerHTML = words.map((w, i) =>
    `<span class="w"><span style="--i:${i}">${w}</span></span>`).join(' ');
  return [...el.querySelectorAll('.w > span')];
}

(function film() {
  const film = document.querySelector('.film');
  if (!film) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; // stacked, static scenes

  const stage = film.querySelector('.stage');
  const scenes = [...film.querySelectorAll('.scene')];
  const N = scenes.length;
  const parts = scenes.map(s => ({
    el: s,
    media: s.querySelector('.scene-media'),
    caption: s.querySelector('.caption'),
    cloud: s.querySelector('.cloud-rush'),
    mega: s.querySelector('.mega'),
    cue: s.querySelector('.scroll-cue'),
    words: splitWords(s.querySelector('.chapter-title')),
    rest: s.querySelectorAll('.chapter-no, .chapter-text, .stats-row, .intro-actions'),
  }));
  const intro = parts[0];
  const introRest = intro.caption.querySelectorAll('.kicker, .intro-sub, .intro-actions');
  const bar = film.querySelector('.film-progress span');
  const dots = [...film.querySelectorAll('.chapters button')];
  const chapters = film.querySelector('.chapters');

  // light sweep + film grain layers
  const sweep = document.createElement('div');
  sweep.className = 'light-sweep';
  stage.appendChild(sweep);
  const grain = document.createElement('div');
  grain.className = 'grain';
  stage.appendChild(grain);

  const SEG_VH = 1.35;        // scroll length of each scene, in screen heights
  film.classList.add('is-live');
  const setHeight = () => { film.style.height = ((N - 1) * SEG_VH + 1) * window.innerHeight + 'px'; };
  setHeight();

  const fine = window.matchMedia('(pointer: fine)').matches;
  const small = window.innerWidth < 700;
  let running = false;

  /* ---------- windshield shatter (intro) ---------- */
  const shatter = document.createElement('div');
  shatter.className = 'shatter';
  shatter.setAttribute('aria-hidden', 'true');
  const cracks = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  cracks.setAttribute('class', 'cracks');
  const impact = document.createElement('div');
  impact.className = 'impact';
  intro.el.insertBefore(shatter, intro.media.nextSibling);
  intro.el.insertBefore(cracks, shatter.nextSibling);
  intro.el.insertBefore(impact, cracks.nextSibling);

  let shards = [], rayPaths = [], ringPaths = [];
  const IMPACT = { x: 0.56, y: 0.42 };      // where the "rock" hits, as a share of width/height

  // stable pseudo-random numbers so the crack pattern is the same every time
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  function buildShatter() {
    const img = intro.media.querySelector('img');
    if (!img.naturalWidth) return;
    seed = 7;
    shatter.innerHTML = '';
    cracks.innerHTML = '';
    shards = []; rayPaths = []; ringPaths = [];

    const W = shatter.offsetWidth, H = shatter.offsetHeight;
    const cx = W * IMPACT.x, cy = H * IMPACT.y;
    const diag = Math.hypot(W, H);
    const RAYS = small ? 9 : 13;
    const RINGS = [0, 0.05, 0.14, 0.3, 0.75];   // share of the diagonal

    // how the photo is "cover"-fitted, so shards line up exactly with it
    const ir = img.naturalWidth / img.naturalHeight;
    let bw, bh;
    if (W / H > ir) { bw = W; bh = W / ir; } else { bh = H; bw = H * ir; }
    const ox = (W - bw) / 2, oy = (H - bh) / 2;
    const src = img.currentSrc || img.src;

    // web of points: rays out from the impact, crossed by rings
    const ang = [];
    for (let i = 0; i < RAYS; i++) ang.push((i + (rnd() - 0.5) * 0.7) / RAYS * Math.PI * 2);
    const P = ang.map(a => RINGS.map((r, j) => {
      if (j === 0) return [cx, cy];
      const rr = r * diag * (0.8 + rnd() * 0.4);
      const aa = a + (rnd() - 0.5) * 0.12;
      return [
        clamp(cx + Math.cos(aa) * rr, -2, W + 2),
        clamp(cy + Math.sin(aa) * rr, -2, H + 2),
      ];
    }));

    for (let i = 0; i < RAYS; i++) {
      const i2 = (i + 1) % RAYS;
      for (let j = 0; j < RINGS.length - 1; j++) {
        const poly = j === 0
          ? [P[i][0], P[i][1], P[i2][1]]
          : [P[i][j], P[i2][j], P[i2][j + 1], P[i][j + 1]];
        const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
        const minX = Math.min(...xs), minY = Math.min(...ys);
        const w = Math.max(...xs) - minX, h = Math.max(...ys) - minY;
        if (w < 2 || h < 2) continue;
        const el = document.createElement('div');
        el.className = 'shard';
        el.style.cssText =
          `left:${minX}px;top:${minY}px;width:${w}px;height:${h}px;` +
          `background-image:url("${src}");background-size:${bw}px ${bh}px;` +
          `background-position:${ox - minX}px ${oy - minY}px;` +
          `clip-path:polygon(${poly.map(p => `${(p[0] - minX).toFixed(1)}px ${(p[1] - minY).toFixed(1)}px`).join(',')});`;
        shatter.appendChild(el);
        const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
        const dx = mx - cx, dy = my - cy, d = Math.hypot(dx, dy) || 1;
        const ring = j / (RINGS.length - 1);
        shards.push({
          el,
          ox: (mx - minX), oy: (my - minY),
          dx: dx / d, dy: dy / d,
          push: (0.35 + ring * 0.9) * diag * (0.7 + rnd() * 0.6),
          z: (1 - ring) * 900 + 250 + rnd() * 400,
          rx: (rnd() - 0.5) * 260, ry: (rnd() - 0.5) * 260, rz: (rnd() - 0.5) * 180,
          delay: ring * 0.18 + rnd() * 0.08,
        });
      }
    }

    // crack lines
    cracks.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const NS = 'http://www.w3.org/2000/svg';
    for (let i = 0; i < RAYS; i++) {
      const path = document.createElementNS(NS, 'path');
      let d = `M${cx},${cy}`;
      for (let j = 1; j < RINGS.length; j++) d += ` L${P[i][j][0].toFixed(1)},${P[i][j][1].toFixed(1)}`;
      path.setAttribute('d', d);
      path.setAttribute('pathLength', '1');
      cracks.appendChild(path);
      rayPaths.push(path);
    }
    for (let j = 1; j < RINGS.length - 1; j++) {
      for (let i = 0; i < RAYS; i++) {
        if (rnd() < 0.18) continue;          // leave a few gaps so it looks natural
        const a = P[i][j], b = P[(i + 1) % RAYS][j];
        const path = document.createElementNS(NS, 'path');
        // slight bend in the middle of each ring crack
        const mx = (a[0] + b[0]) / 2 + (rnd() - 0.5) * 10, my = (a[1] + b[1]) / 2 + (rnd() - 0.5) * 10;
        path.setAttribute('d', `M${a[0].toFixed(1)},${a[1].toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}`);
        path.setAttribute('pathLength', '1');
        path.dataset.ring = j;
        cracks.appendChild(path);
        ringPaths.push(path);
      }
    }
    impact.style.left = (IMPACT.x * 100) + '%';
    impact.style.top = (IMPACT.y * 100) + '%';
    shatter.style.perspectiveOrigin = `${cx}px ${cy}px`;
    kick();
  }
  const introImg = intro.media.querySelector('img');
  if (introImg.complete && introImg.naturalWidth) buildShatter();
  else introImg.addEventListener('load', buildShatter, { once: true });

  /* ---------- pointer parallax (desktop) ---------- */
  let px = 0, py = 0, tx = 0, ty = 0;
  if (fine) {
    window.addEventListener('pointermove', e => {
      tx = (e.clientX / window.innerWidth) * 2 - 1;
      ty = (e.clientY / window.innerHeight) * 2 - 1;
      kick();
    }, { passive: true });
  }

  /* ---------- count-up numbers on the last scene ---------- */
  let counted = false;
  function countUp() {
    counted = true;
    film.querySelectorAll('.stat strong').forEach(el => {
      const m = el.textContent.match(/^([\d,.]+)(.*)$/);
      if (!m) return;
      const target = parseFloat(m[1].replace(/,/g, ''));
      const dec = (m[1].split('.')[1] || '').length;
      const suffix = m[2];
      const t0 = performance.now();
      const step = now => {
        const k = clamp((now - t0) / 1400, 0, 1);
        const e = 1 - Math.pow(1 - k, 3);
        el.textContent = (target * e).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suffix;
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  function kick() { if (!running) { running = true; requestAnimationFrame(render); } }

  const setWords = (words, prog) => {
    words.forEach((w, i) => {
      const n = words.length;
      const a = (i / Math.max(n, 1)) * 0.45;
      const wp = smooth(a, a + 0.55, prog);
      w.style.transform = `translate3d(0, ${((1 - wp) * 110).toFixed(1)}%, 0) rotate(${((1 - wp) * 7).toFixed(2)}deg)`;
      w.style.opacity = wp.toFixed(3);
    });
  };

  function render() {
    const vh = window.innerHeight;
    const total = film.offsetHeight - vh;
    const y = clamp(-film.getBoundingClientRect().top, 0, total);
    const prog = total > 0 ? (y / total) * (N - 1) : 0;
    const seg = Math.min(Math.floor(prog), N - 2);
    const f = prog - seg;              // 0..1 within the current segment
    const t = smooth(0.35, 1, f);      // transition part of the segment

    px = lerp(px, tx, 0.08);
    py = lerp(py, ty, 0.08);
    const mx = fine ? -px * 16 : 0, my = fine ? -py * 12 : 0;
    const cxp = fine ? px * 12 : 0, cyp = fine ? py * 8 : 0;

    /* ----- intro: crack + shatter ----- */
    const f0 = seg === 0 ? f : 1;
    const crack = smooth(0.06, 0.4, f0);
    const burst = smooth(0.4, 1, f0);
    const flash = smooth(0.05, 0.085, f0) * (1 - smooth(0.085, 0.3, f0));
    const shakeAmp = 14 * smooth(0.05, 0.07, f0) * (1 - smooth(0.07, 0.3, f0));
    const shattering = f0 > 0.045 && f0 < 1;

    /* ----- every scene ----- */
    for (let k = 0; k < N; k++) {
      const p = parts[k];
      let opacity = 0, scale = 1, rot = 0, capOut = 1, capIn = 1;

      if (k === 0) {
        opacity = seg === 0 ? 1 - smooth(0.9, 1, burst) : 0;
        scale = 1 + 0.06 * smooth(0, 0.4, f0) + 0.25 * burst;
      } else if (k === seg && seg > 0) {
        const drift = 1 + 0.08 * smooth(0, 0.35, f);
        scale = drift * (1 + 2.6 * t * t);
        rot = (k % 2 ? 1 : -1) * 5 * t * t;
        opacity = 1 - smooth(0.4, 0.95, t);
        capOut = 1 - smooth(0.02, 0.25, t);
      } else if (k === seg + 1) {
        if (seg === 0) {
          opacity = smooth(0.38, 0.55, f);
          scale = 1.45 - 0.45 * (1 - Math.pow(1 - burst, 3));
          capIn = smooth(0.82, 1, f);
        } else {
          opacity = smooth(0.1, 0.55, t);
          scale = 1.35 - 0.35 * (1 - Math.pow(1 - t, 3));
          capIn = smooth(0.78, 1, t);
        }
        capOut = 1;
      }
      if (k === N - 1 && prog >= N - 1) { opacity = 1; scale = 1; capIn = 1; capOut = 1; }

      p.el.style.opacity = opacity.toFixed(3);
      p.el.style.zIndex = N - k;
      p.el.style.visibility = opacity < 0.002 ? 'hidden' : 'visible';
      if (opacity < 0.002) continue;

      const mediaTf = `translate3d(${mx}px, ${my}px, 0) scale(${scale.toFixed(4)}) rotate(${rot.toFixed(2)}deg)`;
      p.media.style.transform = mediaTf;

      if (k === 0) {
        // shake on impact
        const sx = Math.sin(f0 * 900) * shakeAmp, sy = Math.cos(f0 * 1100) * shakeAmp * 0.7;
        p.el.style.transform = shakeAmp > 0.05 ? `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)` : '';

        // swap the photo for its shards while it breaks
        const useShards = shattering && burst > 0.002 && shards.length; // seamless photo until the glass breaks
        p.media.style.visibility = useShards ? 'hidden' : 'visible';
        shatter.style.visibility = useShards ? 'visible' : 'hidden';
        shatter.style.transform = mediaTf;
        shatter.style.setProperty('--glint', smooth(0, 0.15, burst).toFixed(3));
        if (useShards) {
          shards.forEach(s => {
            const b = smooth(s.delay, 1, burst);
            const m = Math.pow(b, 1.5);
            s.el.style.transform =
              `translate3d(${(s.dx * s.push * m).toFixed(1)}px, ${(s.dy * s.push * m + 160 * m * m).toFixed(1)}px, ${(s.z * m).toFixed(1)}px) ` +
              `rotateX(${(s.rx * m).toFixed(1)}deg) rotateY(${(s.ry * m).toFixed(1)}deg) rotateZ(${(s.rz * m).toFixed(1)}deg)`;
            s.el.style.opacity = (1 - smooth(0.6, 1, b)).toFixed(3);
          });
        }

        // crack lines grow from the impact
        cracks.style.transform = mediaTf;
        cracks.style.opacity = (crack > 0 ? 1 - smooth(0, 0.25, burst) : 0).toFixed(3);
        const rays = smooth(0, 0.55, crack);
        rayPaths.forEach((pth, i) => pth.style.strokeDashoffset = (1 - smooth(i * 0.015, 0.8 + i * 0.015, rays)).toFixed(3));
        ringPaths.forEach(pth => {
          const r = Number(pth.dataset.ring);
          pth.style.strokeDashoffset = (1 - smooth(0.25 + r * 0.18, 0.55 + r * 0.18, crack)).toFixed(3);
        });
        impact.style.opacity = flash.toFixed(3);
        impact.style.transform = `translate(-50%, -50%) scale(${(0.4 + flash * 1.4).toFixed(3)})`;

        // title: holds through the crack, then is blown toward the camera
        p.mega.style.transform = `scale(${(1 + 3.2 * burst * burst).toFixed(4)}) translate3d(0, ${(burst * -6).toFixed(2)}%, 0)`;
        p.mega.style.opacity = (1 - smooth(0.05, 0.45, burst)).toFixed(3);
        p.mega.style.filter = `drop-shadow(0 10px 40px rgba(0,0,0,.35)) blur(${(burst * 10).toFixed(1)}px)`;
        const rest = 1 - smooth(0.02, 0.1, f0);
        introRest.forEach(el => {
          el.style.opacity = rest.toFixed(3);
          el.style.visibility = rest < 0.01 ? 'hidden' : 'visible';
        });
        p.caption.style.transform = `translate3d(${cxp}px, ${cyp}px, 0)`;
        if (p.cloud) p.cloud.style.opacity = 0;
        if (p.cue) p.cue.style.opacity = (1 - smooth(0, 0.04, prog)).toFixed(3);
      } else if (p.caption) {
        const show = Math.min(capOut, capIn > 0 ? 1 : 0);
        p.caption.style.opacity = (capIn > 0 ? capOut * smooth(0, 0.15, capIn) : 0).toFixed(3);
        p.caption.style.visibility = show < 0.01 ? 'hidden' : 'visible';
        p.caption.style.transform = `translate3d(${cxp}px, ${(cyp - 70 * (1 - capOut)).toFixed(1)}px, 0)`;
        setWords(p.words, capIn);
        p.rest.forEach(el => {
          const r = smooth(0.35, 1, capIn);
          el.style.opacity = r.toFixed(3);
          el.style.transform = `translate3d(0, ${((1 - r) * 24).toFixed(1)}px, 0)`;
        });
        if (k === N - 1 && capIn > 0.6 && !counted) countUp();
      }
    }

    // golden light sweep across each transition (not the shatter)
    const sw = seg > 0 ? t : 0;
    sweep.style.opacity = (Math.sin(Math.PI * sw) * 0.75).toFixed(3);
    sweep.style.transform = `translate3d(${(-70 + 140 * sw).toFixed(1)}%, 0, 0) skewX(-18deg)`;

    if (bar) bar.style.transform = `scaleX(${(prog / (N - 1)).toFixed(4)})`;
    const active = Math.round(prog);
    dots.forEach((d, i) => d.classList.toggle('active', i === active));
    if (chapters) {
      const r = film.getBoundingClientRect();
      chapters.classList.toggle('hidden', r.bottom < vh * 0.6 || r.top > 0);
    }

    if (Math.abs(px - tx) > 0.001 || Math.abs(py - ty) > 0.001) {
      requestAnimationFrame(render);
    } else {
      running = false;
    }
  }

  dots.forEach(d => d.addEventListener('click', () => {
    const k = Number(d.dataset.go);
    const total = film.offsetHeight - window.innerHeight;
    window.scrollTo({ top: film.offsetTop + total * (k / (N - 1)), behavior: 'smooth' });
  }));

  let rt;
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', () => {
    setHeight();
    clearTimeout(rt);
    rt = setTimeout(buildShatter, 200);
    kick();
  });
  kick();
})();

/* ---------- Headline word reveal for sections ---------- */
document.querySelectorAll('.section-title').forEach(el => splitWords(el));

/* ---------- 3D tilt on cards (desktop) ---------- */
if (window.matchMedia('(pointer: fine)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.querySelectorAll('.service-card, .why-card, .testimonial-card').forEach(card => {
    card.classList.add('tilt');
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = `perspective(900px) rotateX(${(-y * 8).toFixed(2)}deg) rotateY(${(x * 10).toFixed(2)}deg) translateY(-6px)`;
      card.style.setProperty('--gx', ((x + 0.5) * 100).toFixed(1) + '%');
      card.style.setProperty('--gy', ((y + 0.5) * 100).toFixed(1) + '%');
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  });
}

/* ---------- Before & after sliders ---------- */
document.querySelectorAll('.compare').forEach(box => {
  let pos = 0, dragging = false, startX = 0, startY = 0, decided = false;
  const tagB = box.querySelector('.tag-before'), tagA = box.querySelector('.tag-after');

  const set = (p, fromUser) => {
    pos = clamp(p, 0, 100);
    box.style.setProperty('--pos', pos + '%');
    box.style.setProperty('--p', pos);
    box.setAttribute('aria-valuenow', Math.round(pos));
    box.setAttribute('aria-valuetext',
      pos < 5 ? 'Showing before' : pos > 95 ? 'Showing after' : pos > 66 ? 'Showing mostly after' : pos < 34 ? 'Showing mostly before' : 'Showing half before, half after');
    // fade each label as its side gets covered
    tagA.style.opacity = clamp((pos - 12) / 15, 0, 1);
    tagB.style.opacity = clamp((88 - pos) / 15, 0, 1);
    if (fromUser) box.classList.add('used');
  };
  const fromEvent = e => {
    const r = box.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * 100;
  };

  box.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    box.classList.remove('nudge');
    startX = e.clientX; startY = e.clientY;
    if (e.pointerType === 'mouse') {
      // mouse: grab straight away
      dragging = true; decided = true;
      box.classList.add('dragging');
      try { box.setPointerCapture(e.pointerId); } catch (_) {}
      set(fromEvent(e), true);
      e.preventDefault();
    } else {
      // touch: wait to see if the finger moves sideways (drag) or up/down (scroll the page)
      dragging = false; decided = false;
    }
  });
  box.addEventListener('pointermove', e => {
    if (!decided) {
      if (e.buttons === 0 && e.pointerType === 'mouse') return;
      const dx = Math.abs(e.clientX - startX), dy = Math.abs(e.clientY - startY);
      if (dx < 6 && dy < 6) return;
      decided = true;
      if (dx > dy) {
        dragging = true;
        box.classList.add('dragging');
        try { box.setPointerCapture(e.pointerId); } catch (_) {}
      }
    }
    if (dragging) set(fromEvent(e), true);
  });
  const end = e => {
    // a quick tap (no drag) jumps the divider to that spot
    if (!decided && e.type === 'pointerup') set(fromEvent(e), true);
    dragging = false; decided = true;
    box.classList.remove('dragging');
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);

  box.addEventListener('keydown', e => {
    const step = e.shiftKey ? 25 : 5;
    const map = { ArrowLeft: pos - step, ArrowDown: pos - step, ArrowRight: pos + step, ArrowUp: pos + step, Home: 0, End: 100 };
    if (e.key in map) { e.preventDefault(); box.classList.remove('nudge'); set(map[e.key], true); }
  });

  set(0);

  // when the card first appears, the handle peeks right to tease the "after"
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      setTimeout(() => {
        if (box.classList.contains('used')) return;
        box.classList.add('nudge');
        set(26);
        setTimeout(() => { if (!box.classList.contains('used')) set(0); }, 950);
        setTimeout(() => box.classList.remove('nudge'), 1900);
      }, 700);
    }, { threshold: 0.6 });
    io.observe(box);
  }
});

/* =========================================================
   Quote form (EmailJS)
   ========================================================= */
(function () {
  if (window.emailjs) emailjs.init("pElaEW3hgu0TizosF"); // from EmailJS dashboard
})();

document.getElementById("contactForm").addEventListener("submit", function (e) {
  e.preventDefault();

  const form = this;
  const button = form.querySelector('button[type="submit"]');
  const msg = document.getElementById("formMessage");
  msg.textContent = "";

  // Collect checked glass options
  const glassChecked = [...form.querySelectorAll('input[name="glass"]:checked')].map(cb => cb.value);

  const templateParams = {
    name: form.name.value,
    email: form.email.value,
    phone: form.phone.value,
    city: form.city.value,
    year: form.year.value,
    make: form.make.value,
    model: form.model.value,
    vin: form.vin.value,
    glass: glassChecked.length ? glassChecked.join(", ") : "Not specified",
    message: form.message.value,
  };

  button.disabled = true;
  const label = button.textContent;
  button.textContent = "Sending…";

  emailjs.send("service_gxtba305", "template_2gr3i5u", templateParams)
    .then(() => {
      window.location.href = "submitted.html";
    })
    .catch(() => {
      button.disabled = false;
      button.textContent = label;
      msg.textContent = "Sorry, your request didn’t go through. Please call or text us at (469) 920-1197 or (214) 869-5877.";
    });
});
