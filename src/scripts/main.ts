const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/* ---------- Switching language in the menu keeps the place on the page ---------- */
// Both versions have the same sections in the same order, so the place is saved as
// "section number + how far into it" and found again on the other version.
const PLACE = 'mz-lang-place';
const marks = () => [...document.querySelectorAll<HTMLElement>('main section, main article h2')].map((el) => el.getBoundingClientRect().top + scrollY);
const line = () => innerHeight * 0.3;
const mainEnd = () => (document.querySelector('main')?.getBoundingClientRect().bottom ?? 0) + scrollY;
document.querySelectorAll<HTMLAnchorElement>('[data-nav] a[hreflang]').forEach((a) => a.addEventListener('click', () => {
  const tops = marks();
  const y = scrollY + line();
  const i = tops.findLastIndex((t) => t <= y);
  if (scrollY < 80 || i < 0) return;
  const end = tops[i + 1] ?? mainEnd();
  try { sessionStorage.setItem(PLACE, JSON.stringify({ to: a.pathname, n: tops.length, i, f: clamp((y - tops[i]) / (end - tops[i] || 1)) })); } catch {}
}));
let backToPlace: (() => void) | undefined;
try {
  const saved = JSON.parse(sessionStorage.getItem(PLACE) ?? 'null');
  sessionStorage.removeItem(PLACE);
  if (saved?.to === location.pathname && saved.n === marks().length) {
    backToPlace = () => {
      const tops = marks();
      const end = tops[saved.i + 1] ?? mainEnd();
      window.scrollTo({ top: tops[saved.i] + saved.f * (end - tops[saved.i]) - line(), behavior: 'instant' as ScrollBehavior });
    };
  }
} catch {}

/* ---------- A new page starts at the top ---------- */
// Some embeds (e.g. preview frames) carry the old scroll position over to the next page, so a
// footer link would open the new page near its bottom. Back/forward keeps the browser's own
// restore, and links to a section (#hash) keep landing on that section.
try {
  const nav0 = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (!location.hash && nav0?.type !== 'back_forward') {
    const top = backToPlace ?? (() => { if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); });
    top();
    window.addEventListener('load', top, { once: true });
    // a late restore by the embedding page lands after load: undo it once, unless the visitor already scrolled
    let touched = false;
    ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => window.addEventListener(ev, () => (touched = true), { once: true, passive: true }));
    setTimeout(() => { if (!touched) top(); }, 400);
  }
} catch {}

/* ---------- Nav: mobile sheet ---------- */
const nav = document.querySelector<HTMLElement>('[data-nav]');
const burger = document.querySelector<HTMLButtonElement>('[data-burger]');
const sheet = document.querySelector<HTMLElement>('[data-sheet]');
const burgerLabel = document.querySelector<HTMLElement>('[data-burger-label]');

const setSheet = (open: boolean) => {
  if (!burger || !sheet) return;
  burger.setAttribute('aria-expanded', String(open));
  sheet.hidden = !open;
  document.body.style.overflow = open ? 'hidden' : '';
  if (burgerLabel) burgerLabel.textContent = (open ? burgerLabel.dataset.close : burgerLabel.dataset.open) ?? '';
};
burger?.addEventListener('click', () => setSheet(burger.getAttribute('aria-expanded') !== 'true'));
sheet?.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setSheet(false)));
document.addEventListener('keydown', (e) => e.key === 'Escape' && setSheet(false));

