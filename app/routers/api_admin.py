import io
import json
import os
import re
import uuid
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from PIL import Image
from pydantic import BaseModel, Field
from sqlalchemy import desc, func
from sqlalchemy.orm import Session, joinedload

from app.auth import require_admin
from app.database import BASE_DIR, get_db
from app.models import (
    Category,
    ContactMessage,
    Coupon,
    NewsletterSubscriber,
    Order,
    OrderStatusHistory,
    Product,
    ProductImage,
    User,
)
from app.routers.api_public import serialize_category, serialize_product
from app.settings_service import (
    get_all_settings,
    reset_animation_defaults,
    reset_theme_defaults,
    update_settings,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])

UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR", str(BASE_DIR / "static" / "uploads")))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".ico"}


def slugify(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9\s-]", "", text.lower()).strip()
    s = re.sub(r"[\s_-]+", "-", s)
    return s or f"item-{uuid.uuid4().hex[:6]}"


@router.get("/dashboard")
def admin_dashboard(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    total_orders = db.query(Order).count()
    pending_orders = db.query(Order).filter(Order.status.in_(["Pending", "Processing"])).count()
    completed_orders = db.query(Order).filter(Order.status == "Delivered").count()
    total_sales = (
        db.query(func.coalesce(func.sum(Order.total_amount), 0.0))
        .filter(Order.status != "Cancelled")
        .scalar()
        or 0.0
    )
    total_products = db.query(Product).count()
    total_customers = db.query(User).filter(User.role == "customer").count()
    low_stock_products = (
        db.query(Product)
        .options(joinedload(Product.images), joinedload(Product.category))
        .filter(Product.stock <= 5)
        .order_by(Product.stock.asc())
        .limit(10)
        .all()
    )
    recent_orders = (
        db.query(Order)
        .options(joinedload(Order.items))
        .order_by(desc(Order.created_at))
        .limit(8)
        .all()
    )
    unread_messages = db.query(ContactMessage).filter(ContactMessage.is_read == False).count()
    subscribers_count = db.query(NewsletterSubscriber).count()

    return {
        "metrics": {
            "total_sales": round(float(total_sales), 2),
            "total_orders": total_orders,
            "total_products": total_products,
            "total_customers": total_customers,
            "pending_orders": pending_orders,
            "completed_orders": completed_orders,
            "low_stock_count": len(low_stock_products),
            "unread_messages": unread_messages,
            "subscribers_count": subscribers_count,
        },
        "low_stock_products": [serialize_product(p) for p in low_stock_products],
        "recent_orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "customer_name": o.customer_name,
                "customer_email": o.customer_email,
                "total_amount": o.total_amount,
                "status": o.status,
                "payment_method": o.payment_method,
                "items_count": sum(i.quantity for i in o.items),
                "created_at": o.created_at.isoformat() if o.created_at else None,
            }
            for o in recent_orders
        ],
    }


