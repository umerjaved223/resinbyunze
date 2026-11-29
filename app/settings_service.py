from typing import Dict
from sqlalchemy.orm import Session
from app.models import SiteSetting

DEFAULT_SETTINGS: Dict[str, str] = {
    # Brand Identity
    "site_name": "RESINBYUNZE",
    "site_tagline": "Luxury Handmade Resin Art & Personalized Keepsakes",
    "logo_url": "",
    "favicon_url": "",
    # Announcement Bar
    "announcement_enabled": "true",
    "announcement_text": "Complimentary Luxury Gift Packaging on Every Order • Free Shipping Over Rs. 5,000 • Handcrafted in 3–5 Days",
    "announcement_link": "/shop",
    # Theme Colors
    "color_primary": "#E8B4BC",
    "color_primary_dark": "#C68893",
    "color_accent": "#C59B5F",
    "color_bg": "#FDFBF7",
    "color_surface": "#F4EDE4",
    "color_text": "#3A2B26",
    "color_text_muted": "#7A655C",
    # Typography
    "font_heading": "Cormorant Garamond",
    "font_body": "Plus Jakarta Sans",
    # Hero Banner
    "hero_image": "/static/images/hero-banner.jpg",
    "hero_badge": "ARTISANAL HANDMADE STUDIO",
    "hero_heading": "Beautifully Handmade, Personally Yours.",
    "hero_subtitle": "Discover unique resin creations, personalized keepsakes and thoughtful gifts made with love.",
    "hero_btn_primary_text": "SHOP NOW",
    "hero_btn_primary_link": "/shop",
    "hero_btn_secondary_text": "EXPLORE COLLECTION",
    "hero_btn_secondary_link": "/#categories",
    # Homepage Sections Visibility & Copy
    "show_categories": "true",
    "heading_categories": "Shop By Categories",
    "subtitle_categories": "Thirteen curated collections of bespoke handmade resin artistry",
    "show_bestsellers": "true",
    "heading_bestsellers": "Best Sellers",
    "subtitle_bestsellers": "Our most adored handcrafted keepsakes and meaningful gifts",
    "show_new_arrivals": "true",
    "heading_new_arrivals": "New Arrivals",
    "subtitle_new_arrivals": "Freshly poured creations straight from the RESINBYUNZE studio",
    "show_personalized": "true",
    "heading_personalized": "Made Just For You",
    "subtitle_personalized": "Customized name keychains, floral resin jewellery, Nikah & baby plaques, and heirloom keepsakes tailored to your story.",
    "show_why_us": "true",
    "heading_why_us": "Why Choose RESINBYUNZE",
    "show_reviews": "true",
    "heading_reviews": "Customer Reviews",
    "show_instagram": "true",
    "heading_instagram": "From Our Studio Gallery",
    "show_newsletter": "true",
    "heading_newsletter": "Join The RESINBYUNZE Circle",
    "subtitle_newsletter": "Subscribe for early access to limited seasonal hampers, fresh floral pours, and 10% off your first order.",
    # Store & Contact
    "about_short": "RESINBYUNZE is a luxury handmade resin art and personalized gift studio crafting heirloom jewellery, bespoke plaques, and preserved floral keepsakes with care.",
    "store_email": "hello@resinbyunze.com",
    "store_phone": "+92 300 1234567",
    "store_address": "Studio 14, Artisan Courtyard, Gulberg III, Lahore",
    "whatsapp_number": "923001234567",
    "whatsapp_message": "Hello RESINBYUNZE! I would love to inquire about a personalized resin order.",
    # Commerce & Shipping
    "currency_code": "PKR",
    "currency_symbol": "Rs. ",
    "shipping_flat_rate": "350",
    "free_shipping_threshold": "5000",
    # Payment Methods (No fake integrations; online gateway disabled until configured)
    "payment_cod_enabled": "true",
    "payment_cod_label": "Cash on Delivery",
    "payment_bank_enabled": "true",
    "payment_bank_label": "Direct Bank Transfer",
    "payment_bank_details": "Bank: Meezan Bank | Title: RESINBYUNZE Studio | IBAN: PK00MEZN0000000000000000. Please share your transfer screenshot on WhatsApp with your Order Number.",
    "payment_online_enabled": "false",
    "payment_online_provider": "",
    "payment_online_public_key": "",
    "payment_online_instructions": "",
    # Social Links
    "social_instagram": "https://instagram.com/resinbyunze",
    "social_facebook": "https://facebook.com/resinbyunze",
    "social_tiktok": "https://tiktok.com/@resinbyunze",
    "social_pinterest": "https://pinterest.com/resinbyunze",
    # Email Settings
    "smtp_host": "",
    "smtp_port": "587",
    "smtp_user": "",
    "email_from_name": "RESINBYUNZE Studio",
    # SEO Settings
    "seo_meta_title": "RESINBYUNZE — Luxury Handmade Resin Art & Personalized Gifts",
    "seo_meta_description": "Discover handmade resin jewellery, custom name keychains, Nikah & baby plaques, Quran Rehal sets, floral rose preservation, and luxury gift hampers crafted with love.",
    "seo_keywords": "RESINBYUNZE, handmade resin jewellery, personalized resin keychains, nikah plaques, baby plaques, rose preservation, resin art gifts",
    # Animation & Motion Settings
    "anim_enabled": "true",
    "anim_style": "fade-up",
    "anim_speed": "normal",
    "anim_duration_ms": "650",
    "anim_delay_ms": "80",
    "anim_intensity": "medium",
    "anim_hero_enabled": "true",
    "anim_nav_enabled": "true",
    "anim_hover_enabled": "true",
    "anim_scroll_enabled": "true",
    "anim_page_transitions": "true",
    "anim_cart_enabled": "true",
    "anim_floating_decor": "true",
    "anim_sparkles_enabled": "true",
}


def get_all_settings(db: Session) -> Dict[str, str]:
    settings = dict(DEFAULT_SETTINGS)
    rows = db.query(SiteSetting).all()
    for row in rows:
        settings[row.key] = row.value
    return settings


def update_settings(db: Session, updates: Dict[str, str]) -> Dict[str, str]:
    for key, value in updates.items():
        if key not in DEFAULT_SETTINGS:
            continue
        str_val = "" if value is None else str(value)
        row = db.query(SiteSetting).filter(SiteSetting.key == key).first()
        if row:
            row.value = str_val
        else:
            db.add(SiteSetting(key=key, value=str_val))
    db.commit()
    return get_all_settings(db)


def reset_theme_defaults(db: Session) -> Dict[str, str]:
    theme_keys = [
        "color_primary",
        "color_primary_dark",
        "color_accent",
        "color_bg",
        "color_surface",
        "color_text",
        "color_text_muted",
        "font_heading",
        "font_body",
    ]
    return update_settings(db, {k: DEFAULT_SETTINGS[k] for k in theme_keys})


def reset_animation_defaults(db: Session) -> Dict[str, str]:
    anim_keys = [k for k in DEFAULT_SETTINGS.keys() if k.startswith("anim_")]
    return update_settings(db, {k: DEFAULT_SETTINGS[k] for k in anim_keys})
