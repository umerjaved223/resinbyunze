/* ============================================================
   RESINBYUNZE — Interactive Storefront Engine
   ============================================================ */

const Store = {
  settings: {},
  categories: [],
  user: null,
  wishlistIds: new Set(),
  cart: JSON.parse(localStorage.getItem('rbu_cart') || '[]'),
  appliedCoupon: null,
  allProductsCache: [],

  money(val) {
    const sym = this.settings.currency_symbol || 'Rs. ';
    return `${sym}${Number(val || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  },

  esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  },

  toast(msg) {
    const stack = document.getElementById('toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'toast-msg';
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  },

  apiUrl(path) {
    const base = (window.RBU_API_BASE || '').replace(/\/$/, '');
    return `${base}${path}`;
  },

  assetUrl(url) {
    if (!url) return '/static/images/cat-jewellery.jpg';
    if (url.startsWith('/static/uploads/') && window.RBU_API_BASE) {
      return `${window.RBU_API_BASE.replace(/\/$/, '')}${url}`;
    }
    return url;
  },

  async api(url, opts = {}) {
    const res = await fetch(this.apiUrl(url), {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.detail || 'Something went wrong');
    return data;
  },

  resolveRouteFromPath() {
    if (window.PAGE_ID && window.PAGE_ID !== 'auto') return;
    const p = window.location.pathname.replace(/\/+$/, '') || '/';
    if (p === '/') window.PAGE_ID = 'home';
    else if (p === '/shop') window.PAGE_ID = 'shop';
    else if (p === '/customized-gifts') window.PAGE_ID = 'customized';
    else if (p.startsWith('/category/')) { window.PAGE_ID = 'category'; window.INITIAL_CATEGORY_SLUG = decodeURIComponent(p.slice(10)); }
    else if (p.startsWith('/product/')) { window.PAGE_ID = 'product'; window.INITIAL_PRODUCT_SLUG = decodeURIComponent(p.slice(9)); }
    else if (p === '/cart') window.PAGE_ID = 'cart';
    else if (p === '/checkout') window.PAGE_ID = 'checkout';
    else if (p === '/account') window.PAGE_ID = 'account';
    else if (p === '/wishlist') window.PAGE_ID = 'wishlist';
    else if (p === '/track-order') window.PAGE_ID = 'track';
    else if (p === '/about') window.PAGE_ID = 'about';
    else if (p === '/contact') window.PAGE_ID = 'contact';
    else if (p.startsWith('/policy/')) { window.PAGE_ID = 'policy'; window.INITIAL_POLICY_SLUG = decodeURIComponent(p.slice(8)); }
    else window.PAGE_ID = 'home';
  },

  hydrateStaticChrome() {
    const s = this.settings || {};
    const root = document.documentElement;
    if (s.color_primary) root.style.setProperty('--color-primary', s.color_primary);
    if (s.color_primary_dark) root.style.setProperty('--color-primary-dark', s.color_primary_dark);
    if (s.color_accent) root.style.setProperty('--color-accent', s.color_accent);
    if (s.color_bg) root.style.setProperty('--color-bg', s.color_bg);
    if (s.color_surface) root.style.setProperty('--color-surface', s.color_surface);
    if (s.color_text) root.style.setProperty('--color-text', s.color_text);
    if (s.color_text_muted) root.style.setProperty('--color-text-muted', s.color_text_muted);
    if (s.font_heading) root.style.setProperty('--font-heading', `'${s.font_heading}', Georgia, serif`);
    if (s.font_body) root.style.setProperty('--font-body', `'${s.font_body}', -apple-system, BlinkMacSystemFont, sans-serif`);

    const ann = document.getElementById('announcementBar');
    if (ann) {
      ann.style.display = s.announcement_enabled === 'false' ? 'none' : 'block';
      const a = ann.querySelector('a');
      if (a) { a.textContent = s.announcement_text || ''; a.href = s.announcement_link || '/shop'; }
    }
    const mega = document.getElementById('megaMenuGrid');
    if (mega && this.categories.length) {
      mega.innerHTML = this.categories.map(c => `
        <a href="/category/${this.esc(c.slug)}" class="mega-item">
          <img src="${this.esc(this.assetUrl(c.image_url))}" alt="${this.esc(c.name)}">
          <span>${this.esc(c.name)}</span>
        </a>
      `).join('') + `<div class="mega-subs">
        <strong style="color:var(--color-accent);">Resin Jewellery:</strong>
        <a href="/category/earrings" class="mega-sub-pill">Earrings</a>
        <a href="/category/pendants" class="mega-sub-pill">Pendants</a>
        <a href="/category/bracelets" class="mega-sub-pill">Bracelets</a>
        <a href="/category/rings" class="mega-sub-pill">Rings</a>
      </div>`;
    }
    const mobCats = document.getElementById('mobileDrawerCategories');
    if (mobCats && this.categories.length) {
      mobCats.innerHTML = this.categories.map(c => `<a href="/category/${this.esc(c.slug)}" style="font-size:.9rem;color:var(--color-text-muted);">${this.esc(c.name)}</a>`).join('');
    }
    const footCats = document.getElementById('footerCategoriesList');
    if (footCats && this.categories.length) {
      footCats.innerHTML = this.categories.slice(0, 8).map(c => `<li><a href="/category/${this.esc(c.slug)}">${this.esc(c.name)}</a></li>`).join('');
    }
    const wa = document.getElementById('whatsappFloatBtn');
    if (wa && s.whatsapp_number) {
      wa.href = `https://wa.me/${encodeURIComponent(s.whatsapp_number)}?text=${encodeURIComponent(s.whatsapp_message || '')}`;
    }
  },

  saveCart() {
    localStorage.setItem('rbu_cart', JSON.stringify(this.cart));
    this.updateHeaderBadges();
    this.renderCartDrawer();
  },

  addToCart(product, opts = {}) {
    const qty = Math.max(1, parseInt(opts.quantity || 1, 10));
    const color = opts.selected_color || (product.colors?.[0]?.name || '');
    const size = opts.selected_size || (product.sizes?.[0] || '');
    const pers = (opts.personalization_text || '').trim();
    const instr = (opts.custom_instructions || '').trim();
    const key = `${product.id}|${color}|${size}|${pers}`;

    const existing = this.cart.find(c => c.key === key);
    if (existing) {
      existing.quantity += qty;
    } else {
      this.cart.push({
        key,
        product_id: product.id,
        slug: product.slug,
        name: product.name,
        image: product.primary_image,
        unit_price: product.effective_price,
        quantity: qty,
        selected_color: color,
        selected_size: size,
        personalization_text: pers,
        custom_instructions: instr,
      });
    }
    this.saveCart();
    if (window.Motion) Motion.animateCartIcon();
    this.toast(`Added "${product.name}" to your bag`);
    if (opts.openDrawer !== false) this.openCartDrawer();
  },

  updateCartQty(key, delta) {
    const item = this.cart.find(c => c.key === key);
    if (!item) return;
    item.quantity += delta;
    if (item.quantity <= 0) {
      this.cart = this.cart.filter(c => c.key !== key);
    }
    this.saveCart();
    if (window.PAGE_ID === 'cart') this.renderCartPage();
    if (window.PAGE_ID === 'checkout') this.renderCheckoutPage();
  },

  removeFromCart(key) {
    this.cart = this.cart.filter(c => c.key !== key);
    this.saveCart();
    if (window.PAGE_ID === 'cart') this.renderCartPage();
    if (window.PAGE_ID === 'checkout') this.renderCheckoutPage();
  },

  cartSubtotal() {
    return this.cart.reduce((acc, i) => acc + i.unit_price * i.quantity, 0);
  },

  computeShipping(afterDiscount) {
    const flat = parseFloat(this.settings.shipping_flat_rate || '350');
    const free = parseFloat(this.settings.free_shipping_threshold || '5000');
    if (this.cart.length === 0) return 0;
    return free > 0 && afterDiscount >= free ? 0 : flat;
  },

  updateHeaderBadges() {
    const cartCount = this.cart.reduce((s, i) => s + i.quantity, 0);
    const cb = document.getElementById('cartCountBadge');
    if (cb) { cb.textContent = cartCount; cb.style.display = cartCount > 0 ? 'flex' : 'none'; }
    const wb = document.getElementById('wishlistCountBadge');
    if (wb) { wb.textContent = this.wishlistIds.size; wb.style.display = this.wishlistIds.size > 0 ? 'flex' : 'none'; }
  },

  async toggleWishlist(productId, btnEl) {
    if (!this.user) {
      this.toast('Please sign in to save items to your wishlist');
      window.location.href = '/account';
      return;
    }
    try {
      const res = await this.api(`/api/account/wishlist/${productId}`, { method: 'POST' });
      if (res.wishlisted) {
        this.wishlistIds.add(productId);
        this.toast('Saved to your wishlist');
      } else {
        this.wishlistIds.delete(productId);
        this.toast('Removed from wishlist');
      }
      if (btnEl) {
        btnEl.classList.toggle('active', res.wishlisted);
        if (window.Motion) Motion.animateWishlistButton(btnEl);
      }
      this.updateHeaderBadges();
    } catch (e) {
      this.toast(e.message);
    }
  },

  /* ---------- UI Overlays ---------- */
  openCartDrawer() {
    this.renderCartDrawer();
    document.getElementById('backdrop').classList.add('open');
    document.getElementById('cartDrawer').classList.add('open');
  },
  closeAllOverlays() {
    document.getElementById('backdrop').classList.remove('open');
    document.getElementById('cartDrawer').classList.remove('open');
    document.getElementById('mobileDrawer').classList.remove('open');
    document.getElementById('quickViewModal').classList.remove('open');
    document.getElementById('searchModal').classList.remove('open');
  },
  openMobileMenu() {
    document.getElementById('backdrop').classList.add('open');
    document.getElementById('mobileDrawer').classList.add('open');
  },
  openSearchModal() {
    document.getElementById('backdrop').classList.add('open');
    document.getElementById('searchModal').classList.add('open');
    setTimeout(() => document.getElementById('globalSearchInput')?.focus(), 100);
  },

  renderCartDrawer() {
    const body = document.getElementById('cartDrawerBody');
    const foot = document.getElementById('cartDrawerFooter');
    if (!body || !foot) return;

    if (this.cart.length === 0) {
      body.innerHTML = `<div style="text-align:center;padding:56px 12px;">
        <p style="font-family:var(--font-heading);font-size:1.5rem;margin-bottom:8px;">Your bag is empty</p>
        <p style="color:var(--color-text-muted);font-size:.9rem;margin-bottom:22px;">Explore our handmade resin keepsakes and personalized gifts.</p>
        <a href="/shop" class="btn btn-primary btn-sm">Start Shopping</a>
      </div>`;
      foot.innerHTML = '';
      return;
    }

    body.innerHTML = this.cart.map(item => `
      <div style="display:flex;gap:14px;padding-bottom:16px;margin-bottom:16px;border-bottom:1px solid var(--border-soft);">
        <img src="${this.esc(item.image)}" alt="${this.esc(item.name)}" style="width:74px;height:74px;border-radius:10px;object-fit:cover;">
        <div style="flex:1;">
          <a href="/product/${this.esc(item.slug)}" style="font-weight:600;font-size:.92rem;display:block;">${this.esc(item.name)}</a>
          <div style="font-size:.78rem;color:var(--color-text-muted);margin:3px 0;">
            ${item.selected_color ? `Color: ${this.esc(item.selected_color)}` : ''}
            ${item.selected_size ? ` • ${this.esc(item.selected_size)}` : ''}
          </div>
          ${item.personalization_text ? `<div style="font-size:.76rem;color:var(--color-accent);">Custom: "${this.esc(item.personalization_text)}"</div>` : ''}
          <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;">
            <div class="qty-control" style="transform:scale(.88);transform-origin:left;">
              <button onclick="Store.updateCartQty('${this.esc(item.key)}', -1)">−</button>
              <span>${item.quantity}</span>
              <button onclick="Store.updateCartQty('${this.esc(item.key)}', 1)">+</button>
            </div>
            <strong>${this.money(item.unit_price * item.quantity)}</strong>
          </div>
        </div>
        <button onclick="Store.removeFromCart('${this.esc(item.key)}')" title="Remove" style="color:var(--color-text-muted);align-self:start;font-size:1.1rem;">×</button>
      </div>
    `).join('');

    const sub = this.cartSubtotal();
    foot.innerHTML = `
      <div style="display:flex;justify-content:space-between;margin-bottom:14px;font-size:1rem;">
        <span>Subtotal</span><strong>${this.money(sub)}</strong>
      </div>
      <div style="display:flex;gap:10px;">
        <a href="/cart" class="btn btn-outline btn-sm" style="flex:1;">View Cart</a>
        <a href="/checkout" class="btn btn-primary btn-sm" style="flex:1;">Checkout</a>
      </div>
    `;
  },

  /* ---------- Product Card Template ---------- */
  productCardHTML(p) {
    const wished = this.wishlistIds.has(p.id);
    return `
      <article class="product-card rbu-reveal">
        <div class="product-media">
          <a href="/product/${this.esc(p.slug)}">
            <img src="${this.esc(p.primary_image)}" alt="${this.esc(p.name)}" onerror="this.onerror=null;this.src='/static/images/cat-jewellery.jpg';">
          </a>
          <div class="product-badges">
            ${p.discount_percent > 0 ? `<span class="badge badge-sale">-${p.discount_percent}%</span>` : ''}
            ${p.is_bestseller ? `<span class="badge badge-best">Best Seller</span>` : ''}
            ${p.is_customizable ? `<span class="badge badge-custom">Personalizable</span>` : ''}
          </div>
          <button class="wishlist-fab ${wished ? 'active' : ''}" onclick="Store.toggleWishlist(${p.id}, this)" aria-label="Wishlist">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="${wished ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
          </button>
          <div class="product-hover-actions">
            <button class="quick-btn quick-btn-light" onclick="Store.openQuickView('${this.esc(p.slug)}')">Quick View</button>
            <button class="quick-btn quick-btn-dark" onclick="Store.quickAddById(${p.id})">Add to Cart</button>
          </div>
        </div>
        <div class="product-info">
          <span class="product-cat-label">${this.esc(p.category_name || 'Handmade Resin')}</span>
          <a href="/product/${this.esc(p.slug)}" class="product-title">${this.esc(p.name)}</a>
          <div class="product-price-row">
            <div>
              <span class="price-current">${this.money(p.effective_price)}</span>
              ${p.sale_price && p.sale_price < p.price ? `<span class="price-old">${this.money(p.price)}</span>` : ''}
            </div>
            ${p.stock <= 0 ? `<span style="font-size:.75rem;color:#B42318;">Out of Stock</span>` : ''}
          </div>
        </div>
      </article>
    `;
  },

  async quickAddById(id) {
    const found = this.allProductsCache.find(p => p.id === id);
    if (found) {
      if (found.stock <= 0) return this.toast('This item is currently out of stock.');
      this.addToCart(found);
    }
  },

  async openQuickView(slug) {
    try {
      const data = await this.api(`/api/products/${slug}`);
      const p = data.product;
      const box = document.getElementById('quickViewContent');
      box.innerHTML = `
        <div class="pdp-grid" style="gap:28px;">
          <div class="pdp-main-img"><img src="${this.esc(p.primary_image)}" alt="${this.esc(p.name)}"></div>
          <div>
            <span class="product-cat-label">${this.esc(p.category_name)}</span>
            <h2 style="font-size:2rem;margin:6px 0 12px;">${this.esc(p.name)}</h2>
            <div style="margin-bottom:14px;">
              <span style="font-size:1.35rem;font-weight:700;">${this.money(p.effective_price)}</span>
              ${p.sale_price && p.sale_price < p.price ? `<span class="price-old">${this.money(p.price)}</span>` : ''}
            </div>
            <p style="color:var(--color-text-muted);font-size:.92rem;margin-bottom:18px;">${this.esc(p.short_description || p.description)}</p>
            ${p.is_customizable ? `
              <div class="form-field">
                <label>Personalization / Name (Optional)</label>
                <input id="qvPersonalization" placeholder="${this.esc(p.customization_prompt || 'Enter name or custom note')}">
              </div>
            ` : ''}
            <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap;">
              <button class="btn btn-primary" style="flex:1;" onclick="Store.addQuickViewToCart('${this.esc(p.slug)}')">Add to Cart</button>
              <a href="/product/${this.esc(p.slug)}" class="btn btn-outline">Full Details</a>
            </div>
          </div>
        </div>
      `;
      this._qvProduct = p;
      document.getElementById('backdrop').classList.add('open');
      document.getElementById('quickViewModal').classList.add('open');
    } catch (e) {
      this.toast(e.message);
    }
  },

  addQuickViewToCart() {
    if (!this._qvProduct) return;
    const pers = document.getElementById('qvPersonalization')?.value || '';
    this.closeAllOverlays();
    this.addToCart(this._qvProduct, { personalization_text: pers });
  },

  /* ---------- Global Search ---------- */
  async runGlobalSearch(term) {
    const out = document.getElementById('globalSearchResults');
    if (!out) return;
    if (!term || term.trim().length < 2) {
      out.innerHTML = `<p style="color:var(--color-text-muted);font-size:.9rem;">Type at least 2 characters to search handmade resin pieces...</p>`;
      return;
    }
    const data = await this.api(`/api/products?search=${encodeURIComponent(term)}&limit=8`);
    if (!data.products.length) {
      out.innerHTML = `<p style="color:var(--color-text-muted);">No creations matched "${this.esc(term)}".</p>`;
      return;
    }
    out.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px;">
      ${data.products.map(p => `
        <a href="/product/${this.esc(p.slug)}" style="display:flex;gap:12px;align-items:center;padding:10px;border-radius:12px;background:var(--color-white);border:1px solid var(--border-soft);">
          <img src="${this.esc(p.primary_image)}" style="width:56px;height:56px;border-radius:8px;object-fit:cover;">
          <div>
            <div style="font-weight:600;font-size:.88rem;">${this.esc(p.name)}</div>
            <div style="font-size:.82rem;color:var(--color-accent);">${this.money(p.effective_price)}</div>
          </div>
        </a>
      `).join('')}
    </div>`;
  },

  /* ---------- Page Renderers ---------- */
  checkoutStepperHTML(step) {
    const steps = [
      { n: 1, label: 'Shopping Bag' },
      { n: 2, label: 'Details & Payment' },
      { n: 3, label: 'Confirmation' },
    ];
    return `
      <div class="checkout-stepper rbu-reveal is-visible" aria-label="Checkout progress">
        ${steps.map((st, idx) => `
          <div class="checkout-step ${step > st.n ? 'done' : step === st.n ? 'active' : ''}">
            <span class="checkout-step-dot">${step > st.n ? '✓' : st.n}</span>
            <span>${st.label}</span>
          </div>
          ${idx < steps.length - 1 ? `<div class="checkout-step-line"><div class="checkout-step-line-fill" style="width:${step > st.n ? '100%' : '0%'};"></div></div>` : ''}
        `).join('')}
      </div>
    `;
  },

  async init() {
    this.resolveRouteFromPath();
    try {
      const boot = await this.api('/api/bootstrap');
      this.settings = boot.settings;
      this.categories = boot.categories;
      this.user = boot.user;
      this.wishlistIds = new Set(boot.wishlist_ids || []);
      this.hydrateStaticChrome();
      if (window.Motion) Motion.applySettings(this.settings);
      this.updateHeaderBadges();

      const allRes = await this.api('/api/products?limit=200');
      this.allProductsCache = allRes.products || [];

      const page = window.PAGE_ID || 'home';
      if (page === 'home') this.renderHomePage();
      else if (page === 'shop' || page === 'category' || page === 'customized') await this.renderCatalogPage(page);
      else if (page === 'product') await this.renderProductDetailPage(window.INITIAL_PRODUCT_SLUG);
      else if (page === 'cart') this.renderCartPage();
      else if (page === 'checkout') await this.renderCheckoutPage();
      else if (page === 'account') await this.renderAccountPage();
      else if (page === 'wishlist') await this.renderWishlistPage();
      else if (page === 'track') this.renderTrackPage();
      else if (page === 'about') this.renderAboutPage();
      else if (page === 'contact') this.renderContactPage();
      else if (page === 'policy') this.renderPolicyPage(window.INITIAL_POLICY_SLUG);

      if (window.Motion) {
        Motion.observeReveals(document.getElementById('pageRoot'));
        Motion.finishPageLoader();
      }
    } catch (err) {
      console.error(err);
      if (window.Motion) Motion.finishPageLoader();
    }
  },

  /* ---------- HOMEPAGE ---------- */
  renderHomePage() {
    const s = this.settings;
    const root = document.getElementById('pageRoot');
    const bestsellers = this.allProductsCache.filter(p => p.is_bestseller).slice(0, 8);
    const newest = [...this.allProductsCache].slice(0, 8);
    const personalized = this.allProductsCache.filter(p => p.is_customizable).slice(0, 4);

    let html = `
      <!-- A. Hero Banner -->
      <section class="hero-section">
        <img class="hero-bg" src="${this.esc(s.hero_image || '/static/images/hero-banner.jpg')}" alt="${this.esc(s.site_name)} handmade resin art">
        <div class="hero-overlay"></div>
        <div class="container">
          <div class="hero-content">
            <span class="hero-badge">${this.esc(s.hero_badge || 'ARTISANAL HANDMADE STUDIO')}</span>
            <h1 class="hero-title">${this.esc(s.hero_heading || 'Beautifully Handmade, Personally Yours.')}</h1>
            <p class="hero-subtitle">${this.esc(s.hero_subtitle || 'Discover unique resin creations, personalized keepsakes and thoughtful gifts made with love.')}</p>
            <div class="hero-cta">
              <a href="${this.esc(s.hero_btn_primary_link || '/shop')}" class="btn btn-primary">${this.esc(s.hero_btn_primary_text || 'SHOP NOW')}</a>
              <a href="${this.esc(s.hero_btn_secondary_link || '/#categories')}" class="btn btn-outline">${this.esc(s.hero_btn_secondary_text || 'EXPLORE COLLECTION')}</a>
            </div>
          </div>
        </div>
      </section>
    `;

    if (s.show_categories !== 'false') {
      html += `
        <!-- B. Shop By Categories -->
        <section id="categories" class="section">
          <div class="container">
            <div class="section-head">
              <div class="section-kicker">Curated Collections</div>
              <h2 class="section-title">${this.esc(s.heading_categories || 'Shop By Categories')}</h2>
              <p class="section-subtitle">${this.esc(s.subtitle_categories || '')}</p>
            </div>
            <div class="category-grid">
              ${this.categories.map(c => `
                <a href="/category/${this.esc(c.slug)}" class="category-card rbu-reveal">
                  <div class="category-img-wrap">
                    <img src="${this.esc(c.image_url)}" alt="${this.esc(c.name)}" onerror="this.onerror=null;this.src='/static/images/cat-jewellery.jpg';">
                  </div>
                  <div class="category-body">
                    <div class="category-name">${this.esc(c.name)}</div>
                    <span class="category-cta">Explore →</span>
                  </div>
                </a>
              `).join('')}
            </div>
          </div>
        </section>
      `;
    }

    if (s.show_bestsellers !== 'false') {
      html += `
        <!-- C. Best Sellers -->
        <section class="section section-surface">
          <div class="container">
            <div class="section-head">
              <div class="section-kicker">Most Adored</div>
              <h2 class="section-title">${this.esc(s.heading_bestsellers || 'Best Sellers')}</h2>
              <p class="section-subtitle">${this.esc(s.subtitle_bestsellers || '')}</p>
            </div>
            <div class="product-grid">${bestsellers.map(p => this.productCardHTML(p)).join('')}</div>
            <div style="text-align:center;margin-top:38px;">
              <a href="/shop?bestseller=true" class="btn btn-outline">View All Best Sellers</a>
            </div>
          </div>
        </section>
      `;
    }

    if (s.show_new_arrivals !== 'false') {
      html += `
        <!-- D. New Arrivals -->
        <section class="section">
          <div class="container">
            <div class="section-head">
              <div class="section-kicker">Fresh From The Studio</div>
              <h2 class="section-title">${this.esc(s.heading_new_arrivals || 'New Arrivals')}</h2>
              <p class="section-subtitle">${this.esc(s.subtitle_new_arrivals || '')}</p>
            </div>
            <div class="product-grid">${newest.map(p => this.productCardHTML(p)).join('')}</div>
          </div>
        </section>
      `;
    }

    if (s.show_personalized !== 'false') {
      html += `
        <!-- E. Personalized Gifts -->
        <section class="section">
          <div class="container">
            <div class="personalized-banner">
              <div>
                <div class="section-kicker">Bespoke Personalization</div>
                <h2 class="section-title" style="margin-bottom:14px;">${this.esc(s.heading_personalized || 'Made Just For You')}</h2>
                <p style="color:var(--color-text-muted);margin-bottom:24px;">${this.esc(s.subtitle_personalized || '')}</p>
                <div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:26px;">
                  <span class="badge badge-custom">Custom Name Keychains</span>
                  <span class="badge badge-custom">Nikah & Baby Plaques</span>
                  <span class="badge badge-custom">Monogrammed Jewellery</span>
                  <span class="badge badge-custom">Wedding Rose Preservation</span>
                </div>
                <a href="/customized-gifts" class="btn btn-primary">Customize Your Gift</a>
              </div>
              <div class="personalized-collage">
                ${personalized.map(p => `
                  <a href="/product/${this.esc(p.slug)}">
                    <img src="${this.esc(p.primary_image)}" alt="${this.esc(p.name)}" loading="lazy">
                  </a>
                `).join('')}
              </div>
            </div>
          </div>
        </section>
      `;
    }

    if (s.show_why_us !== 'false') {
      const pillars = [
        ['♡', 'Handmade With Love', 'Every single piece is hand-poured, cured, and finished by artisans.'],
        ['✦', 'Unique Personalized Designs', 'Add names, dates, Arabic calligraphy, and custom floral palettes.'],
        ['❖', 'Beautiful Gift Packaging', 'Arrives in ribbon-tied luxury ivory boxes ready for gifting.'],
        ['◈', 'Quality Craftsmanship', 'UV-resistant crystal resin and genuine 24k gold leaf accents.'],
        ['❀', 'Special Memories Preserved', 'Turn wedding roses and milestones into timeless keepsakes.'],
      ];
      html += `
        <!-- F. Why Choose Us -->
        <section class="section section-surface">
          <div class="container">
            <div class="section-head">
              <div class="section-kicker">Our Craftsmanship</div>
              <h2 class="section-title">${this.esc(s.heading_why_us || 'Why Choose Us')}</h2>
            </div>
            <div class="why-grid">
              ${pillars.map(([icon, title, desc]) => `
                <div class="why-card">
                  <div class="why-icon">${icon}</div>
                  <h3>${title}</h3>
                  <p>${desc}</p>
                </div>
              `).join('')}
            </div>
          </div>
        </section>
      `;
    }

    if (s.show_reviews !== 'false') {
      const reviews = [
        {
          name: 'Hira M.',
          city: 'Lahore',
          item: 'Pearl Geode Nikah Plaque',
          img: '/static/images/cat-nikah-plaques.jpg',
          text: 'The Nikah plaque exceeded every expectation. The pearl marbling and gold calligraphy looked breathtaking on our wedding stage.',
        },
        {
          name: 'Sana A.',
          city: 'Karachi',
          item: 'Personalized Glitter Letter Keychains',
          img: '/static/images/cat-keychains.jpg',
          text: 'Ordered customized name keychains as bridesmaid favors. The blush shimmer, real pressed flowers, and gift packaging felt so luxurious.',
        },
        {
          name: 'Zainab R.',
          city: 'Islamabad',
          item: 'Luminous Pearl Quran Rehal Set',
          img: '/static/images/cat-quran-rehal.jpg',
          text: 'Gifted the Quran Rehal set to my mother for Eid — it is truly an heirloom piece. Smooth edges, crystal finish, and careful delivery.',
        },
      ];
      html += `
        <!-- G. Customer Reviews -->
        <section class="section">
          <div class="container">
            <div class="section-head">
              <div class="section-kicker">Kind Words</div>
              <h2 class="section-title">${this.esc(s.heading_reviews || 'Customer Reviews')}</h2>
              <p class="section-subtitle">Illustrative client impressions paired with studio product previews</p>
            </div>
            <div class="reviews-grid">
              ${reviews.map(r => `
                <div class="review-card">
                  <div class="stars">★★★★★</div>
                  <p class="review-quote">"${r.text}"</p>
                  <div class="review-author">
                    <img class="review-thumb" src="${r.img}" alt="${r.item} studio preview">
                    <div>
                      <div style="font-weight:700;font-size:.9rem;">${r.name} • ${r.city}</div>
                      <div style="font-size:.78rem;color:var(--color-text-muted);">${r.item}</div>
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </section>
      `;
    }

    if (s.show_instagram !== 'false') {
      const gallery = [
        '/static/images/cat-jewellery.jpg',
        '/static/images/cat-keychains.jpg',
        '/static/images/cat-nikah-plaques.jpg',
        '/static/images/cat-resin-diaries.jpg',
        '/static/images/cat-rose-preservation.jpg',
        '/static/images/cat-eid-hampers.jpg',
      ];
      html += `
        <!-- H. Instagram Gallery -->
        <section class="section section-surface">
          <div class="container">
            <div class="section-head">
              <div class="section-kicker">@resinbyunze</div>
              <h2 class="section-title">${this.esc(s.heading_instagram || 'From Our Studio Gallery')}</h2>
            </div>
            <div class="insta-grid">
              ${gallery.map((g, i) => `
                <a href="${this.esc(s.social_instagram || '#')}" target="_blank" rel="noopener" class="insta-tile">
                  <img src="${g}" alt="RESINBYUNZE handmade resin gallery ${i + 1}" loading="lazy">
                  <div class="insta-overlay">VIEW STUDIO</div>
                </a>
              `).join('')}
            </div>
          </div>
        </section>
      `;
    }

    if (s.show_newsletter !== 'false') {
      html += `
        <!-- I. Newsletter -->
        <section class="section">
          <div class="container">
            <div class="newsletter-box">
              <div class="section-kicker" style="color:var(--color-primary);">Studio Newsletter</div>
              <h2 class="section-title">${this.esc(s.heading_newsletter || 'Join The RESINBYUNZE Circle')}</h2>
              <p>${this.esc(s.subtitle_newsletter || '')}</p>
              <form class="newsletter-form" onsubmit="Store.submitNewsletter(event)">
                <input id="newsletterEmail" type="email" required placeholder="Enter your email address">
                <button type="submit" class="btn btn-blush">Subscribe</button>
              </form>
            </div>
          </div>
        </section>
      `;
    }

    root.innerHTML = html;
    if (window.Motion) {
      Motion.decorateHero(root.querySelector('.hero-section'));
      root.querySelectorAll('.section-head, .personalized-banner, .why-card, .review-card, .insta-tile, .newsletter-box').forEach(el => el.classList.add('rbu-reveal'));
    }
  },

  async submitNewsletter(e) {
    e.preventDefault();
    const input = document.getElementById('newsletterEmail');
    try {
      const res = await this.api('/api/newsletter', {
        method: 'POST',
        body: JSON.stringify({ email: input.value }),
      });
      this.toast(res.message);
      input.value = '';
    } catch (err) {
      this.toast(err.message);
    }
  },

  /* ---------- SHOP / CATEGORY / CUSTOMIZED CATALOG ---------- */
  async renderCatalogPage(mode) {
    const root = document.getElementById('pageRoot');
    const urlParams = new URLSearchParams(window.location.search);
    const catSlug = mode === 'category' ? window.INITIAL_CATEGORY_SLUG : (urlParams.get('category') || '');
    const activeCat = this.categories.find(c => c.slug === catSlug) ||
      this.categories.flatMap(c => c.subcategories || []).find(s => s.slug === catSlug);
    const parentJewellery = this.categories.find(c => c.slug === 'resin-jewellery');
    const showJewellerySubs = activeCat && (activeCat.slug === 'resin-jewellery' || activeCat.parent_id === parentJewellery?.id);

    const bannerTitle = mode === 'customized'
      ? 'Made Just For You — Customized Gifts'
      : (activeCat ? activeCat.name : 'Shop All Handmade Creations');
    const bannerDesc = mode === 'customized'
      ? 'Personalize your resin keepsakes with custom names, dates, initials, and colors.'
      : (activeCat ? activeCat.description : 'Explore our full collection of handmade resin jewellery, plaques, home decor, and curated gift sets.');
    const bannerImg = activeCat?.banner_url || this.settings.hero_image || '/static/images/hero-banner.jpg';

    root.innerHTML = `
      <section class="page-banner">
        <img class="page-banner-bg" src="${this.esc(bannerImg)}" alt="${this.esc(bannerTitle)}">
        <div class="container page-banner-content">
          <div class="section-kicker">RESINBYUNZE Collection</div>
          <h1 class="section-title" style="font-size:clamp(2.2rem,4vw,3.3rem);">${this.esc(bannerTitle)}</h1>
          <p class="section-subtitle">${this.esc(bannerDesc)}</p>
          ${showJewellerySubs && parentJewellery?.subcategories?.length ? `
            <div class="subcat-pills">
              <a href="/category/resin-jewellery" class="subcat-pill ${activeCat.slug === 'resin-jewellery' ? 'active' : ''}">All Jewellery</a>
              ${parentJewellery.subcategories.map(sc => `
                <a href="/category/${this.esc(sc.slug)}" class="subcat-pill ${activeCat.slug === sc.slug ? 'active' : ''}">${this.esc(sc.name)}</a>
              `).join('')}
            </div>
          ` : ''}
        </div>
      </section>

      <section class="section" style="padding-top:42px;">
        <div class="container">
          <div class="shop-toolbar">
            <div class="filter-group">
              <input id="fSearch" class="input-control" placeholder="Search products..." value="${this.esc(urlParams.get('search') || '')}" oninput="Store.applyCatalogFilters()">
              ${mode !== 'category' ? `
                <select id="fCategory" class="select-control" onchange="Store.applyCatalogFilters()">
                  <option value="">All Categories</option>
                  ${this.categories.map(c => `<option value="${this.esc(c.slug)}" ${catSlug === c.slug ? 'selected' : ''}>${this.esc(c.name)}</option>`).join('')}
                </select>
              ` : ''}
              <input id="fMinPrice" type="number" class="input-control" style="width:110px;" placeholder="Min Price" oninput="Store.applyCatalogFilters()">
              <input id="fMaxPrice" type="number" class="input-control" style="width:110px;" placeholder="Max Price" oninput="Store.applyCatalogFilters()">
              <label style="display:inline-flex;align-items:center;gap:6px;font-size:.86rem;cursor:pointer;">
                <input id="fBestseller" type="checkbox" ${urlParams.get('bestseller') === 'true' ? 'checked' : ''} onchange="Store.applyCatalogFilters()"> Best Sellers
              </label>
            </div>
            <div class="filter-group">
              <span id="catalogCount" style="font-size:.84rem;color:var(--color-text-muted);"></span>
              <select id="fSort" class="select-control" onchange="Store.applyCatalogFilters()">
                <option value="newest">Sort: Newest</option>
                <option value="popularity">Sort: Popularity</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>
          </div>
          <div id="catalogGrid" class="product-grid"></div>
        </div>
      </section>
    `;
    this._catalogMode = mode;
    this._fixedCategorySlug = mode === 'category' ? catSlug : '';
    await this.applyCatalogFilters();
  },

  async applyCatalogFilters() {
    const params = new URLSearchParams();
    const search = document.getElementById('fSearch')?.value?.trim();
    const cat = this._fixedCategorySlug || document.getElementById('fCategory')?.value || '';
    const minP = document.getElementById('fMinPrice')?.value;
    const maxP = document.getElementById('fMaxPrice')?.value;
    const best = document.getElementById('fBestseller')?.checked;
    const sort = document.getElementById('fSort')?.value || 'newest';

    if (search) params.set('search', search);
    if (cat) params.set('category', cat);
    if (minP) params.set('min_price', minP);
    if (maxP) params.set('max_price', maxP);
    if (best) params.set('bestseller', 'true');
    if (this._catalogMode === 'customized') params.set('customizable', 'true');
    params.set('sort', sort);

    const data = await this.api(`/api/products?${params.toString()}`);
    const grid = document.getElementById('catalogGrid');
    const countEl = document.getElementById('catalogCount');
    if (countEl) countEl.textContent = `${data.total} creation${data.total === 1 ? '' : 's'}`;
    if (!data.products.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:64px 20px;background:var(--color-white);border-radius:16px;border:1px solid var(--border-soft);">
        <h3 style="font-size:1.7rem;margin-bottom:8px;">No creations found</h3>
        <p style="color:var(--color-text-muted);">Try clearing your filters or exploring another category.</p>
      </div>`;
      return;
    }
    grid.innerHTML = data.products.map(p => this.productCardHTML(p)).join('');
    if (window.Motion) Motion.observeReveals(grid);
  },

  /* ---------- PRODUCT DETAILS PAGE ---------- */
  async renderProductDetailPage(slug) {
    const root = document.getElementById('pageRoot');
    try {
      const data = await this.api(`/api/products/${slug}`);
      const p = data.product;
      this._activeProduct = p;
      this._pdpQty = 1;
      this._pdpColor = p.colors?.[0]?.name || '';
      this._pdpSize = p.sizes?.[0] || '';
      const wished = this.wishlistIds.has(p.id);

      root.innerHTML = `
        <section class="section" style="padding-top:36px;">
          <div class="container">
            <nav style="font-size:.84rem;color:var(--color-text-muted);margin-bottom:24px;">
              <a href="/">Home</a> / <a href="/category/${this.esc(p.category_slug)}">${this.esc(p.category_name)}</a> / <span style="color:var(--color-text);">${this.esc(p.name)}</span>
            </nav>
            <div class="pdp-grid">
              <div>
                <div class="pdp-main-img">
                  <img id="pdpMainImg" src="${this.esc(p.primary_image)}" alt="${this.esc(p.name)}">
                </div>
                ${p.images.length > 1 ? `
                  <div class="pdp-thumbs">
                    ${p.images.map((im, idx) => `
                      <div class="pdp-thumb ${idx === 0 ? 'active' : ''}" onclick="Store.switchPdpImg('${this.esc(im.image_url)}', this)">
                        <img src="${this.esc(im.image_url)}" alt="${this.esc(im.alt_text || p.name)}">
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </div>

              <div>
                <span class="product-cat-label">${this.esc(p.category_name)}${p.subcategory_name ? ` • ${this.esc(p.subcategory_name)}` : ''}</span>
                <h1 style="font-size:clamp(2rem,3.4vw,2.8rem);margin:6px 0 12px;">${this.esc(p.name)}</h1>
                <div style="display:flex;align-items:center;gap:12px;margin-bottom:18px;">
                  <span style="font-size:1.6rem;font-weight:700;">${this.money(p.effective_price)}</span>
                  ${p.sale_price && p.sale_price < p.price ? `<span class="price-old" style="font-size:1.1rem;">${this.money(p.price)}</span><span class="badge badge-sale">Save ${p.discount_percent}%</span>` : ''}
                </div>
                <p style="color:var(--color-text-muted);margin-bottom:20px;line-height:1.75;">${this.esc(p.description || p.short_description)}</p>
                <div style="font-size:.84rem;margin-bottom:18px;color:${p.stock > 0 ? '#1C7C42' : '#B42318'};font-weight:600;">
                  ${p.stock > 0 ? `✓ In Stock (${p.stock} available) • SKU: ${this.esc(p.sku)}` : 'Currently Out of Stock'}
                </div>

                ${p.colors?.length ? `
                  <div style="margin-bottom:18px;">
                    <label style="font-size:.82rem;font-weight:600;text-transform:uppercase;letter-spacing:.08em;">Color Palette</label>
                    <div class="swatch-row">
                      ${p.colors.map((c, idx) => `
                        <button type="button" class="color-swatch ${idx === 0 ? 'active' : ''}" onclick="Store.selectPdpColor('${this.esc(c.name)}', this)">
                          <span class="swatch-dot" style="background:${this.esc(c.hex || '#E8B4BC')};"></span>
                          ${this.esc(c.name)}
                        </button>
                      `).join('')}
                    </div>
                  </div>
                ` : ''}

                ${p.sizes?.length ? `
                  <div style="margin-bottom:18px;">
                    <label style="font-size:.82rem;font-weight:600;text-transform:uppercase;letter-spacing:.08em;">Size / Option</label>
                    <div class="size-row">
                      ${p.sizes.map((sz, idx) => `
                        <button type="button" class="size-pill ${idx === 0 ? 'active' : ''}" onclick="Store.selectPdpSize('${this.esc(sz)}', this)">${this.esc(sz)}</button>
                      `).join('')}
                    </div>
                  </div>
                ` : ''}

                ${p.is_customizable ? `
                  <div class="personalize-box">
                    <div style="font-family:var(--font-heading);font-size:1.3rem;font-weight:600;margin-bottom:10px;">✦ Personalize Your Piece</div>
                    <div class="form-field">
                      <label>Name / Initials / Date</label>
                      <input id="pdpPersonalization" placeholder="${this.esc(p.customization_prompt || 'Enter name, initials, or date')}">
                    </div>
                    <div class="form-field" style="margin-bottom:0;">
                      <label>Custom Instructions (Optional)</label>
                      <textarea id="pdpInstructions" rows="2" placeholder="Flower colors, gold/silver foil preference, gift card note..."></textarea>
                    </div>
                  </div>
                ` : ''}

                <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:22px;">
                  <div class="qty-control">
                    <button type="button" onclick="Store.changePdpQty(-1)">−</button>
                    <span id="pdpQtyVal">1</span>
                    <button type="button" onclick="Store.changePdpQty(1)">+</button>
                  </div>
                  <button type="button" class="btn btn-primary" style="flex:1;" ${p.stock <= 0 ? 'disabled' : ''} onclick="Store.pdpAddToCart(false)">Add to Cart</button>
                  <button type="button" class="btn btn-blush" ${p.stock <= 0 ? 'disabled' : ''} onclick="Store.pdpAddToCart(true)">Buy Now</button>
                  <button type="button" class="icon-btn" style="border:1px solid var(--border-soft);${wished ? 'background:var(--color-primary-dark);color:#fff;' : ''}" onclick="Store.toggleWishlist(${p.id}, this)" title="Add to Wishlist">♡</button>
                </div>
              </div>
            </div>

            ${data.related?.length ? `
              <div style="margin-top:78px;">
                <div class="section-head">
                  <div class="section-kicker">You May Also Love</div>
                  <h2 class="section-title">Related Creations</h2>
                </div>
                <div class="product-grid">${data.related.map(r => this.productCardHTML(r)).join('')}</div>
              </div>
            ` : ''}
          </div>
        </section>
      `;
    } catch (e) {
      root.innerHTML = `<section class="section"><div class="container" style="text-align:center;"><h1>Product Not Found</h1><p style="margin:12px 0 24px;color:var(--color-text-muted);">${this.esc(e.message)}</p><a href="/shop" class="btn btn-primary">Return to Shop</a></div></section>`;
    }
  },

  switchPdpImg(url, el) {
    document.getElementById('pdpMainImg').src = url;
    document.querySelectorAll('.pdp-thumb').forEach(t => t.classList.remove('active'));
    el.classList.add('active');
  },
  selectPdpColor(name, el) {
    this._pdpColor = name;
    document.querySelectorAll('.color-swatch').forEach(b => b.classList.remove('active'));
    el.classList.add('active');
  },
  selectPdpSize(size, el) {
    this._pdpSize = size;
    document.querySelectorAll('.size-pill').forEach(b => b.classList.remove('active'));
    el.classList.add('active');
  },
  changePdpQty(delta) {
    this._pdpQty = Math.max(1, (this._pdpQty || 1) + delta);
    document.getElementById('pdpQtyVal').textContent = this._pdpQty;
  },
  pdpAddToCart(buyNow) {
    if (!this._activeProduct) return;
    this.addToCart(this._activeProduct, {
      quantity: this._pdpQty || 1,
      selected_color: this._pdpColor,
      selected_size: this._pdpSize,
      personalization_text: document.getElementById('pdpPersonalization')?.value || '',
      custom_instructions: document.getElementById('pdpInstructions')?.value || '',
      openDrawer: !buyNow,
    });
    if (buyNow) window.location.href = '/checkout';
  },

  /* ---------- CART PAGE ---------- */
  renderCartPage() {
    const root = document.getElementById('pageRoot');
    const sub = this.cartSubtotal();
    const disc = this.appliedCoupon ? this.appliedCoupon.discount_amount : 0;
    const ship = this.computeShipping(sub - disc);
    const total = Math.max(0, sub - disc + ship);

    if (!this.cart.length) {
      root.innerHTML = `<section class="section"><div class="container" style="text-align:center;max-width:520px;">
        <h1 class="section-title">Your Shopping Bag is Empty</h1>
        <p style="color:var(--color-text-muted);margin:12px 0 26px;">Discover handmade resin jewellery, custom name keychains, and luxury gifts.</p>
        <a href="/shop" class="btn btn-primary">Explore Collection</a>
      </div></section>`;
      return;
    }

    root.innerHTML = `
      <section class="section" style="padding-top:42px;">
        <div class="container">
          ${this.checkoutStepperHTML(1)}
          <h1 class="section-title" style="margin-bottom:28px;">Shopping Bag</h1>
          <div class="two-col-layout">
            <div class="card-panel">
              ${this.cart.map(i => `
                <div style="display:flex;gap:16px;padding-bottom:18px;margin-bottom:18px;border-bottom:1px solid var(--border-soft);align-items:center;">
                  <img src="${this.esc(i.image)}" style="width:92px;height:92px;border-radius:12px;object-fit:cover;">
                  <div style="flex:1;">
                    <a href="/product/${this.esc(i.slug)}" style="font-family:var(--font-heading);font-size:1.3rem;font-weight:600;">${this.esc(i.name)}</a>
                    <div style="font-size:.82rem;color:var(--color-text-muted);margin:4px 0;">
                      ${i.selected_color ? `Color: ${this.esc(i.selected_color)}` : ''} ${i.selected_size ? `• ${this.esc(i.selected_size)}` : ''}
                    </div>
                    ${i.personalization_text ? `<div style="font-size:.82rem;color:var(--color-accent);">Personalization: "${this.esc(i.personalization_text)}"</div>` : ''}
                    ${i.custom_instructions ? `<div style="font-size:.78rem;color:var(--color-text-muted);">Notes: ${this.esc(i.custom_instructions)}</div>` : ''}
                    <div style="display:flex;align-items:center;gap:14px;margin-top:10px;">
                      <div class="qty-control">
                        <button onclick="Store.updateCartQty('${this.esc(i.key)}', -1)">−</button>
                        <span>${i.quantity}</span>
                        <button onclick="Store.updateCartQty('${this.esc(i.key)}', 1)">+</button>
                      </div>
                      <button onclick="Store.removeFromCart('${this.esc(i.key)}')" style="font-size:.82rem;color:#B42318;">Remove</button>
                    </div>
                  </div>
                  <div style="font-weight:700;font-size:1.05rem;">${this.money(i.unit_price * i.quantity)}</div>
                </div>
              `).join('')}
            </div>

            <div class="card-panel">
              <h2 style="font-size:1.6rem;margin-bottom:18px;">Order Summary</h2>
              <div style="display:flex;gap:8px;margin-bottom:18px;">
                <input id="cartCouponInput" class="input-control" style="flex:1;" placeholder="Coupon code (e.g. WELCOME10)" value="${this.esc(this.appliedCoupon?.code || '')}">
                <button class="btn btn-outline btn-sm" onclick="Store.applyCouponCode('cartCouponInput')">Apply</button>
              </div>
              <div style="display:flex;justify-content:space-between;margin-bottom:10px;"><span>Subtotal</span><span>${this.money(sub)}</span></div>
              ${disc > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:10px;color:#1C7C42;"><span>Discount (${this.esc(this.appliedCoupon.code)})</span><span>−${this.money(disc)}</span></div>` : ''}
              <div style="display:flex;justify-content:space-between;margin-bottom:14px;"><span>Shipping</span><span>${ship === 0 ? 'FREE' : this.money(ship)}</span></div>
              <div style="display:flex;justify-content:space-between;padding-top:14px;border-top:1px solid var(--border-soft);font-size:1.2rem;font-weight:700;margin-bottom:22px;">
                <span>Total</span><span>${this.money(total)}</span>
              </div>
              <a href="/checkout" class="btn btn-primary btn-block">Proceed to Checkout</a>
            </div>
          </div>
        </div>
      </section>
    `;
  },

  async applyCouponCode(inputId) {
    const code = document.getElementById(inputId)?.value?.trim();
    if (!code) return;
    try {
      const res = await this.api('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code, subtotal: this.cartSubtotal() }),
      });
      this.appliedCoupon = res;
      this.toast(res.message);
      if (window.PAGE_ID === 'cart') this.renderCartPage();
      if (window.PAGE_ID === 'checkout') this.renderCheckoutPage();
    } catch (e) {
      this.appliedCoupon = null;
      this.toast(e.message);
    }
  },

  /* ---------- CHECKOUT PAGE ---------- */
  async renderCheckoutPage() {
    const root = document.getElementById('pageRoot');
    if (!this.cart.length) {
      root.innerHTML = `<section class="section"><div class="container" style="text-align:center;">
        <h1 class="section-title">Your Bag is Empty</h1>
        <p style="margin:12px 0 24px;color:var(--color-text-muted);">Add handmade pieces before checking out.</p>
        <a href="/shop" class="btn btn-primary">Shop Now</a>
      </div></section>`;
      return;
    }

    let defaultAddr = null;
    if (this.user) {
      try {
        const ad = await this.api('/api/account/addresses');
        defaultAddr = ad.addresses?.find(a => a.is_default) || ad.addresses?.[0] || null;
      } catch (_) {}
    }

    const s = this.settings;
    const methods = [];
    if (s.payment_cod_enabled === 'true') methods.push({ id: 'cod', label: s.payment_cod_label || 'Cash on Delivery', desc: 'Pay in cash upon delivery of your handmade order.' });
    if (s.payment_bank_enabled === 'true') methods.push({ id: 'bank_transfer', label: s.payment_bank_label || 'Direct Bank Transfer', desc: s.payment_bank_details || '' });
    if (s.payment_online_enabled === 'true' && s.payment_online_provider) {
      methods.push({ id: 'online', label: `Online Payment (${s.payment_online_provider})`, desc: s.payment_online_instructions || 'Configured online gateway payment.' });
    }

    const sub = this.cartSubtotal();
    const disc = this.appliedCoupon ? this.appliedCoupon.discount_amount : 0;
    const ship = this.computeShipping(sub - disc);
    const total = Math.max(0, sub - disc + ship);

    root.innerHTML = `
      <section class="section" style="padding-top:42px;">
        <div class="container">
          ${this.checkoutStepperHTML(2)}
          <h1 class="section-title" style="margin-bottom:28px;">Checkout</h1>
          <form class="two-col-layout" onsubmit="Store.placeOrder(event)">
            <div class="card-panel">
              <h2 style="font-size:1.55rem;margin-bottom:18px;">Customer & Delivery Information</h2>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
                <div class="form-field"><label>Full Name *</label><input name="customer_name" required value="${this.esc(defaultAddr?.recipient_name || this.user?.full_name || '')}"></div>
                <div class="form-field"><label>Email Address *</label><input name="customer_email" type="email" required value="${this.esc(this.user?.email || '')}"></div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
                <div class="form-field"><label>Phone / WhatsApp *</label><input name="customer_phone" required value="${this.esc(defaultAddr?.phone || this.user?.phone || '')}"></div>
                <div class="form-field"><label>City *</label><input name="city" required value="${this.esc(defaultAddr?.city || '')}"></div>
              </div>
              <div class="form-field"><label>Delivery Street Address *</label><input name="shipping_address" required value="${this.esc(defaultAddr?.street_address || '')}"></div>
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;">
                <div class="form-field"><label>State / Province</label><input name="state" value="${this.esc(defaultAddr?.state || '')}"></div>
                <div class="form-field"><label>Postal Code</label><input name="postal_code" value="${this.esc(defaultAddr?.postal_code || '')}"></div>
                <div class="form-field"><label>Country</label><input name="country" value="${this.esc(defaultAddr?.country || 'Pakistan')}"></div>
              </div>
              <div class="form-field"><label>Order / Gift Note (Optional)</label><textarea name="notes" rows="2" placeholder="Delivery instructions or gift wrapping message..."></textarea></div>

              <h2 style="font-size:1.55rem;margin:26px 0 14px;">Payment Method</h2>
              <div style="display:flex;flex-direction:column;gap:12px;">
                ${methods.length ? methods.map((m, i) => `
                  <label style="display:flex;gap:12px;padding:14px;border-radius:12px;border:1.5px solid var(--border-soft);cursor:pointer;background:var(--color-bg);">
                    <input type="radio" name="payment_method" value="${m.id}" ${i === 0 ? 'checked' : ''} style="margin-top:4px;">
                    <div>
                      <div style="font-weight:600;">${this.esc(m.label)}</div>
                      <div style="font-size:.82rem;color:var(--color-text-muted);margin-top:2px;">${this.esc(m.desc)}</div>
                    </div>
                  </label>
                `).join('') : `<p style="color:#B42318;">No payment methods are currently enabled by the store administrator.</p>`}
              </div>
            </div>

            <div class="card-panel">
              <h2 style="font-size:1.55rem;margin-bottom:16px;">Order Summary</h2>
              <div style="max-height:280px;overflow-y:auto;margin-bottom:16px;">
                ${this.cart.map(i => `
                  <div style="display:flex;gap:12px;margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid var(--border-soft);">
                    <img src="${this.esc(i.image)}" style="width:54px;height:54px;border-radius:8px;object-fit:cover;">
                    <div style="flex:1;font-size:.86rem;">
                      <div style="font-weight:600;">${this.esc(i.name)} × ${i.quantity}</div>
                      ${i.personalization_text ? `<div style="font-size:.76rem;color:var(--color-accent);">Custom: ${this.esc(i.personalization_text)}</div>` : ''}
                    </div>
                    <div style="font-weight:600;">${this.money(i.unit_price * i.quantity)}</div>
                  </div>
                `).join('')}
              </div>

              <div style="display:flex;gap:8px;margin-bottom:18px;">
                <input id="checkoutCouponInput" class="input-control" style="flex:1;" placeholder="Coupon code" value="${this.esc(this.appliedCoupon?.code || '')}">
                <button type="button" class="btn btn-outline btn-sm" onclick="Store.applyCouponCode('checkoutCouponInput')">Apply</button>
              </div>

              <div style="display:flex;justify-content:space-between;margin-bottom:8px;"><span>Subtotal</span><span>${this.money(sub)}</span></div>
              ${disc > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:8px;color:#1C7C42;"><span>Discount</span><span>−${this.money(disc)}</span></div>` : ''}
              <div style="display:flex;justify-content:space-between;margin-bottom:12px;"><span>Shipping</span><span>${ship === 0 ? 'FREE' : this.money(ship)}</span></div>
              <div style="display:flex;justify-content:space-between;padding-top:12px;border-top:1px solid var(--border-soft);font-size:1.2rem;font-weight:700;margin-bottom:22px;">
                <span>Total</span><span>${this.money(total)}</span>
              </div>
              <button type="submit" id="placeOrderBtn" class="btn btn-primary btn-block" ${methods.length ? '' : 'disabled'}>Place Order</button>
            </div>
          </form>
        </div>
      </section>
    `;
  },

  async placeOrder(e) {
    e.preventDefault();
    const btn = document.getElementById('placeOrderBtn');
    btn.disabled = true;
    btn.textContent = 'Placing Order...';
    const fd = new FormData(e.target);
    const payload = {
      customer_name: fd.get('customer_name'),
      customer_email: fd.get('customer_email'),
      customer_phone: fd.get('customer_phone'),
      shipping_address: fd.get('shipping_address'),
      city: fd.get('city'),
      state: fd.get('state') || '',
      postal_code: fd.get('postal_code') || '',
      country: fd.get('country') || 'Pakistan',
      payment_method: fd.get('payment_method') || 'cod',
      coupon_code: this.appliedCoupon?.code || '',
      notes: fd.get('notes') || '',
      items: this.cart.map(i => ({
        product_id: i.product_id,
        quantity: i.quantity,
        selected_color: i.selected_color,
        selected_size: i.selected_size,
        personalization_text: i.personalization_text,
        custom_instructions: i.custom_instructions,
      })),
    };
    try {
      const res = await this.api('/api/orders', { method: 'POST', body: JSON.stringify(payload) });
      this.cart = [];
      this.appliedCoupon = null;
      this.saveCart();
      document.getElementById('pageRoot').innerHTML = `
        <section class="section">
          <div class="container" style="max-width:640px;">
            ${this.checkoutStepperHTML(3)}
            <div class="card-panel" style="text-align:center;padding:48px 32px;">
              <div style="width:64px;height:64px;border-radius:50%;background:#E3F7EA;color:#1C7C42;display:flex;align-items:center;justify-content:center;font-size:1.8rem;margin:0 auto 18px;">✓</div>
              <h1 class="section-title">Thank You For Your Order!</h1>
              <p style="color:var(--color-text-muted);margin:10px 0 22px;">Your handmade pieces are now queued at the RESINBYUNZE studio.</p>
              <div style="background:var(--color-surface);padding:18px;border-radius:12px;margin-bottom:22px;">
                <div style="font-size:.82rem;text-transform:uppercase;letter-spacing:.1em;color:var(--color-text-muted);">Order Number</div>
                <div style="font-size:1.5rem;font-weight:700;letter-spacing:.06em;margin-top:4px;">${this.esc(res.order_number)}</div>
                <div style="margin-top:8px;">Total: <strong>${this.money(res.total_amount)}</strong></div>
              </div>
              ${res.bank_details ? `<div style="text-align:left;background:#FFF9EE;border:1px solid var(--color-accent);padding:16px;border-radius:12px;margin-bottom:22px;font-size:.88rem;"><strong>Bank Transfer Instructions:</strong><br>${this.esc(res.bank_details)}</div>` : ''}
              <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
                <a href="/track-order?order=${encodeURIComponent(res.order_number)}" class="btn btn-primary">Track Order</a>
                <a href="/shop" class="btn btn-outline">Continue Shopping</a>
              </div>
            </div>
          </div>
        </section>
      `;
    } catch (err) {
      this.toast(err.message);
      btn.disabled = false;
      btn.textContent = 'Place Order';
    }
  },

  /* ---------- CUSTOMER ACCOUNT ---------- */
  async renderAccountPage(activeTab = 'profile') {
    const root = document.getElementById('pageRoot');
    if (!this.user) {
      root.innerHTML = `
        <section class="section">
          <div class="container" style="max-width:920px;">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:28px;">
              <div class="card-panel">
                <h2 style="font-size:1.8rem;margin-bottom:6px;">Welcome Back</h2>
                <p style="color:var(--color-text-muted);font-size:.9rem;margin-bottom:20px;">Sign in to view your orders, wishlist, and saved addresses.</p>
                <form onsubmit="Store.handleLogin(event)">
                  <div class="form-field"><label>Email</label><input name="email" type="email" required placeholder="ayesha@example.com"></div>
                  <div class="form-field"><label>Password</label><input name="password" type="password" required placeholder="••••••••"></div>
                  <button class="btn btn-primary btn-block">Sign In</button>
                </form>
              </div>
              <div class="card-panel">
                <h2 style="font-size:1.8rem;margin-bottom:6px;">Create Account</h2>
                <p style="color:var(--color-text-muted);font-size:.9rem;margin-bottom:20px;">Join RESINBYUNZE for faster checkout and order tracking.</p>
                <form onsubmit="Store.handleRegister(event)">
                  <div class="form-field"><label>Full Name</label><input name="full_name" required></div>
                  <div class="form-field"><label>Email</label><input name="email" type="email" required></div>
                  <div class="form-field"><label>Phone</label><input name="phone"></div>
                  <div class="form-field"><label>Password (min 6 chars)</label><input name="password" type="password" minlength="6" required></div>
                  <button class="btn btn-blush btn-block">Create Account</button>
                </form>
              </div>
            </div>
          </div>
        </section>
      `;
      return;
    }

    const tabs = [
      ['profile', 'My Profile'],
      ['orders', 'My Orders'],
      ['tracking', 'Order Tracking'],
      ['wishlist', 'My Wishlist'],
      ['addresses', 'Saved Addresses'],
      ['password', 'Change Password'],
    ];

    root.innerHTML = `
      <section class="section" style="padding-top:42px;">
        <div class="container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:26px;flex-wrap:wrap;gap:12px;">
            <div>
              <h1 class="section-title">Hello, ${this.esc(this.user.full_name)}</h1>
              <p style="color:var(--color-text-muted);">${this.esc(this.user.email)}</p>
            </div>
            ${this.user.role === 'admin' ? `<a href="/admin" class="btn btn-primary btn-sm">Open Admin Dashboard →</a>` : ''}
          </div>
          <div class="account-grid">
            <aside class="account-nav">
              ${tabs.map(([id, label]) => `<button class="account-nav-btn ${activeTab === id ? 'active' : ''}" onclick="Store.renderAccountPage('${id}')">${label}</button>`).join('')}
              <button class="account-nav-btn" style="color:#B42318;" onclick="Store.handleLogout()">Logout</button>
            </aside>
            <div id="accountTabPanel" class="card-panel">Loading...</div>
          </div>
        </div>
      </section>
    `;

    const panel = document.getElementById('accountTabPanel');
    if (activeTab === 'profile') {
      panel.innerHTML = `
        <h2 style="font-size:1.6rem;margin-bottom:18px;">My Profile</h2>
        <form style="max-width:460px;" onsubmit="Store.updateProfile(event)">
          <div class="form-field"><label>Full Name</label><input name="full_name" required value="${this.esc(this.user.full_name)}"></div>
          <div class="form-field"><label>Email</label><input value="${this.esc(this.user.email)}" disabled></div>
          <div class="form-field"><label>Phone</label><input name="phone" value="${this.esc(this.user.phone || '')}"></div>
          <button class="btn btn-primary btn-sm">Save Changes</button>
        </form>
      `;
    } else if (activeTab === 'orders') {
      const data = await this.api('/api/account/orders');
      if (!data.orders.length) {
        panel.innerHTML = `<h2 style="font-size:1.6rem;margin-bottom:10px;">My Orders</h2><p style="color:var(--color-text-muted);">You haven't placed any orders yet.</p>`;
      } else {
        panel.innerHTML = `<h2 style="font-size:1.6rem;margin-bottom:18px;">My Orders</h2>` + data.orders.map(o => `
          <div style="border:1px solid var(--border-soft);border-radius:14px;padding:18px;margin-bottom:16px;">
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
              <div><strong>${this.esc(o.order_number)}</strong> • <span style="font-size:.84rem;color:var(--color-text-muted);">${new Date(o.created_at).toLocaleDateString()}</span></div>
              <div><span class="status-pill status-${this.esc(o.status)}">${this.esc(o.status)}</span></div>
            </div>
            ${o.items.map(i => `<div style="font-size:.88rem;margin-bottom:4px;">${this.esc(i.product_name)} × ${i.quantity} — ${this.money(i.line_total)} ${i.personalization_text ? `<em style="color:var(--color-accent);">(${this.esc(i.personalization_text)})</em>` : ''}</div>`).join('')}
            <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border-soft);display:flex;justify-content:space-between;font-weight:700;">
              <span>Total</span><span>${this.money(o.total_amount)}</span>
            </div>
          </div>
        `).join('');
      }
    } else if (activeTab === 'tracking') {
      panel.innerHTML = `
        <h2 style="font-size:1.6rem;margin-bottom:14px;">Track Your Order</h2>
        <div style="display:flex;gap:10px;max-width:460px;margin-bottom:20px;">
          <input id="accTrackInput" class="input-control" style="flex:1;" placeholder="Enter Order Number (e.g. RBU-...)">
          <button class="btn btn-primary btn-sm" onclick="Store.lookupTracking('accTrackInput','accTrackResult')">Track</button>
        </div>
        <div id="accTrackResult"></div>
      `;
    } else if (activeTab === 'wishlist') {
      const data = await this.api('/api/account/wishlist');
      panel.innerHTML = `<h2 style="font-size:1.6rem;margin-bottom:18px;">My Wishlist</h2>` + (
        data.products.length
          ? `<div class="product-grid" style="grid-template-columns:repeat(auto-fill,minmax(210px,1fr));">${data.products.map(p => this.productCardHTML(p)).join('')}</div>`
          : `<p style="color:var(--color-text-muted);">Your wishlist is currently empty.</p>`
      );
    } else if (activeTab === 'addresses') {
      const data = await this.api('/api/account/addresses');
      panel.innerHTML = `
        <h2 style="font-size:1.6rem;margin-bottom:16px;">Saved Addresses</h2>
        <div style="display:grid;gap:12px;margin-bottom:24px;">
          ${data.addresses.map(a => `
            <div style="padding:14px;border-radius:12px;border:1px solid var(--border-soft);display:flex;justify-content:space-between;align-items:start;">
              <div>
                <strong>${this.esc(a.label)}</strong> ${a.is_default ? '<span class="badge badge-best" style="margin-left:6px;">Default</span>' : ''}
                <div style="font-size:.88rem;margin-top:4px;">${this.esc(a.recipient_name)} • ${this.esc(a.phone)}</div>
                <div style="font-size:.85rem;color:var(--color-text-muted);">${this.esc(a.street_address)}, ${this.esc(a.city)} ${this.esc(a.postal_code)}, ${this.esc(a.country)}</div>
              </div>
              <button style="color:#B42318;font-size:.82rem;" onclick="Store.deleteAddress(${a.id})">Delete</button>
            </div>
          `).join('') || '<p style="color:var(--color-text-muted);">No saved addresses yet.</p>'}
        </div>
        <h3 style="font-size:1.3rem;margin-bottom:12px;">Add New Address</h3>
        <form onsubmit="Store.addAddress(event)" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div class="form-field"><label>Label</label><input name="label" value="Home"></div>
          <div class="form-field"><label>Recipient Name *</label><input name="recipient_name" required></div>
          <div class="form-field"><label>Phone *</label><input name="phone" required></div>
          <div class="form-field"><label>City *</label><input name="city" required></div>
          <div class="form-field" style="grid-column:1/-1;"><label>Street Address *</label><input name="street_address" required></div>
          <div class="form-field"><label>State</label><input name="state"></div>
          <div class="form-field"><label>Postal Code</label><input name="postal_code"></div>
          <div style="grid-column:1/-1;"><button class="btn btn-primary btn-sm">Save Address</button></div>
        </form>
      `;
    } else if (activeTab === 'password') {
      panel.innerHTML = `
        <h2 style="font-size:1.6rem;margin-bottom:16px;">Change Password</h2>
        <form style="max-width:420px;" onsubmit="Store.changePassword(event)">
          <div class="form-field"><label>Current Password</label><input name="current_password" type="password" required></div>
          <div class="form-field"><label>New Password (min 6 chars)</label><input name="new_password" type="password" minlength="6" required></div>
          <button class="btn btn-primary btn-sm">Update Password</button>
        </form>
      `;
    }
  },

  async handleLogin(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await this.api('/api/auth/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) });
      this.user = res.user;
      this.toast('Signed in successfully');
      window.location.reload();
    } catch (err) { this.toast(err.message); }
  },

  async handleRegister(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await this.api('/api/auth/register', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) });
      this.user = res.user;
      this.toast('Account created! Welcome to RESINBYUNZE');
      window.location.reload();
    } catch (err) { this.toast(err.message); }
  },

  async handleLogout() {
    await this.api('/api/auth/logout', { method: 'POST' });
    window.location.href = '/';
  },

  async updateProfile(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await this.api('/api/auth/profile', { method: 'PUT', body: JSON.stringify(Object.fromEntries(fd)) });
      this.user = res.user;
      this.toast('Profile updated');
    } catch (err) { this.toast(err.message); }
  },

  async changePassword(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await this.api('/api/auth/password', { method: 'PUT', body: JSON.stringify(Object.fromEntries(fd)) });
      this.toast(res.message);
      e.target.reset();
    } catch (err) { this.toast(err.message); }
  },

  async addAddress(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await this.api('/api/account/addresses', { method: 'POST', body: JSON.stringify({ ...Object.fromEntries(fd), is_default: true }) });
      this.toast('Address saved');
      this.renderAccountPage('addresses');
    } catch (err) { this.toast(err.message); }
  },

  async deleteAddress(id) {
    await this.api(`/api/account/addresses/${id}`, { method: 'DELETE' });
    this.toast('Address removed');
    this.renderAccountPage('addresses');
  },

  /* ---------- WISHLIST PAGE ---------- */
  async renderWishlistPage() {
    const root = document.getElementById('pageRoot');
    if (!this.user) {
      root.innerHTML = `<section class="section"><div class="container" style="text-align:center;">
        <h1 class="section-title">My Wishlist</h1>
        <p style="color:var(--color-text-muted);margin:12px 0 24px;">Sign in to save and revisit your favorite handmade creations.</p>
        <a href="/account" class="btn btn-primary">Sign In / Register</a>
      </div></section>`;
      return;
    }
    const data = await this.api('/api/account/wishlist');
    root.innerHTML = `<section class="section" style="padding-top:42px;"><div class="container">
      <h1 class="section-title" style="margin-bottom:28px;">My Wishlist</h1>
      ${data.products.length ? `<div class="product-grid">${data.products.map(p => this.productCardHTML(p)).join('')}</div>` : `<p style="color:var(--color-text-muted);">No saved items yet. <a href="/shop" style="text-decoration:underline;">Browse our collection</a>.</p>`}
    </div></section>`;
  },

  /* ---------- ORDER TRACKING PAGE ---------- */
  renderTrackPage() {
    const prefill = new URLSearchParams(window.location.search).get('order') || '';
    document.getElementById('pageRoot').innerHTML = `
      <section class="section">
        <div class="container" style="max-width:700px;">
          <div class="card-panel">
            <h1 class="section-title" style="text-align:center;">Track Your Order</h1>
            <p style="text-align:center;color:var(--color-text-muted);margin:8px 0 24px;">Enter your RESINBYUNZE order number to check live studio & delivery status.</p>
            <div style="display:flex;gap:10px;margin-bottom:24px;">
              <input id="trackOrderInput" class="input-control" style="flex:1;" placeholder="e.g. RBU-20261127-XXXXX" value="${this.esc(prefill)}">
              <button class="btn btn-primary btn-sm" onclick="Store.lookupTracking('trackOrderInput','trackOrderResult')">Track</button>
            </div>
            <div id="trackOrderResult"></div>
          </div>
        </div>
      </section>
    `;
    if (prefill) this.lookupTracking('trackOrderInput', 'trackOrderResult');
  },

  async lookupTracking(inputId, targetId) {
    const num = document.getElementById(inputId)?.value?.trim();
    const out = document.getElementById(targetId);
    if (!num) return;
    try {
      const o = await this.api(`/api/orders/track/${encodeURIComponent(num)}`);
      out.innerHTML = `
        <div style="border-top:1px solid var(--border-soft);padding-top:20px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div><strong>${this.esc(o.order_number)}</strong> • ${this.esc(o.customer_name)}</div>
            <span class="status-pill status-${this.esc(o.status)}">${this.esc(o.status)}</span>
          </div>
          ${o.tracking_number ? `<div style="margin-bottom:14px;font-size:.88rem;">Courier Tracking #: <strong>${this.esc(o.tracking_number)}</strong></div>` : ''}
          <h3 style="font-size:1.2rem;margin-bottom:10px;">Status Timeline</h3>
          <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:18px;">
            ${o.history.map(h => `
              <div style="padding:10px 14px;background:var(--color-surface);border-radius:10px;font-size:.86rem;">
                <strong>${this.esc(h.status)}</strong> — ${this.esc(h.note)}
                <div style="font-size:.75rem;color:var(--color-text-muted);">${new Date(h.created_at).toLocaleString()}</div>
              </div>
            `).join('')}
          </div>
          <div style="font-weight:700;">Total: ${this.money(o.total_amount)}</div>
        </div>
      `;
    } catch (e) {
      out.innerHTML = `<p style="color:#B42318;">${this.esc(e.message)}</p>`;
    }
  },

  /* ---------- ABOUT, CONTACT, POLICIES ---------- */
  renderAboutPage() {
    document.getElementById('pageRoot').innerHTML = `
      <section class="page-banner">
        <img class="page-banner-bg" src="/static/images/hero-banner.jpg" alt="About RESINBYUNZE">
        <div class="container page-banner-content">
          <div class="section-kicker">Our Story</div>
          <h1 class="section-title">Artisanal Resin, Handcrafted With Heart</h1>
          <p class="section-subtitle">${this.esc(this.settings.about_short || '')}</p>
        </div>
      </section>
      <section class="section">
        <div class="container" style="max-width:860px;line-height:1.85;">
          <p style="margin-bottom:18px;">Founded with a love for botanical preservation and meaningful gifting, <strong>${this.esc(this.settings.site_name)}</strong> transforms crystal-clear epoxy resin, real pressed florals, and delicate gold leaf into timeless keepsakes.</p>
          <p style="margin-bottom:18px;">Every keychain, jewellery piece, Nikah plaque, Quran Rehal set, and rose preservation block is poured by hand in small batches, cured patiently over 48–72 hours, and carefully sanded and polished before being nestled in our signature luxury gift box.</p>
          <p>Whether you are celebrating a wedding, welcoming a newborn, gifting for Eid, or preserving your most precious bouquet, we pour care and artistry into every detail.</p>
        </div>
      </section>
    `;
  },

  renderContactPage() {
    const s = this.settings;
    document.getElementById('pageRoot').innerHTML = `
      <section class="section">
        <div class="container">
          <div class="section-head">
            <div class="section-kicker">Get In Touch</div>
            <h1 class="section-title">Contact Us</h1>
            <p class="section-subtitle">Questions about custom orders, wedding rose preservation, or bulk hampers? We'd love to hear from you.</p>
          </div>
          <div class="two-col-layout">
            <form class="card-panel" onsubmit="Store.submitContact(event)">
              <div class="form-field"><label>Your Name *</label><input name="name" required></div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
                <div class="form-field"><label>Email *</label><input name="email" type="email" required></div>
                <div class="form-field"><label>Phone / WhatsApp</label><input name="phone"></div>
              </div>
              <div class="form-field"><label>Subject</label><input name="subject" placeholder="Custom Order / Inquiry"></div>
              <div class="form-field"><label>Message *</label><textarea name="message" rows="4" required></textarea></div>
              <button class="btn btn-primary">Send Message</button>
            </form>
            <div class="card-panel">
              <h2 style="font-size:1.6rem;margin-bottom:16px;">Studio Information</h2>
              <p style="margin-bottom:12px;"><strong>Email:</strong> ${this.esc(s.store_email)}</p>
              <p style="margin-bottom:12px;"><strong>Phone:</strong> ${this.esc(s.store_phone)}</p>
              <p style="margin-bottom:18px;"><strong>Studio:</strong> ${this.esc(s.store_address)}</p>
              <a class="btn btn-blush" target="_blank" rel="noopener" href="https://wa.me/${this.esc(s.whatsapp_number)}?text=${encodeURIComponent(s.whatsapp_message || '')}">Chat on WhatsApp</a>
            </div>
          </div>
        </div>
      </section>
    `;
  },

  async submitContact(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await this.api('/api/contact', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) });
      this.toast(res.message);
      e.target.reset();
    } catch (err) { this.toast(err.message); }
  },

  renderPolicyPage(slug) {
    const policies = {
      privacy: ['Privacy Policy', 'We respect your privacy. Information collected during checkout or registration (name, email, shipping address, phone number) is used solely to craft, personalize, and deliver your RESINBYUNZE orders. We never sell or rent customer data.'],
      returns: ['Return & Refund Policy', 'Because personalized resin pieces (custom names, dates, Nikah plaques, and preserved flowers) are handcrafted specifically for you, they are non-refundable unless received damaged. For non-custom items, contact us within 48 hours of delivery with unboxing photos for a prompt replacement or store credit.'],
      shipping: ['Shipping Policy', 'Each resin creation requires 3–5 business days of pouring, curing, and finishing before dispatch (7–14 days for rose preservation blocks). Nationwide delivery takes 2–4 business days after dispatch. Complimentary shipping applies automatically above our free-shipping threshold.'],
      terms: ['Terms & Conditions', 'All RESINBYUNZE pieces are handmade; subtle variations in petal placement, gold leaf shimmer, and marbling make every creation genuinely one of a kind. By placing an order, you confirm that all custom spelling and dates provided at checkout are accurate.'],
    };
    const [title, body] = policies[slug] || policies.terms;
    document.getElementById('pageRoot').innerHTML = `
      <section class="section">
        <div class="container" style="max-width:780px;">
          <div class="card-panel">
            <h1 class="section-title" style="margin-bottom:16px;">${title}</h1>
            <p style="color:var(--color-text-muted);line-height:1.85;">${body}</p>
          </div>
        </div>
      </section>
    `;
  },
};

window.Store = Store;
document.addEventListener('DOMContentLoaded', () => Store.init());
