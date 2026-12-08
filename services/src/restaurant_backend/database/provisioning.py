import json
from uuid import NAMESPACE_URL, uuid5

from pydantic import EmailStr, Field
from sqlalchemy import func, select, text

from restaurant_backend.core.errors import require
from restaurant_backend.database.models import Product, Restaurant, RestaurantPage, Table, User, Zone
from restaurant_backend.schemas.inputs import Register
from restaurant_backend.services import auth, pages


class InitialAdmin(Register):
    email: EmailStr
    password: str = Field(min_length=16, max_length=256)


def lock_provisioning(db):
    if db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(758765213004)"))
    elif db.bind.dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))


def bootstrap_admin(db, data: InitialAdmin):
    lock_provisioning(db)
    require(
        db.scalar(select(User.id).where(func.lower(User.email) == data.email.lower()).limit(1)) is None,
        "El correo ya está asociado a una cuenta. No se modificó la cuenta existente.",
        409,
    )
    require(
        db.scalar(select(User.id).where(User.role == "platform_admin").limit(1)) is None,
        "Ya existe un administrador de plataforma. No se creó otro.",
        409,
    )
    auth.register(db, data, role="platform_admin")


DEMO_RESTAURANTS = (
    ("zomak-demo-terraza", "Terraza de Papel · Demo", "Cocina de mercado", "Tostadas de setas"),
    ("zomak-demo-jardin", "Jardín de Tinta · Demo", "Cocina vegetal", "Ensalada de cítricos"),
)


def seed_public_demo(db, settings):
    lock_provisioning(db)
    created = 0
    for slug, name, cuisine, main_dish in DEMO_RESTAURANTS:
        rid = str(uuid5(NAMESPACE_URL, f"zomak/public-demo/{slug}"))
        if db.get(Restaurant, rid) is not None:
            continue
        require(
            db.scalar(select(Restaurant.id).where(Restaurant.slug == slug)) is None,
            "Un restaurante existente ya usa el identificador público de la demo.",
            409,
        )
        db.add(
            Restaurant(
                id=rid,
                slug=slug,
                name=name,
                cuisine=cuisine,
                city="Ciudad de México",
                opening_time="11:00",
                closing_time="22:00",
                description="Restaurante ficticio de Zomak. Las reservas, los correos y los cobros son de prueba.",
            )
        )
        db.flush()
        for number, seats in enumerate((2, 4, 6), 1):
            table = Table(restaurant_id=rid, label=f"Mesa {number}", seats=seats)
            db.add(table)
            db.flush()
            x = (number - 1) * 0.3
            points = [[x, 0.1], [x + 0.2, 0.1], [x + 0.2, 0.4], [x, 0.4]]
            db.add(Zone(restaurant_id=rid, table_id=table.id, points_json=json.dumps(points)))
        db.add_all(
            [
                Product(restaurant_id=rid, name=main_dish, category="Platillos", price_cents=12500),
                Product(restaurant_id=rid, name="Agua de temporada", category="Bebidas", price_cents=4500),
            ]
        )
        html = f'<section class="demo-cover"><h1>{name}</h1><p>Restaurante ficticio de Zomak.</p></section>'
        db.add(
            RestaurantPage(
                restaurant_id=rid,
                draft_json=json.dumps({"pages": [{"component": html}]}),
                draft_html=html,
                draft_css=".demo-cover{padding:3rem 2rem;background:#25493d;color:#fff;text-align:center}",
            )
        )
        db.flush()
        pages.publish(db, rid, settings)
        created += 1
    return created
