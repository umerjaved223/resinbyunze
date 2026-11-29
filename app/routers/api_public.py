import json
import random
import string
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import desc, asc, or_
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user_optional
from app.database import get_db
from app.models import (
    Category,
    ContactMessage,
    Coupon,
    NewsletterSubscriber,
    Order,
    OrderItem,
    OrderStatusHistory,
    Product,
    User,
    WishlistItem,
)
from app.settings_service import get_all_settings

router = APIRouter(prefix="/api", tags=["public"])


def serialize_product(p: Product) -> dict:
    try:
        colors = json.loads(p.colors_json or "[]")
    except Exception:
        colors = []
    try:
        sizes = json.loads(p.sizes_json or "[]")
    except Exception:
        sizes = []

    images = [
        {
            "id": img.id,
            "image_url": img.image_url,
            "alt_text": img.alt_text or p.name,
            "is_primary": img.is_primary,
            "sort_order": img.sort_order,
        }
        for img in p.images
    ]
    primary_image = next((i["image_url"] for i in images if i["is_primary"]), None)
    if not primary_image and images:
        primary_image = images[0]["image_url"]
    if not primary_image:
        primary_image = "/static/images/cat-jewellery.jpg"

    effective_price = p.sale_price if (p.sale_price is not None and p.sale_price < p.price) else p.price
    discount_percent = (
        round((1 - (p.sale_price / p.price)) * 100)
        if (p.sale_price is not None and p.price > 0 and p.sale_price < p.price)
        else 0
    )

    return {
        "id": p.id,
        "name": p.name,
        "slug": p.slug,
        "sku": p.sku,
        "short_description": p.short_description,
        "description": p.description,
        "price": p.price,
        "sale_price": p.sale_price,
        "effective_price": effective_price,
        "discount_percent": discount_percent,
        "stock": p.stock,
        "category_id": p.category_id,
        "category_name": p.category.name if p.category else "",
        "category_slug": p.category.slug if p.category else "",
        "subcategory_id": p.subcategory_id,
        "subcategory_name": p.subcategory.name if p.subcategory else "",
        "subcategory_slug": p.subcategory.slug if p.subcategory else "",
        "colors": colors,
        "sizes": sizes,
        "is_customizable": p.is_customizable,
        "customization_prompt": p.customization_prompt,
        "is_featured": p.is_featured,
        "is_bestseller": p.is_bestseller,
        "is_published": p.is_published,
        "popularity_score": p.popularity_score,
        "meta_title": p.meta_title,
        "meta_description": p.meta_description,
        "primary_image": primary_image,
        "images": images,
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


def serialize_category(c: Category, include_subs: bool = True) -> dict:
    data = {
        "id": c.id,
        "name": c.name,
        "slug": c.slug,
        "description": c.description,
        "image_url": c.image_url,
        "banner_url": c.banner_url,
        "parent_id": c.parent_id,
        "sort_order": c.sort_order,
        "is_active": c.is_active,
        "meta_title": c.meta_title,
        "meta_description": c.meta_description,
    }
    if include_subs:
        subs = sorted(
            [s for s in c.subcategories if s.is_active],
            key=lambda x: (x.sort_order, x.id),
        )
        data["subcategories"] = [serialize_category(s, include_subs=False) for s in subs]
    return data


@router.get("/bootstrap")
def get_bootstrap(
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_current_user_optional),
):
    settings = get_all_settings(db)
    categories = (
        db.query(Category)
        .filter(Category.parent_id.is_(None), Category.is_active == True)
        .order_by(Category.sort_order.asc(), Category.id.asc())
        .all()
    )
    wishlist_ids = []
    user_payload = None
    if user:
        wishlist_ids = [
            w.product_id
            for w in db.query(WishlistItem).filter(WishlistItem.user_id == user.id).all()
        ]
        user_payload = {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "phone": user.phone,
            "role": user.role,
        }

    # Public-safe settings (exclude SMTP password/sensitive keys if any)
    public_settings = {k: v for k, v in settings.items() if not k.startswith("smtp_")}
    return {
        "settings": public_settings,
        "categories": [serialize_category(c) for c in categories],
        "user": user_payload,
        "wishlist_ids": wishlist_ids,
    }