@router.post("/upload")
async def upload_image(
    file: UploadFile = File(...),
    admin: User = Depends(require_admin),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTS:
        raise HTTPException(status_code=400, detail="Unsupported image format. Use JPG, PNG, WEBP, GIF, or ICO.")
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 10MB limit.")

    # Verify image with Pillow (except .ico which Pillow can still open)
    try:
        img = Image.open(io.BytesIO(content))
        img.verify()
    except Exception:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.")

    filename = f"{uuid.uuid4().hex}{ext}"
    dest = UPLOAD_DIR / filename
    dest.write_bytes(content)
    return {"success": True, "url": f"/static/uploads/{filename}", "filename": filename}


# ---------------- PRODUCTS CRUD ----------------

class ProductImageIn(BaseModel):
    image_url: str
    alt_text: str = ""
    is_primary: bool = False


class ProductUpsert(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    slug: Optional[str] = None
    sku: str = ""
    short_description: str = ""
    description: str = ""
    price: float = Field(..., ge=0)
    sale_price: Optional[float] = Field(None, ge=0)
    stock: int = Field(0, ge=0)
    category_id: Optional[int] = None
    subcategory_id: Optional[int] = None
    colors: List[Dict[str, str]] = []
    sizes: List[str] = []
    is_customizable: bool = True
    customization_prompt: str = ""
    is_featured: bool = False
    is_bestseller: bool = False
    is_published: bool = True
    meta_title: str = ""
    meta_description: str = ""
    images: List[ProductImageIn] = []


@router.get("/products")
def admin_list_products(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    products = (
        db.query(Product)
        .options(joinedload(Product.images), joinedload(Product.category), joinedload(Product.subcategory))
        .order_by(desc(Product.id))
        .all()
    )
    return {"products": [serialize_product(p) for p in products]}


@router.post("/products")
def admin_create_product(
    payload: ProductUpsert,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    base_slug = slugify(payload.slug or payload.name)
    slug = base_slug
    counter = 2
    while db.query(Product).filter(Product.slug == slug).first():
        slug = f"{base_slug}-{counter}"
        counter += 1

    prod = Product(
        name=payload.name.strip(),
        slug=slug,
        sku=payload.sku.strip() or f"RBU-{uuid.uuid4().hex[:5].upper()}",
        short_description=payload.short_description.strip(),
        description=payload.description.strip(),
        price=payload.price,
        sale_price=payload.sale_price if (payload.sale_price is not None and payload.sale_price > 0) else None,
        stock=payload.stock,
        category_id=payload.category_id,
        subcategory_id=payload.subcategory_id,
        colors_json=json.dumps(payload.colors),
        sizes_json=json.dumps(payload.sizes),
        is_customizable=payload.is_customizable,
        customization_prompt=payload.customization_prompt.strip(),
        is_featured=payload.is_featured,
        is_bestseller=payload.is_bestseller,
        is_published=payload.is_published,
        meta_title=payload.meta_title.strip() or f"{payload.name.strip()} | RESINBYUNZE",
        meta_description=payload.meta_description.strip() or payload.short_description.strip(),
    )
    db.add(prod)
    db.flush()

    imgs = payload.images or [ProductImageIn(image_url="/static/images/cat-jewellery.jpg", alt_text=prod.name, is_primary=True)]
    has_primary = any(i.is_primary for i in imgs)
    for idx, img in enumerate(imgs):
        db.add(
            ProductImage(
                product_id=prod.id,
                image_url=img.image_url,
                alt_text=img.alt_text or prod.name,
                is_primary=img.is_primary if has_primary else (idx == 0),
                sort_order=idx,
            )
        )
    db.commit()
    db.refresh(prod)
    return {"success": True, "product": serialize_product(prod)}


@router.put("/products/{product_id}")
def admin_update_product(
    product_id: int,
    payload: ProductUpsert,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")

    prod.name = payload.name.strip()
    if payload.slug:
        new_slug = slugify(payload.slug)
        conflict = db.query(Product).filter(Product.slug == new_slug, Product.id != product_id).first()
        if not conflict:
            prod.slug = new_slug
    prod.sku = payload.sku.strip()
    prod.short_description = payload.short_description.strip()
    prod.description = payload.description.strip()
    prod.price = payload.price
    prod.sale_price = payload.sale_price if (payload.sale_price is not None and payload.sale_price > 0) else None
    prod.stock = payload.stock
    prod.category_id = payload.category_id
    prod.subcategory_id = payload.subcategory_id
    prod.colors_json = json.dumps(payload.colors)
    prod.sizes_json = json.dumps(payload.sizes)
    prod.is_customizable = payload.is_customizable
    prod.customization_prompt = payload.customization_prompt.strip()
    prod.is_featured = payload.is_featured
    prod.is_bestseller = payload.is_bestseller
    prod.is_published = payload.is_published
    prod.meta_title = payload.meta_title.strip() or f"{prod.name} | RESINBYUNZE"
    prod.meta_description = payload.meta_description.strip() or prod.short_description

    if payload.images is not None and len(payload.images) > 0:
        db.query(ProductImage).filter(ProductImage.product_id == prod.id).delete()
        has_primary = any(i.is_primary for i in payload.images)
        for idx, img in enumerate(payload.images):
            db.add(
                ProductImage(
                    product_id=prod.id,
                    image_url=img.image_url,
                    alt_text=img.alt_text or prod.name,
                    is_primary=img.is_primary if has_primary else (idx == 0),
                    sort_order=idx,
                )
            )

    db.commit()
    db.refresh(prod)
    return {"success": True, "product": serialize_product(prod)}


@router.delete("/products/{product_id}")
def admin_delete_product(product_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    db.delete(prod)
    db.commit()
    return {"success": True}


# ---------------- CATEGORIES CRUD ----------------

class CategoryUpsert(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    slug: Optional[str] = None
    description: str = ""
    image_url: str = "/static/images/cat-jewellery.jpg"
    banner_url: str = "/static/images/hero-banner.jpg"
    parent_id: Optional[int] = None
    sort_order: int = 0
    is_active: bool = True
    meta_title: str = ""
    meta_description: str = ""


@router.get("/categories")
def admin_list_categories(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    cats = db.query(Category).order_by(Category.parent_id.asc(), Category.sort_order.asc(), Category.id.asc()).all()
    return {"categories": [serialize_category(c, include_subs=False) for c in cats]}


@router.post("/categories")
def admin_create_category(payload: CategoryUpsert, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    base_slug = slugify(payload.slug or payload.name)
    slug = base_slug
    idx = 2
    while db.query(Category).filter(Category.slug == slug).first():
        slug = f"{base_slug}-{idx}"
        idx += 1

    cat = Category(
        name=payload.name.strip(),
        slug=slug,
        description=payload.description.strip(),
        image_url=payload.image_url or "/static/images/cat-jewellery.jpg",
        banner_url=payload.banner_url or "/static/images/hero-banner.jpg",
        parent_id=payload.parent_id,
        sort_order=payload.sort_order,
        is_active=payload.is_active,
        meta_title=payload.meta_title.strip() or f"{payload.name.strip()} | RESINBYUNZE",
        meta_description=payload.meta_description.strip() or payload.description.strip(),
    )
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return {"success": True, "category": serialize_category(cat, include_subs=False)}


@router.put("/categories/{category_id}")
def admin_update_category(
    category_id: int,
    payload: CategoryUpsert,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    cat = db.query(Category).filter(Category.id == category_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    cat.name = payload.name.strip()
    if payload.slug:
        ns = slugify(payload.slug)
        if not db.query(Category).filter(Category.slug == ns, Category.id != category_id).first():
            cat.slug = ns
    cat.description = payload.description.strip()
    cat.image_url = payload.image_url or cat.image_url
    cat.banner_url = payload.banner_url or cat.banner_url
    cat.parent_id = payload.parent_id
    cat.sort_order = payload.sort_order
    cat.is_active = payload.is_active
    cat.meta_title = payload.meta_title.strip() or f"{cat.name} | RESINBYUNZE"
    cat.meta_description = payload.meta_description.strip() or cat.description
    db.commit()
    db.refresh(cat)
    return {"success": True, "category": serialize_category(cat, include_subs=False)}


@router.delete("/categories/{category_id}")
def admin_delete_category(category_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    cat = db.query(Category).filter(Category.id == category_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    db.delete(cat)
    db.commit()
    return {"success": True}


# ---------------- ORDERS MANAGEMENT ----------------

@router.get("/orders")
def admin_list_orders(status: Optional[str] = None, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    q = db.query(Order).options(joinedload(Order.items), joinedload(Order.history)).order_by(desc(Order.created_at))
    if status and status != "all":
        q = q.filter(Order.status == status)
    orders = q.all()
    return {
        "orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "customer_name": o.customer_name,
                "customer_email": o.customer_email,
                "customer_phone": o.customer_phone,
                "shipping_address": o.shipping_address,
                "city": o.city,
                "state": o.state,
                "postal_code": o.postal_code,
                "country": o.country,
                "payment_method": o.payment_method,
                "payment_status": o.payment_status,
                "status": o.status,
                "subtotal": o.subtotal,
                "discount_amount": o.discount_amount,
                "shipping_cost": o.shipping_cost,
                "total_amount": o.total_amount,
                "coupon_code": o.coupon_code,
                "notes": o.notes,
                "tracking_number": o.tracking_number,
                "created_at": o.created_at.isoformat() if o.created_at else None,
                "items": [
                    {
                        "id": i.id,
                        "product_name": i.product_name,
                        "product_image": i.product_image,
                        "unit_price": i.unit_price,
                        "quantity": i.quantity,
                        "selected_color": i.selected_color,
                        "selected_size": i.selected_size,
                        "personalization_text": i.personalization_text,
                        "custom_instructions": i.custom_instructions,
                        "line_total": i.line_total,
                    }
                    for i in o.items
                ],
                "history": [
                    {
                        "status": h.status,
                        "note": h.note,
                        "created_at": h.created_at.isoformat() if h.created_at else None,
                    }
                    for h in o.history
                ],
            }
            for o in orders
        ]
    }


class OrderStatusUpdate(BaseModel):
    status: str
    payment_status: Optional[str] = None
    tracking_number: Optional[str] = None
    note: str = ""


@router.put("/orders/{order_id}/status")
def admin_update_order_status(
    order_id: int,
    payload: OrderStatusUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    allowed = {"Pending", "Processing", "Shipped", "Delivered", "Cancelled"}
    if payload.status not in allowed:
        raise HTTPException(status_code=400, detail="Invalid order status.")
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")

    order.status = payload.status
    if payload.payment_status:
        order.payment_status = payload.payment_status
    if payload.tracking_number is not None:
        order.tracking_number = payload.tracking_number.strip()

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            status=payload.status,
            note=payload.note.strip() or f"Status updated to {payload.status} by administrator.",
        )
    )
    db.commit()
    return {"success": True, "status": order.status}


# ---------------- CUSTOMERS ----------------

@router.get("/customers")
def admin_list_customers(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.query(User).filter(User.role == "customer").order_by(desc(User.created_at)).all()
    result = []
    for u in users:
        orders = (
            db.query(Order)
            .filter((Order.user_id == u.id) | (Order.customer_email == u.email))
            .order_by(desc(Order.created_at))
            .all()
        )
        total_spent = sum(o.total_amount for o in orders if o.status != "Cancelled")
        result.append(
            {
                "id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "phone": u.phone,
                "is_active": u.is_active,
                "created_at": u.created_at.isoformat() if u.created_at else None,
                "order_count": len(orders),
                "total_spent": round(total_spent, 2),
                "orders": [
                    {
                        "order_number": o.order_number,
                        "status": o.status,
                        "total_amount": o.total_amount,
                        "created_at": o.created_at.isoformat() if o.created_at else None,
                    }
                    for o in orders
                ],
            }
        )
    return {"customers": result}


# ---------------- COUPONS CRUD ----------------

class CouponUpsert(BaseModel):
    code: str = Field(..., min_length=2, max_length=50)
    discount_type: str = "percentage"  # percentage | fixed
    discount_value: float = Field(..., gt=0)
    min_order_amount: float = Field(0.0, ge=0)
    max_uses: Optional[int] = None
    expires_at: Optional[str] = None
    is_active: bool = True


@router.get("/coupons")
def admin_list_coupons(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    coupons = db.query(Coupon).order_by(desc(Coupon.id)).all()
    return {
        "coupons": [
            {
                "id": c.id,
                "code": c.code,
                "discount_type": c.discount_type,
                "discount_value": c.discount_value,
                "min_order_amount": c.min_order_amount,
                "max_uses": c.max_uses,
                "used_count": c.used_count,
                "expires_at": c.expires_at.strftime("%Y-%m-%d") if c.expires_at else "",
                "is_active": c.is_active,
            }
            for c in coupons
        ]
    }


@router.post("/coupons")
def admin_create_coupon(payload: CouponUpsert, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    code = payload.code.strip().upper()
    if db.query(Coupon).filter(Coupon.code == code).first():
        raise HTTPException(status_code=400, detail="Coupon code already exists.")
    exp = datetime.fromisoformat(payload.expires_at) if payload.expires_at else None
    c = Coupon(
        code=code,
        discount_type=payload.discount_type,
        discount_value=payload.discount_value,
        min_order_amount=payload.min_order_amount,
        max_uses=payload.max_uses,
        expires_at=exp,
        is_active=payload.is_active,
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return {"success": True, "id": c.id}


@router.put("/coupons/{coupon_id}")
def admin_update_coupon(
    coupon_id: int,
    payload: CouponUpsert,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Coupon).filter(Coupon.id == coupon_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Coupon not found.")
    c.code = payload.code.strip().upper()
    c.discount_type = payload.discount_type
    c.discount_value = payload.discount_value
    c.min_order_amount = payload.min_order_amount
    c.max_uses = payload.max_uses
    c.expires_at = datetime.fromisoformat(payload.expires_at) if payload.expires_at else None
    c.is_active = payload.is_active
    db.commit()
    return {"success": True}


@router.delete("/coupons/{coupon_id}")
def admin_delete_coupon(coupon_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    c = db.query(Coupon).filter(Coupon.id == coupon_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Coupon not found.")
    db.delete(c)
    db.commit()
    return {"success": True}


# ---------------- SETTINGS & THEME CUSTOMIZATION ----------------

@router.get("/settings")
def admin_get_settings(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return {"settings": get_all_settings(db)}


@router.put("/settings")
def admin_save_settings(payload: Dict[str, str], admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    updated = update_settings(db, payload)
    return {"success": True, "settings": updated}


@router.post("/settings/reset-theme")
def admin_reset_theme(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    updated = reset_theme_defaults(db)
    return {"success": True, "settings": updated}


@router.post("/settings/reset-animations")
def admin_reset_animations(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    updated = reset_animation_defaults(db)
    return {"success": True, "settings": updated}


# ---------------- NEWSLETTER & MESSAGES ----------------

@router.get("/inbox")
def admin_inbox(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    msgs = db.query(ContactMessage).order_by(desc(ContactMessage.created_at)).all()
    subs = db.query(NewsletterSubscriber).order_by(desc(NewsletterSubscriber.created_at)).all()
    return {
        "messages": [
            {
                "id": m.id,
                "name": m.name,
                "email": m.email,
                "phone": m.phone,
                "subject": m.subject,
                "message": m.message,
                "is_read": m.is_read,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in msgs
        ],
        "subscribers": [
            {"id": s.id, "email": s.email, "created_at": s.created_at.isoformat() if s.created_at else None}
            for s in subs
        ],
    }


@router.put("/messages/{msg_id}/read")
def mark_message_read(msg_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    m = db.query(ContactMessage).filter(ContactMessage.id == msg_id).first()
    if m:
        m.is_read = True
        db.commit()
    return {"success": True}