/* ---------- Scroll-linked scenes (one rAF loop) ---------- */
const darks = [...document.querySelectorAll<HTMLElement>('[data-dark]')];
const hero = document.querySelector<HTMLElement>('[data-hero]');
// the hero's scroll value is set only on the parts that use it (--h is non-inherited)
const heroParts = hero ? [...hero.querySelectorAll<HTMLElement>('.glow, [data-hero-inner], [data-demo]')] : [];
const scrub = document.querySelector<HTMLElement>('[data-scrub]');
const pin = document.querySelector<HTMLElement>('[data-pin]');
const rows = pin ? [...pin.querySelectorAll<HTMLElement>('.row')] : [];
const sum = pin?.querySelector<HTMLElement>('[data-sum]');
const pinParts = pin ? [...pin.querySelectorAll<HTMLElement>('.head, [data-stage]')] : [];
const exp = document.querySelector<HTMLElement>('[data-exp]');
const jobs = exp ? [...exp.querySelectorAll<HTMLElement>('[data-job]')] : [];
const slides = exp ? [...exp.querySelectorAll<HTMLElement>('[data-slide]')] : [];
const dots = exp ? [...exp.querySelectorAll<HTMLElement>('[data-dot]')] : [];
const steps = document.querySelector<HTMLElement>('[data-steps]');
const stepPanels = steps ? [...steps.querySelectorAll<HTMLElement>('[data-step]')] : [];
const stepNums = steps ? [...steps.querySelectorAll<HTMLElement>('[data-snum]')] : [];
const sbar = steps?.querySelector<HTMLElement>('[data-sbar]');

// Sliders: native horizontal scroll with snap, round arrows, a progress bar and mouse drag
document.querySelectorAll<HTMLElement>('[data-slider]').forEach((root) => {
  const list = root.querySelector<HTMLElement>('[data-slides]');
  if (!list) return;
  const prev = root.querySelector<HTMLButtonElement>('[data-prev]');
  const next = root.querySelector<HTMLButtonElement>('[data-next]');
  const prog = root.querySelector<HTMLElement>('[data-sprog]');
  const update = () => {
    const max = list.scrollWidth - list.clientWidth;
    if (prev) prev.disabled = list.scrollLeft <= 2;
    if (next) next.disabled = list.scrollLeft >= max - 2;
    prog?.style.setProperty('--hp', String(max > 0 ? (list.scrollLeft + list.clientWidth) / list.scrollWidth : 1));
  };
  const step = () => {
    const first = list.children[0] as HTMLElement | undefined;
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    return first ? first.offsetWidth + gap : list.clientWidth * 0.8;
  };
  prev?.addEventListener('click', () => list.scrollBy({ left: -step(), behavior: reduce ? 'auto' : 'smooth' }));
  next?.addEventListener('click', () => list.scrollBy({ left: step(), behavior: reduce ? 'auto' : 'smooth' }));
  list.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();
  // drag with the mouse (touch and trackpads scroll natively)
  let startX = 0, startLeft = 0, moved = false, down = false;
  list.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    down = true; moved = false; startX = e.clientX; startLeft = list.scrollLeft;
  });
  window.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 6) { moved = true; list.classList.add('is-drag'); }
    if (moved) list.scrollLeft = startLeft - dx;
  });
  window.addEventListener('pointerup', () => {
    if (!down) return;
    down = false;
    if (!moved) return;
    // let the browser snap to the nearest card after the drag
    const left = list.scrollLeft;
    list.classList.remove('is-drag');
    list.scrollLeft = left;
    list.scrollBy({ left: 0 });
  });
  // a drag must not count as a click on the card it ended on
  list.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
});

// Switch the active item in a "one at a time" scene
const setActive = (items: HTMLElement[], idx: number) =>
  items.forEach((el, i) => {
    el.classList.toggle('on', i === idx);
    el.classList.toggle('out', i < idx);
  });

// progress of a tall pinned section from a rect read earlier in the frame:
// 0 when its top hits the viewport top, 1 when its bottom does
const progress = (r: DOMRect | undefined, vh: number) => (r ? clamp(-r.top / Math.max(1, r.height - vh)) : 0);

// Write a CSS variable only when its value changes: unchanged writes still invalidate styles
const vars = new WeakMap<HTMLElement, Record<string, string>>();
const setVar = (el: HTMLElement | null | undefined, name: string, value: string) => {
  if (!el) return;
  const cur = vars.get(el) ?? {};
  if (cur[name] === value) return;
  cur[name] = value;
  vars.set(el, cur);
  el.style.setProperty(name, value);
};

