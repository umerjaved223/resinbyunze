import os
from contextlib import asynccontextmanager
from typing import Optional
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user_optional
from app.database import BASE_DIR, Base, SessionLocal, engine, get_db
from app.models import Category, Product, User
from app.routers import api_admin, api_auth, api_public
from app.seed import seed_database
from app.settings_service import get_all_settings


_db_initialized = False


def ensure_db_initialized():
    global _db_initialized
    if _db_initialized:
        return
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
        _db_initialized = True
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_db_initialized()
    yield


app = FastAPI(
    title="RESINBYUNZE — Luxury Handmade Resin Art & Personalized Gifts",
    lifespan=lifespan,
)

# Ensure SQLite tables & seed data exist even under WSGI (a2wsgi on PythonAnywhere)
ensure_db_initialized()

# Production CORS support
default_origins = [
    "https://magnificent-faun-f273fa.netlify.app",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:8888",
]
extra_origins = [o.strip() for o in os.environ.get("FRONTEND_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(default_origins + extra_origins)),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Absolute paths for PythonAnywhere & cross-platform compatibility
STATIC_DIR = os.path.abspath(os.path.join(str(BASE_DIR), "static"))
TEMPLATES_DIR = os.path.abspath(os.path.join(str(BASE_DIR), "templates"))
DEFAULT_UPLOADS_DIR = os.path.abspath(os.path.join(STATIC_DIR, "uploads"))

UPLOAD_DIR = os.environ.get("UPLOAD_DIR", "").strip()
if UPLOAD_DIR:
    abs_upload = os.path.abspath(UPLOAD_DIR)
    os.makedirs(abs_upload, exist_ok=True)
    app.mount("/static/uploads", StaticFiles(directory=abs_upload), name="uploads")
else:
    os.makedirs(DEFAULT_UPLOADS_DIR, exist_ok=True)

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
templates = Jinja2Templates(directory=TEMPLATES_DIR)

app.include_router(api_public.router)
app.include_router(api_auth.router)
app.include_router(api_admin.router)


@app.get("/api/health", tags=["system"])
def health_check():
    return {"status": "ok", "service": "resinbyunze-api"}


@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return FileResponse(str(BASE_DIR / "static" / "favicon.ico"), media_type="image/x-icon")


def build_base_context(request: Request, db: Session, user: Optional[User], meta_title: str = "", meta_desc: str = "", page_id: str = "home"):
    settings = get_all_settings(db)
    categories = (
        db.query(Category)
        .filter(Category.parent_id.is_(None), Category.is_active == True)
        .order_by(Category.sort_order.asc(), Category.id.asc())
        .all()
    )
    cats_payload = [api_public.serialize_category(c) for c in categories]
    return {
        "request": request,
        "settings": settings,
        "categories": cats_payload,
        "user": user,
        "page_id": page_id,
        "meta_title": meta_title or settings.get("seo_meta_title", "RESINBYUNZE"),
        "meta_description": meta_desc or settings.get("seo_meta_description", ""),
    }


@app.get("/", response_class=HTMLResponse)
def page_home(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    ctx = build_base_context(request, db, user, page_id="home")
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/shop", response_class=HTMLResponse)
def page_shop(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    ctx = build_base_context(
        request,
        db,
        user,
        meta_title="Shop All Handmade Resin Art & Gifts | RESINBYUNZE",
        meta_desc="Browse our complete collection of handmade resin jewellery, personalized keychains, plaques, wall clocks, and luxury gift hampers.",
        page_id="shop",
    )
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/customized-gifts", response_class=HTMLResponse)
def page_customized(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    ctx = build_base_context(
        request,
        db,
        user,
        meta_title="Customized & Personalized Resin Gifts | RESINBYUNZE",
        meta_desc="Made just for you — personalize name keychains, Nikah plaques, baby plaques, resin diaries, and keepsakes.",
        page_id="customized",
    )
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/category/{slug}", response_class=HTMLResponse)
def page_category(slug: str, request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    cat = db.query(Category).filter(Category.slug == slug, Category.is_active == True).first()
    title = cat.meta_title or f"{cat.name} | RESINBYUNZE" if cat else "Category | RESINBYUNZE"
    desc = cat.meta_description or (cat.description if cat else "")
    ctx = build_base_context(request, db, user, meta_title=title, meta_desc=desc, page_id="category")
    ctx["initial_category_slug"] = slug
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/product/{slug}", response_class=HTMLResponse)
def page_product(slug: str, request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    prod = db.query(Product).filter(Product.slug == slug, Product.is_published == True).first()
    title = (prod.meta_title or f"{prod.name} | RESINBYUNZE") if prod else "Product | RESINBYUNZE"
    desc = (prod.meta_description or prod.short_description) if prod else ""
    ctx = build_base_context(request, db, user, meta_title=title, meta_desc=desc, page_id="product")
    ctx["initial_product_slug"] = slug
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/cart", response_class=HTMLResponse)
def page_cart(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    ctx = build_base_context(request, db, user, meta_title="Shopping Cart | RESINBYUNZE", page_id="cart")
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/checkout", response_class=HTMLResponse)
def page_checkout(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    ctx = build_base_context(request, db, user, meta_title="Checkout | RESINBYUNZE", page_id="checkout")
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/account", response_class=HTMLResponse)
def page_account(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    ctx = build_base_context(request, db, user, meta_title="My Account | RESINBYUNZE", page_id="account")
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/wishlist", response_class=HTMLResponse)
def page_wishlist(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    ctx = build_base_context(request, db, user, meta_title="My Wishlist | RESINBYUNZE", page_id="wishlist")
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/track-order", response_class=HTMLResponse)
def page_track(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    ctx = build_base_context(request, db, user, meta_title="Track Your Order | RESINBYUNZE", page_id="track")
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/about", response_class=HTMLResponse)
def page_about(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    ctx = build_base_context(request, db, user, meta_title="About Us | RESINBYUNZE", page_id="about")
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/contact", response_class=HTMLResponse)
def page_contact(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    ctx = build_base_context(request, db, user, meta_title="Contact Us | RESINBYUNZE", page_id="contact")
    return templates.TemplateResponse(request, "store.html", ctx)


@app.get("/policy/{policy_slug}", response_class=HTMLResponse)
def page_policy(policy_slug: str, request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    titles = {
        "privacy": "Privacy Policy",
        "returns": "Return & Refund Policy",
        "shipping": "Shipping Policy",
        "terms": "Terms & Conditions",
    }
    t = titles.get(policy_slug, "Store Policy")
    ctx = build_base_context(request, db, user, meta_title=f"{t} | RESINBYUNZE", page_id="policy")
    ctx["initial_policy_slug"] = policy_slug
    return templates.TemplateResponse(request, "store.html", ctx)


# ---------------- ADMIN PANEL ROUTES ----------------

@app.get("/admin/login", response_class=HTMLResponse)
def page_admin_login(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    if user and user.role == "admin":
        return RedirectResponse(url="/admin", status_code=302)
    settings = get_all_settings(db)
    return templates.TemplateResponse(request, "admin_login.html", {"settings": settings})


@app.get("/admin", response_class=HTMLResponse)
def page_admin(request: Request, db: Session = Depends(get_db), user: Optional[User] = Depends(get_current_user_optional)):
    if not user or user.role != "admin":
        return RedirectResponse(url="/admin/login", status_code=302)
    settings = get_all_settings(db)
    return templates.TemplateResponse(request, "admin.html", {"settings": settings, "admin_user": user})


# ---------------- SEO: SITEMAP & ROBOTS ----------------

@app.get("/sitemap.xml")
def sitemap_xml(request: Request, db: Session = Depends(get_db)):
    base = str(request.base_url).rstrip("/")
    urls = [
        f"{base}/",
        f"{base}/shop",
        f"{base}/customized-gifts",
        f"{base}/about",
        f"{base}/contact",
        f"{base}/track-order",
        f"{base}/policy/privacy",
        f"{base}/policy/returns",
        f"{base}/policy/shipping",
        f"{base}/policy/terms",
    ]
    for cat in db.query(Category).filter(Category.is_active == True).all():
        urls.append(f"{base}/category/{cat.slug}")
    for prod in db.query(Product).filter(Product.is_published == True).all():
        urls.append(f"{base}/product/{prod.slug}")

    items = "".join(f"<url><loc>{u}</loc><changefreq>weekly</changefreq></url>" for u in urls)
    xml = f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{items}</urlset>'
    return Response(content=xml, media_type="application/xml")


@app.get("/robots.txt", response_class=PlainTextResponse)
def robots_txt(request: Request):
    base = str(request.base_url).rstrip("/")
    return f"User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: {base}/sitemap.xml\n"
