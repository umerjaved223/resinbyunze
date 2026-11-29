import { getStore } from "https://esm.sh/@netlify/blobs@8.1.0";
import { SEED_DATA } from "./seed-data.js";

const COOKIE_NAME = "rbu_session";
const SECRET = (typeof Netlify !== "undefined" && Netlify.env?.get("RESINBYUNZE_SECRET_KEY")) || "resinbyunze-luxury-artisan-secret-key-2026";

const enc = new TextEncoder();

function jsonRes(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

function errRes(detail, status = 400) {
  return jsonRes({ detail }, status);
}

function toHex(buf) {
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function randHex(bytes = 12) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(str));
  return toHex(buf);
}

async function hashPassword(password) {
  const salt = randHex(12);
  const digest = await sha256Hex(`${salt}:${password}:${SECRET}`);
  return `sha256$${salt}$${digest}`;
}

async function verifyPassword(password, stored) {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts[0] === "sha256" && parts.length === 3) {
    const digest = await sha256Hex(`${parts[1]}:${password}:${SECRET}`);
    return digest === parts[2];
  }
  return false;
}

async function signToken(payloadObj) {
  const b64 = btoa(JSON.stringify(payloadObj));
  const sig = await sha256Hex(`${b64}.${SECRET}`);
  return `${b64}.${sig}`;
}

async function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [b64, sig] = token.split(".");
  const expected = await sha256Hex(`${b64}.${SECRET}`);
  if (sig !== expected) return null;
  try {
    return JSON.parse(atob(b64));
  } catch {
    return null;
  }
}

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-") || `item-${randHex(3)}`;
}

async function getDB() {
  const store = getStore("resinbyunze-data");
  let state = await store.get("db_v1", { type: "json" });
  if (!state) {
    const adminHash = await hashPassword("Admin@123");
    const custHash = await hashPassword("Customer@123");
    state = {
      settings: { ...SEED_DATA.settings },
      categories: JSON.parse(JSON.stringify(SEED_DATA.categories)),
      products: JSON.parse(JSON.stringify(SEED_DATA.products)),
      coupons: JSON.parse(JSON.stringify(SEED_DATA.coupons)),
      users: [
        {
          id: 1,
          full_name: "Unze Admin",
          email: "admin@resinbyunze.com",
          phone: "+92 300 1234567",
          password_hash: adminHash,
          role: "admin",
          is_active: true,
          created_at: new Date().toISOString(),
        },
        {
          id: 2,
          full_name: "Ayesha Khan",
          email: "ayesha@example.com",
          phone: "+92 321 7654321",
          password_hash: custHash,
          role: "customer",
          is_active: true,
          created_at: new Date().toISOString(),
        },
      ],
      addresses: [
        {
          id: 1,
          user_id: 2,
          label: "Home",
          recipient_name: "Ayesha Khan",
          phone: "+92 321 7654321",
          street_address: "House 24-B, Street 7, DHA Phase 5",
          city: "Lahore",
          state: "Punjab",
          postal_code: "54792",
          country: "Pakistan",
          is_default: true,
        },
      ],
      wishlists: {}, // { [userId]: [productId, ...] }
      orders: [],
      subscribers: [],
      messages: [],
      nextIds: {
        category: 100,
        product: 100,
        coupon: 100,
        user: 10,
        address: 10,
        order: 1,
        subscriber: 1,
        message: 1,
      },
    };
    await store.setJSON("db_v1", state);
  }
  return { store, state };
}

async function saveDB(store, state) {
  await store.setJSON("db_v1", state);
}

function hydrateProduct(p, categories) {
  const cat = categories.find(c => c.id === p.category_id);
  const sub = categories.find(c => c.id === p.subcategory_id);
  const images = Array.isArray(p.images) && p.images.length
    ? p.images
    : [{ id: 1, image_url: "/static/images/cat-jewellery.jpg", alt_text: p.name, is_primary: true, sort_order: 0 }];
  const primary = images.find(i => i.is_primary)?.image_url || images[0].image_url;
  const effective = (p.sale_price !== null && p.sale_price !== undefined && p.sale_price < p.price) ? p.sale_price : p.price;
  const discount = (p.sale_price !== null && p.sale_price !== undefined && p.price > 0 && p.sale_price < p.price)
    ? Math.round((1 - p.sale_price / p.price) * 100)
    : 0;
  return {
    ...p,
    category_name: cat?.name || p.category_name || "",
    category_slug: cat?.slug || p.category_slug || "",
    subcategory_name: sub?.name || p.subcategory_name || "",
    subcategory_slug: sub?.slug || p.subcategory_slug || "",
    effective_price: effective,
    discount_percent: discount,
    primary_image: primary,
    images,
  };
}