@router.get("/products")
def list_products(
    search: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    subcategory: Optional[str] = Query(None),
    min_price: Optional[float] = Query(None),
    max_price: Optional[float] = Query(None),
    bestseller: Optional[bool] = Query(None),
    featured: Optional[bool] = Query(None),
    customizable: Optional[bool] = Query(None),
    sort: str = Query("newest"),
    limit: int = Query(100, ge=1, le=200),
    db: Session = Depends(get_db),
):
    q = (
        db.query(Product)
        .options(joinedload(Product.images), joinedload(Product.category), joinedload(Product.subcategory))
        .filter(Product.is_published == True)
    )

    if search:
        term = f"%{search.strip()}%"
        q = q.outerjoin(Category, Product.category_id == Category.id).filter(
            or_(
                Product.name.ilike(term),
                Product.short_description.ilike(term),
                Product.description.ilike(term),
                Category.name.ilike(term),
            )
        )

    if category:
        cat_obj = db.query(Category).filter(Category.slug == category).first()
        if cat_obj:
            if cat_obj.parent_id is not None:
                q = q.filter(Product.subcategory_id == cat_obj.id)
            else:
                q = q.filter(Product.category_id == cat_obj.id)
        else:
            return {"products": [], "total": 0}

    if subcategory:
        sub_obj = db.query(Category).filter(Category.slug == subcategory).first()
        if sub_obj:
            q = q.filter(Product.subcategory_id == sub_obj.id)

    if bestseller is True:
        q = q.filter(Product.is_bestseller == True)
    if featured is True:
        q = q.filter(Product.is_featured == True)
    if customizable is True:
        q = q.filter(Product.is_customizable == True)

    products = q.all()

    # Price filter using effective price
    if min_price is not None:
        products = [
            p for p in products
            if (p.sale_price if (p.sale_price is not None and p.sale_price < p.price) else p.price) >= min_price
        ]
    if max_price is not None:
        products = [
            p for p in products
            if (p.sale_price if (p.sale_price is not None and p.sale_price < p.price) else p.price) <= max_price
        ]

    # Sorting
    if sort == "price_asc":
        products.sort(key=lambda p: p.sale_price if (p.sale_price is not None and p.sale_price < p.price) else p.price)
    elif sort == "price_desc":
        products.sort(
            key=lambda p: p.sale_price if (p.sale_price is not None and p.sale_price < p.price) else p.price,
            reverse=True,
        )
    elif sort == "popularity":
        products.sort(key=lambda p: (p.popularity_score or 0, p.id), reverse=True)
    else:  # newest
        products.sort(key=lambda p: (p.created_at or datetime.min, p.id), reverse=True)

    total = len(products)
    return {
        "products": [serialize_product(p) for p in products[:limit]],
        "total": total,
    }


@router.get("/products/{slug}")
def get_product_detail(slug: str, db: Session = Depends(get_db)):
    p = (
        db.query(Product)
        .options(joinedload(Product.images), joinedload(Product.category), joinedload(Product.subcategory))
        .filter(Product.slug == slug, Product.is_published == True)
        .first()
    )
    if not p:
        raise HTTPException(status_code=404, detail="Product not found.")

    related = (
        db.query(Product)
        .options(joinedload(Product.images), joinedload(Product.category))
        .filter(
            Product.is_published == True,
            Product.id != p.id,
            Product.category_id == p.category_id,
        )
        .limit(4)
        .all()
    )
    if len(related) < 4:
        extra = (
            db.query(Product)
            .options(joinedload(Product.images), joinedload(Product.category))
            .filter(
                Product.is_published == True,
                Product.id != p.id,
                Product.id.notin_([r.id for r in related]),
            )
            .order_by(desc(Product.is_bestseller), desc(Product.popularity_score))
            .limit(4 - len(related))
            .all()
        )
        related.extend(extra)

    return {
        "product": serialize_product(p),
        "related": [serialize_product(r) for r in related],
    }


class CouponValidateRequest(BaseModel):
    code: str
    subtotal: float = Field(..., ge=0)