let ticking = false;
const onScroll = () => {
  ticking = false;
  // 1) read: every layout query happens before any write, so the frame lays out once
  const vh = window.innerHeight;
  const y = window.scrollY;
  const overDark = darks.some((el) => {
    const r = el.getBoundingClientRect();
    return r.top <= 26 && r.bottom >= 26;
  });
  const motion = !reduce;
  const scrubR = motion ? scrub?.getBoundingClientRect() : undefined;
  const pinR = motion ? pin?.getBoundingClientRect() : undefined;
  const jobTops = motion ? jobs.map((j) => j.getBoundingClientRect().top) : [];
  const stepsR = motion ? steps?.getBoundingClientRect() : undefined;

  // 2) write
  nav?.classList.toggle('is-scrolled', y > 8);
  nav?.classList.toggle('is-dark', overDark);
  if (!motion) return;
  const hv = clamp(y / (vh * 0.8)).toFixed(3);
  heroParts.forEach((el) => setVar(el, '--h', hv));
  // the statement lights up word by word on its way to the middle of the screen
  if (scrub && scrubR) {
    const start = vh * 0.8;
    const end = vh * 0.5 - scrubR.height / 2;
    setVar(scrub, '--p', (clamp((start - scrubR.top) / (start - end)) * 1.1).toFixed(3));
  }
  if (pin) {
    const p = progress(pinR, vh);
    pinParts.forEach((el) => setVar(el, '--q', p.toFixed(3)));
    // bots resolve one by one as the scene scrolls, then the verdict appears
    rows.forEach((row, i) => row.classList.toggle('is-done', p > 0.12 + i * 0.1));
    sum?.classList.toggle('is-done', p > 0.12 + rows.length * 0.1 + 0.04);
  }
  if (jobTops.length) {
    // the job crossing the middle of the screen drives the big sticky years
    let idx = 0;
    jobTops.forEach((top, i) => { if (top < vh * 0.5) idx = i; });
    jobs.forEach((j, i) => j.classList.toggle('is-active', i === idx));
    setActive(slides, idx);
    dots.forEach((d, i) => d.classList.toggle('on', i === idx));
  }
  if (stepsR && stepPanels.length) {
    const p = progress(stepsR, vh);
    const idx = Math.min(stepPanels.length - 1, Math.floor(p * stepPanels.length * 0.999));
    setActive(stepPanels, idx);
    setActive(stepNums, idx);
    setVar(sbar, '--sp', (0.08 + p * 0.92).toFixed(3));
  }
};
const requestTick = () => {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(onScroll);
  }
};
window.addEventListener('scroll', requestTick, { passive: true });
window.addEventListener('resize', requestTick);
if (reduce) {
  scrub?.style.setProperty('--p', '1.3');
  pinParts.forEach((el) => el.style.setProperty('--q', '1'));
  rows.forEach((r) => r.classList.add('is-done'));
  sum?.classList.add('is-done');
}
onScroll();

/* ---------- Hero AI-answer demo: plays once when the window is well in view ---------- */
const demo = document.querySelector<HTMLElement>('[data-demo]');
if (demo && !reduce) {
  const dio = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { demo.classList.add('play'); dio.disconnect(); }
  }, { threshold: 0.45 });
  dio.observe(demo);
}

/* ---------- Compare: each row resolves (me lights up, agency is struck) as it passes 60% of the screen ---------- */
const vsRows = document.querySelectorAll<HTMLElement>('[data-vs]');
if (vsRows.length && !reduce) {
  const vio = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('hit'); vio.unobserve(e.target); }
  }), { rootMargin: '0px 0px -40% 0px', threshold: 0 });
  vsRows.forEach((r) => vio.observe(r));
}

/* ---------- Reveal on scroll ---------- */
const io = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      }
    }),
  { rootMargin: '0px 0px -6% 0px', threshold: 0 },
);
document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));

const whenVisible = (el: Element, fn: () => void, threshold = 0.35) => {
  const o = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        o.disconnect();
        fn();
      }
    },
    { threshold },
  );
  o.observe(el);
};

/* ---------- Service cards: play their illustration once visible ---------- */
const cardIO = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add('is-on');
        // the next card is prepared off screen, so a swipe never lands on an empty picture
        e.target.nextElementSibling?.classList.add('is-on');
        cardIO.unobserve(e.target);
      }
    }),
  { threshold: 0.2 },
);
document.querySelectorAll('[data-card]').forEach((el) => (reduce ? el.classList.add('is-on') : cardIO.observe(el)));