function buildCategoryTree(categories) {
  const active = categories.filter(c => c.is_active !== false);
  const mains = active.filter(c => !c.parent_id).sort((a, b) => (a.sort_order - b.sort_order) || (a.id - b.id));
  return mains.map(m => ({
    ...m,
    subcategories: active
      .filter(s => s.parent_id === m.id)
      .sort((a, b) => (a.sort_order - b.sort_order) || (a.id - b.id)),
  }));
}

async function getCurrentUser(context, state) {
  const tok = context.cookies.get(COOKIE_NAME);
  if (!tok) return null;
  const data = await verifyToken(tok);
  if (!data) return null;
  return state.users.find(u => u.id === data.uid && u.is_active) || null;
}

function evaluateCoupon(state, code, subtotal) {
  const cleaned = String(code || "").trim().toUpperCase();
  const c = state.coupons.find(x => x.code === cleaned && x.is_active);
  if (!c) return { error: "Invalid or inactive coupon code.", status: 404 };
  if (c.expires_at && new Date(c.expires_at) < new Date()) return { error: "This coupon has expired.", status: 400 };
  if (c.max_uses && c.used_count >= c.max_uses) return { error: "This coupon has reached its usage limit.", status: 400 };
  if (subtotal < (c.min_order_amount || 0)) return { error: `Minimum order amount of ${c.min_order_amount} required.`, status: 400 };
  const discount = c.discount_type === "percentage"
    ? Math.round(subtotal * (c.discount_value / 100) * 100) / 100
    : Math.round(Math.min(c.discount_value, subtotal) * 100) / 100;
  return { coupon: c, discount };
}

