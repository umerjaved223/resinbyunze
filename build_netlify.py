"""
Build script for Netlify static frontend deployment (`netlify_dist/`).
Renders pure HTML pages (no raw Jinja2 tags), copies static assets & favicon,
injects API_BASE_URL / BACKEND_API_URL into config.js and _redirects.
"""
import os
import shutil
from pathlib import Path
from urllib.parse import quote
from jinja2 import Environment, FileSystemLoader

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "netlify_dist"

DEFAULT_CATEGORIES = [
    {"name": "Resin Jewellery", "slug": "resin-jewellery", "image_url": "/static/images/cat-jewellery.jpg"},
    {"name": "Phone Covers", "slug": "phone-covers", "image_url": "/static/images/cat-phone-covers.jpg"},
    {"name": "Keychains", "slug": "keychains", "image_url": "/static/images/cat-keychains.jpg"},
    {"name": "Baby Plaques", "slug": "baby-plaques", "image_url": "/static/images/cat-baby-plaques.jpg"},
    {"name": "Nikah Plaques", "slug": "nikah-plaques", "image_url": "/static/images/cat-nikah-plaques.jpg"},
    {"name": "Wall Hangings", "slug": "wall-hangings", "image_url": "/static/images/cat-wall-hangings.jpg"},
    {"name": "Wall Clocks", "slug": "wall-clocks", "image_url": "/static/images/cat-wall-clocks.jpg"},
    {"name": "Quran Rehal Sets", "slug": "quran-rehal-sets", "image_url": "/static/images/cat-quran-rehal.jpg"},
    {"name": "Resin Diaries", "slug": "resin-diaries", "image_url": "/static/images/cat-resin-diaries.jpg"},
    {"name": "Eid Hampers", "slug": "eid-hampers", "image_url": "/static/images/cat-eid-hampers.jpg"},
    {"name": "Gift Sets for Him", "slug": "gift-sets-for-him", "image_url": "/static/images/cat-gifts-him.jpg"},
    {"name": "Gift Sets for Her", "slug": "gift-sets-for-her", "image_url": "/static/images/cat-gifts-her.jpg"},
    {"name": "Rose Preservation", "slug": "rose-preservation", "image_url": "/static/images/cat-rose-preservation.jpg"},
]


def load_defaults():
    # Import DEFAULT_SETTINGS without requiring SQLAlchemy during Netlify static builds
    import ast
    src = (ROOT / "app" / "settings_service.py").read_text(encoding="utf-8")
    tree = ast.parse(src)
    for node in tree.body:
        if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and node.target.id == "DEFAULT_SETTINGS":
            return ast.literal_eval(node.value)
        if isinstance(node, ast.Assign):
            for t in node.targets:
                if isinstance(t, ast.Name) and t.id == "DEFAULT_SETTINGS":
                    return ast.literal_eval(node.value)
    raise RuntimeError("Could not load DEFAULT_SETTINGS from app/settings_service.py")


def build():
    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True, exist_ok=True)

    settings = load_defaults()
    env = Environment(loader=FileSystemLoader(str(ROOT / "templates")), autoescape=True)
    env.filters["urlencode"] = lambda v: quote(str(v or ""), safe="")

    # 1. Render storefront index.html
    store_html = env.get_template("store.html").render(
        settings=settings,
        categories=DEFAULT_CATEGORIES,
        page_id="auto",
        initial_category_slug="",
        initial_product_slug="",
        initial_policy_slug="",
        meta_title=settings["seo_meta_title"],
        meta_description=settings["seo_meta_description"],
    )
    (DIST / "index.html").write_text(store_html, encoding="utf-8")

    # 2. Render Admin Dashboard & Admin Login static shells
    (DIST / "admin").mkdir(parents=True, exist_ok=True)
    (DIST / "admin" / "login").mkdir(parents=True, exist_ok=True)

    admin_html = env.get_template("admin.html").render(
        settings=settings,
        admin_user={"full_name": "Administrator"},
    )
    (DIST / "admin" / "index.html").write_text(admin_html, encoding="utf-8")

    admin_login_html = env.get_template("admin_login.html").render(settings=settings)
    (DIST / "admin" / "login" / "index.html").write_text(admin_login_html, encoding="utf-8")

    # 3. Copy static assets & root favicon.ico
    shutil.copytree(ROOT / "static", DIST / "static")
    shutil.copy2(ROOT / "static" / "favicon.ico", DIST / "favicon.ico")

    # 4. Write runtime config.js from API_BASE_URL env var (empty when using _redirects proxy)
    api_base = os.environ.get("API_BASE_URL", "").strip().rstrip("/")
    backend_proxy = os.environ.get("BACKEND_API_URL", "").strip().rstrip("/")
    (DIST / "static" / "js" / "config.js").write_text(
        f'window.RBU_API_BASE = "{api_base}";\n',
        encoding="utf-8",
    )

    # 5. Generate Netlify _redirects for API proxy + Admin + SPA routes
    redirects = []
    if backend_proxy:
        redirects.append(f"/api/*  {backend_proxy}/api/:splat  200!")
        redirects.append(f"/static/uploads/*  {backend_proxy}/static/uploads/:splat  200!")
        redirects.append(f"/sitemap.xml  {backend_proxy}/sitemap.xml  200!")
    redirects.extend([
        "/admin/login  /admin/login/index.html  200",
        "/admin/login/  /admin/login/index.html  200",
        "/admin  /admin/index.html  200",
        "/admin/  /admin/index.html  200",
        "/*  /index.html  200",
    ])
    (DIST / "_redirects").write_text("\n".join(redirects) + "\n", encoding="utf-8")

    print(f"Built Netlify frontend in {DIST}")
    print(f"  API_BASE_URL    = {api_base or '(same-origin / proxy)'}")
    print(f"  BACKEND_API_URL = {backend_proxy or '(not set yet — set in Netlify Env Vars)'}")


if __name__ == "__main__":
    build()