/* ---------- Count-up numbers ("1,1 mln", "670 tys.", "9 years") ---------- */
document.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => {
  const m = (el.textContent ?? '').match(/^([\d.,]+)(.*)$/s);
  if (!m || reduce) return;
  const raw = m[1];
  const sep = raw.includes(',') ? ',' : '.';
  const target = parseFloat(raw.replace(',', '.'));
  const decimals = (raw.split(/[.,]/)[1] ?? '').length;
  const suffix = m[2];
  const fmt = (v: number) => v.toFixed(decimals).replace('.', sep) + suffix;
  el.textContent = fmt(0);
  whenVisible(
    el,
    () => {
      const t0 = performance.now();
      const dur = 1600;
      const step = (now: number) => {
        const k = clamp((now - t0) / dur);
        el.textContent = fmt(target * (1 - Math.pow(1 - k, 4)));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    0.6,
  );
});

/* ---------- Tiles: cursor spotlight + gentle 3D tilt ---------- */
if (finePointer && !reduce) {
  document.querySelectorAll<HTMLElement>('[data-tilt]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
      el.style.setProperty('--ry', `${((x - 0.5) * 6).toFixed(2)}deg`);
      el.style.setProperty('--rx', `${((0.5 - y) * 6).toFixed(2)}deg`);
    });
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    });
  });
}

/* ---------- FAQ: smooth open/close (one open at a time) ---------- */
const accs = [...document.querySelectorAll<HTMLDetailsElement>('[data-acc]')];
const animateAcc = (d: HTMLDetailsElement, open: boolean) => {
  const summary = d.querySelector('summary')!;
  const from = d.offsetHeight;
  if (open) d.open = true;
  const to = open ? d.scrollHeight : summary.offsetHeight;
  if (!open) d.classList.add('is-closing');
  const anim = d.animate({ height: [`${from}px`, `${to}px`] }, { duration: reduce ? 0 : 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  d.style.overflow = 'hidden';
  anim.onfinish = () => {
    if (!open) d.open = false;
    d.classList.remove('is-closing');
    d.style.overflow = '';
  };
};
accs.forEach((d) => {
  d.removeAttribute('name'); // we handle exclusivity ourselves, with animation
  d.querySelector('summary')?.addEventListener('click', (e) => {
    e.preventDefault();
    const opening = !d.open;
    if (opening) accs.filter((o) => o !== d && o.open).forEach((o) => animateAcc(o, false));
    animateAcc(d, opening);
  });
});

/* ---------- Magnetic primary buttons ---------- */
if (finePointer && !reduce) {
  document.querySelectorAll<HTMLElement>('[data-magnet]').forEach((el) => {
    el.style.transition = 'transform 0.35s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.2s';
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) * 0.25;
      const y = (e.clientY - (r.top + r.height / 2)) * 0.35;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
    el.addEventListener('pointerleave', () => (el.style.transform = ''));
  });
}

/* ---------- Sticky mobile CTA: visible after the hero, hidden over the contact form and the footer ---------- */
// (over the footer it would cover the bottom links, e.g. "Back to top", and swallow their taps)
const sticky = document.querySelector<HTMLElement>('[data-sticky]');
if (sticky) {
  let pastHero = false;
  const covered = new Set<Element>();
  const sync = () => sticky.classList.toggle('on', pastHero && covered.size === 0);
  const heroEl = document.querySelector('[data-hero], .sv-hero');
  if (heroEl) new IntersectionObserver(([e]) => { pastHero = !e.isIntersecting; sync(); }).observe(heroEl);
  const hideOver = new IntersectionObserver((entries) => {
    entries.forEach((e) => (e.isIntersecting ? covered.add(e.target) : covered.delete(e.target)));
    sync();
  }, { threshold: 0.01 });
  document.querySelectorAll('.contact, footer').forEach((el) => hideOver.observe(el));
}

/* ---------- Measurement: first-touch campaign source + click events for GTM or GA4 ---------- */
const dl = ({ event, ...params }: Record<string, unknown>) => {
  const w = window as any;
  // GA4 without Tag Manager takes gtag events, and only after consent has loaded it
  if (w.mzAnalytics) { if (w.mzGa4) w.gtag('event', event, params); return; }
  (w.dataLayer ??= []).push({ event, ...params });
};
const SRC = 'mz-source';
try {
  const q = new URLSearchParams(location.search);
  const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'li_fat_id'];
  const hit = keys.filter((k) => q.get(k)).map((k) => `${k}=${q.get(k)}`);
  if (hit.length && !sessionStorage.getItem(SRC)) sessionStorage.setItem(SRC, [...hit, `landing=${location.pathname}`].join('; '));
} catch {}
const source = () => { try { return sessionStorage.getItem(SRC) ?? ''; } catch { return ''; } };
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest?.('a');
  if (!a) return;
  if (a.dataset.event) dl({ event: a.dataset.event, page_path: location.pathname });
  else if (a.href.startsWith('mailto:')) dl({ event: 'email_click', page_path: location.pathname });
});

