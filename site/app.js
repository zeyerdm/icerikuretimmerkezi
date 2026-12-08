(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* Toast & kopyala */
  let tmr;
  const toast = msg => {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(tmr);
    tmr = setTimeout(() => { el.hidden = true; }, 2200);
  };
  const copy = async txt => {
    try { await navigator.clipboard.writeText(txt); } catch { }
    toast('Kopyalandı.');
  };

  $$('[data-copy]').forEach(b => b.addEventListener('click', () => copy(b.dataset.copy)));
  $$('[data-toast-msg]').forEach(b => b.addEventListener('click', () => toast(b.dataset.toastMsg)));
  $$('[data-demo-auth]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); toast(a.dataset.demoAuth); }));
  /* Giriş / kayıt bağlantıları: adresler site-config.js içindeki KH_LINKS'ten gelir */
  const links = window.KH_LINKS || {};
  $$('[data-app-link]').forEach(a => {
    const u = links[a.dataset.appLink];
    /* Uygulama adresi henüz yoksa: "Giriş Yap" gizlenir, diğerleri Beta bölümüne gider */
    if (!u) { if (a.dataset.appLink === 'giris') a.hidden = true; return; }
    a.href = a.dataset.selectPlan ? `${u}${u.includes('?') ? '&' : '?'}paket=${a.dataset.selectPlan}` : u;
  });

  /* Sosyal medya bağlantıları (adresi boş olan gizlenir) */
  const social = window.KH_SOCIAL || {};
  $$('[data-social]').forEach(a => {
    const u = social[a.dataset.social];
    if (u) a.href = u; else a.hidden = true;
  });

  /* Logoya tıklanınca ana sayfa başına kasmadan anında dön */
  $$('a.brand').forEach(b => b.addEventListener('click', e => {
    const href = b.getAttribute('href') || '';
    if (href === '#top' || href === 'index.html' || href === './') {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }));

  /* Mobil menü */
  const menuBtn = $('#menuBtn'), menu = $('#mobileMenu');
  if (menuBtn && menu) {
    const setMenu = open => { menuBtn.setAttribute('aria-expanded', open); menu.hidden = !open; };
    menuBtn.addEventListener('click', () => setMenu(menu.hidden));
    $$('a', menu).forEach(a => a.addEventListener('click', () => setMenu(false)));
  }

  /* Çerez bildirimi */
  const cookieBar = $('#cookieBar'), cookieAccept = $('#cookieAccept');
  if (cookieBar && cookieAccept) {
    try { if (!localStorage.getItem('kh_cookie_ok')) cookieBar.hidden = false; } catch { cookieBar.hidden = false; }
    cookieAccept.addEventListener('click', () => {
      cookieBar.hidden = true;
      try { localStorage.setItem('kh_cookie_ok', '1'); } catch { }
    });
  }

  /* Hafif scroll reveal */
  const reveals = $$('.reveal');
  if (reveals.length) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('is-visible'); io.unobserve(e.target); }
    }), { threshold: 0.05 });
    reveals.forEach(el => io.observe(el));
  }

  /* 1. SİNEMATİK GİRİŞ VİDEOSU & MERKEZİ MEDYA YÖNETİMİ */
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const heroVideo = $('#heroVideo'), mediaBtn = $('#heroMediaToggle'), mediaBtnTxt = $('#heroMediaToggleText');
  const heroTitle = $('#heroSlogan');
  if (heroVideo && window.KH_HERO_MEDIA) {
    const cfg = window.KH_HERO_MEDIA;
    if (cfg.poster) heroVideo.poster = cfg.poster;
    if (cfg.slogan && heroTitle) heroTitle.textContent = cfg.slogan;
    if ($('#heroSampleNote')) $('#heroSampleNote').textContent = cfg.sampleLabel || '';

    const addSrc = (src, type) => {
      if (!src) return;
      const s = document.createElement('source');
      s.src = src; s.type = type;
      heroVideo.appendChild(s);
    };
    addSrc(cfg.videoWebm, 'video/webm');
    addSrc(cfg.videoMp4, 'video/mp4');
    heroVideo.load();

    const setPausedState = paused => {
      if (!mediaBtn) return;
      mediaBtn.setAttribute('aria-pressed', paused);
      mediaBtn.setAttribute('aria-label', paused ? 'Videoyu oynat' : 'Videoyu duraklat');
      if (mediaBtnTxt) mediaBtnTxt.textContent = paused ? 'Oynat' : 'Duraklat';
    };

    if (reduceMotion) {
      heroVideo.removeAttribute('autoplay');
      heroVideo.pause();
      setPausedState(true);
    } else {
      heroVideo.muted = true;
      heroVideo.play().then(() => setPausedState(false)).catch(() => setPausedState(true));
    }
    heroVideo.addEventListener('playing', () => setPausedState(false));

    if (mediaBtn) {
      mediaBtn.addEventListener('click', () => {
        if (heroVideo.paused) {
          heroVideo.play().then(() => setPausedState(false)).catch(() => setPausedState(true));
        } else {
          heroVideo.pause();
          setPausedState(true);
        }
      });
    }
  }

  /* Başlığı kelime kelime belirt */
  if (heroTitle && !reduceMotion) {
    const words = heroTitle.textContent.trim().split(/\s+/);
    heroTitle.setAttribute('aria-label', heroTitle.textContent.trim());
    heroTitle.innerHTML = words.map((w, i) => `<span class="w" style="--i:${i}" aria-hidden="true">${w}</span>`).join(' ');
  }

  /* Kapsam cümlesi: kelimeler kaydırdıkça koyulaşır */
  const emStatement = $('.em-statement');
  let emWords = [];
  if (emStatement && !reduceMotion) {
    const txt = emStatement.textContent.trim().replace(/\s+/g, ' ');
    emStatement.setAttribute('aria-label', txt);
    emStatement.innerHTML = txt.split(' ').map(w => `<span class="sw" aria-hidden="true">${w}</span>`).join(' ');
    emWords = $$('.sw', emStatement);
  }

  /* Sayılar görünür olunca sayarak artar (11M+, 8, 14 …) */
  const counters = $$('.em-row strong');
  if (counters.length && !reduceMotion && 'IntersectionObserver' in window) {
    counters.forEach(el => {
      const m = el.textContent.trim().match(/^(\d+)(.*)$/);
      if (!m) return;
      el.dataset.target = m[1];
      el.dataset.suffix = m[2];
      el.textContent = '0' + m[2];
    });
    const cio = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      cio.unobserve(e.target);
      const el = e.target, target = +el.dataset.target, suffix = el.dataset.suffix || '';
      if (!target) return;
      const t0 = performance.now(), dur = 1400;
      const tick = now => {
        const k = Math.min(1, (now - t0) / dur), eased = 1 - Math.pow(1 - k, 3);
        el.textContent = Math.round(target * eased) + suffix;
        if (k < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }), { threshold: 0.6 });
    counters.forEach(el => el.dataset.target && cio.observe(el));
  }

  /* Kaydırma motoru: giriş çerçevesi, katman yığını, okuma çubuğu */
  const header = $('.site-header');
  const heroSec = $('.hero-cine');
  const stackSec = $('.stack-sec');
  const plates = $$('[data-plate]');
  const tiles = $$('.plate-tiles i');
  const caps = $$('[data-cap]');
  const steps = $$('.stack-progress [data-step]');
  const clamp01 = v => Math.max(0, Math.min(1, v));
  let ticking = false, lastCap = -1;

  const onScroll = () => {
    ticking = false;
    const y = window.scrollY, vh = window.innerHeight;

    if (heroSec) {
      const run = heroSec.offsetHeight - vh;
      const p = run > 0 ? clamp01((y - heroSec.offsetTop) / run) : 0;
      heroSec.style.setProperty('--p', p.toFixed(4));
      heroSec.style.setProperty('--p2', clamp01((p - .45) / .4).toFixed(4));
      if (header) header.classList.toggle('on-hero', p < 0.12);
    }

    if (stackSec && plates.length) {
      const top = stackSec.getBoundingClientRect().top + y;
      const run = stackSec.offsetHeight - vh;
      const sp = run > 0 ? clamp01((y - top) / run) : 0;
      stackSec.style.setProperty('--sp', sp.toFixed(4));
      const n = plates.length;
      let current = 0;
      plates.forEach((pl, i) => {
        const start = i / n * 0.92, t = clamp01((sp - start) / (0.6 / n));
        const e = 1 - Math.pow(1 - t, 3);
        pl.style.setProperty('--t', e.toFixed(4));
        if (t > 0.5) current = i;
      });
      plates.forEach((pl, i) => pl.classList.toggle('is-current', i === current && sp < 0.995));
      const tilesT = clamp01((sp - 0.86) / 0.12);
      tiles.forEach((tl, i) => tl.style.setProperty('--tt', clamp01(tilesT * tiles.length - i * 0.6).toFixed(3)));
      if (current !== lastCap) {
        lastCap = current;
        caps.forEach(c => c.classList.toggle('is-active', +c.dataset.cap === current));
        steps.forEach(s => s.classList.toggle('on', +s.dataset.step <= current));
      }
    }

    if (emWords.length) {
      const r = emStatement.getBoundingClientRect();
      const k = clamp01((vh * 0.85 - r.top) / (vh * 0.5));
      const lit = Math.round(k * emWords.length);
      emWords.forEach((w, i) => w.classList.toggle('on', i < lit));
    }
  };
  const requestTick = () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } };
  window.addEventListener('scroll', requestTick, { passive: true });
  window.addEventListener('resize', requestTick);
  onScroll();

  /* 2. MODÜL SEKMELERİ */
  const activateMod = key => {
    const target = $(`[data-mod="${key}"]`);
    if (!target) return;
    $$('[data-mod]').forEach(x => { x.classList.toggle('is-on', x === target); x.setAttribute('aria-selected', x === target); });
    $$('[data-mod-pane]').forEach(p => { p.hidden = p.dataset.modPane !== key; });
  };
  $$('[data-mod]').forEach(btn => btn.addEventListener('click', () => activateMod(btn.dataset.mod)));
  try {
    const modParam = new URLSearchParams(window.location.search).get('mod');
    if (modParam) activateMod(modParam);
  } catch { }

  /* Paket dönemi, SSS & yıl */
  $$('.billing button').forEach(b => b.addEventListener('click', () => {
    const y = b.dataset.billing === 'yearly';
    $$('.billing button').forEach(x => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', x === b); });
    $$('.price [data-m]').forEach(el => { el.textContent = y ? el.dataset.y : el.dataset.m; });
  }));
  $$('.faq details').forEach(d => d.addEventListener('toggle', () => {
    if (d.open) $$('.faq details').forEach(o => { if (o !== d) o.open = false; });
  }));
  /* ===== İLHAM SETİ ===== */
  const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Modüle git bağlantıları (akış şeması, meslek kartları) */
  $$('[data-goto-mod]').forEach(a => a.addEventListener('click', () => {
    const tab = $(`[data-mod="${a.dataset.gotoMod}"]`);
    if (tab) tab.click();
  }));


  /* Kaynak akış şeması: kartlardan merkeze, merkezden modüllere çizgiler */
  const flow = $('#flow');
  if (flow) {
    const svg = $('.flow-lines', flow);
    const drawFlow = () => {
      if (getComputedStyle(svg).display === 'none') return;
      const box = flow.getBoundingClientRect();
      const hub = $('[data-flow="hub"]', flow).getBoundingClientRect();
      const hx1 = hub.left - box.left, hx2 = hub.right - box.left, hy = hub.top - box.top + hub.height / 2;
      let paths = '';
      const curve = (x1, y1, x2, y2, i) => {
        const mx = (x1 + x2) / 2, d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
        return `<path d="${d}"/><path class="flow-pulse" style="--d:${(i * 0.35).toFixed(2)}s" d="${d}"/>`;
      };
      $$('[data-flow="src"]', flow).forEach((c, i) => {
        const r = c.getBoundingClientRect();
        paths += curve(r.right - box.left, r.top - box.top + r.height / 2, hx1, hy, i);
      });
      $$('[data-flow="out"]', flow).forEach((c, i) => {
        const r = c.getBoundingClientRect();
        paths += curve(hx2, hy, r.left - box.left, r.top - box.top + r.height / 2, i + 4);
      });
      svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
      svg.innerHTML = paths;
    };
    drawFlow();
    window.addEventListener('resize', drawFlow);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawFlow);
    if ('IntersectionObserver' in window && !rm) {
      const fio = new IntersectionObserver(es => es.forEach(e => {
        if (e.isIntersecting) { flow.classList.add('is-live'); drawFlow(); fio.disconnect(); }
      }), { threshold: 0.25 });
      fio.observe(flow);
    } else {
      flow.classList.add('is-live');
    }
  }
  /* Fark sayıları: kaydırdıkça "olmadan" değerinden "ile" değerine dönüşür */
  const farkRows = $$('[data-fark]');
  if (farkRows.length) {
    let anySample = false;
    farkRows.forEach(r => { if (r.dataset.sample) { r.classList.add('is-sample'); anySample = true; } });
    if (!anySample && $('#farkNote')) $('#farkNote').hidden = true;
    let fTick = false;
    const farkScroll = () => {
      fTick = false;
      const vh = window.innerHeight;
      farkRows.forEach(r => {
        const top = r.getBoundingClientRect().top;
        const k = rm ? 1 : Math.max(0, Math.min(1, (vh * 0.8 - top) / (vh * 0.4)));
        const e = 1 - Math.pow(1 - k, 3);
        const from = +r.dataset.from, to = +r.dataset.to;
        $('.fark-val', r).textContent = Math.round(from + (to - from) * e);
        r.classList.toggle('is-after', k >= 0.999);
      });
    };
    const farkReq = () => { if (!fTick) { fTick = true; requestAnimationFrame(farkScroll); } };
    window.addEventListener('scroll', farkReq, { passive: true });
    window.addEventListener('resize', farkReq);
    farkScroll();
  }
  /* Modül videoları: yalnız görünen sekmenin videosu oynar */
  const modVideos = $$('.mod-canvas video');
  const syncModVideos = () => modVideos.forEach(v => {
    const pane = v.closest('[data-mod-pane]');
    const visible = pane && !pane.hidden;
    if (visible && !reduceMotion) { v.play().catch(() => { }); } else { v.pause(); }
  });
  $$('[data-mod]').forEach(btn => btn.addEventListener('click', () => {
    const v = $(`[data-mod-pane="${btn.dataset.mod}"] video`);
    if (v) v.currentTime = 0;
    syncModVideos();
  }));
  if ('IntersectionObserver' in window && modVideos.length) {
    const vio = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) syncModVideos(); else modVideos.forEach(v => v.pause());
    }), { threshold: 0.2 });
    vio.observe($('#moduller'));
  }

  /* Modül örneklerindeki küçük sekmeler: aynı canvas içindeki [data-zpane] bölümlerini değiştirir */
  $$('[data-zseg]').forEach(b => b.addEventListener('click', () => {
    const box = b.closest('.mod-canvas');
    if (!box) return;
    $$('[data-zseg]', box).forEach(x => x.classList.toggle('is-on', x === b));
    $$('[data-zpane]', box).forEach(p => { p.hidden = p.dataset.zpane !== b.dataset.zseg; });
  }));

  /* Neden bölümü: ufukta merkezden dağılan ağ */
  const bbSvg = $('#backboneSvg');
  if (bbSvg) {
    const cx = 600, cy = 320, count = 42;
    let markup = '';
    for (let i = 0; i < count; i++) {
      const a = Math.PI * (0.08 + (0.84 * i) / (count - 1));
      const r = 165 + ((i * 53) % 105);
      const x = (cx + Math.cos(a) * r * 1.9).toFixed(1);
      const y = (cy - Math.sin(a) * r).toFixed(1);
      const hi = i % 5 === 0;
      markup += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="bb-ray${hi ? ' bb-ray-gold' : ''}"/><circle cx="${x}" cy="${y}" r="${hi ? 2.6 : 2}" class="bb-dot${hi ? ' bb-dot-gold' : ''}"/>`;
    }
    bbSvg.innerHTML = markup;
  }

  if ($('#year')) $('#year').textContent = new Date().getFullYear();
})();