def evaluate_coupon(db: Session, code: str, subtotal: float):
    cleaned = code.strip().upper()
    coupon = db.query(Coupon).filter(Coupon.code == cleaned, Coupon.is_active == True).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Invalid or inactive coupon code.")
    now = datetime.now(timezone.utc)
    if coupon.expires_at:
        exp = coupon.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < now:
            raise HTTPException(status_code=400, detail="This coupon has expired.")
    if coupon.max_uses is not None and coupon.used_count >= coupon.max_uses:
        raise HTTPException(status_code=400, detail="This coupon has reached its usage limit.")
    if subtotal < (coupon.min_order_amount or 0):
        raise HTTPException(
            status_code=400,
            detail=f"Minimum order amount of {coupon.min_order_amount:.0f} required for this coupon.",
        )

    if coupon.discount_type == "percentage":
        discount = round(subtotal * (coupon.discount_value / 100.0), 2)
    else:
        discount = round(min(coupon.discount_value, subtotal), 2)

    return coupon, discount


@router.post("/coupons/validate")
def validate_coupon(payload: CouponValidateRequest, db: Session = Depends(get_db)):
    coupon, discount = evaluate_coupon(db, payload.code, payload.subtotal)
    return {
        "valid": True,
        "code": coupon.code,
        "discount_type": coupon.discount_type,
        "discount_value": coupon.discount_value,
        "discount_amount": discount,
        "message": f"Coupon {coupon.code} applied! You saved {discount:.0f}.",
    }


class CartItemInput(BaseModel):
    product_id: int
    quantity: int = Field(1, ge=1, le=50)
    selected_color: str = ""
    selected_size: str = ""
    personalization_text: str = ""
    custom_instructions: str = ""


class OrderCreateRequest(BaseModel):
    customer_name: str = Field(..., min_length=2, max_length=150)
    customer_email: EmailStr
    customer_phone: str = Field(..., min_length=6, max_length=40)
    shipping_address: str = Field(..., min_length=5, max_length=350)
    city: str = Field(..., min_length=2, max_length=100)
    state: str = ""
    postal_code: str = ""
    country: str = "Pakistan"
    payment_method: str = "cod"
    coupon_code: str = ""
    notes: str = ""
    items: List[CartItemInput]


@router.post("/orders")
def create_order(
    payload: OrderCreateRequest,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_current_user_optional),
):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Your cart is empty.")

    settings = get_all_settings(db)

    # Validate payment method is enabled by admin
    enabled_methods = []
    if settings.get("payment_cod_enabled") == "true":
        enabled_methods.append("cod")
    if settings.get("payment_bank_enabled") == "true":
        enabled_methods.append("bank_transfer")
    if settings.get("payment_online_enabled") == "true" and settings.get("payment_online_provider"):
        enabled_methods.append("online")

    if payload.payment_method not in enabled_methods:
        raise HTTPException(status_code=400, detail="Selected payment method is not currently available.")

    subtotal = 0.0
    order_items_to_create = []
    products_to_update = []

    for item in payload.items:
        prod = (
            db.query(Product)
            .options(joinedload(Product.images))
            .filter(Product.id == item.product_id, Product.is_published == True)
            .first()
        )
        if not prod:
            raise HTTPException(status_code=404, detail=f"Product #{item.product_id} is no longer available.")
        if prod.stock < item.quantity:
            raise HTTPException(
                status_code=400,
                detail=f"Only {prod.stock} left in stock for '{prod.name}'.",
            )
        unit_price = (
            prod.sale_price
            if (prod.sale_price is not None and prod.sale_price < prod.price)
            else prod.price
        )
        line_total = round(unit_price * item.quantity, 2)
        subtotal += line_total

        primary_img = next((i.image_url for i in prod.images if i.is_primary), None)
        if not primary_img and prod.images:
            primary_img = prod.images[0].image_url

        order_items_to_create.append(
            OrderItem(
                product_id=prod.id,
                product_name=prod.name,
                product_image=primary_img or "/static/images/cat-jewellery.jpg",
                unit_price=unit_price,
                quantity=item.quantity,
                selected_color=item.selected_color,
                selected_size=item.selected_size,
                personalization_text=item.personalization_text,
                custom_instructions=item.custom_instructions,
                line_total=line_total,
            )
        )
        products_to_update.append((prod, item.quantity))

    discount_amount = 0.0
    applied_coupon = None
    if payload.coupon_code.strip():
        applied_coupon, discount_amount = evaluate_coupon(db, payload.coupon_code, subtotal)

    flat_rate = float(settings.get("shipping_flat_rate") or 0)
    free_threshold = float(settings.get("free_shipping_threshold") or 0)
    shipping_cost = 0.0 if (free_threshold > 0 and (subtotal - discount_amount) >= free_threshold) else flat_rate
    total_amount = round(max(0.0, subtotal - discount_amount + shipping_cost), 2)

    suffix = "".join(random.choices(string.ascii_uppercase + string.digits, k=5))
    order_number = f"RBU-{datetime.now().strftime('%Y%m%d')}-{suffix}"

    order = Order(
        order_number=order_number,
        user_id=user.id if user else None,
        customer_name=payload.customer_name.strip(),
        customer_email=payload.customer_email.strip().lower(),
        customer_phone=payload.customer_phone.strip(),
        shipping_address=payload.shipping_address.strip(),
        city=payload.city.strip(),
        state=payload.state.strip(),
        postal_code=payload.postal_code.strip(),
        country=payload.country.strip() or "Pakistan",
        payment_method=payload.payment_method,
        payment_status="unpaid",
        status="Pending",
        subtotal=round(subtotal, 2),
        discount_amount=round(discount_amount, 2),
        shipping_cost=round(shipping_cost, 2),
        total_amount=total_amount,
        coupon_code=applied_coupon.code if applied_coupon else "",
        notes=payload.notes.strip(),
    )
    db.add(order)
    db.flush()

    for oi in order_items_to_create:
        oi.order_id = order.id
        db.add(oi)

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            status="Pending",
            note="Order received by RESINBYUNZE studio.",
        )
    )

    for prod, qty in products_to_update:
        prod.stock = max(0, prod.stock - qty)
        prod.popularity_score = (prod.popularity_score or 0) + qty

    if applied_coupon:
        applied_coupon.used_count = (applied_coupon.used_count or 0) + 1

    db.commit()
    db.refresh(order)

    return {
        "success": True,
        "order_number": order.order_number,
        "total_amount": order.total_amount,
        "status": order.status,
        "payment_method": order.payment_method,
        "bank_details": settings.get("payment_bank_details", "") if order.payment_method == "bank_transfer" else "",
    }