/* ---------- Page transitions: the clicked service title flies into the next page's eyebrow ---------- */
// The name is given at click time to that one title only (names must be unique on the page),
// and taken off the current eyebrow so it does not compete with the clicked title.
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest?.('a[href^="/"]');
  const title = a?.closest('li')?.querySelector<HTMLElement>('[data-vt-title]');
  if (!title) return;
  document.querySelectorAll<HTMLElement>('[data-vt-title], [data-vt-target]').forEach((el) => (el.style.viewTransitionName = 'none'));
  title.style.viewTransitionName = 'svc-title';
});
// Coming back from the back/forward cache: clear names left over from the last click
window.addEventListener('pageshow', (e) => {
  if (e.persisted) document.querySelectorAll<HTMLElement>('[data-vt-title], [data-vt-target]').forEach((el) => (el.style.viewTransitionName = ''));
});

/* ---------- Contact form: POST to a form backend if configured, else open the mail app ---------- */
const form = document.querySelector<HTMLFormElement>('[data-form]');
form?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(form);
  const d = form.dataset;
  if (fd.get('botcheck')) return; // honeypot
  const topics = fd.getAll('topic').join(', ');
  const url = String(fd.get('url') ?? '').trim();
  const msg = String(fd.get('body') ?? '').trim();
  const head = [topics && `${d.lTopics}: ${topics}`, url && `${d.lUrl}: ${url}`].filter(Boolean).join('\n');
  const body = head ? `${head}\n\n${msg}` : msg;

  if (!d.endpoint) {
    dl({ event: 'email_click', form: 'contact', page_path: location.pathname });
    window.location.href = `mailto:${d.email}?subject=${encodeURIComponent(d.subject ?? '')}&body=${encodeURIComponent(body)}`;
    return;
  }
  const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const ok = form.querySelector<HTMLElement>('[data-ok]');
  const err = form.querySelector<HTMLElement>('[data-err]');
  const label = btn?.textContent ?? '';
  if (btn) { btn.disabled = true; btn.textContent = d.sending ?? '…'; }
  ok && (ok.hidden = true); err && (err.hidden = true);
  try {
    const payload = new FormData();
    fd.forEach((v, k) => k !== 'botcheck' && k !== 'body' && payload.append(k, v));
    payload.set('topic', topics);
    payload.set('message', body);
    if (topics) payload.set('subject', `${d.subject ?? ''}: ${topics}`);
    if (source()) payload.set('source', source());
    const res = await fetch(d.endpoint, { method: 'POST', body: payload, headers: { Accept: 'application/json' } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) throw new Error(String(res.status));
    form.reset();
    ok && (ok.hidden = false);
    dl({ event: 'generate_lead', form: 'contact', lead_topic: topics || '(none)', language: document.documentElement.lang, page_path: location.pathname });
  } catch {
    err && (err.hidden = false);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label; }
  }
});

/* ---------- "How we can work together": tick the matching topic in the contact form ---------- */
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[data-topic]');
  if (!a) return;
  const box = [...document.querySelectorAll<HTMLInputElement>('[data-form] input[name="topic"]')].find((i) => i.value === a.dataset.topic);
  if (box) box.checked = true;
});
