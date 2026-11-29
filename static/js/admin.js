/* ============================================================
   RESINBYUNZE — Full-Featured Admin Dashboard Controller
   ============================================================ */

const Admin = {
  settings: {},
  categories: [],
  products: [],
  orders: [],
  customers: [],
  coupons: [],
  _editImages: [],

  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  },

  money(v) {
    const sym = this.settings.currency_symbol || 'Rs. ';
    return `${sym}${Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  },

  toast(msg) {
    const el = document.createElement('div');
    el.className = 'adm-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  },

  apiUrl(path) {
    const base = (window.RBU_API_BASE || '').replace(/\/$/, '');
    return `${base}${path}`;
  },

  async api(url, opts = {}) {
    const res = await fetch(this.apiUrl(url), {
      credentials: 'include',
      headers: opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403) {
      window.location.href = '/admin/login';
      throw new Error('Unauthorized');
    }
    if (!res.ok) throw new Error(data.detail || 'Request failed');
    return data;
  },

  async uploadFile(file) {
    const fd = new FormData();
    fd.append('file', file);
    const res = await this.api('/api/admin/upload', { method: 'POST', body: fd });
    return res.url;
  },

  openModal(html) {
    document.getElementById('admModalBox').innerHTML = html;
    document.getElementById('admModalBackdrop').classList.add('open');
  },
  closeModal() {
    document.getElementById('admModalBackdrop').classList.remove('open');
  },

  async logout() {
    await this.api('/api/auth/logout', { method: 'POST' });
    window.location.href = '/admin/login';
  },

  async init() {
    const me = await this.api('/api/auth/me');
    if (!me.user || me.user.role !== 'admin') {
      window.location.href = '/admin/login';
      return;
    }
    const nameEl = document.getElementById('adminSignedInName');
    if (nameEl) nameEl.textContent = me.user.full_name || 'Admin';
    const s = await this.api('/api/admin/settings');
    this.settings = s.settings;
    await this.renderDashboard();
  },

  async switchTab(tab, btn) {
    document.querySelectorAll('.adm-nav-item').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    const titles = {
      dashboard: 'Dashboard Overview',
      products: 'Product Management',
      categories: 'Category Management',
      orders: 'Order Management',
      customers: 'Customer Management',
      theme: 'Website Customization & Theme',
      animations: 'Animation & Motion Settings',
      coupons: 'Coupon Management',
      settings: 'Store, Shipping, Payment & SEO Settings',
      inbox: 'Contact Messages & Newsletter',
    };
    document.getElementById('admPageTitle').textContent = titles[tab] || 'Admin';
    if (tab === 'dashboard') await this.renderDashboard();
    else if (tab === 'products') await this.renderProducts();
    else if (tab === 'categories') await this.renderCategories();
    else if (tab === 'orders') await this.renderOrders();
    else if (tab === 'customers') await this.renderCustomers();
    else if (tab === 'theme') await this.renderTheme();
    else if (tab === 'animations') await this.renderAnimations();
    else if (tab === 'coupons') await this.renderCoupons();
    else if (tab === 'settings') await this.renderSettings();
    else if (tab === 'inbox') await this.renderInbox();
  },

  /* ---------------- 1. DASHBOARD ---------------- */
  async renderDashboard() {
    const data = await this.api('/api/admin/dashboard');
    const m = data.metrics;
    document.getElementById('admContent').innerHTML = `
      <div class="metrics-grid">
        <div class="metric-card"><div class="metric-label">Total Sales</div><div class="metric-value">${this.money(m.total_sales)}</div></div>
        <div class="metric-card"><div class="metric-label">Total Orders</div><div class="metric-value">${m.total_orders}</div></div>
        <div class="metric-card"><div class="metric-label">Total Products</div><div class="metric-value">${m.total_products}</div></div>
        <div class="metric-card"><div class="metric-label">Total Customers</div><div class="metric-value">${m.total_customers}</div></div>
        <div class="metric-card"><div class="metric-label">Pending / Active Orders</div><div class="metric-value">${m.pending_orders}</div></div>
        <div class="metric-card"><div class="metric-label">Completed Orders</div><div class="metric-value">${m.completed_orders}</div></div>
        <div class="metric-card"><div class="metric-label">Low Stock Products</div><div class="metric-value" style="color:${m.low_stock_count > 0 ? '#B42318' : 'inherit'};">${m.low_stock_count}</div></div>
        <div class="metric-card"><div class="metric-label">Newsletter Subscribers</div><div class="metric-value">${m.subscribers_count}</div></div>
      </div>

      <div class="adm-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
          <h3 style="font-size:1.5rem;">Recent Orders</h3>
          <button class="adm-btn adm-btn-outline adm-btn-sm" onclick="Admin.switchTab('orders', document.querySelector('[data-tab=orders]'))">View All Orders</button>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Order #</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              ${data.recent_orders.map(o => `
                <tr>
                  <td><strong>${this.esc(o.order_number)}</strong></td>
                  <td>${this.esc(o.customer_name)}<br><small style="color:var(--adm-muted);">${this.esc(o.customer_email)}</small></td>
                  <td>${o.items_count}</td>
                  <td><strong>${this.money(o.total_amount)}</strong></td>
                  <td><span class="status-pill status-${this.esc(o.status)}">${this.esc(o.status)}</span></td>
                  <td>${new Date(o.created_at).toLocaleDateString()}</td>
                </tr>
              `).join('') || '<tr><td colspan="6" style="color:var(--adm-muted);">No orders placed yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      ${data.low_stock_products.length ? `
        <div class="adm-card">
          <h3 style="font-size:1.5rem;margin-bottom:14px;">Low Stock Alert (≤ 5 units)</h3>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead><tr><th>Product</th><th>SKU</th><th>Stock</th><th>Action</th></tr></thead>
              <tbody>
                ${data.low_stock_products.map(p => `
                  <tr>
                    <td>${this.esc(p.name)}</td>
                    <td>${this.esc(p.sku)}</td>
                    <td><strong style="color:#B42318;">${p.stock}</strong></td>
                    <td><button class="adm-btn adm-btn-outline adm-btn-sm" onclick="Admin.openProductModal(${p.id})">Restock</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}
    `;
  },

  /* ---------------- 2. PRODUCTS ---------------- */
  async renderProducts() {
    const [pRes, cRes] = await Promise.all([this.api('/api/admin/products'), this.api('/api/admin/categories')]);
    this.products = pRes.products;
    this.categories = cRes.categories;

    document.getElementById('admContent').innerHTML = `
      <div class="adm-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:18px;">
          <h3 style="font-size:1.55rem;">All Products (${this.products.length})</h3>
          <button class="adm-btn adm-btn-primary" onclick="Admin.openProductModal(null)">+ Add New Product</button>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Image</th><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Flags</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${this.products.map(p => `
                <tr>
                  <td><img src="${this.esc(p.primary_image)}" style="width:52px;height:52px;border-radius:8px;object-fit:cover;"></td>
                  <td><strong>${this.esc(p.name)}</strong><br><small style="color:var(--adm-muted);">${this.esc(p.sku)}</small></td>
                  <td>${this.esc(p.category_name)}${p.subcategory_name ? ` / ${this.esc(p.subcategory_name)}` : ''}</td>
                  <td>
                    <strong>${this.money(p.effective_price)}</strong>
                    ${p.sale_price && p.sale_price < p.price ? `<br><small style="text-decoration:line-through;color:var(--adm-muted);">${this.money(p.price)}</small>` : ''}
                  </td>
                  <td>${p.stock}</td>
                  <td style="font-size:.76rem;">
                    ${p.is_bestseller ? '<span class="status-pill status-Pending">Best Seller</span> ' : ''}
                    ${p.is_featured ? '<span class="status-pill status-Processing">Featured</span>' : ''}
                  </td>
                  <td><span class="status-pill ${p.is_published ? 'status-Delivered' : 'status-Cancelled'}">${p.is_published ? 'Published' : 'Draft'}</span></td>
                  <td>
                    <button class="adm-btn adm-btn-outline adm-btn-sm" onclick="Admin.openProductModal(${p.id})">Edit</button>
                    <button class="adm-btn adm-btn-danger adm-btn-sm" onclick="Admin.deleteProduct(${p.id})">Delete</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  openProductModal(id) {
    const p = id ? this.products.find(x => x.id === id) : null;
    this._editImages = p ? p.images.map(i => ({ image_url: i.image_url, alt_text: i.alt_text, is_primary: i.is_primary })) : [];
    const mainCats = this.categories.filter(c => !c.parent_id);
    const subCats = this.categories.filter(c => c.parent_id);
    const colorsStr = p ? (p.colors || []).map(c => `${c.name}:${c.hex}`).join(', ') : 'Soft Blush:#E8B4BC, Ivory Pearl:#F5EFE6, Champagne Gold:#C59B5F';
    const sizesStr = p ? (p.sizes || []).join(', ') : 'Standard';

    this.openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
        <h2 style="font-size:1.7rem;">${p ? 'Edit Product' : 'Add New Product'}</h2>
        <button onclick="Admin.closeModal()" style="border:none;background:none;font-size:1.5rem;">×</button>
      </div>
      <form id="prodForm" onsubmit="Admin.saveProduct(event, ${p ? p.id : 'null'})">
        <div class="adm-form-grid">
          <div class="adm-field"><label>Product Name *</label><input name="name" required value="${this.esc(p?.name || '')}"></div>
          <div class="adm-field"><label>SKU</label><input name="sku" value="${this.esc(p?.sku || '')}" placeholder="Auto-generated if blank"></div>
          <div class="adm-field"><label>Regular Price *</label><input name="price" type="number" step="0.01" required value="${p?.price ?? ''}"></div>
          <div class="adm-field"><label>Sale / Discount Price (Optional)</label><input name="sale_price" type="number" step="0.01" value="${p?.sale_price ?? ''}"></div>
          <div class="adm-field"><label>Stock Quantity *</label><input name="stock" type="number" required value="${p?.stock ?? 10}"></div>
          <div class="adm-field">
            <label>Category</label>
            <select name="category_id">
              <option value="">Select Category</option>
              ${mainCats.map(c => `<option value="${c.id}" ${p?.category_id === c.id ? 'selected' : ''}>${this.esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="adm-field">
            <label>Subcategory (e.g. Resin Jewellery)</label>
            <select name="subcategory_id">
              <option value="">None</option>
              ${subCats.map(c => `<option value="${c.id}" ${p?.subcategory_id === c.id ? 'selected' : ''}>${this.esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="adm-field"><label>Sizes (comma-separated)</label><input name="sizes" value="${this.esc(sizesStr)}"></div>
        </div>
        <div class="adm-field"><label>Colors (Name:#HEX, comma-separated)</label><input name="colors" value="${this.esc(colorsStr)}"></div>
        <div class="adm-field"><label>Short Description</label><input name="short_description" value="${this.esc(p?.short_description || '')}"></div>
        <div class="adm-field"><label>Full Description</label><textarea name="description" rows="3">${this.esc(p?.description || '')}</textarea></div>
        <div class="adm-field"><label>Personalization Prompt</label><input name="customization_prompt" value="${this.esc(p?.customization_prompt || 'Enter name, initials, or date')}"></div>

        <div class="adm-field">
          <label>Product Images (Upload multiple — click an image to set Primary)</label>
          <input type="file" accept="image/*" multiple onchange="Admin.handleProdImgUpload(event)">
          <div id="prodImgList" class="img-preview-list"></div>
        </div>

        <div style="display:flex;gap:18px;flex-wrap:wrap;margin:14px 0 20px;font-size:.88rem;">
          <label><input type="checkbox" name="is_customizable" ${p ? (p.is_customizable ? 'checked' : '') : 'checked'}> Customizable</label>
          <label><input type="checkbox" name="is_featured" ${p?.is_featured ? 'checked' : ''}> Featured</label>
          <label><input type="checkbox" name="is_bestseller" ${p?.is_bestseller ? 'checked' : ''}> Best Seller</label>
          <label><input type="checkbox" name="is_published" ${p ? (p.is_published ? 'checked' : '') : 'checked'}> Published (Live)</label>
        </div>

        <div style="display:flex;gap:10px;justify-content:flex-end;">
          <button type="button" class="adm-btn adm-btn-outline" onclick="Admin.closeModal()">Cancel</button>
          <button type="submit" class="adm-btn adm-btn-primary">Save Product</button>
        </div>
      </form>
    `);
    this.renderProdImgList();
  },

  renderProdImgList() {
    const el = document.getElementById('prodImgList');
    if (!el) return;
    el.innerHTML = this._editImages.map((img, i) => `
      <div class="img-preview-item ${img.is_primary ? 'primary' : ''}" onclick="Admin.setPrimaryImg(${i})" title="Click to set primary">
        <img src="${this.esc(img.image_url)}">
        <button type="button" onclick="event.stopPropagation();Admin.removeEditImg(${i})">×</button>
      </div>
    `).join('');
  },
  setPrimaryImg(idx) {
    this._editImages.forEach((im, i) => im.is_primary = (i === idx));
    this.renderProdImgList();
  },
  removeEditImg(idx) {
    this._editImages.splice(idx, 1);
    if (this._editImages.length && !this._editImages.some(i => i.is_primary)) this._editImages[0].is_primary = true;
    this.renderProdImgList();
  },
  async handleProdImgUpload(e) {
    for (const file of e.target.files) {
      try {
        const url = await this.uploadFile(file);
        this._editImages.push({ image_url: url, alt_text: file.name, is_primary: this._editImages.length === 0 });
      } catch (err) { this.toast(err.message); }
    }
    this.renderProdImgList();
    e.target.value = '';
  },

  async saveProduct(e, id) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const colors = (fd.get('colors') || '').split(',').map(s => s.trim()).filter(Boolean).map(pair => {
      const [name, hex] = pair.split(':');
      return { name: (name || '').trim(), hex: (hex || '#E8B4BC').trim() };
    });
    const sizes = (fd.get('sizes') || '').split(',').map(s => s.trim()).filter(Boolean);

    const payload = {
      name: fd.get('name'),
      sku: fd.get('sku') || '',
      price: parseFloat(fd.get('price')),
      sale_price: fd.get('sale_price') ? parseFloat(fd.get('sale_price')) : null,
      stock: parseInt(fd.get('stock') || '0', 10),
      category_id: fd.get('category_id') ? parseInt(fd.get('category_id'), 10) : null,
      subcategory_id: fd.get('subcategory_id') ? parseInt(fd.get('subcategory_id'), 10) : null,
      colors,
      sizes,
      short_description: fd.get('short_description') || '',
      description: fd.get('description') || '',
      customization_prompt: fd.get('customization_prompt') || '',
      is_customizable: !!fd.get('is_customizable'),
      is_featured: !!fd.get('is_featured'),
      is_bestseller: !!fd.get('is_bestseller'),
      is_published: !!fd.get('is_published'),
      images: this._editImages,
    };

    try {
      await this.api(id ? `/api/admin/products/${id}` : '/api/admin/products', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      this.closeModal();
      this.toast(id ? 'Product updated on live storefront!' : 'Product added to live storefront!');
      await this.renderProducts();
    } catch (err) { this.toast(err.message); }
  },

  async deleteProduct(id) {
    if (!confirm('Delete this product permanently?')) return;
    await this.api(`/api/admin/products/${id}`, { method: 'DELETE' });
    this.toast('Product deleted');
    await this.renderProducts();
  },

  /* ---------------- 3. CATEGORIES ---------------- */
  async renderCategories() {
    const res = await this.api('/api/admin/categories');
    this.categories = res.categories;
    document.getElementById('admContent').innerHTML = `
      <div class="adm-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
          <h3 style="font-size:1.55rem;">Categories & Subcategories (${this.categories.length})</h3>
          <button class="adm-btn adm-btn-primary" onclick="Admin.openCategoryModal(null)">+ Add Category</button>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Image</th><th>Name</th><th>Slug</th><th>Order</th><th>Type</th><th>Actions</th></tr></thead>
            <tbody>
              ${this.categories.map(c => `
                <tr>
                  <td><img src="${this.esc(c.image_url)}" style="width:48px;height:48px;border-radius:8px;object-fit:cover;"></td>
                  <td><strong>${this.esc(c.name)}</strong></td>
                  <td><code>${this.esc(c.slug)}</code></td>
                  <td>${c.sort_order}</td>
                  <td>${c.parent_id ? 'Subcategory' : 'Main Category'}</td>
                  <td>
                    <button class="adm-btn adm-btn-outline adm-btn-sm" onclick="Admin.openCategoryModal(${c.id})">Edit</button>
                    <button class="adm-btn adm-btn-danger adm-btn-sm" onclick="Admin.deleteCategory(${c.id})">Delete</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  openCategoryModal(id) {
    const c = id ? this.categories.find(x => x.id === id) : null;
    const mains = this.categories.filter(x => !x.parent_id && x.id !== id);
    this.openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h2 style="font-size:1.7rem;">${c ? 'Edit Category' : 'Add Category'}</h2>
        <button onclick="Admin.closeModal()" style="border:none;background:none;font-size:1.5rem;">×</button>
      </div>
      <form onsubmit="Admin.saveCategory(event, ${c ? c.id : 'null'})">
        <div class="adm-form-grid">
          <div class="adm-field"><label>Category Name *</label><input name="name" required value="${this.esc(c?.name || '')}"></div>
          <div class="adm-field"><label>Sort Order</label><input name="sort_order" type="number" value="${c?.sort_order ?? 10}"></div>
          <div class="adm-field">
            <label>Parent Category (Optional)</label>
            <select name="parent_id">
              <option value="">None (Main Category)</option>
              ${mains.map(m => `<option value="${m.id}" ${c?.parent_id === m.id ? 'selected' : ''}>${this.esc(m.name)}</option>`).join('')}
            </select>
          </div>
          <div class="adm-field"><label>Active</label><select name="is_active"><option value="true" ${c?.is_active !== false ? 'selected' : ''}>Active</option><option value="false" ${c?.is_active === false ? 'selected' : ''}>Hidden</option></select></div>
        </div>
        <div class="adm-field"><label>Description</label><textarea name="description" rows="2">${this.esc(c?.description || '')}</textarea></div>
        <div class="adm-form-grid">
          <div class="adm-field">
            <label>Category Thumbnail Image</label>
            <img id="catImgPreview" src="${this.esc(c?.image_url || '/static/images/cat-jewellery.jpg')}" style="width:76px;height:76px;border-radius:10px;object-fit:cover;border:1px solid var(--adm-border);margin-bottom:6px;">
            <input id="catImgUrl" name="image_url" value="${this.esc(c?.image_url || '/static/images/cat-jewellery.jpg')}" oninput="document.getElementById('catImgPreview').src=this.value">
            <input type="file" accept="image/*" onchange="Admin.uploadToField(event,'catImgUrl','catImgPreview')">
          </div>
          <div class="adm-field">
            <label>Category Banner Image</label>
            <img id="catBannerPreview" src="${this.esc(c?.banner_url || '/static/images/hero-banner.jpg')}" style="width:130px;height:76px;border-radius:10px;object-fit:cover;border:1px solid var(--adm-border);margin-bottom:6px;">
            <input id="catBannerUrl" name="banner_url" value="${this.esc(c?.banner_url || '/static/images/hero-banner.jpg')}" oninput="document.getElementById('catBannerPreview').src=this.value">
            <input type="file" accept="image/*" onchange="Admin.uploadToField(event,'catBannerUrl','catBannerPreview')">
          </div>
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;">
          <button type="button" class="adm-btn adm-btn-outline" onclick="Admin.closeModal()">Cancel</button>
          <button type="submit" class="adm-btn adm-btn-primary">Save Category</button>
        </div>
      </form>
    `);
  },

  async uploadToField(e, fieldId, previewId) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await this.uploadFile(file);
      const field = document.getElementById(fieldId);
      if (field) field.value = url;
      if (previewId) {
        const prev = document.getElementById(previewId);
        if (prev) prev.src = url;
      }
      this.toast('Image uploaded!');
    } catch (err) { this.toast(err.message); }
  },

  async saveCategory(e, id) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      name: fd.get('name'),
      description: fd.get('description') || '',
      image_url: fd.get('image_url') || '/static/images/cat-jewellery.jpg',
      banner_url: fd.get('banner_url') || '/static/images/hero-banner.jpg',
      parent_id: fd.get('parent_id') ? parseInt(fd.get('parent_id'), 10) : null,
      sort_order: parseInt(fd.get('sort_order') || '0', 10),
      is_active: fd.get('is_active') === 'true',
    };
    await this.api(id ? `/api/admin/categories/${id}` : '/api/admin/categories', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
    this.closeModal();
    this.toast('Category saved!');
    await this.renderCategories();
  },

  async deleteCategory(id) {
    if (!confirm('Delete this category?')) return;
    await this.api(`/api/admin/categories/${id}`, { method: 'DELETE' });
    this.toast('Category deleted');
    await this.renderCategories();
  },

  /* ---------------- 4. ORDERS ---------------- */
  async renderOrders(filterStatus = 'all') {
    const res = await this.api(`/api/admin/orders?status=${encodeURIComponent(filterStatus)}`);
    this.orders = res.orders;
    const statuses = ['all', 'Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
    document.getElementById('admContent').innerHTML = `
      <div class="adm-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:18px;">
          <h3 style="font-size:1.55rem;">Orders (${this.orders.length})</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${statuses.map(st => `<button class="adm-btn ${filterStatus === st ? 'adm-btn-primary' : 'adm-btn-outline'} adm-btn-sm" onclick="Admin.renderOrders('${st}')">${st === 'all' ? 'All' : st}</button>`).join('')}
          </div>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Order #</th><th>Customer</th><th>Payment</th><th>Total</th><th>Status</th><th>Date</th><th>Action</th></tr></thead>
            <tbody>
              ${this.orders.map(o => `
                <tr>
                  <td><strong>${this.esc(o.order_number)}</strong></td>
                  <td>${this.esc(o.customer_name)}<br><small style="color:var(--adm-muted);">${this.esc(o.customer_phone)} • ${this.esc(o.city)}</small></td>
                  <td>${this.esc(o.payment_method.toUpperCase())}<br><small>${this.esc(o.payment_status)}</small></td>
                  <td><strong>${this.money(o.total_amount)}</strong></td>
                  <td><span class="status-pill status-${this.esc(o.status)}">${this.esc(o.status)}</span></td>
                  <td>${new Date(o.created_at).toLocaleDateString()}</td>
                  <td><button class="adm-btn adm-btn-primary adm-btn-sm" onclick="Admin.openOrderModal(${o.id})">Manage</button></td>
                </tr>
              `).join('') || '<tr><td colspan="7" style="color:var(--adm-muted);">No orders found.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  openOrderModal(id) {
    const o = this.orders.find(x => x.id === id);
    if (!o) return;
    this.openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h2 style="font-size:1.7rem;">Order ${this.esc(o.order_number)}</h2>
        <button onclick="Admin.closeModal()" style="border:none;background:none;font-size:1.5rem;">×</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;background:#FDFBF7;padding:16px;border-radius:12px;margin-bottom:16px;font-size:.88rem;">
        <div><strong>Customer:</strong> ${this.esc(o.customer_name)}<br><strong>Email:</strong> ${this.esc(o.customer_email)}<br><strong>Phone:</strong> ${this.esc(o.customer_phone)}</div>
        <div><strong>Address:</strong> ${this.esc(o.shipping_address)}, ${this.esc(o.city)} ${this.esc(o.postal_code)}<br><strong>Payment:</strong> ${this.esc(o.payment_method)} (${this.esc(o.payment_status)})</div>
      </div>

      <h3 style="font-size:1.3rem;margin-bottom:10px;">Ordered Items</h3>
      ${o.items.map(i => `
        <div style="display:flex;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid var(--adm-border);font-size:.88rem;">
          <img src="${this.esc(i.product_image)}" style="width:48px;height:48px;border-radius:8px;object-fit:cover;">
          <div style="flex:1;">
            <strong>${this.esc(i.product_name)} × ${i.quantity}</strong>
            <div style="font-size:.8rem;color:var(--adm-muted);">${this.esc(i.selected_color)} ${this.esc(i.selected_size)}</div>
            ${i.personalization_text ? `<div style="color:var(--adm-accent);font-size:.82rem;">Personalization: "${this.esc(i.personalization_text)}"</div>` : ''}
            ${i.custom_instructions ? `<div style="font-size:.78rem;">Notes: ${this.esc(i.custom_instructions)}</div>` : ''}
          </div>
          <strong>${this.money(i.line_total)}</strong>
        </div>
      `).join('')}

      <div style="text-align:right;margin:14px 0 20px;font-size:.95rem;">
        Subtotal: ${this.money(o.subtotal)} | Discount: −${this.money(o.discount_amount)} | Shipping: ${this.money(o.shipping_cost)} | <strong>Total: ${this.money(o.total_amount)}</strong>
      </div>

      <form onsubmit="Admin.updateOrderStatus(event, ${o.id})" style="background:#F8F5F1;padding:16px;border-radius:12px;">
        <h3 style="font-size:1.25rem;margin-bottom:12px;">Update Order Status</h3>
        <div class="adm-form-grid">
          <div class="adm-field">
            <label>Order Status</label>
            <select name="status">
              ${['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].map(s => `<option ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="adm-field">
            <label>Payment Status</label>
            <select name="payment_status">
              ${['unpaid', 'paid', 'refunded'].map(s => `<option ${o.payment_status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="adm-field"><label>Courier Tracking Number</label><input name="tracking_number" value="${this.esc(o.tracking_number || '')}"></div>
          <div class="adm-field"><label>Status Note</label><input name="note" placeholder="e.g. Dispatched via TCS"></div>
        </div>
        <button class="adm-btn adm-btn-primary">Update Order</button>
      </form>
    `);
  },

  async updateOrderStatus(e, id) {
    e.preventDefault();
    const fd = new FormData(e.target);
    await this.api(`/api/admin/orders/${id}/status`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(fd)) });
    this.closeModal();
    this.toast('Order status updated!');
    await this.renderOrders();
  },

  /* ---------------- 5. CUSTOMERS ---------------- */
  async renderCustomers() {
    const res = await this.api('/api/admin/customers');
    this.customers = res.customers;
    document.getElementById('admContent').innerHTML = `
      <div class="adm-card">
        <h3 style="font-size:1.55rem;margin-bottom:18px;">Registered Customers (${this.customers.length})</h3>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Orders</th><th>Total Spent</th><th>Joined</th></tr></thead>
            <tbody>
              ${this.customers.map(c => `
                <tr>
                  <td><strong>${this.esc(c.full_name)}</strong></td>
                  <td>${this.esc(c.email)}</td>
                  <td>${this.esc(c.phone || '—')}</td>
                  <td>${c.order_count}</td>
                  <td><strong>${this.money(c.total_spent)}</strong></td>
                  <td>${new Date(c.created_at).toLocaleDateString()}</td>
                </tr>
              `).join('') || '<tr><td colspan="6">No customers yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  /* ---------------- 6. WEBSITE CUSTOMIZATION & THEME ---------------- */
  async renderTheme() {
    const res = await this.api('/api/admin/settings');
    this.settings = res.settings;
    const s = this.settings;
    const headingFonts = ['Cormorant Garamond', 'Playfair Display', 'Cinzel', 'Lora', 'Libre Baskerville'];
    const bodyFonts = ['Plus Jakarta Sans', 'DM Sans', 'Inter', 'Poppins', 'Montserrat'];

    document.getElementById('admContent').innerHTML = `
      <form onsubmit="Admin.saveSettingsForm(event)">
        <div class="adm-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
            <h3 style="font-size:1.55rem;">Brand Identity, Logo & Colors</h3>
            <button type="button" class="adm-btn adm-btn-outline adm-btn-sm" onclick="Admin.resetTheme()">Reset Default Luxury Palette</button>
          </div>
          <div class="adm-form-grid">
            <div class="adm-field"><label>Website Name</label><input name="site_name" value="${this.esc(s.site_name)}"></div>
            <div class="adm-field"><label>Brand Tagline</label><input name="site_tagline" value="${this.esc(s.site_tagline)}"></div>
            <div class="adm-field">
              <label>Website Logo URL (or Upload)</label>
              <input id="logoUrlField" name="logo_url" value="${this.esc(s.logo_url)}" placeholder="Leave blank for luxury wordmark">
              <input type="file" accept="image/*" onchange="Admin.uploadToField(event,'logoUrlField')">
            </div>
            <div class="adm-field">
              <label>Website Favicon URL (or Upload)</label>
              <input id="favUrlField" name="favicon_url" value="${this.esc(s.favicon_url)}">
              <input type="file" accept="image/*" onchange="Admin.uploadToField(event,'favUrlField')">
            </div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;margin-top:12px;">
            <div class="adm-field"><label>Primary Blush</label><input type="color" name="color_primary" value="${this.esc(s.color_primary)}"></div>
            <div class="adm-field"><label>Primary Deep</label><input type="color" name="color_primary_dark" value="${this.esc(s.color_primary_dark)}"></div>
            <div class="adm-field"><label>Champagne Gold</label><input type="color" name="color_accent" value="${this.esc(s.color_accent)}"></div>
            <div class="adm-field"><label>Page Background</label><input type="color" name="color_bg" value="${this.esc(s.color_bg)}"></div>
            <div class="adm-field"><label>Surface Beige</label><input type="color" name="color_surface" value="${this.esc(s.color_surface)}"></div>
            <div class="adm-field"><label>Text Dark Brown</label><input type="color" name="color_text" value="${this.esc(s.color_text)}"></div>
          </div>

          <div class="adm-form-grid" style="margin-top:10px;">
            <div class="adm-field">
              <label>Heading Font</label>
              <select name="font_heading">${headingFonts.map(f => `<option ${s.font_heading === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
            </div>
            <div class="adm-field">
              <label>Body Font</label>
              <select name="font_body">${bodyFonts.map(f => `<option ${s.font_body === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
            </div>
          </div>
        </div>

        <div class="adm-card">
          <h3 style="font-size:1.55rem;margin-bottom:14px;">Announcement Bar & Hero Banner</h3>
          <div class="adm-form-grid">
            <div class="adm-field"><label>Show Announcement Bar</label><select name="announcement_enabled"><option value="true" ${s.announcement_enabled === 'true' ? 'selected' : ''}>Visible</option><option value="false" ${s.announcement_enabled === 'false' ? 'selected' : ''}>Hidden</option></select></div>
            <div class="adm-field"><label>Announcement Link</label><input name="announcement_link" value="${this.esc(s.announcement_link)}"></div>
          </div>
          <div class="adm-field"><label>Announcement Bar Text</label><input name="announcement_text" value="${this.esc(s.announcement_text)}"></div>

          <div class="adm-field">
            <label>Hero Banner Image (Upload or URL)</label>
            <input id="heroImgField" name="hero_image" value="${this.esc(s.hero_image)}">
            <input type="file" accept="image/*" onchange="Admin.uploadToField(event,'heroImgField')">
          </div>
          <div class="adm-form-grid">
            <div class="adm-field"><label>Hero Badge</label><input name="hero_badge" value="${this.esc(s.hero_badge)}"></div>
            <div class="adm-field"><label>Hero Main Heading</label><input name="hero_heading" value="${this.esc(s.hero_heading)}"></div>
          </div>
          <div class="adm-field"><label>Hero Subtitle</label><textarea name="hero_subtitle" rows="2">${this.esc(s.hero_subtitle)}</textarea></div>
          <div class="adm-form-grid">
            <div class="adm-field"><label>Primary Button Text</label><input name="hero_btn_primary_text" value="${this.esc(s.hero_btn_primary_text)}"></div>
            <div class="adm-field"><label>Secondary Button Text</label><input name="hero_btn_secondary_text" value="${this.esc(s.hero_btn_secondary_text)}"></div>
          </div>
        </div>

        <div class="adm-card">
          <h3 style="font-size:1.55rem;margin-bottom:14px;">Homepage Sections Visibility & Headings</h3>
          <div class="adm-form-grid">
            <div class="adm-field"><label>Categories Section</label><select name="show_categories"><option value="true" ${s.show_categories === 'true' ? 'selected' : ''}>Show</option><option value="false" ${s.show_categories === 'false' ? 'selected' : ''}>Hide</option></select></div>
            <div class="adm-field"><label>Categories Heading</label><input name="heading_categories" value="${this.esc(s.heading_categories)}"></div>
            <div class="adm-field"><label>Best Sellers Section</label><select name="show_bestsellers"><option value="true" ${s.show_bestsellers === 'true' ? 'selected' : ''}>Show</option><option value="false" ${s.show_bestsellers === 'false' ? 'selected' : ''}>Hide</option></select></div>
            <div class="adm-field"><label>Best Sellers Heading</label><input name="heading_bestsellers" value="${this.esc(s.heading_bestsellers)}"></div>
            <div class="adm-field"><label>New Arrivals Section</label><select name="show_new_arrivals"><option value="true" ${s.show_new_arrivals === 'true' ? 'selected' : ''}>Show</option><option value="false" ${s.show_new_arrivals === 'false' ? 'selected' : ''}>Hide</option></select></div>
            <div class="adm-field"><label>New Arrivals Heading</label><input name="heading_new_arrivals" value="${this.esc(s.heading_new_arrivals)}"></div>
            <div class="adm-field"><label>Personalized Gifts Section</label><select name="show_personalized"><option value="true" ${s.show_personalized === 'true' ? 'selected' : ''}>Show</option><option value="false" ${s.show_personalized === 'false' ? 'selected' : ''}>Hide</option></select></div>
            <div class="adm-field"><label>Personalized Heading</label><input name="heading_personalized" value="${this.esc(s.heading_personalized)}"></div>
            <div class="adm-field"><label>Why Choose Us Section</label><select name="show_why_us"><option value="true" ${s.show_why_us === 'true' ? 'selected' : ''}>Show</option><option value="false" ${s.show_why_us === 'false' ? 'selected' : ''}>Hide</option></select></div>
            <div class="adm-field"><label>Reviews Section</label><select name="show_reviews"><option value="true" ${s.show_reviews === 'true' ? 'selected' : ''}>Show</option><option value="false" ${s.show_reviews === 'false' ? 'selected' : ''}>Hide</option></select></div>
            <div class="adm-field"><label>Instagram Gallery</label><select name="show_instagram"><option value="true" ${s.show_instagram === 'true' ? 'selected' : ''}>Show</option><option value="false" ${s.show_instagram === 'false' ? 'selected' : ''}>Hide</option></select></div>
            <div class="adm-field"><label>Newsletter Section</label><select name="show_newsletter"><option value="true" ${s.show_newsletter === 'true' ? 'selected' : ''}>Show</option><option value="false" ${s.show_newsletter === 'false' ? 'selected' : ''}>Hide</option></select></div>
          </div>
        </div>

        <div class="adm-card">
          <h3 style="font-size:1.55rem;margin-bottom:14px;">Footer About & Social Media Links</h3>
          <div class="adm-field"><label>Footer About Brand</label><textarea name="about_short" rows="2">${this.esc(s.about_short)}</textarea></div>
          <div class="adm-form-grid">
            <div class="adm-field"><label>Instagram URL</label><input name="social_instagram" value="${this.esc(s.social_instagram)}"></div>
            <div class="adm-field"><label>Facebook URL</label><input name="social_facebook" value="${this.esc(s.social_facebook)}"></div>
            <div class="adm-field"><label>TikTok URL</label><input name="social_tiktok" value="${this.esc(s.social_tiktok)}"></div>
            <div class="adm-field"><label>Pinterest URL</label><input name="social_pinterest" value="${this.esc(s.social_pinterest)}"></div>
          </div>
        </div>

        <button type="submit" class="adm-btn adm-btn-primary" style="padding:13px 28px;">Save All Design Changes to Live Site</button>
      </form>
    `;
  },

  async resetTheme() {
    const res = await this.api('/api/admin/settings/reset-theme', { method: 'POST' });
    this.settings = res.settings;
    this.toast('Theme colors & fonts restored to defaults');
    await this.renderTheme();
  },

  /* ---------------- 6B. ANIMATION & MOTION SETTINGS ---------------- */
  async renderAnimations() {
    const res = await this.api('/api/admin/settings');
    this.settings = res.settings;
    const s = this.settings;
    const styles = [
      ['fade-up', 'Fade Up'],
      ['fade-in', 'Fade In'],
      ['slide-up', 'Slide Up'],
      ['slide-down', 'Slide Down'],
      ['zoom-in', 'Zoom In'],
      ['zoom-out', 'Zoom Out'],
      ['reveal', 'Reveal'],
      ['none', 'None'],
    ];

    document.getElementById('admContent').innerHTML = `
      <form id="animForm" class="anim-layout" onsubmit="Admin.saveAnimationSettings(event)">
        <div>
          <div class="adm-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">
              <h3 style="font-size:1.55rem;">Master & Motion Controls</h3>
              <label class="anim-toggle-item" style="margin:0;padding:8px 14px;background:#F8EAEC;">
                <span>Enable All Animations</span>
                <input type="checkbox" name="anim_enabled" ${s.anim_enabled !== 'false' ? 'checked' : ''} onchange="Admin.updateAnimPreview(true)">
              </label>
            </div>

            <div class="adm-form-grid">
              <div class="adm-field">
                <label>Animation Style</label>
                <select name="anim_style" onchange="Admin.updateAnimPreview(true)">
                  ${styles.map(([v, lbl]) => `<option value="${v}" ${s.anim_style === v ? 'selected' : ''}>${lbl}</option>`).join('')}
                </select>
              </div>
              <div class="adm-field">
                <label>Animation Speed</label>
                <select name="anim_speed" onchange="Admin.onAnimSpeedChange(this.value)">
                  <option value="slow" ${s.anim_speed === 'slow' ? 'selected' : ''}>Slow (Luxurious & Gentle)</option>
                  <option value="normal" ${s.anim_speed === 'normal' ? 'selected' : ''}>Normal (Balanced)</option>
                  <option value="fast" ${s.anim_speed === 'fast' ? 'selected' : ''}>Fast (Crisp & Snappy)</option>
                </select>
              </div>
              <div class="adm-field">
                <label>Animation Intensity</label>
                <select name="anim_intensity" onchange="Admin.updateAnimPreview(true)">
                  <option value="subtle" ${s.anim_intensity === 'subtle' ? 'selected' : ''}>Subtle</option>
                  <option value="medium" ${s.anim_intensity === 'medium' ? 'selected' : ''}>Medium (Recommended)</option>
                  <option value="rich" ${s.anim_intensity === 'rich' ? 'selected' : ''}>Rich</option>
                </select>
              </div>
              <div class="adm-field">
                <label>Base Duration: <strong id="durReadout">${this.esc(s.anim_duration_ms)}ms</strong></label>
                <input type="range" name="anim_duration_ms" min="250" max="1500" step="50" value="${this.esc(s.anim_duration_ms)}" oninput="document.getElementById('durReadout').textContent=this.value+'ms';Admin.updateAnimPreview(false)">
              </div>
              <div class="adm-field" style="grid-column:1/-1;">
                <label>Stagger / Entry Delay: <strong id="delReadout">${this.esc(s.anim_delay_ms)}ms</strong></label>
                <input type="range" name="anim_delay_ms" min="0" max="400" step="20" value="${this.esc(s.anim_delay_ms)}" oninput="document.getElementById('delReadout').textContent=this.value+'ms';Admin.updateAnimPreview(false)">
              </div>
            </div>

            <h4 style="font-family:'Cormorant Garamond',serif;font-size:1.3rem;margin:16px 0 8px;">Individual Animation Switches</h4>
            <div class="anim-toggle-grid">
              <label class="anim-toggle-item"><span>Hero Text & Image Zoom</span><input type="checkbox" name="anim_hero_enabled" ${s.anim_hero_enabled !== 'false' ? 'checked' : ''} onchange="Admin.updateAnimPreview(true)"></label>
              <label class="anim-toggle-item"><span>Navigation & Sticky Header</span><input type="checkbox" name="anim_nav_enabled" ${s.anim_nav_enabled !== 'false' ? 'checked' : ''} onchange="Admin.updateAnimPreview(false)"></label>
              <label class="anim-toggle-item"><span>Product & Card Hover Effects</span><input type="checkbox" name="anim_hover_enabled" ${s.anim_hover_enabled !== 'false' ? 'checked' : ''} onchange="Admin.updateAnimPreview(false)"></label>
              <label class="anim-toggle-item"><span>Scroll Reveal Animations</span><input type="checkbox" name="anim_scroll_enabled" ${s.anim_scroll_enabled !== 'false' ? 'checked' : ''} onchange="Admin.updateAnimPreview(true)"></label>
              <label class="anim-toggle-item"><span>Page & Modal Transitions</span><input type="checkbox" name="anim_page_transitions" ${s.anim_page_transitions !== 'false' ? 'checked' : ''} onchange="Admin.updateAnimPreview(false)"></label>
              <label class="anim-toggle-item"><span>Cart & Checkout Animations</span><input type="checkbox" name="anim_cart_enabled" ${s.anim_cart_enabled !== 'false' ? 'checked' : ''} onchange="Admin.updateAnimPreview(false)"></label>
              <label class="anim-toggle-item"><span>Floating Floral Decorations</span><input type="checkbox" name="anim_floating_decor" ${s.anim_floating_decor !== 'false' ? 'checked' : ''} onchange="Admin.updateAnimPreview(false)"></label>
              <label class="anim-toggle-item"><span>Sparkle & Shimmer Effects</span><input type="checkbox" name="anim_sparkles_enabled" ${s.anim_sparkles_enabled !== 'false' ? 'checked' : ''} onchange="Admin.updateAnimPreview(false)"></label>
            </div>

            <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:22px;">
              <button type="button" class="adm-btn adm-btn-outline" onclick="Admin.updateAnimPreview(true)">▶ Preview Animation</button>
              <button type="submit" class="adm-btn adm-btn-primary">Save Settings</button>
              <button type="button" class="adm-btn adm-btn-danger" onclick="Admin.resetAnimationSettings()">Reset to Default</button>
            </div>
          </div>
        </div>

        <div class="adm-card" style="position:sticky;top:86px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h3 style="font-size:1.45rem;">Live Animation Preview</h3>
            <span id="pvStatusBadge" class="status-pill status-Delivered">Active</span>
          </div>
          <p style="font-size:.82rem;color:var(--adm-muted);margin-bottom:14px;">Changes update immediately. Hover the product card below or click <strong>Preview Animation</strong> to replay.</p>

          <div id="animPreviewStage" class="anim-preview-stage" data-hover="true">
            <div id="pvFloral" class="pv-floral">
              <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M32 10c4 8 4 16 0 22-4-6-4-14 0-22zM32 54c-4-8-4-16 0-22 4 6 4 14 0 22zM10 32c8-4 16-4 22 0-6 4-14 4-22 0zM54 32c-8 4-16 4-22 0 6-4 14-4 22 0z"/><circle cx="32" cy="32" r="4" fill="currentColor"/></svg>
            </div>
            <div id="pvSparkles">
              <span class="pv-sparkle" style="top:18%;left:14%;animation-delay:0s;"></span>
              <span class="pv-sparkle" style="top:34%;right:16%;animation-delay:0.9s;"></span>
              <span class="pv-sparkle" style="bottom:20%;left:20%;animation-delay:1.7s;"></span>
              <span class="pv-sparkle" style="bottom:28%;right:22%;animation-delay:2.3s;"></span>
            </div>

            <div class="pv-target" id="pvHeroText" style="text-align:center;position:relative;z-index:2;">
              <div style="font-size:.68rem;letter-spacing:.18em;color:var(--adm-accent);font-weight:700;">RESINBYUNZE PREVIEW</div>
              <h3 style="font-size:1.5rem;margin-top:4px;">Beautifully Handmade</h3>
            </div>

            <div class="anim-preview-card pv-target" id="pvProductCard">
              <img src="/static/images/cat-jewellery.jpg" alt="Preview Resin Jewellery">
              <div style="padding:12px;">
                <div style="font-size:.7rem;color:var(--adm-accent);text-transform:uppercase;letter-spacing:.08em;">Resin Jewellery</div>
                <div style="font-family:'Cormorant Garamond',serif;font-size:1.1rem;font-weight:600;margin:2px 0 6px;">Blush Petal Earrings</div>
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong>${this.money(1950)}</strong>
                  <span style="font-size:.72rem;padding:4px 10px;border-radius:999px;background:var(--adm-text);color:#fff;">Add to Bag</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    `;
    this.updateAnimPreview(true);
  },

  onAnimSpeedChange(speed) {
    const durInput = document.querySelector('#animForm input[name="anim_duration_ms"]');
    const preset = speed === 'slow' ? 950 : speed === 'fast' ? 350 : 650;
    if (durInput) {
      durInput.value = preset;
      const ro = document.getElementById('durReadout');
      if (ro) ro.textContent = `${preset}ms`;
    }
    this.updateAnimPreview(true);
  },

  readAnimFormPayload() {
    const form = document.getElementById('animForm');
    if (!form) return {};
    const cb = (name) => (form.querySelector(`[name="${name}"]`)?.checked ? 'true' : 'false');
    const val = (name) => form.querySelector(`[name="${name}"]`)?.value || '';
    return {
      anim_enabled: cb('anim_enabled'),
      anim_style: val('anim_style'),
      anim_speed: val('anim_speed'),
      anim_intensity: val('anim_intensity'),
      anim_duration_ms: val('anim_duration_ms'),
      anim_delay_ms: val('anim_delay_ms'),
      anim_hero_enabled: cb('anim_hero_enabled'),
      anim_nav_enabled: cb('anim_nav_enabled'),
      anim_hover_enabled: cb('anim_hover_enabled'),
      anim_scroll_enabled: cb('anim_scroll_enabled'),
      anim_page_transitions: cb('anim_page_transitions'),
      anim_cart_enabled: cb('anim_cart_enabled'),
      anim_floating_decor: cb('anim_floating_decor'),
      anim_sparkles_enabled: cb('anim_sparkles_enabled'),
    };
  },

  updateAnimPreview(replay = false) {
    const cfg = this.readAnimFormPayload();
    const stage = document.getElementById('animPreviewStage');
    const badge = document.getElementById('pvStatusBadge');
    if (!stage) return;

    const enabled = cfg.anim_enabled === 'true' && cfg.anim_style !== 'none';
    const mult = cfg.anim_speed === 'slow' ? 1.35 : cfg.anim_speed === 'fast' ? 0.65 : 1;
    const effDur = Math.round((parseInt(cfg.anim_duration_ms || '650', 10) || 650) * mult);
    const dist = cfg.anim_intensity === 'subtle' ? '14px' : cfg.anim_intensity === 'rich' ? '40px' : '26px';
    const lift = cfg.anim_intensity === 'subtle' ? '-4px' : cfg.anim_intensity === 'rich' ? '-11px' : '-7px';

    stage.style.setProperty('--pv-duration', `${effDur}ms`);
    stage.style.setProperty('--pv-delay', `${cfg.anim_delay_ms}ms`);
    stage.style.setProperty('--pv-dist', dist);
    stage.style.setProperty('--pv-lift', lift);
    stage.dataset.hover = String(cfg.anim_enabled === 'true' && cfg.anim_hover_enabled === 'true');

    const floral = document.getElementById('pvFloral');
    const sparkles = document.getElementById('pvSparkles');
    if (floral) floral.style.display = (cfg.anim_enabled === 'true' && cfg.anim_floating_decor === 'true') ? 'block' : 'none';
    if (sparkles) sparkles.style.display = (cfg.anim_enabled === 'true' && cfg.anim_sparkles_enabled === 'true') ? 'block' : 'none';

    if (badge) {
      badge.textContent = enabled ? `${cfg.anim_style} • ${effDur}ms` : 'Disabled';
      badge.className = `status-pill ${enabled ? 'status-Delivered' : 'status-Cancelled'}`;
    }

    if (replay) {
      const targets = stage.querySelectorAll('.pv-target');
      targets.forEach(t => {
        t.dataset.style = enabled ? cfg.anim_style : 'none';
        t.style.transition = 'none';
        t.classList.add('pv-hidden');
      });
      void stage.offsetWidth;
      requestAnimationFrame(() => {
        targets.forEach((t, idx) => {
          t.style.transition = '';
          t.style.transitionDelay = `${(parseInt(cfg.anim_delay_ms || '0', 10) || 0) + idx * 100}ms`;
          t.classList.remove('pv-hidden');
        });
      });
    }
  },

  async saveAnimationSettings(e) {
    e.preventDefault();
    const payload = this.readAnimFormPayload();
    const res = await this.api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) });
    this.settings = res.settings;
    this.toast('Animation & Motion settings saved and live on storefront!');
  },

  async resetAnimationSettings() {
    const res = await this.api('/api/admin/settings/reset-animations', { method: 'POST' });
    this.settings = res.settings;
    this.toast('Animation settings reset to luxury defaults');
    await this.renderAnimations();
  },

  /* ---------------- 7. COUPONS ---------------- */
  async renderCoupons() {
    const res = await this.api('/api/admin/coupons');
    this.coupons = res.coupons;
    document.getElementById('admContent').innerHTML = `
      <div class="adm-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
          <h3 style="font-size:1.55rem;">Discount Coupons</h3>
          <button class="adm-btn adm-btn-primary" onclick="Admin.openCouponModal(null)">+ Create Coupon</button>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Code</th><th>Discount</th><th>Min Order</th><th>Usage</th><th>Expires</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${this.coupons.map(c => `
                <tr>
                  <td><strong>${this.esc(c.code)}</strong></td>
                  <td>${c.discount_type === 'percentage' ? `${c.discount_value}%` : this.money(c.discount_value)}</td>
                  <td>${this.money(c.min_order_amount)}</td>
                  <td>${c.used_count} / ${c.max_uses ?? '∞'}</td>
                  <td>${c.expires_at || 'No Expiry'}</td>
                  <td><span class="status-pill ${c.is_active ? 'status-Delivered' : 'status-Cancelled'}">${c.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td>
                    <button class="adm-btn adm-btn-outline adm-btn-sm" onclick="Admin.openCouponModal(${c.id})">Edit</button>
                    <button class="adm-btn adm-btn-danger adm-btn-sm" onclick="Admin.deleteCoupon(${c.id})">Delete</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  openCouponModal(id) {
    const c = id ? this.coupons.find(x => x.id === id) : null;
    this.openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h2 style="font-size:1.65rem;">${c ? 'Edit Coupon' : 'Create Coupon'}</h2>
        <button onclick="Admin.closeModal()" style="border:none;background:none;font-size:1.5rem;">×</button>
      </div>
      <form onsubmit="Admin.saveCoupon(event, ${c ? c.id : 'null'})">
        <div class="adm-form-grid">
          <div class="adm-field"><label>Coupon Code *</label><input name="code" required value="${this.esc(c?.code || '')}" placeholder="EID15"></div>
          <div class="adm-field"><label>Discount Type</label><select name="discount_type"><option value="percentage" ${c?.discount_type === 'percentage' ? 'selected' : ''}>Percentage (%)</option><option value="fixed" ${c?.discount_type === 'fixed' ? 'selected' : ''}>Fixed Amount</option></select></div>
          <div class="adm-field"><label>Discount Value *</label><input name="discount_value" type="number" step="0.01" required value="${c?.discount_value ?? 10}"></div>
          <div class="adm-field"><label>Minimum Order Amount</label><input name="min_order_amount" type="number" value="${c?.min_order_amount ?? 0}"></div>
          <div class="adm-field"><label>Usage Limit (Blank = Unlimited)</label><input name="max_uses" type="number" value="${c?.max_uses ?? ''}"></div>
          <div class="adm-field"><label>Expiry Date</label><input name="expires_at" type="date" value="${this.esc(c?.expires_at || '')}"></div>
        </div>
        <label style="display:inline-flex;gap:8px;margin:10px 0 18px;"><input type="checkbox" name="is_active" ${c ? (c.is_active ? 'checked' : '') : 'checked'}> Active</label>
        <div style="display:flex;gap:10px;justify-content:flex-end;">
          <button type="button" class="adm-btn adm-btn-outline" onclick="Admin.closeModal()">Cancel</button>
          <button type="submit" class="adm-btn adm-btn-primary">Save Coupon</button>
        </div>
      </form>
    `);
  },

  async saveCoupon(e, id) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      code: fd.get('code'),
      discount_type: fd.get('discount_type'),
      discount_value: parseFloat(fd.get('discount_value')),
      min_order_amount: parseFloat(fd.get('min_order_amount') || '0'),
      max_uses: fd.get('max_uses') ? parseInt(fd.get('max_uses'), 10) : null,
      expires_at: fd.get('expires_at') || null,
      is_active: !!fd.get('is_active'),
    };
    try {
      await this.api(id ? `/api/admin/coupons/${id}` : '/api/admin/coupons', { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
      this.closeModal();
      this.toast('Coupon saved!');
      await this.renderCoupons();
    } catch (err) { this.toast(err.message); }
  },

  async deleteCoupon(id) {
    if (!confirm('Delete this coupon?')) return;
    await this.api(`/api/admin/coupons/${id}`, { method: 'DELETE' });
    this.toast('Coupon deleted');
    await this.renderCoupons();
  },

  /* ---------------- 8. STORE, PAYMENT & SEO SETTINGS ---------------- */
  async renderSettings() {
    const res = await this.api('/api/admin/settings');
    this.settings = res.settings;
    const s = this.settings;
    document.getElementById('admContent').innerHTML = `
      <form onsubmit="Admin.saveSettingsForm(event)">
        <div class="adm-card">
          <h3 style="font-size:1.5rem;margin-bottom:14px;">Store Information, Currency & Shipping</h3>
          <div class="adm-form-grid">
            <div class="adm-field"><label>Store Email</label><input name="store_email" value="${this.esc(s.store_email)}"></div>
            <div class="adm-field"><label>Store Phone</label><input name="store_phone" value="${this.esc(s.store_phone)}"></div>
            <div class="adm-field"><label>Store Address</label><input name="store_address" value="${this.esc(s.store_address)}"></div>
            <div class="adm-field"><label>WhatsApp Number (digits with country code)</label><input name="whatsapp_number" value="${this.esc(s.whatsapp_number)}"></div>
            <div class="adm-field"><label>WhatsApp Default Message</label><input name="whatsapp_message" value="${this.esc(s.whatsapp_message)}"></div>
            <div class="adm-field"><label>Currency Symbol</label><input name="currency_symbol" value="${this.esc(s.currency_symbol)}"></div>
            <div class="adm-field"><label>Flat Shipping Charge</label><input name="shipping_flat_rate" type="number" value="${this.esc(s.shipping_flat_rate)}"></div>
            <div class="adm-field"><label>Free Shipping Threshold (0 = disabled)</label><input name="free_shipping_threshold" type="number" value="${this.esc(s.free_shipping_threshold)}"></div>
          </div>
        </div>

        <div class="adm-card">
          <h3 style="font-size:1.5rem;margin-bottom:14px;">Payment Methods Configuration</h3>
          <p style="font-size:.84rem;color:var(--adm-muted);margin-bottom:14px;">Only enabled and properly configured payment methods appear at checkout.</p>
          <div class="adm-form-grid">
            <div class="adm-field"><label>Cash on Delivery</label><select name="payment_cod_enabled"><option value="true" ${s.payment_cod_enabled === 'true' ? 'selected' : ''}>Enabled</option><option value="false" ${s.payment_cod_enabled === 'false' ? 'selected' : ''}>Disabled</option></select></div>
            <div class="adm-field"><label>COD Display Label</label><input name="payment_cod_label" value="${this.esc(s.payment_cod_label)}"></div>
            <div class="adm-field"><label>Direct Bank Transfer</label><select name="payment_bank_enabled"><option value="true" ${s.payment_bank_enabled === 'true' ? 'selected' : ''}>Enabled</option><option value="false" ${s.payment_bank_enabled === 'false' ? 'selected' : ''}>Disabled</option></select></div>
            <div class="adm-field"><label>Bank Transfer Label</label><input name="payment_bank_label" value="${this.esc(s.payment_bank_label)}"></div>
          </div>
          <div class="adm-field"><label>Bank Account Details / Instructions</label><textarea name="payment_bank_details" rows="2">${this.esc(s.payment_bank_details)}</textarea></div>
          <div class="adm-form-grid">
            <div class="adm-field"><label>Online Payment Gateway</label><select name="payment_online_enabled"><option value="false" ${s.payment_online_enabled !== 'true' ? 'selected' : ''}>Disabled (Not Configured)</option><option value="true" ${s.payment_online_enabled === 'true' ? 'selected' : ''}>Enabled (Requires Provider Below)</option></select></div>
            <div class="adm-field"><label>Gateway Provider (e.g. Stripe / PayFast / JazzCash)</label><input name="payment_online_provider" value="${this.esc(s.payment_online_provider)}"></div>
            <div class="adm-field"><label>Gateway Public Key / Merchant ID</label><input name="payment_online_public_key" value="${this.esc(s.payment_online_public_key)}"></div>
            <div class="adm-field"><label>Gateway Checkout Instructions</label><input name="payment_online_instructions" value="${this.esc(s.payment_online_instructions)}"></div>
          </div>
        </div>

        <div class="adm-card">
          <h3 style="font-size:1.5rem;margin-bottom:14px;">Email & SEO Settings</h3>
          <div class="adm-form-grid">
            <div class="adm-field"><label>SMTP Host</label><input name="smtp_host" value="${this.esc(s.smtp_host)}"></div>
            <div class="adm-field"><label>SMTP Port</label><input name="smtp_port" value="${this.esc(s.smtp_port)}"></div>
            <div class="adm-field"><label>SMTP Username</label><input name="smtp_user" value="${this.esc(s.smtp_user)}"></div>
            <div class="adm-field"><label>Email From Name</label><input name="email_from_name" value="${this.esc(s.email_from_name)}"></div>
          </div>
          <div class="adm-field"><label>Default SEO Meta Title</label><input name="seo_meta_title" value="${this.esc(s.seo_meta_title)}"></div>
          <div class="adm-field"><label>Default SEO Meta Description</label><textarea name="seo_meta_description" rows="2">${this.esc(s.seo_meta_description)}</textarea></div>
          <div class="adm-field"><label>SEO Keywords</label><input name="seo_keywords" value="${this.esc(s.seo_keywords)}"></div>
        </div>

        <button type="submit" class="adm-btn adm-btn-primary" style="padding:13px 28px;">Save Store Settings</button>
      </form>
    `;
  },

  async saveSettingsForm(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd);
    const res = await this.api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) });
    this.settings = res.settings;
    this.toast('Settings saved and live on storefront!');
  },

  /* ---------------- 9. INBOX ---------------- */
  async renderInbox() {
    const res = await this.api('/api/admin/inbox');
    document.getElementById('admContent').innerHTML = `
      <div class="adm-card">
        <h3 style="font-size:1.5rem;margin-bottom:14px;">Contact Messages (${res.messages.length})</h3>
        ${res.messages.map(m => `
          <div style="padding:14px;border-bottom:1px solid var(--adm-border);">
            <div style="display:flex;justify-content:space-between;">
              <strong>${this.esc(m.name)} (${this.esc(m.email)}) — ${this.esc(m.subject)}</strong>
              <small style="color:var(--adm-muted);">${new Date(m.created_at).toLocaleString()}</small>
            </div>
            <p style="margin-top:6px;font-size:.9rem;">${this.esc(m.message)}</p>
          </div>
        `).join('') || '<p style="color:var(--adm-muted);">No contact inquiries yet.</p>'}
      </div>
      <div class="adm-card">
        <h3 style="font-size:1.5rem;margin-bottom:14px;">Newsletter Subscribers (${res.subscribers.length})</h3>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${res.subscribers.map(s => `<span class="status-pill status-Processing">${this.esc(s.email)}</span>`).join('') || '<p style="color:var(--adm-muted);">No subscribers yet.</p>'}
        </div>
      </div>
    `;
  },
};

document.addEventListener('DOMContentLoaded', () => Admin.init());