@router.get("/orders/track/{order_number}")
def track_order(order_number: str, db: Session = Depends(get_db)):
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.history))
        .filter(Order.order_number == order_number.strip().upper())
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="No order found with that order number.")
    return {
        "order_number": order.order_number,
        "status": order.status,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "tracking_number": order.tracking_number,
        "customer_name": order.customer_name,
        "city": order.city,
        "subtotal": order.subtotal,
        "discount_amount": order.discount_amount,
        "shipping_cost": order.shipping_cost,
        "total_amount": order.total_amount,
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "items": [
            {
                "product_name": i.product_name,
                "product_image": i.product_image,
                "quantity": i.quantity,
                "unit_price": i.unit_price,
                "line_total": i.line_total,
                "selected_color": i.selected_color,
                "selected_size": i.selected_size,
                "personalization_text": i.personalization_text,
            }
            for i in order.items
        ],
        "history": [
            {
                "status": h.status,
                "note": h.note,
                "created_at": h.created_at.isoformat() if h.created_at else None,
            }
            for h in order.history
        ],
    }


class NewsletterInput(BaseModel):
    email: EmailStr


@router.post("/newsletter")
def subscribe_newsletter(payload: NewsletterInput, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    existing = db.query(NewsletterSubscriber).filter(NewsletterSubscriber.email == email).first()
    if existing:
        return {"success": True, "message": "You are already subscribed to the RESINBYUNZE studio list!"}
    db.add(NewsletterSubscriber(email=email))
    db.commit()
    return {"success": True, "message": "Welcome to RESINBYUNZE! Use code WELCOME10 for 10% off your first order."}


class ContactInput(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: str = ""
    subject: str = ""
    message: str = Field(..., min_length=5, max_length=2000)


@router.post("/contact")
def submit_contact(payload: ContactInput, db: Session = Depends(get_db)):
    msg = ContactMessage(
        name=payload.name.strip(),
        email=payload.email.strip().lower(),
        phone=payload.phone.strip(),
        subject=payload.subject.strip() or "General Inquiry",
        message=payload.message.strip(),
    )
    db.add(msg)
    db.commit()
    return {"success": True, "message": "Thank you for reaching out! Our studio team will reply shortly."}
