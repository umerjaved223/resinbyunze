import json
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from app.auth import hash_password
from app.models import (
    Category,
    Coupon,
    Product,
    ProductImage,
    SiteSetting,
    User,
    Address,
)
from app.settings_service import DEFAULT_SETTINGS


def seed_database(db: Session):
    # 1. Seed default site settings if empty
    if db.query(SiteSetting).count() == 0:
        for k, v in DEFAULT_SETTINGS.items():
            db.add(SiteSetting(key=k, value=v))
        db.commit()

    # 2. Seed default Admin & Demo Customer if no users exist
    if db.query(User).count() == 0:
        admin = User(
            full_name="Unze Admin",
            email="admin@resinbyunze.com",
            phone="+92 300 1234567",
            password_hash=hash_password("Admin@123"),
            role="admin",
            is_active=True,
        )
        customer = User(
            full_name="Ayesha Khan",
            email="ayesha@example.com",
            phone="+92 321 7654321",
            password_hash=hash_password("Customer@123"),
            role="customer",
            is_active=True,
        )
        db.add_all([admin, customer])
        db.commit()
        db.refresh(customer)

        db.add(
            Address(
                user_id=customer.id,
                label="Home",
                recipient_name="Ayesha Khan",
                phone="+92 321 7654321",
                street_address="House 24-B, Street 7, DHA Phase 5",
                city="Lahore",
                state="Punjab",
                postal_code="54792",
                country="Pakistan",
                is_default=True,
            )
        )
        db.commit()

    # 3. Seed 13 Categories + 4 Resin Jewellery Subcategories
    if db.query(Category).count() == 0:
        main_categories = [
            ("Resin Jewellery", "resin-jewellery", "Hand-poured botanical earrings, pendants, bracelets, and rings accented with champagne gold leaf.", "/static/images/cat-jewellery.jpg"),
            ("Phone Covers", "phone-covers", "Crystal-clear protective resin phone cases embedded with real pressed flowers and gold foil.", "/static/images/cat-phone-covers.jpg"),
            ("Keychains", "keychains", "Personalized glitter & floral resin alphabet keychains and custom name keepsakes.", "/static/images/cat-keychains.jpg"),
            ("Baby Plaques", "baby-plaques", "Heirloom handmade baby birth announcement plaques in soft pastel marbling and gold calligraphy.", "/static/images/cat-baby-plaques.jpg"),
            ("Nikah Plaques", "nikah-plaques", "Luxury Islamic Nikah keepsake plaques crafted with pearl resin, gold leaf rims, and bespoke lettering.", "/static/images/cat-nikah-plaques.jpg"),
            ("Wall Hangings", "wall-hangings", "Statement fluid-art resin wall hangings with geode quartz veins and delicate gold accents.", "/static/images/cat-wall-hangings.jpg"),
            ("Wall Clocks", "wall-clocks", "Bespoke round resin geode wall clocks finished with brushed champagne gold clock hands.", "/static/images/cat-wall-clocks.jpg"),
            ("Quran Rehal Sets", "quran-rehal-sets", "Luminous pearl-ivory and gold-leaf handmade resin Quran Rehal stands with matching bookmarks.", "/static/images/cat-quran-rehal.jpg"),
            ("Resin Diaries", "resin-diaries", "Handcrafted glossy floral resin cover A5 journals with gold spiral rings and refillable pages.", "/static/images/cat-resin-diaries.jpg"),
            ("Eid Hampers", "eid-hampers", "Curated luxury Eid gift boxes filled with matching handmade resin home accents and keepsakes.", "/static/images/cat-eid-hampers.jpg"),
            ("Gift Sets for Him", "gift-sets-for-him", "Refined espresso and gold marbled resin cufflinks, keychains, and desk accessories in keepsake boxes.", "/static/images/cat-gifts-him.jpg"),
            ("Gift Sets for Her", "gift-sets-for-her", "Romantic blush floral resin jewellery, initial keychains, and trinket dishes beautifully gift-wrapped.", "/static/images/cat-gifts-her.jpg"),
            ("Rose Preservation", "rose-preservation", "Preserve wedding bouquets and cherished roses forever inside crystal-clear museum-grade resin blocks.", "/static/images/cat-rose-preservation.jpg"),
        ]

        cat_map = {}
        for idx, (name, slug, desc, img) in enumerate(main_categories, start=1):
            c = Category(
                name=name,
                slug=slug,
                description=desc,
                image_url=img,
                banner_url="/static/images/hero-banner.jpg",
                sort_order=idx,
                is_active=True,
                meta_title=f"{name} — Handmade Resin Art | RESINBYUNZE",
                meta_description=desc,
            )
            db.add(c)
            db.flush()
            cat_map[slug] = c

        # Subcategories under Resin Jewellery
        jewellery_cat = cat_map["resin-jewellery"]
        subcats = [
            ("Earrings", "earrings", "Delicate pressed-flower and gold-flake handmade resin earrings."),
            ("Pendants", "pendants", "Botanical resin pendant necklaces on hypoallergenic 18k gold-plated chains."),
            ("Bracelets", "bracelets", "Luminous slim resin bangles and charm bracelets with real petals."),
            ("Rings", "rings", "Minimalist hand-sanded clear floral and gold-leaf resin rings."),
        ]
        sub_map = {}
        for idx, (name, slug, desc) in enumerate(subcats, start=1):
            sc = Category(
                name=name,
                slug=slug,
                description=desc,
                image_url="/static/images/cat-jewellery.jpg",
                banner_url="/static/images/hero-banner.jpg",
                parent_id=jewellery_cat.id,
                sort_order=idx,
                is_active=True,
                meta_title=f"Resin {name} | RESINBYUNZE",
                meta_description=desc,
            )
            db.add(sc)
            db.flush()
            sub_map[slug] = sc

        db.commit()

        # 4. Seed Initial Product Catalog (fully editable/deletable by Admin)
        blush_colors = json.dumps([
            {"name": "Soft Blush", "hex": "#E8B4BC"},
            {"name": "Ivory Pearl", "hex": "#F5EFE6"},
            {"name": "Champagne Gold", "hex": "#C59B5F"},
        ])
        classic_colors = json.dumps([
            {"name": "Ivory & Gold", "hex": "#F3ECE4"},
            {"name": "Blush Rose", "hex": "#E4A9B3"},
            {"name": "Espresso Gold", "hex": "#4B3832"},
        ])
        ring_sizes = json.dumps(["Size 6", "Size 7", "Size 8", "Adjustable"])
        plaque_sizes = json.dumps(["8 Inch", "10 Inch", "12 Inch"])
        phone_sizes = json.dumps(["iPhone 14/15", "iPhone 15 Pro Max", "iPhone 16 Pro", "Samsung S24 Ultra", "Custom Model"])
        clock_sizes = json.dumps(["12 Inch", "16 Inch", "20 Inch"])
        block_sizes = json.dumps(["Hexagon (6 Inch)", "Arch (7 Inch)", "Pyramid (5 Inch)"])

        products_data = [
            {
                "name": "Blush Petal & Gold Leaf Teardrop Earrings",
                "slug": "blush-petal-gold-leaf-teardrop-earrings",
                "sku": "RBU-JW-001",
                "short_description": "Featherlight crystal-clear resin teardrop earrings encasing real pressed blush petals and 24k gold flakes.",
                "description": "Hand-poured in small batches using UV-resistant crystal resin, each teardrop earring suspends delicate dried blush petals and shimmering champagne gold leaf. Finished with hypoallergenic 18k gold-plated hooks and delivered in our signature ivory keepsake box.",
                "price": 2400,
                "sale_price": 1950,
                "stock": 18,
                "cat": "resin-jewellery",
                "sub": "earrings",
                "colors": blush_colors,
                "sizes": json.dumps(["Standard Drop (3.5cm)", "Petite Drop (2.5cm)"]),
                "is_customizable": True,
                "prompt": "Optional: preferred flower hue or gift note",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 98,
                "images": ["/static/images/cat-jewellery.jpg", "/static/images/cat-gifts-her.jpg"],
            },
            {
                "name": "Pressed Rose Botanical Pendant Necklace",
                "slug": "pressed-rose-botanical-pendant-necklace",
                "sku": "RBU-JW-002",
                "short_description": "Delicate round floral resin pendant suspended on a dainty champagne gold chain.",
                "description": "A timeless wearable keepsake crafted with real miniature baby's breath and blush rose petals preserved in glossy doming resin. Add an initial charm or custom flower color to make it uniquely yours.",
                "price": 2800,
                "sale_price": 2350,
                "stock": 15,
                "cat": "resin-jewellery",
                "sub": "pendants",
                "colors": blush_colors,
                "sizes": json.dumps(["16 Inch Chain", "18 Inch Chain", "20 Inch Chain"]),
                "is_customizable": True,
                "prompt": "Enter optional initial letter to embed inside pendant",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 95,
                "images": ["/static/images/cat-jewellery.jpg", "/static/images/hero-banner.jpg"],
            },
            {
                "name": "Pearl Meadow Resin Bangle Bracelet",
                "slug": "pearl-meadow-resin-bangle-bracelet",
                "sku": "RBU-JW-003",
                "short_description": "Hand-polished slim resin bangle with floating dried ivory florals and champagne shimmer.",
                "description": "Individually cast, cured for 72 hours, and hand-buffed to a glass-like mirror sheen. Designed to stack effortlessly or shine solo as an everyday artisanal accent.",
                "price": 2600,
                "sale_price": None,
                "stock": 12,
                "cat": "resin-jewellery",
                "sub": "bracelets",
                "colors": blush_colors,
                "sizes": json.dumps(["Small (6.0cm)", "Medium (6.4cm)", "Large (6.8cm)"]),
                "is_customizable": False,
                "prompt": "",
                "is_featured": False,
                "is_bestseller": False,
                "popularity": 76,
                "images": ["/static/images/cat-jewellery.jpg"],
            },
            {
                "name": "Golden Whisper Floral Resin Ring",
                "slug": "golden-whisper-floral-resin-ring",
                "sku": "RBU-JW-004",
                "short_description": "Minimalist hand-sanded clear resin band infused with micro blush blooms and gold leaf.",
                "description": "Ultra-smooth, lightweight, and luminous. Each ring is a one-of-a-kind miniature botanical garden crafted to bring gentle warmth to your hands.",
                "price": 1500,
                "sale_price": 1250,
                "stock": 22,
                "cat": "resin-jewellery",
                "sub": "rings",
                "colors": blush_colors,
                "sizes": ring_sizes,
                "is_customizable": True,
                "prompt": "Optional color preference or gift card message",
                "is_featured": False,
                "is_bestseller": False,
                "popularity": 80,
                "images": ["/static/images/cat-jewellery.jpg"],
            },
            {
                "name": "Blush Baby's Breath Pressed Flower Phone Cover",
                "slug": "blush-babys-breath-phone-cover",
                "sku": "RBU-PC-001",
                "short_description": "Shock-absorbent clear case sealed in glossy botanical resin with real pink baby's breath and gold foil.",
                "description": "Elevate your everyday essential with genuine pressed florals sealed under a high-gloss, scratch-resistant epoxy resin glaze. Custom monogram initials can be added in champagne gold vinyl.",
                "price": 3200,
                "sale_price": 2750,
                "stock": 25,
                "cat": "phone-covers",
                "sub": None,
                "colors": blush_colors,
                "sizes": phone_sizes,
                "is_customizable": True,
                "prompt": "Enter your exact phone model & optional name/initials",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 94,
                "images": ["/static/images/cat-phone-covers.jpg", "/static/images/hero-banner.jpg"],
            },
            {
                "name": "Personalized Glitter & Floral Letter Keychain",
                "slug": "personalized-glitter-floral-letter-keychain",
                "sku": "RBU-KC-001",
                "short_description": "Bespoke resin alphabet keychain featuring blush glitter gradient, pressed white blooms, and silk tassel.",
                "description": "Our signature bestselling keepsake. Choose any letter A–Z, add a custom gold name overlay, and pair with a silky champagne tassel. Ideal for handbags, car keys, and thoughtful gifting.",
                "price": 1450,
                "sale_price": 1150,
                "stock": 40,
                "cat": "keychains",
                "sub": None,
                "colors": blush_colors,
                "sizes": json.dumps(["Letter Only", "Letter + Full Name Overlay"]),
                "is_customizable": True,
                "prompt": "Enter Letter (A-Z) and Name to customize on keychain",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 99,
                "images": ["/static/images/cat-keychains.jpg", "/static/images/hero-banner.jpg"],
            },
            {
                "name": "Custom Name & Pearl Tassel Resin Keychain",
                "slug": "custom-name-pearl-tassel-resin-keychain",
                "sku": "RBU-KC-002",
                "short_description": "Elegant ivory-blush marbled resin bar keychain personalized with gold foil name calligraphy.",
                "description": "Minimalist, personal, and deeply giftable. Hand-cast with soft ivory and rose-gold shimmer, completed with a champagne gold keyring and pearl bead accent.",
                "price": 1650,
                "sale_price": None,
                "stock": 30,
                "cat": "keychains",
                "sub": None,
                "colors": classic_colors,
                "sizes": json.dumps(["Standard"]),
                "is_customizable": True,
                "prompt": "Enter full name or short word (up to 12 characters)",
                "is_featured": True,
                "is_bestseller": False,
                "popularity": 87,
                "images": ["/static/images/cat-keychains.jpg"],
            },
            {
                "name": "Pastel Blossom Baby Birth Announcement Plaque",
                "slug": "pastel-blossom-baby-birth-plaque",
                "sku": "RBU-BP-001",
                "short_description": "Circular milky-ivory and blush marbled resin nursery plaque with gold-leaf edge and wooden easel.",
                "description": "Celebrate a precious arrival with a custom baby keepsake plaque featuring the newborn's name, birth date, time, and weight in elegant champagne gold calligraphy. Includes a solid light-wood display easel.",
                "price": 5200,
                "sale_price": 4600,
                "stock": 14,
                "cat": "baby-plaques",
                "sub": None,
                "colors": blush_colors,
                "sizes": plaque_sizes,
                "is_customizable": True,
                "prompt": "Enter Baby Name, Birth Date, Time & Weight",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 91,
                "images": ["/static/images/cat-baby-plaques.jpg"],
            },
            {
                "name": "Pearl Geode Islamic Nikah Keepsake Plaque",
                "slug": "pearl-geode-nikah-keepsake-plaque",
                "sku": "RBU-NP-001",
                "short_description": "Heirloom arched pearl-ivory resin Nikah plaque with champagne gold geode veins and metal stand.",
                "description": "An unforgettable wedding gift handcrafted with shimmering pearl resin, hand-gilded gold leaf edges, and delicate pressed white florals. Personalized with the couple's names, Nikah date, and Quranic blessing.",
                "price": 7800,
                "sale_price": 6900,
                "stock": 10,
                "cat": "nikah-plaques",
                "sub": None,
                "colors": classic_colors,
                "sizes": plaque_sizes,
                "is_customizable": True,
                "prompt": "Enter Bride & Groom Names, Nikah Date & Preferred Verse",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 97,
                "images": ["/static/images/cat-nikah-plaques.jpg"],
            },
            {
                "name": "Champagne Quartz Geode Resin Wall Hanging",
                "slug": "champagne-quartz-geode-wall-hanging",
                "sku": "RBU-WH-001",
                "short_description": "Hand-poured circular resin wall art blending ivory, soft blush, warm taupe, and crushed gold crystal.",
                "description": "Transform your living space or bedroom with an original multi-layered resin art piece. Sealed with a glass-clear topcoat and fitted with concealed hanging hardware.",
                "price": 11500,
                "sale_price": 9800,
                "stock": 6,
                "cat": "wall-hangings",
                "sub": None,
                "colors": classic_colors,
                "sizes": json.dumps(["14 Inch", "18 Inch", "24 Inch"]),
                "is_customizable": True,
                "prompt": "Optional: Arabic calligraphy or custom color palette notes",
                "is_featured": True,
                "is_bestseller": False,
                "popularity": 85,
                "images": ["/static/images/cat-wall-hangings.jpg"],
            },
            {
                "name": "Ivory & Gold Leaf Geode Resin Wall Clock",
                "slug": "ivory-gold-leaf-geode-wall-clock",
                "sku": "RBU-WC-001",
                "short_description": "Silent-sweep luxury handmade resin wall clock in pearl ivory, warm beige, and brushed gold hands.",
                "description": "A functional sculpture crafted over five days of layered pouring and curing. Equipped with a whisper-quiet quartz clock mechanism and gleaming gold hour markers.",
                "price": 9500,
                "sale_price": 8400,
                "stock": 8,
                "cat": "wall-clocks",
                "sub": None,
                "colors": classic_colors,
                "sizes": clock_sizes,
                "is_customizable": True,
                "prompt": "Optional: Roman numerals, Arabic numerals, or minimalist dashes",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 92,
                "images": ["/static/images/cat-wall-clocks.jpg"],
            },
            {
                "name": "Luminous Pearl & Gold Leaf Quran Rehal Set",
                "slug": "luminous-pearl-gold-leaf-quran-rehal-set",
                "sku": "RBU-QR-001",
                "short_description": "Collapsible handmade pearl-ivory resin Quran Rehal book stand paired with a matching gold-tassel bookmark.",
                "description": "Crafted with reverence and artistry, our heirloom resin Quran Rehal features translucent pearl marbling, delicate gold leaf veining, and smooth beveled edges. A cherished gift for Ramadan, Eid, Nikah, or Ameen ceremonies.",
                "price": 12500,
                "sale_price": 10900,
                "stock": 9,
                "cat": "quran-rehal-sets",
                "sub": None,
                "colors": classic_colors,
                "sizes": json.dumps(["Standard Rehal + Bookmark", "Large Rehal + Bookmark + Tasbih"]),
                "is_customizable": True,
                "prompt": "Enter name or dedication to add on the bookmark/Rehal",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 96,
                "images": ["/static/images/cat-quran-rehal.jpg"],
            },
            {
                "name": "Pressed Rose & Gold Foil Resin Cover Diary",
                "slug": "pressed-rose-gold-foil-resin-diary",
                "sku": "RBU-RD-001",
                "short_description": "Refillable A5 spiral journal with crystal-clear handmade blush rose resin covers and gold rings.",
                "description": "Inspire daily journaling with a glossy botanical resin cover preserving real blush roses and delicate gold foil. Contains 100 cream archival-quality ruled pages that can be refilled forever.",
                "price": 4200,
                "sale_price": 3650,
                "stock": 16,
                "cat": "resin-diaries",
                "sub": None,
                "colors": blush_colors,
                "sizes": json.dumps(["A5 Ruled", "A5 Dotted", "A5 Blank"]),
                "is_customizable": True,
                "prompt": "Enter Name or Title to engrave in gold on front cover",
                "is_featured": True,
                "is_bestseller": False,
                "popularity": 88,
                "images": ["/static/images/cat-resin-diaries.jpg"],
            },
            {
                "name": "Royal Crescent Luxury Eid Gift Hamper",
                "slug": "royal-crescent-luxury-eid-gift-hamper",
                "sku": "RBU-EH-001",
                "short_description": "Curated Eid gift box with 2 pearl-gold coasters, floral bookmark, custom initial keychain & scented candle.",
                "description": "Presented in our signature ribbon-tied ivory box lined with blush tissue paper and a handwritten Eid Mubarak card. Every resin piece inside is handmade to coordinate harmoniously.",
                "price": 6800,
                "sale_price": 5950,
                "stock": 14,
                "cat": "eid-hampers",
                "sub": None,
                "colors": blush_colors,
                "sizes": json.dumps(["Classic 4-Piece Box", "Grand 6-Piece Box"]),
                "is_customizable": True,
                "prompt": "Enter Recipient Name for keychain & Eid card message",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 93,
                "images": ["/static/images/cat-eid-hampers.jpg"],
            },
            {
                "name": "Espresso & Gold Gentleman's Resin Gift Set",
                "slug": "espresso-gold-gentlemans-resin-gift-set",
                "sku": "RBU-GH-001",
                "short_description": "Refined keepsake box with marbled espresso-gold resin cufflinks, geometric keychain, and desk coaster.",
                "description": "Thoughtfully designed for anniversaries, birthdays, and groomsmen. Rich dark-brown resin swirled with subtle champagne gold veins gives every piece understated masculine elegance.",
                "price": 5800,
                "sale_price": 5100,
                "stock": 11,
                "cat": "gift-sets-for-him",
                "sub": None,
                "colors": json.dumps([
                    {"name": "Espresso & Gold", "hex": "#3E2C27"},
                    {"name": "Obsidian & Silver", "hex": "#2B2B2E"},
                    {"name": "Warm Walnut", "hex": "#6B4F43"},
                ]),
                "sizes": json.dumps(["3-Piece Executive Box"]),
                "is_customizable": True,
                "prompt": "Enter Initials for keychain & gift note for box lid",
                "is_featured": True,
                "is_bestseller": False,
                "popularity": 86,
                "images": ["/static/images/cat-gifts-him.jpg"],
            },
            {
                "name": "Blush Atelier Luxury Gift Set for Her",
                "slug": "blush-atelier-luxury-gift-set-for-her",
                "sku": "RBU-GF-001",
                "short_description": "Romantic silk-ribbon box featuring floral pendant, matching earrings, custom letter keychain & trinket dish.",
                "description": "Our most-gifted curated box for birthdays, bridal showers, and anniversaries. Everything is color-matched in soft blush pink, pearl ivory, and champagne gold leaf.",
                "price": 7500,
                "sale_price": 6500,
                "stock": 12,
                "cat": "gift-sets-for-her",
                "sub": None,
                "colors": blush_colors,
                "sizes": json.dumps(["4-Piece Signature Set"]),
                "is_customizable": True,
                "prompt": "Enter Letter for keychain & personal message for gift card",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 96,
                "images": ["/static/images/cat-gifts-her.jpg", "/static/images/cat-jewellery.jpg"],
            },
            {
                "name": "Forever Bloom Wedding Rose Preservation Block",
                "slug": "forever-bloom-rose-preservation-block",
                "sku": "RBU-RP-001",
                "short_description": "Museum-grade crystal-clear resin hexagon or pyramid block preserving real dried roses and gold leaf.",
                "description": "Turn your wedding bouquet, anniversary roses, or cherished floral memories into a luminous glass-clear heirloom. After ordering, our studio provides simple flower-drying and shipping guidance.",
                "price": 9200,
                "sale_price": 8200,
                "stock": 8,
                "cat": "rose-preservation",
                "sub": None,
                "colors": blush_colors,
                "sizes": block_sizes,
                "is_customizable": True,
                "prompt": "Enter Couple Names / Date to include in gold foil & flower source",
                "is_featured": True,
                "is_bestseller": True,
                "popularity": 94,
                "images": ["/static/images/cat-rose-preservation.jpg"],
            },
        ]

        for pdata in products_data:
            prod = Product(
                name=pdata["name"],
                slug=pdata["slug"],
                sku=pdata["sku"],
                short_description=pdata["short_description"],
                description=pdata["description"],
                price=pdata["price"],
                sale_price=pdata["sale_price"],
                stock=pdata["stock"],
                category_id=cat_map[pdata["cat"]].id,
                subcategory_id=sub_map[pdata["sub"]].id if pdata["sub"] else None,
                colors_json=pdata["colors"],
                sizes_json=pdata["sizes"],
                is_customizable=pdata["is_customizable"],
                customization_prompt=pdata["prompt"],
                is_featured=pdata["is_featured"],
                is_bestseller=pdata["is_bestseller"],
                is_published=True,
                popularity_score=pdata["popularity"],
                meta_title=f"{pdata['name']} | RESINBYUNZE",
                meta_description=pdata["short_description"],
            )
            db.add(prod)
            db.flush()
            for idx, img_url in enumerate(pdata["images"]):
                db.add(
                    ProductImage(
                        product_id=prod.id,
                        image_url=img_url,
                        alt_text=pdata["name"],
                        is_primary=(idx == 0),
                        sort_order=idx,
                    )
                )
        db.commit()

    # 5. Seed Sample Active Coupons
    if db.query(Coupon).count() == 0:
        db.add_all([
            Coupon(
                code="WELCOME10",
                discount_type="percentage",
                discount_value=10.0,
                min_order_amount=1500.0,
                max_uses=500,
                used_count=0,
                expires_at=datetime.now(timezone.utc) + timedelta(days=365),
                is_active=True,
            ),
            Coupon(
                code="RESIN500",
                discount_type="fixed",
                discount_value=500.0,
                min_order_amount=4000.0,
                max_uses=200,
                used_count=0,
                expires_at=datetime.now(timezone.utc) + timedelta(days=180),
                is_active=True,
            ),
        ])
        db.commit()
