import io
import json
import time
import urllib.request
import urllib.error
from PIL import Image
from fastapi.testclient import TestClient
from app.main import app

def run_tests():
    with TestClient(app) as client:
        # 1. All storefront & SEO routes return 200
        routes = [
            "/", "/shop", "/customized-gifts",
            "/category/resin-jewellery", "/category/earrings", "/category/keychains",
            "/category/nikah-plaques", "/category/rose-preservation",
            "/cart", "/checkout", "/account", "/wishlist", "/track-order",
            "/about", "/contact", "/policy/privacy", "/policy/returns",
            "/policy/shipping", "/policy/terms", "/sitemap.xml", "/robots.txt",
            "/admin/login",
        ]
        for r in routes:
            resp = client.get(r)
            assert resp.status_code == 200, f"Route {r} returned {resp.status_code}"
        print(f"[PASS] All {len(routes)} storefront & SEO routes returned HTTP 200")

        # 2. Bootstrap & 13 Categories check
        boot = client.get("/api/bootstrap").json()
        assert len(boot["categories"]) == 13, f"Expected 13 categories, got {len(boot['categories'])}"
        jewellery = next(c for c in boot["categories"] if c["slug"] == "resin-jewellery")
        assert len(jewellery["subcategories"]) == 4, "Expected 4 Resin Jewellery subcategories"
        print("[PASS] 13 categories + 4 Resin Jewellery subcategories verified")

        # 3. Admin security: unauthenticated blocked
        unauth = client.get("/api/admin/dashboard")
        assert unauth.status_code == 403, f"Expected 403, got {unauth.status_code}"
        print("[PASS] Admin endpoints protected against unauthenticated access")

        # 4. Admin login
        login_res = client.post("/api/auth/login", json={
            "email": "admin@resinbyunze.com",
            "password": "Admin@123",
        })
        assert login_res.status_code == 200 and login_res.json()["user"]["role"] == "admin"
        dash = client.get("/api/admin/dashboard")
        assert dash.status_code == 200
        print("[PASS] Admin login & dashboard overview verified")

        # 5. Image Upload
        buf = io.BytesIO()
        Image.new("RGB", (60, 60), color=(232, 180, 188)).save(buf, format="PNG")
        buf.seek(0)
        up = client.post("/api/admin/upload", files={"file": ("test-resin.png", buf, "image/png")})
        assert up.status_code == 200 and up.json()["url"].startswith("/static/uploads/")
        uploaded_url = up.json()["url"]
        print(f"[PASS] Admin image upload verified ({uploaded_url})")

        # 6. Product CRUD (Add -> Edit price -> Verify live -> Delete)
        create_p = client.post("/api/admin/products", json={
            "name": "QA Test Floral Resin Coaster",
            "price": 1800,
            "sale_price": 1500,
            "stock": 7,
            "category_id": jewellery["id"],
            "is_published": True,
            "images": [{"image_url": uploaded_url, "alt_text": "QA Coaster", "is_primary": True}],
        })
        assert create_p.status_code == 200
        pid = create_p.json()["product"]["id"]
        pslug = create_p.json()["product"]["slug"]

        edit_p = client.put(f"/api/admin/products/{pid}", json={
            "name": "QA Test Floral Resin Coaster Updated",
            "price": 2100,
            "sale_price": 1750,
            "stock": 9,
            "category_id": jewellery["id"],
            "is_published": True,
            "images": [{"image_url": uploaded_url, "alt_text": "QA Coaster", "is_primary": True}],
        })
        assert edit_p.status_code == 200 and edit_p.json()["product"]["price"] == 2100

        live_p = client.get(f"/api/products/{pslug}")
        assert live_p.status_code == 200 and live_p.json()["product"]["effective_price"] == 1750

        del_p = client.delete(f"/api/admin/products/{pid}")
        assert del_p.status_code == 200
        print("[PASS] Admin Product CRUD (create, edit price, live reflect, delete) verified")

        # 7. Website Theme & Banner Customization
        save_t = client.put("/api/admin/settings", json={
            "color_primary": "#D99AA5",
            "hero_heading": "Custom Live Heading Test",
        })
        assert save_t.status_code == 200
        home_html = client.get("/").text
        assert "#D99AA5" in home_html
        # Restore defaults
        client.put("/api/admin/settings", json={
            "color_primary": "#E8B4BC",
            "hero_heading": "Beautifully Handmade, Personally Yours.",
        })
        print("[PASS] Admin Theme & Banner customization persists and reflects live")

        # 7B. Animation & Motion Settings Persistence & Live Storefront Reflection
        anim_update = client.put("/api/admin/settings", json={
            "anim_enabled": "true",
            "anim_style": "zoom-in",
            "anim_speed": "slow",
            "anim_duration_ms": "900",
            "anim_delay_ms": "120",
            "anim_intensity": "rich",
            "anim_floating_decor": "false",
            "anim_sparkles_enabled": "false",
        })
        assert anim_update.status_code == 200
        home_anim = client.get("/").text
        assert 'data-anim-style="zoom-in"' in home_anim
        assert 'data-anim-intensity="rich"' in home_anim
        assert 'data-anim-floating="false"' in home_anim
        assert 'data-anim-sparkles="false"' in home_anim
        assert '--anim-duration: 900ms;' in home_anim
        assert '/static/css/motion.css' in home_anim
        assert '/static/js/motion.js' in home_anim

        # Test master disable
        client.put("/api/admin/settings", json={"anim_enabled": "false"})
        assert 'data-anim-enabled="false"' in client.get("/").text

        # Test reset to defaults
        reset_anim = client.post("/api/admin/settings/reset-animations")
        assert reset_anim.status_code == 200
        restored = reset_anim.json()["settings"]
        assert restored["anim_enabled"] == "true"
        assert restored["anim_style"] == "fade-up"
        assert restored["anim_duration_ms"] == "650"
        assert restored["anim_floating_decor"] == "true"
        print("[PASS] Animation & Motion controls, live storefront reflection, and reset verified")

        # 8. Coupon, Checkout, Order Creation & Order Tracking
        prods = client.get("/api/products").json()["products"]
        target_prod = prods[0]
        coup = client.post("/api/coupons/validate", json={"code": "WELCOME10", "subtotal": 3000})
        assert coup.status_code == 200 and coup.json()["discount_amount"] == 300.0

        order_res = client.post("/api/orders", json={
            "customer_name": "Test Buyer",
            "customer_email": "buyer@example.com",
            "customer_phone": "+923001112223",
            "shipping_address": "123 Pearl Ave",
            "city": "Lahore",
            "payment_method": "cod",
            "coupon_code": "WELCOME10",
            "items": [{
                "product_id": target_prod["id"],
                "quantity": 1,
                "selected_color": "Soft Blush",
                "personalization_text": "Unze",
            }],
        })
        assert order_res.status_code == 200
        order_num = order_res.json()["order_number"]

        track = client.get(f"/api/orders/track/{order_num}")
        assert track.status_code == 200 and track.json()["status"] == "Pending"

        # Update order status as admin
        orders_list = client.get("/api/admin/orders").json()["orders"]
        oid = next(o["id"] for o in orders_list if o["order_number"] == order_num)
        upd = client.put(f"/api/admin/orders/{oid}/status", json={
            "status": "Processing",
            "tracking_number": "TCS-998877",
            "note": "Pouring custom resin piece",
        })
        assert upd.status_code == 200
        track2 = client.get(f"/api/orders/track/{order_num}").json()
        assert track2["status"] == "Processing" and track2["tracking_number"] == "TCS-998877"
        print(f"[PASS] Checkout, Coupon, Order Creation ({order_num}) & Admin Status Update verified")

        # 9. Customer Account (Login, Profile, Wishlist, Logout)
        client.post("/api/auth/logout")
        clogin = client.post("/api/auth/login", json={
            "email": "ayesha@example.com",
            "password": "Customer@123",
        })
        assert clogin.status_code == 200
        # Customer cannot access admin
        assert client.get("/api/admin/dashboard").status_code == 403
        # Wishlist toggle
        w1 = client.post(f"/api/account/wishlist/{target_prod['id']}").json()
        assert w1["wishlisted"] is True
        w2 = client.post(f"/api/account/wishlist/{target_prod['id']}").json()
        assert w2["wishlisted"] is False
        print("[PASS] Customer account login, RBAC enforcement & wishlist verified")

    print("\nALL END-TO-END TESTS PASSED SUCCESSFULLY!")

if __name__ == "__main__":
    run_tests()
