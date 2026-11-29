# RESINBYUNZE — Luxury Handmade Resin Art & Personalized Gifts E-Commerce Platform

A complete, full-stack, mobile-first luxury e-commerce application for **RESINBYUNZE** built with **FastAPI**, **SQLite (SQLAlchemy)**, **Jinja2**, and a dynamic **Admin Studio** that controls products, categories, orders, customers, coupons, website colors, fonts, logos, banners, and store settings without touching code.

## Quick Start

### 1. Run Locally (Windows)
Double-click `start.bat` or run in PowerShell from `c:\Users\Dell\Desktop\Resinbyunze`:

```powershell
.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --reload
```

Then open:
- **Live Storefront:** http://127.0.0.1:8000
- **Admin Dashboard:** http://127.0.0.1:8000/admin

### 2. Default Credentials
- **Admin Login:** `admin@resinbyunze.com` / `Admin@123`
- **Demo Customer Login:** `ayesha@example.com` / `Customer@123`
- **Sample Coupons:** `WELCOME10` (10% off) and `RESIN500` (Rs. 500 off orders above Rs. 4,000)

> **Security Tip:** Change the default admin password and set the `RESINBYUNZE_SECRET_KEY` environment variable before deploying to production.

## Key Features
- **Luxury Brand Identity:** Blush pink, ivory white, champagne gold, warm beige, and dark brown palette with editorial typography (`Cormorant Garamond` + `Plus Jakarta Sans`) — all live-editable from the Admin Panel.
- **13 Complete Product Categories + 4 Jewellery Subcategories:** Resin Jewellery (Earrings, Pendants, Bracelets, Rings), Phone Covers, Keychains, Baby Plaques, Nikah Plaques, Wall Hangings, Wall Clocks, Quran Rehal Sets, Resin Diaries, Eid Hampers, Gift Sets for Him, Gift Sets for Her, and Rose Preservation.
- **Personalization & Checkout:** Color/size selectors, custom name/date/message fields, slide-out shopping bag, coupon validation, configurable payment methods (COD, Bank Transfer, optional Online Gateway), and persistent order tracking.
- **Complete Admin Panel (`/admin`):** Dashboard KPIs, Product CRUD with multi-image upload, Category CRUD, Order status management, Customer directory, Live Website Design & Theme Customizer, Coupon manager, Store/WhatsApp/Payment/SEO settings, and Contact/Newsletter inbox.
- **SEO Ready:** Clean URLs (`/category/<slug>`, `/product/<slug>`), editable meta tags, `/sitemap.xml`, and `/robots.txt`.

## Database & Backups
All data is persisted in a single backup-friendly SQLite database at `data/resinbyunze.db`, and uploaded images are stored in `static/uploads/`. Back up both folders regularly.
