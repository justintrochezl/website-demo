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
const setMenu = open => {
  navLinks.classList.toggle('open', open);
  hamburger.classList.toggle('open', open);
  hamburger.setAttribute('aria-expanded', String(open));
  hamburger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
};
hamburger.addEventListener('click', () => setMenu(!navLinks.classList.contains('open')));
navLinks.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && navLinks.classList.contains('open')) { setMenu(false); hamburger.focus(); }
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

// split a heading into words that can rise into view one by one
function splitWords(el) {
  if (!el || el.dataset.split) return [];
  el.dataset.split = '1';
  const words = el.textContent.trim().split(/\s+/);
  el.innerHTML = words.map((w, i) =>
    `<span class="w"><span style="--i:${i}">${w}</span></span>`).join(' ');
  return [...el.querySelectorAll('.w > span')];
}

/* ---------- Headline word reveal for sections ---------- */
document.querySelectorAll('.section-title').forEach(el => splitWords(el));

/* ---------- 3D tilt on cards (desktop) ---------- */
if (window.matchMedia('(pointer: fine)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.querySelectorAll('.testimonial-card').forEach(card => {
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
    box.classList.toggle('done', pos > 96);   // light runs across the new glass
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
   Which glass is broken: the 3D car, the buttons and the form share one list
   ========================================================= */
window.GlassPick = (() => {
  const set = new Set(), subs = [];
  const tell = (id, from) => subs.forEach(f => f(set, id, from));
  return {
    listen(f) { subs.push(f); f(set, null, 'start'); },
    toggle(id, from) { if (set.has(id)) set.delete(id); else set.add(id); tell(id, from); },
    put(id, on, from) { if (set.has(id) !== on) this.toggle(id, from); },
  };
})();
(function picker() {
  const section = document.getElementById('pick');
  if (!section) return;
  const buttons = [...section.querySelectorAll('[data-glass]')], text = document.getElementById('pickText'), sms = document.getElementById('pickSms');
  const boxes = [...document.querySelectorAll('input[name="glass"]')];
  const NAME = { 'Rear Window': 'Back glass', 'Driver Side Window': 'Driver side window', 'Passenger Side Window': 'Passenger side window', 'Quarter Glass': 'Quarter glass', 'Sunroof / Moonroof': 'Sunroof' };
  const start = text.textContent;
  buttons.forEach(b => b.addEventListener('click', () => GlassPick.toggle(b.dataset.glass, 'button')));
  boxes.forEach(c => c.addEventListener('change', () => { if (NAME[c.value] || c.value === 'Windshield') GlassPick.put(c.value, c.checked, 'form'); }));
  GlassPick.listen((set, changed, from) => {
    buttons.forEach(b => b.setAttribute('aria-pressed', String(set.has(b.dataset.glass))));
    if (from !== 'form' && changed) boxes.forEach(c => { if (c.value === changed) { c.checked = set.has(changed); c.dispatchEvent(new Event('change', { bubbles: true })); } });
    const names = [...set].map(n => NAME[n] || n);
    const list = names.map((n, i) => i ? n.toLowerCase() : n).join(', ').replace(/, ([^,]*)$/, ' and $1');
    text.textContent = !names.length ? start : set.has('Windshield') && names.length === 1 ? 'Windshield. Prices start at $120.' : list + '. Added to your quote request.';
    sms.href = 'sms:+14699201197?body=' + encodeURIComponent(`Hi, here is a photo of my glass${names.length ? ' (' + list.toLowerCase() + ')' : ''}. Year, make and model: `);
  });
})();

/* ---------- Big promises light up as they cross the screen ---------- */
(function promises() {
  const words = [...document.querySelectorAll('.promise-word')];
  if (!words.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let queued = false;
  const paint = () => {
    queued = false;
    const vh = window.innerHeight;
    words.forEach(w => { const r = w.getBoundingClientRect(); w.style.setProperty('--lit', (100 - 100 * smooth(0.92, 0.5, (r.top + r.height / 2) / vh)).toFixed(1) + '%'); });
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask);
  paint();
})();

/* ---------- Menu shows which section you are in ---------- */
(function whereAmI() {
  const links = new Map([...document.querySelectorAll('.nav-links a')].map(a => [a.getAttribute('href').slice(1), a]));
  const io = new IntersectionObserver(es => es.forEach(e => {
    const a = links.get(e.target.id);
    if (e.isIntersecting) { links.forEach(l => l.removeAttribute('aria-current')); if (a) a.setAttribute('aria-current', 'true'); }
  }), { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('main > section[id]').forEach(s => io.observe(s));
})();

/* =========================================================
   Quote form (EmailJS), English and Spanish
   ========================================================= */
(function quoteForm() {
  const LIVE = !/^(localhost|127\.0\.0\.1|)$/.test(location.hostname);   // previews on this computer never send
  if (LIVE && window.emailjs) emailjs.init("pElaEW3hgu0TizosF"); // from EmailJS dashboard

  const form = document.getElementById('contactForm');
  const section = document.getElementById('get-in-touch');
  const langBtn = document.getElementById('formLang');
  const more = document.getElementById('moreDetails');
  const button = form.querySelector('button[type="submit"]');
  const msg = document.getElementById('formMessage');

  const TEXT = {
    en: {
      name: 'Enter your name.',
      phone: 'Enter a phone number with area code so we can send your price.',
      year: 'Enter the 4-digit year, like 2019.',
      make: 'Enter the make, like Toyota.',
      model: 'Enter the model, like Camry.',
      city: 'Tap or type the city or area where the car is.',
      glass: 'Pick the glass you need, or “Not sure”.',
      email: 'Check the email address, or leave it blank.',
      vin: 'A VIN has 17 letters and numbers, never I, O or Q. Check it, or leave it blank.',
      vinNeeded: 'Enter the 17-character VIN. We need it for 2020 and newer cars.',
      vinCheck: 'Check the VIN. It has 17 letters and numbers, never I, O or Q.',
      sending: 'Sending…',
      failed: 'Sorry, your request didn’t go through. Your answers are still here. Try again, or call or text (469) 920-1197.',
    },
    es: {
      name: 'Escriba su nombre.',
      phone: 'Escriba su teléfono con código de área para mandarle el precio.',
      year: 'Escriba el año con 4 números, como 2019.',
      make: 'Escriba la marca, como Toyota.',
      model: 'Escriba el modelo, como Camry.',
      city: 'Toque o escriba la ciudad o el área donde está el carro.',
      glass: 'Escoja el vidrio que necesita, o “No estoy seguro”.',
      email: 'Revise el correo, o déjelo en blanco.',
      vin: 'El VIN tiene 17 letras y números, nunca I, O ni Q. Revíselo, o déjelo en blanco.',
      vinNeeded: 'Escriba el VIN de 17 letras y números. Lo necesitamos para carros 2020 y más nuevos.',
      vinCheck: 'Revise el VIN. Tiene 17 letras y números, nunca I, O ni Q.',
      sending: 'Enviando…',
      failed: 'Lo sentimos, no se pudo enviar. Sus respuestas siguen aquí. Intente otra vez, o llame o mande texto al (469) 920-1197.',
    },
  };
  let lang = 'en';

  /* ----- language ----- */
  const translatable = [...section.querySelectorAll('[data-es]')];
  translatable.forEach(el => { el.dataset.en = el.textContent; });
  function setLang(next) {
    lang = next;
    section.lang = next;
    translatable.forEach(el => { el.textContent = el.dataset[next]; });
    langBtn.textContent = next === 'es' ? 'View in English' : 'Ver en español';
    langBtn.lang = next === 'es' ? 'en' : 'es';
    // refresh any error already on screen
    form.querySelectorAll('.field-error').forEach(e => { if (e.textContent) e.textContent = errorFor(e.id.slice(4)); });
    msg.textContent = '';
  }
  langBtn.addEventListener('click', () => setLang(lang === 'en' ? 'es' : 'en'));
  document.querySelectorAll('[data-form-lang]').forEach(a => a.addEventListener('click', () => setLang(a.dataset.formLang)));

  /* ----- checks ----- */
  const el = n => form.elements[n];
  const filled = n => el(n).value.trim() !== '';
  const glass = () => [...form.querySelectorAll('input[name="glass"]:checked')].map(c => c.value);
  const digits = () => el('phone').value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  const needsVin = () => /^20[2-9]\d$/.test(el('year').value.trim());   // 2020 and newer
  const errorFor = n => TEXT[lang][n === 'vin' && needsVin() ? (filled('vin') ? 'vinCheck' : 'vinNeeded') : n];
  const OK = {
    name: () => filled('name'),
    phone: () => digits().length === 10,
    year: () => /^(19|20)\d\d$/.test(el('year').value.trim()),
    make: () => filled('make'),
    model: () => filled('model'),
    vin: () => (needsVin() || filled('vin')) ? /^[A-HJ-NPR-Z0-9]{17}$/.test(el('vin').value) : true,
    city: () => filled('city'),
    glass: () => glass().length > 0,
    email: () => !filled('email') || el('email').validity.valid,
  };
  function check(n) {
    const good = OK[n]();
    document.getElementById('err-' + n).textContent = good ? '' : errorFor(n);
    if (n !== 'glass') {
      el(n).setAttribute('aria-invalid', String(!good));
      if (good) el(n).removeAttribute('aria-describedby'); else el(n).setAttribute('aria-describedby', 'err-' + n);
    }
    return good;
  }
  const showing = n => document.getElementById('err-' + n).textContent !== '';
  Object.keys(OK).filter(n => n !== 'glass').forEach(n => {
    el(n).addEventListener('blur', () => { if (filled(n)) check(n); });
    el(n).addEventListener('input', () => { if (showing(n)) check(n); });
  });
  form.querySelectorAll('input[name="glass"]').forEach(c => c.addEventListener('change', () => { if (showing('glass')) check('glass'); }));

  /* 2020 and newer: the VIN box moves out of the optional part and has to be filled in */
  const vinField = el('vin').closest('.field'), vinHome = vinField.nextElementSibling, vinBox = document.getElementById('vinNeeded'), moreLabel = document.getElementById('moreLabel');
  const LABEL = { en: ['Add email, VIN or notes (optional)', 'Add email or notes (optional)'], es: ['Agregar correo, VIN o notas (opcional)', 'Agregar correo o notas (opcional)'] };
  function placeVin() {
    const need = needsVin();
    if (need === !vinBox.hidden) return;
    vinBox.hidden = !need;
    if (need) vinBox.prepend(vinField); else vinHome.before(vinField);
    el('vin').required = need;
    document.getElementById('err-vin').textContent = '';
    ['aria-invalid', 'aria-describedby'].forEach(a => el('vin').removeAttribute(a));
    if (need) el('vin').setAttribute('aria-describedby', 'vin-help');
    else if (filled('vin')) more.open = true;
    ['en', 'es'].forEach(l => { moreLabel.dataset[l] = LABEL[l][+need]; });
    moreLabel.textContent = moreLabel.dataset[lang];
  }
  el('year').addEventListener('input', placeVin);
  addEventListener('pageshow', placeVin);

  /* where the car is: a tap fills the box, typing lights up the matching button */
  const areas = [...form.querySelectorAll('[data-area]')];
  const showArea = () => { const v = el('city').value.trim().toLowerCase(); areas.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.area.toLowerCase() === v))); };
  areas.forEach(b => b.addEventListener('click', () => {
    el('city').value = b.getAttribute('aria-pressed') === 'true' ? '' : b.dataset.area;
    el('city').dispatchEvent(new Event('input', { bubbles: true }));
  }));
  el('city').addEventListener('input', showArea);
  addEventListener('pageshow', showArea);

  // capitals for the customer, spaces and dashes removed
  el('vin').removeAttribute('maxlength');
  el('vin').addEventListener('input', () => {
    const v = el('vin'), clean = v.value.toUpperCase().replace(/[\s-]/g, '').slice(0, 17);
    if (clean !== v.value) { const at = v.selectionStart; v.value = clean; v.setSelectionRange(at, at); }
  });

  /* ----- send ----- */
  form.addEventListener('submit', e => {
    e.preventDefault();
    msg.textContent = '';
    const bad = Object.keys(OK).filter(n => !check(n));
    if (bad.length) {
      if (bad.includes('email') || (bad.includes('vin') && !needsVin())) more.open = true;
      (bad[0] === 'glass' ? form.querySelector('input[name="glass"]') : el(bad[0])).focus();
      return;
    }
    const val = n => el(n).value.trim();
    const templateParams = {
      name: val('name'), email: val('email'), phone: val('phone'), city: val('city') + ' (where the car is)',
      year: val('year'), make: val('make'), model: val('model'), vin: val('vin'),
      glass: glass().join(', '),
      message: (lang === 'es' ? '[Prefers Spanish] ' : '') + val('message'),
    };
    button.disabled = true;
    const label = button.textContent;
    button.textContent = TEXT[lang].sending;
    const send = LIVE
      ? Promise.resolve().then(() => emailjs.send("service_gxtba305", "template_2gr3i5u", templateParams))
      : new Promise(done => setTimeout(done, 700));
    send
      .then(() => { window.location.href = 'submitted.html' + (lang === 'es' ? '?lang=es' : ''); })
      .catch(() => {
        button.disabled = false;
        button.textContent = label;
        msg.textContent = TEXT[lang].failed;
      });
  });
})();

if (window.startGlass) startGlass();
