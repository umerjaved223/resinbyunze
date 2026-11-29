import os
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session, joinedload

from app.auth import (
    SESSION_COOKIE_NAME,
    SESSION_MAX_AGE,
    create_session_token,
    get_current_user_optional,
    hash_password,
    require_user,
    verify_password,
)
from app.database import get_db
from app.models import Address, Order, Product, User, WishlistItem
from app.routers.api_public import serialize_product

router = APIRouter(prefix="/api", tags=["auth-account"])


class RegisterInput(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: str = ""
    password: str = Field(..., min_length=6, max_length=100)


class LoginInput(BaseModel):
    email: EmailStr
    password: str


class ProfileUpdateInput(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    phone: str = ""


class PasswordChangeInput(BaseModel):
    current_password: str
    new_password: str = Field(..., min_length=6, max_length=100)


class AddressInput(BaseModel):
    label: str = "Home"
    recipient_name: str = Field(..., min_length=2, max_length=150)
    phone: str = Field(..., min_length=5, max_length=40)
    street_address: str = Field(..., min_length=5, max_length=300)
    city: str = Field(..., min_length=2, max_length=100)
    state: str = ""
    postal_code: str = ""
    country: str = "Pakistan"
    is_default: bool = False


def set_auth_cookie(response: Response, user: User):
    token = create_session_token(user.id, user.role)
    is_cross_site = os.environ.get("COOKIE_SAMESITE", "lax").lower() == "none"
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_MAX_AGE,
        httponly=True,
        samesite="none" if is_cross_site else "lax",
        secure=is_cross_site or os.environ.get("COOKIE_SECURE", "false").lower() == "true",
    )


@router.post("/auth/register")
def register_customer(payload: RegisterInput, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=400, detail="An account with this email already exists.")
    user = User(
        full_name=payload.full_name.strip(),
        email=email,
        phone=payload.phone.strip(),
        password_hash=hash_password(payload.password),
        role="customer",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    set_auth_cookie(response, user)
    return {
        "success": True,
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "phone": user.phone,
            "role": user.role,
        },
    }


@router.post("/auth/login")
def login(payload: LoginInput, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email, User.is_active == True).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    set_auth_cookie(response, user)
    return {
        "success": True,
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "phone": user.phone,
            "role": user.role,
        },
    }


@router.post("/auth/logout")
def logout(response: Response):
    response.delete_cookie(SESSION_COOKIE_NAME)
    return {"success": True}


@router.get("/auth/me")
def get_me(user: Optional[User] = Depends(get_current_user_optional)):
    if not user:
        return {"user": None}
    return {
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "phone": user.phone,
            "role": user.role,
            "created_at": user.created_at.isoformat() if user.created_at else None,
        }
    }


@router.put("/auth/profile")
def update_profile(
    payload: ProfileUpdateInput,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    user.full_name = payload.full_name.strip()
    user.phone = payload.phone.strip()
    db.commit()
    return {
        "success": True,
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "phone": user.phone,
            "role": user.role,
        },
    }


@router.put("/auth/password")
def change_password(
    payload: PasswordChangeInput,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"success": True, "message": "Password updated successfully."}


@router.get("/account/orders")
def get_my_orders(user: User = Depends(require_user), db: Session = Depends(get_db)):
    orders = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.history))
        .filter((Order.user_id == user.id) | (Order.customer_email == user.email))
        .order_by(desc(Order.created_at))
        .all()
    )
    return {
        "orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "status": o.status,
                "payment_method": o.payment_method,
                "payment_status": o.payment_status,
                "tracking_number": o.tracking_number,
                "subtotal": o.subtotal,
                "discount_amount": o.discount_amount,
                "shipping_cost": o.shipping_cost,
                "total_amount": o.total_amount,
                "shipping_address": f"{o.shipping_address}, {o.city}",
                "created_at": o.created_at.isoformat() if o.created_at else None,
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


@router.get("/account/addresses")
def list_addresses(user: User = Depends(require_user), db: Session = Depends(get_db)):
    addrs = (
        db.query(Address)
        .filter(Address.user_id == user.id)
        .order_by(desc(Address.is_default), desc(Address.id))
        .all()
    )
    return {
        "addresses": [
            {
                "id": a.id,
                "label": a.label,
                "recipient_name": a.recipient_name,
                "phone": a.phone,
                "street_address": a.street_address,
                "city": a.city,
                "state": a.state,
                "postal_code": a.postal_code,
                "country": a.country,
                "is_default": a.is_default,
            }
            for a in addrs
        ]
    }


@router.post("/account/addresses")
def add_address(payload: AddressInput, user: User = Depends(require_user), db: Session = Depends(get_db)):
    if payload.is_default:
        db.query(Address).filter(Address.user_id == user.id).update({"is_default": False})
    addr = Address(
        user_id=user.id,
        label=payload.label.strip() or "Home",
        recipient_name=payload.recipient_name.strip(),
        phone=payload.phone.strip(),
        street_address=payload.street_address.strip(),
        city=payload.city.strip(),
        state=payload.state.strip(),
        postal_code=payload.postal_code.strip(),
        country=payload.country.strip() or "Pakistan",
        is_default=payload.is_default,
    )
    db.add(addr)
    db.commit()
    db.refresh(addr)
    return {"success": True, "id": addr.id}


@router.delete("/account/addresses/{address_id}")
def delete_address(address_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)):
    addr = db.query(Address).filter(Address.id == address_id, Address.user_id == user.id).first()
    if not addr:
        raise HTTPException(status_code=404, detail="Address not found.")
    db.delete(addr)
    db.commit()
    return {"success": True}


@router.get("/account/wishlist")
def get_wishlist(user: User = Depends(require_user), db: Session = Depends(get_db)):
    items = (
        db.query(WishlistItem)
        .options(joinedload(WishlistItem.product).joinedload(Product.images), joinedload(WishlistItem.product).joinedload(Product.category))
        .filter(WishlistItem.user_id == user.id)
        .order_by(desc(WishlistItem.created_at))
        .all()
    )
    return {
        "products": [serialize_product(w.product) for w in items if w.product and w.product.is_published]
    }


@router.post("/account/wishlist/{product_id}")
def toggle_wishlist(product_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)):
    existing = (
        db.query(WishlistItem)
        .filter(WishlistItem.user_id == user.id, WishlistItem.product_id == product_id)
        .first()
    )
    if existing:
        db.delete(existing)
        db.commit()
        return {"wishlisted": False}
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")
    db.add(WishlistItem(user_id=user.id, product_id=product_id))
    db.commit()
    return {"wishlisted": True}
