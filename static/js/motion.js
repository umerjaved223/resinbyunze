/* ============================================================
   RESINBYUNZE — Motion & Scroll Reveal Controller
   Reads live animation settings from DB-backed Store.settings
   Guaranteed progressive enhancement: content is never trapped hidden
   ============================================================ */

const Motion = {
  observer: null,
  _scrollFallbackBound: false,

  applySettings(s = {}) {
    const root = document.documentElement;
    const enabled = s.anim_enabled !== 'false';
    const speed = s.anim_speed || 'normal';
    const rawDuration = parseInt(s.anim_duration_ms || '650', 10);
    const speedMultiplier = speed === 'slow' ? 1.35 : speed === 'fast' ? 0.65 : 1;
    const effectiveDuration = Math.max(150, Math.min(2400, Math.round(rawDuration * speedMultiplier)));
    const delayMs = Math.max(0, Math.min(1000, parseInt(s.anim_delay_ms || '80', 10)));

    root.classList.add('rbu-motion-ready');
    root.dataset.animEnabled = String(enabled);
    root.dataset.animStyle = s.anim_style || 'fade-up';
    root.dataset.animIntensity = s.anim_intensity || 'medium';
    root.dataset.animHero = String(s.anim_hero_enabled !== 'false');
    root.dataset.animNav = String(s.anim_nav_enabled !== 'false');
    root.dataset.animHover = String(s.anim_hover_enabled !== 'false');
    root.dataset.animScroll = String(s.anim_scroll_enabled !== 'false');
    root.dataset.animPage = String(s.anim_page_transitions !== 'false');
    root.dataset.animCart = String(s.anim_cart_enabled !== 'false');
    root.dataset.animFloating = String(s.anim_floating_decor !== 'false');
    root.dataset.animSparkles = String(s.anim_sparkles_enabled !== 'false');

    root.style.setProperty('--anim-duration', `${effectiveDuration}ms`);
    root.style.setProperty('--anim-delay', `${delayMs}ms`);
  },

  initStickyHeader() {
    const header = document.querySelector('.site-header');
    if (!header) return;
    const onScroll = () => {
      header.classList.toggle('is-scrolled', window.scrollY > 24);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  },

  finishPageLoader() {
    const bar = document.getElementById('rbuPageLoader');
    if (!bar) return;
    bar.classList.add('done');
    setTimeout(() => bar.classList.remove('active', 'done'), 420);
  },

  revealVisibleInViewport() {
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    document.querySelectorAll('.rbu-reveal.rbu-will-reveal:not(.is-visible)').forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < vh + 80) {
        el.classList.add('is-visible');
      }
    });
  },

  observeReveals(container = document) {
    const targets = container.querySelectorAll('.rbu-reveal');
    if (!targets.length) return;

    const root = document.documentElement;
    root.classList.add('rbu-motion-ready');

    const scrollOn = root.dataset.animEnabled !== 'false' &&
      root.dataset.animScroll !== 'false' &&
      root.dataset.animStyle !== 'none' &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!scrollOn || !('IntersectionObserver' in window)) {
      targets.forEach((el) => {
        el.classList.remove('rbu-will-reveal');
        el.classList.add('is-visible');
      });
      return;
    }

    if (this.observer) this.observer.disconnect();
    const baseDelay = parseInt(getComputedStyle(root).getPropertyValue('--anim-delay') || '80', 10) || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;

    this.observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          this.observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.01, rootMargin: '80px 0px 80px 0px' });

    targets.forEach((el, idx) => {
      const stagger = Math.min(idx % 6, 5) * Math.min(baseDelay, 100);
      el.style.setProperty('--rbu-stagger', `${stagger}ms`);
      el.classList.add('rbu-will-reveal');
      const rect = el.getBoundingClientRect();
      if (rect.top < vh + 40) {
        requestAnimationFrame(() => el.classList.add('is-visible'));
      } else {
        this.observer.observe(el);
      }
    });

    if (!this._scrollFallbackBound) {
      this._scrollFallbackBound = true;
      window.addEventListener('scroll', () => this.revealVisibleInViewport(), { passive: true });
      window.addEventListener('resize', () => this.revealVisibleInViewport(), { passive: true });
    }
  },

  decorateHero(heroEl) {
    if (!heroEl) return;
    if (heroEl.querySelector('.rbu-floating-decor')) return;

    const decor = document.createElement('div');
    decor.className = 'rbu-floating-decor';
    decor.setAttribute('aria-hidden', 'true');
    const flowerSvg = `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M32 10c4 8 4 16 0 22-4-6-4-14 0-22zM32 54c-4-8-4-16 0-22 4 6 4 14 0 22zM10 32c8-4 16-4 22 0-6 4-14 4-22 0zM54 32c-8 4-16 4-22 0 6-4 14-4 22 0z"/><circle cx="32" cy="32" r="4" fill="currentColor" opacity="0.45"/></svg>`;
    decor.innerHTML = `
      <div class="rbu-petal petal-1">${flowerSvg}</div>
      <div class="rbu-petal petal-2">${flowerSvg}</div>
      <div class="rbu-petal petal-3">${flowerSvg}</div>
    `;
    heroEl.appendChild(decor);

    const sparkles = document.createElement('div');
    sparkles.className = 'rbu-sparkle-layer';
    sparkles.setAttribute('aria-hidden', 'true');
    const count = window.innerWidth < 768 ? 5 : 11;
    for (let i = 0; i < count; i++) {
      const dot = document.createElement('span');
      dot.className = 'rbu-sparkle';
      dot.style.left = `${8 + ((i * 83) % 86)}%`;
      dot.style.top = `${12 + ((i * 47) % 76)}%`;
      dot.style.animationDelay = `${(i * 0.55).toFixed(2)}s`;
      dot.style.animationDuration = `${3.8 + (i % 3) * 1.1}s`;
      sparkles.appendChild(dot);
    }
    heroEl.appendChild(sparkles);
  },

  animateCartIcon() {
    const btn = document.getElementById('headerCartBtn');
    if (!btn) return;
    btn.classList.remove('cart-btn-bounce');
    void btn.offsetWidth;
    btn.classList.add('cart-btn-bounce');
  },

  animateWishlistButton(btnEl) {
    if (!btnEl) return;
    btnEl.classList.remove('heart-pop');
    void btnEl.offsetWidth;
    btnEl.classList.add('heart-pop');
  },
};

// Explicitly expose on window so Store and inline scripts always access Motion reliably
window.Motion = Motion;

document.addEventListener('DOMContentLoaded', () => {
  Motion.initStickyHeader();
  const bar = document.getElementById('rbuPageLoader');
  if (bar) bar.classList.add('active');
});