export default async (request, context) => {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method.toUpperCase();

  if (path === "/api/health") {
    return jsonRes({ status: "ok", service: "resinbyunze-netlify-edge-api" });
  }

  try {
    const { store, state } = await getDB();
    const user = await getCurrentUser(context, state);

    // ---------------- PUBLIC ENDPOINTS ----------------
    if (path === "/api/bootstrap" && method === "GET") {
      const publicSettings = Object.fromEntries(
        Object.entries(state.settings).filter(([k]) => !k.startsWith("smtp_"))
      );
      return jsonRes({
        settings: publicSettings,
        categories: buildCategoryTree(state.categories),
        user: user ? { id: user.id, full_name: user.full_name, email: user.email, phone: user.phone, role: user.role } : null,
        wishlist_ids: user ? (state.wishlists[String(user.id)] || []) : [],
      });
    }

    if (path === "/api/products" && method === "GET") {
      const sp = url.searchParams;
      let list = state.products.filter(p => p.is_published !== false).map(p => hydrateProduct(p, state.categories));
      const search = (sp.get("search") || "").trim().toLowerCase();
      if (search) {
        list = list.filter(p =>
          p.name.toLowerCase().includes(search) ||
          (p.short_description || "").toLowerCase().includes(search) ||
          (p.description || "").toLowerCase().includes(search) ||
          (p.category_name || "").toLowerCase().includes(search)
        );
      }
      const catSlug = sp.get("category");
      if (catSlug) {
        const catObj = state.categories.find(c => c.slug === catSlug);
        if (!catObj) return jsonRes({ products: [], total: 0 });
        list = catObj.parent_id
          ? list.filter(p => p.subcategory_id === catObj.id)
          : list.filter(p => p.category_id === catObj.id);
      }
      const subSlug = sp.get("subcategory");
      if (subSlug) {
        const subObj = state.categories.find(c => c.slug === subSlug);
        if (subObj) list = list.filter(p => p.subcategory_id === subObj.id);
      }
      if (sp.get("bestseller") === "true") list = list.filter(p => p.is_bestseller);
      if (sp.get("featured") === "true") list = list.filter(p => p.is_featured);
      if (sp.get("customizable") === "true") list = list.filter(p => p.is_customizable);
      if (sp.get("min_price")) list = list.filter(p => p.effective_price >= parseFloat(sp.get("min_price")));
      if (sp.get("max_price")) list = list.filter(p => p.effective_price <= parseFloat(sp.get("max_price")));

      const sort = sp.get("sort") || "newest";
      if (sort === "price_asc") list.sort((a, b) => a.effective_price - b.effective_price);
      else if (sort === "price_desc") list.sort((a, b) => b.effective_price - a.effective_price);
      else if (sort === "popularity") list.sort((a, b) => (b.popularity_score || 0) - (a.popularity_score || 0));
      else list.sort((a, b) => b.id - a.id);

      const limit = Math.min(200, Math.max(1, parseInt(sp.get("limit") || "100", 10)));
      return jsonRes({ products: list.slice(0, limit), total: list.length });
    }

    if (path.startsWith("/api/products/") && method === "GET") {
      const slug = decodeURIComponent(path.slice("/api/products/".length));
      const found = state.products.find(p => p.slug === slug && p.is_published !== false);
      if (!found) return errRes("Product not found.", 404);
      const product = hydrateProduct(found, state.categories);
      let related = state.products
        .filter(p => p.is_published !== false && p.id !== found.id && p.category_id === found.category_id)
        .slice(0, 4);
      if (related.length < 4) {
        const used = new Set([found.id, ...related.map(r => r.id)]);
        const extra = state.products
          .filter(p => p.is_published !== false && !used.has(p.id))
          .sort((a, b) => (b.popularity_score || 0) - (a.popularity_score || 0))
          .slice(0, 4 - related.length);
        related = related.concat(extra);
      }
      return jsonRes({ product, related: related.map(r => hydrateProduct(r, state.categories)) });
    }

    if (path === "/api/coupons/validate" && method === "POST") {
      const body = await request.json();
      const res = evaluateCoupon(state, body.code, parseFloat(body.subtotal || 0));
      if (res.error) return errRes(res.error, res.status);
      return jsonRes({
        valid: true,
        code: res.coupon.code,
        discount_type: res.coupon.discount_type,
        discount_value: res.coupon.discount_value,
        discount_amount: res.discount,
        message: `Coupon ${res.coupon.code} applied! You saved ${res.discount.toFixed(0)}.`,
      });
    }

    if (path === "/api/orders" && method === "POST") {
      const body = await request.json();
      if (!Array.isArray(body.items) || !body.items.length) return errRes("Your cart is empty.");
      const s = state.settings;
      const enabled = [];
      if (s.payment_cod_enabled === "true") enabled.push("cod");
      if (s.payment_bank_enabled === "true") enabled.push("bank_transfer");
      if (s.payment_online_enabled === "true" && s.payment_online_provider) enabled.push("online");
      if (!enabled.includes(body.payment_method)) return errRes("Selected payment method is not available.");

      let subtotal = 0;
      const items = [];
      for (const item of body.items) {
        const prod = state.products.find(p => p.id === item.product_id && p.is_published !== false);
        if (!prod) return errRes(`Product #${item.product_id} is no longer available.`, 404);
        if (prod.stock < item.quantity) return errRes(`Only ${prod.stock} left in stock for '${prod.name}'.`);
        const hp = hydrateProduct(prod, state.categories);
        const lineTotal = Math.round(hp.effective_price * item.quantity * 100) / 100;
        subtotal += lineTotal;
        items.push({
          id: items.length + 1,
          product_id: prod.id,
          product_name: prod.name,
          product_image: hp.primary_image,
          unit_price: hp.effective_price,
          quantity: item.quantity,
          selected_color: item.selected_color || "",
          selected_size: item.selected_size || "",
          personalization_text: item.personalization_text || "",
          custom_instructions: item.custom_instructions || "",
          line_total: lineTotal,
        });
      }

      let discount = 0;
      let appliedCoupon = null;
      if ((body.coupon_code || "").trim()) {
        const cr = evaluateCoupon(state, body.coupon_code, subtotal);
        if (cr.error) return errRes(cr.error, cr.status);
        appliedCoupon = cr.coupon;
        discount = cr.discount;
      }

      const flat = parseFloat(s.shipping_flat_rate || "350");
      const freeTh = parseFloat(s.free_shipping_threshold || "5000");
      const shipping = (freeTh > 0 && (subtotal - discount) >= freeTh) ? 0 : flat;
      const total = Math.max(0, Math.round((subtotal - discount + shipping) * 100) / 100);

      const d = new Date();
      const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      const orderNum = `RBU-${ymd}-${randHex(3).toUpperCase().slice(0, 5)}`;

      const order = {
        id: state.nextIds.order++,
        order_number: orderNum,
        user_id: user ? user.id : null,
        customer_name: String(body.customer_name || "").trim(),
        customer_email: String(body.customer_email || "").trim().toLowerCase(),
        customer_phone: String(body.customer_phone || "").trim(),
        shipping_address: String(body.shipping_address || "").trim(),
        city: String(body.city || "").trim(),
        state: String(body.state || "").trim(),
        postal_code: String(body.postal_code || "").trim(),
        country: String(body.country || "Pakistan").trim(),
        payment_method: body.payment_method,
        payment_status: "unpaid",
        status: "Pending",
        subtotal: Math.round(subtotal * 100) / 100,
        discount_amount: discount,
        shipping_cost: shipping,
        total_amount: total,
        coupon_code: appliedCoupon ? appliedCoupon.code : "",
        notes: String(body.notes || "").trim(),
        tracking_number: "",
        created_at: new Date().toISOString(),
        items,
        history: [{ status: "Pending", note: "Order received by RESINBYUNZE studio.", created_at: new Date().toISOString() }],
      };

      for (const item of body.items) {
        const prod = state.products.find(p => p.id === item.product_id);
        if (prod) {
          prod.stock = Math.max(0, prod.stock - item.quantity);
          prod.popularity_score = (prod.popularity_score || 0) + item.quantity;
        }
      }
      if (appliedCoupon) appliedCoupon.used_count = (appliedCoupon.used_count || 0) + 1;
      state.orders.unshift(order);
      await saveDB(store, state);

      return jsonRes({
        success: true,
        order_number: order.order_number,
        total_amount: order.total_amount,
        status: order.status,
        payment_method: order.payment_method,
        bank_details: order.payment_method === "bank_transfer" ? (s.payment_bank_details || "") : "",
      });
    }

    if (path.startsWith("/api/orders/track/") && method === "GET") {
      const num = decodeURIComponent(path.slice("/api/orders/track/".length)).trim().toUpperCase();
      const order = state.orders.find(o => o.order_number === num);
      if (!order) return errRes("No order found with that order number.", 404);
      return jsonRes(order);
    }

    if (path === "/api/newsletter" && method === "POST") {
      const body = await request.json();
      const email = String(body.email || "").trim().toLowerCase();
      if (!email.includes("@")) return errRes("Please enter a valid email address.");
      if (state.subscribers.some(s => s.email === email)) {
        return jsonRes({ success: true, message: "You are already subscribed to the RESINBYUNZE studio list!" });
      }
      state.subscribers.unshift({ id: state.nextIds.subscriber++, email, created_at: new Date().toISOString() });
      await saveDB(store, state);
      return jsonRes({ success: true, message: "Welcome to RESINBYUNZE! Use code WELCOME10 for 10% off your first order." });
    }

    if (path === "/api/contact" && method === "POST") {
      const body = await request.json();
      state.messages.unshift({
        id: state.nextIds.message++,
        name: String(body.name || "").trim(),
        email: String(body.email || "").trim().toLowerCase(),
        phone: String(body.phone || "").trim(),
        subject: String(body.subject || "General Inquiry").trim(),
        message: String(body.message || "").trim(),
        is_read: false,
        created_at: new Date().toISOString(),
      });
      await saveDB(store, state);
      return jsonRes({ success: true, message: "Thank you for reaching out! Our studio team will reply shortly." });
    }

    // ---------------- AUTH & ACCOUNT ----------------
    if (path === "/api/auth/register" && method === "POST") {
      const body = await request.json();
      const email = String(body.email || "").trim().toLowerCase();
      if (state.users.some(u => u.email === email)) return errRes("An account with this email already exists.");
      const u = {
        id: state.nextIds.user++,
        full_name: String(body.full_name || "").trim(),
        email,
        phone: String(body.phone || "").trim(),
        password_hash: await hashPassword(String(body.password || "")),
        role: "customer",
        is_active: true,
        created_at: new Date().toISOString(),
      };
      state.users.push(u);
      await saveDB(store, state);
      const token = await signToken({ uid: u.id, role: u.role });
      context.cookies.set({ name: COOKIE_NAME, value: token, path: "/", httpOnly: true, sameSite: "Lax", maxAge: 60 * 60 * 24 * 14 });
      return jsonRes({ success: true, user: { id: u.id, full_name: u.full_name, email: u.email, phone: u.phone, role: u.role } });
    }

    if (path === "/api/auth/login" && method === "POST") {
      const body = await request.json();
      const email = String(body.email || "").trim().toLowerCase();
      const u = state.users.find(x => x.email === email && x.is_active);
      if (!u || !(await verifyPassword(String(body.password || ""), u.password_hash))) {
        return errRes("Invalid email or password.", 401);
      }
      const token = await signToken({ uid: u.id, role: u.role });
      context.cookies.set({ name: COOKIE_NAME, value: token, path: "/", httpOnly: true, sameSite: "Lax", maxAge: 60 * 60 * 24 * 14 });
      return jsonRes({ success: true, user: { id: u.id, full_name: u.full_name, email: u.email, phone: u.phone, role: u.role } });
    }

    if (path === "/api/auth/logout" && method === "POST") {
      context.cookies.delete({ name: COOKIE_NAME, path: "/" });
      return jsonRes({ success: true });
    }

    if (path === "/api/auth/me" && method === "GET") {
      return jsonRes({
        user: user ? { id: user.id, full_name: user.full_name, email: user.email, phone: user.phone, role: user.role, created_at: user.created_at } : null,
      });
    }

    if (path === "/api/auth/profile" && method === "PUT") {
      if (!user) return errRes("Authentication required.", 401);
      const body = await request.json();
      user.full_name = String(body.full_name || user.full_name).trim();
      user.phone = String(body.phone || "").trim();
      await saveDB(store, state);
      return jsonRes({ success: true, user: { id: user.id, full_name: user.full_name, email: user.email, phone: user.phone, role: user.role } });
    }

    if (path === "/api/auth/password" && method === "PUT") {
      if (!user) return errRes("Authentication required.", 401);
      const body = await request.json();
      if (!(await verifyPassword(String(body.current_password || ""), user.password_hash))) {
        return errRes("Current password is incorrect.", 400);
      }
      user.password_hash = await hashPassword(String(body.new_password || ""));
      await saveDB(store, state);
      return jsonRes({ success: true, message: "Password updated successfully." });
    }

    if (path === "/api/account/orders" && method === "GET") {
      if (!user) return errRes("Authentication required.", 401);
      const orders = state.orders.filter(o => o.user_id === user.id || o.customer_email === user.email);
      return jsonRes({ orders });
    }

    if (path === "/api/account/addresses" && method === "GET") {
      if (!user) return errRes("Authentication required.", 401);
      return jsonRes({ addresses: state.addresses.filter(a => a.user_id === user.id) });
    }

    if (path === "/api/account/addresses" && method === "POST") {
      if (!user) return errRes("Authentication required.", 401);
      const body = await request.json();
      if (body.is_default) {
        state.addresses.filter(a => a.user_id === user.id).forEach(a => (a.is_default = false));
      }
      const addr = {
        id: state.nextIds.address++,
        user_id: user.id,
        label: body.label || "Home",
        recipient_name: body.recipient_name,
        phone: body.phone,
        street_address: body.street_address,
        city: body.city,
        state: body.state || "",
        postal_code: body.postal_code || "",
        country: body.country || "Pakistan",
        is_default: !!body.is_default,
      };
      state.addresses.push(addr);
      await saveDB(store, state);
      return jsonRes({ success: true, id: addr.id });
    }

    if (path.startsWith("/api/account/addresses/") && method === "DELETE") {
      if (!user) return errRes("Authentication required.", 401);
      const id = parseInt(path.split("/").pop(), 10);
      state.addresses = state.addresses.filter(a => !(a.id === id && a.user_id === user.id));
      await saveDB(store, state);
      return jsonRes({ success: true });
    }

    if (path === "/api/account/wishlist" && method === "GET") {
      if (!user) return errRes("Authentication required.", 401);
      const ids = state.wishlists[String(user.id)] || [];
      const prods = state.products
        .filter(p => ids.includes(p.id) && p.is_published !== false)
        .map(p => hydrateProduct(p, state.categories));
      return jsonRes({ products: prods });
    }

    if (path.startsWith("/api/account/wishlist/") && method === "POST") {
      if (!user) return errRes("Authentication required.", 401);
      const pid = parseInt(path.split("/").pop(), 10);
      const key = String(user.id);
      const ids = state.wishlists[key] || [];
      const exists = ids.includes(pid);
      state.wishlists[key] = exists ? ids.filter(x => x !== pid) : [...ids, pid];
      await saveDB(store, state);
      return jsonRes({ wishlisted: !exists });
    }

    // ---------------- ADMIN ENDPOINTS (RBAC PROTECTED) ----------------
    if (path.startsWith("/api/admin/")) {
      if (!user || user.role !== "admin") return errRes("Administrator access required.", 403);

      if (path === "/api/admin/dashboard" && method === "GET") {
        const totalSales = state.orders.filter(o => o.status !== "Cancelled").reduce((s, o) => s + (o.total_amount || 0), 0);
        const lowStock = state.products.filter(p => p.stock <= 5).map(p => hydrateProduct(p, state.categories));
        return jsonRes({
          metrics: {
            total_sales: Math.round(totalSales * 100) / 100,
            total_orders: state.orders.length,
            total_products: state.products.length,
            total_customers: state.users.filter(u => u.role === "customer").length,
            pending_orders: state.orders.filter(o => ["Pending", "Processing"].includes(o.status)).length,
            completed_orders: state.orders.filter(o => o.status === "Delivered").length,
            low_stock_count: lowStock.length,
            unread_messages: state.messages.filter(m => !m.is_read).length,
            subscribers_count: state.subscribers.length,
          },
          low_stock_products: lowStock.slice(0, 10),
          recent_orders: state.orders.slice(0, 8).map(o => ({
            id: o.id,
            order_number: o.order_number,
            customer_name: o.customer_name,
            customer_email: o.customer_email,
            total_amount: o.total_amount,
            status: o.status,
            payment_method: o.payment_method,
            items_count: (o.items || []).reduce((s, i) => s + i.quantity, 0),
            created_at: o.created_at,
          })),
        });
      }

      if (path === "/api/admin/upload" && method === "POST") {
        const form = await request.formData();
        const file = form.get("file");
        if (!file || typeof file.arrayBuffer !== "function") return errRes("No image file uploaded.");
        const origName = file.name || "upload.png";
        const ext = origName.includes(".") ? origName.slice(origName.lastIndexOf(".")).toLowerCase() : ".png";
        const key = `${randHex(12)}${ext}`;
        const buf = await file.arrayBuffer();
        const upStore = getStore("resinbyunze-uploads");
        await upStore.set(key, buf, { metadata: { contentType: file.type || "image/png" } });
        return jsonRes({ success: true, url: `/static/uploads/${key}`, filename: key });
      }

      // Products CRUD
      if (path === "/api/admin/products" && method === "GET") {
        return jsonRes({ products: [...state.products].sort((a, b) => b.id - a.id).map(p => hydrateProduct(p, state.categories)) });
      }
      if (path === "/api/admin/products" && method === "POST") {
        const body = await request.json();
        let slug = slugify(body.slug || body.name);
        let n = 2;
        while (state.products.some(p => p.slug === slug)) slug = `${slugify(body.name)}-${n++}`;
        const imgs = (body.images && body.images.length)
          ? body.images.map((im, idx) => ({ id: idx + 1, image_url: im.image_url, alt_text: im.alt_text || body.name, is_primary: !!im.is_primary, sort_order: idx }))
          : [{ id: 1, image_url: "/static/images/cat-jewellery.jpg", alt_text: body.name, is_primary: true, sort_order: 0 }];
        if (!imgs.some(i => i.is_primary)) imgs[0].is_primary = true;
        const prod = {
          id: state.nextIds.product++,
          name: String(body.name || "").trim(),
          slug,
          sku: (body.sku || "").trim() || `RBU-${randHex(3).toUpperCase().slice(0, 5)}`,
          short_description: body.short_description || "",
          description: body.description || "",
          price: Number(body.price || 0),
          sale_price: body.sale_price ? Number(body.sale_price) : null,
          stock: parseInt(body.stock ?? 10, 10),
          category_id: body.category_id || null,
          subcategory_id: body.subcategory_id || null,
          colors: body.colors || [],
          sizes: body.sizes || [],
          is_customizable: body.is_customizable !== false,
          customization_prompt: body.customization_prompt || "",
          is_featured: !!body.is_featured,
          is_bestseller: !!body.is_bestseller,
          is_published: body.is_published !== false,
          popularity_score: 50,
          meta_title: body.meta_title || `${body.name} | RESINBYUNZE`,
          meta_description: body.meta_description || body.short_description || "",
          images: imgs,
          created_at: new Date().toISOString(),
        };
        state.products.push(prod);
        await saveDB(store, state);
        return jsonRes({ success: true, product: hydrateProduct(prod, state.categories) });
      }
      if (path.startsWith("/api/admin/products/") && method === "PUT") {
        const id = parseInt(path.split("/").pop(), 10);
        const prod = state.products.find(p => p.id === id);
        if (!prod) return errRes("Product not found.", 404);
        const body = await request.json();
        Object.assign(prod, {
          name: String(body.name || prod.name).trim(),
          sku: body.sku ?? prod.sku,
          short_description: body.short_description ?? prod.short_description,
          description: body.description ?? prod.description,
          price: Number(body.price ?? prod.price),
          sale_price: body.sale_price ? Number(body.sale_price) : null,
          stock: parseInt(body.stock ?? prod.stock, 10),
          category_id: body.category_id ?? null,
          subcategory_id: body.subcategory_id ?? null,
          colors: body.colors ?? prod.colors,
          sizes: body.sizes ?? prod.sizes,
          is_customizable: body.is_customizable !== false,
          customization_prompt: body.customization_prompt ?? prod.customization_prompt,
          is_featured: !!body.is_featured,
          is_bestseller: !!body.is_bestseller,
          is_published: body.is_published !== false,
        });
        if (Array.isArray(body.images) && body.images.length) {
          prod.images = body.images.map((im, idx) => ({ id: idx + 1, image_url: im.image_url, alt_text: im.alt_text || prod.name, is_primary: !!im.is_primary, sort_order: idx }));
          if (!prod.images.some(i => i.is_primary)) prod.images[0].is_primary = true;
        }
        await saveDB(store, state);
        return jsonRes({ success: true, product: hydrateProduct(prod, state.categories) });
      }
      if (path.startsWith("/api/admin/products/") && method === "DELETE") {
        const id = parseInt(path.split("/").pop(), 10);
        state.products = state.products.filter(p => p.id !== id);
        await saveDB(store, state);
        return jsonRes({ success: true });
      }

      // Categories CRUD
      if (path === "/api/admin/categories" && method === "GET") {
        return jsonRes({ categories: state.categories });
      }
      if (path === "/api/admin/categories" && method === "POST") {
        const body = await request.json();
        let slug = slugify(body.slug || body.name);
        let n = 2;
        while (state.categories.some(c => c.slug === slug)) slug = `${slugify(body.name)}-${n++}`;
        const cat = {
          id: state.nextIds.category++,
          name: String(body.name || "").trim(),
          slug,
          description: body.description || "",
          image_url: body.image_url || "/static/images/cat-jewellery.jpg",
          banner_url: body.banner_url || "/static/images/hero-banner.jpg",
          parent_id: body.parent_id || null,
          sort_order: parseInt(body.sort_order ?? 10, 10),
          is_active: body.is_active !== false,
          meta_title: body.meta_title || `${body.name} | RESINBYUNZE`,
          meta_description: body.meta_description || body.description || "",
        };
        state.categories.push(cat);
        await saveDB(store, state);
        return jsonRes({ success: true, category: cat });
      }
      if (path.startsWith("/api/admin/categories/") && method === "PUT") {
        const id = parseInt(path.split("/").pop(), 10);
        const cat = state.categories.find(c => c.id === id);
        if (!cat) return errRes("Category not found.", 404);
        const body = await request.json();
        Object.assign(cat, {
          name: String(body.name || cat.name).trim(),
          description: body.description ?? cat.description,
          image_url: body.image_url || cat.image_url,
          banner_url: body.banner_url || cat.banner_url,
          parent_id: body.parent_id ?? null,
          sort_order: parseInt(body.sort_order ?? cat.sort_order, 10),
          is_active: body.is_active !== false,
        });
        await saveDB(store, state);
        return jsonRes({ success: true, category: cat });
      }
      if (path.startsWith("/api/admin/categories/") && method === "DELETE") {
        const id = parseInt(path.split("/").pop(), 10);
        state.categories = state.categories.filter(c => c.id !== id);
        await saveDB(store, state);
        return jsonRes({ success: true });
      }

      // Orders Management
      if (path === "/api/admin/orders" && method === "GET") {
        const st = url.searchParams.get("status");
        const list = (st && st !== "all") ? state.orders.filter(o => o.status === st) : state.orders;
        return jsonRes({ orders: list });
      }
      if (path.endsWith("/status") && path.startsWith("/api/admin/orders/") && method === "PUT") {
        const id = parseInt(path.split("/")[4], 10);
        const o = state.orders.find(x => x.id === id);
        if (!o) return errRes("Order not found.", 404);
        const body = await request.json();
        o.status = body.status || o.status;
        if (body.payment_status) o.payment_status = body.payment_status;
        if (body.tracking_number !== undefined) o.tracking_number = String(body.tracking_number).trim();
        o.history = o.history || [];
        o.history.push({ status: o.status, note: body.note || `Status updated to ${o.status}.`, created_at: new Date().toISOString() });
        await saveDB(store, state);
        return jsonRes({ success: true, status: o.status });
      }

      // Customers
      if (path === "/api/admin/customers" && method === "GET") {
        const customers = state.users.filter(u => u.role === "customer").map(u => {
          const orders = state.orders.filter(o => o.user_id === u.id || o.customer_email === u.email);
          const spent = orders.filter(o => o.status !== "Cancelled").reduce((s, o) => s + (o.total_amount || 0), 0);
          return {
            id: u.id,
            full_name: u.full_name,
            email: u.email,
            phone: u.phone,
            is_active: u.is_active,
            created_at: u.created_at,
            order_count: orders.length,
            total_spent: Math.round(spent * 100) / 100,
            orders: orders.map(o => ({ order_number: o.order_number, status: o.status, total_amount: o.total_amount, created_at: o.created_at })),
          };
        });
        return jsonRes({ customers });
      }

      // Coupons CRUD
      if (path === "/api/admin/coupons" && method === "GET") {
        return jsonRes({ coupons: state.coupons });
      }
      if (path === "/api/admin/coupons" && method === "POST") {
        const body = await request.json();
        const code = String(body.code || "").trim().toUpperCase();
        if (state.coupons.some(c => c.code === code)) return errRes("Coupon code already exists.");
        const c = {
          id: state.nextIds.coupon++,
          code,
          discount_type: body.discount_type || "percentage",
          discount_value: Number(body.discount_value || 10),
          min_order_amount: Number(body.min_order_amount || 0),
          max_uses: body.max_uses ? parseInt(body.max_uses, 10) : null,
          used_count: 0,
          expires_at: body.expires_at || "",
          is_active: body.is_active !== false,
        };
        state.coupons.unshift(c);
        await saveDB(store, state);
        return jsonRes({ success: true, id: c.id });
      }
      if (path.startsWith("/api/admin/coupons/") && method === "PUT") {
        const id = parseInt(path.split("/").pop(), 10);
        const c = state.coupons.find(x => x.id === id);
        if (!c) return errRes("Coupon not found.", 404);
        const body = await request.json();
        Object.assign(c, {
          code: String(body.code || c.code).trim().toUpperCase(),
          discount_type: body.discount_type || c.discount_type,
          discount_value: Number(body.discount_value ?? c.discount_value),
          min_order_amount: Number(body.min_order_amount ?? c.min_order_amount),
          max_uses: body.max_uses ? parseInt(body.max_uses, 10) : null,
          expires_at: body.expires_at || "",
          is_active: body.is_active !== false,
        });
        await saveDB(store, state);
        return jsonRes({ success: true });
      }
      if (path.startsWith("/api/admin/coupons/") && method === "DELETE") {
        const id = parseInt(path.split("/").pop(), 10);
        state.coupons = state.coupons.filter(x => x.id !== id);
        await saveDB(store, state);
        return jsonRes({ success: true });
      }

      // Settings, Theme & Animation Controls
      if (path === "/api/admin/settings" && method === "GET") {
        return jsonRes({ settings: state.settings });
      }
      if (path === "/api/admin/settings" && method === "PUT") {
        const body = await request.json();
        for (const [k, v] of Object.entries(body)) {
          if (k in SEED_DATA.settings) state.settings[k] = v == null ? "" : String(v);
        }
        await saveDB(store, state);
        return jsonRes({ success: true, settings: state.settings });
      }
      if (path === "/api/admin/settings/reset-theme" && method === "POST") {
        const keys = ["color_primary","color_primary_dark","color_accent","color_bg","color_surface","color_text","color_text_muted","font_heading","font_body"];
        keys.forEach(k => (state.settings[k] = SEED_DATA.settings[k]));
        await saveDB(store, state);
        return jsonRes({ success: true, settings: state.settings });
      }
      if (path === "/api/admin/settings/reset-animations" && method === "POST") {
        Object.keys(SEED_DATA.settings).filter(k => k.startsWith("anim_")).forEach(k => (state.settings[k] = SEED_DATA.settings[k]));
        await saveDB(store, state);
        return jsonRes({ success: true, settings: state.settings });
      }

      // Inbox
      if (path === "/api/admin/inbox" && method === "GET") {
        return jsonRes({ messages: state.messages, subscribers: state.subscribers });
      }
    }

    return errRes("Endpoint not found.", 404);
  } catch (err) {
    return errRes(`Server error: ${err?.message || String(err)}`, 500);
  }
};

export const config = {
  path: "/api/*",
};
