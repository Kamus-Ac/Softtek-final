import json

from restaurant_backend.core.security import password_hash
from restaurant_backend.database.models import Product, Restaurant, RestaurantPage, Table, User


def seed_demo(db):
    """Carga explícita e idempotente; nunca se ejecuta automáticamente en producción."""
    if db.get(Restaurant, "demo"):
        return
    db.add(
        Restaurant(
            id="demo",
            slug="casa-demo",
            name="Casa Demo",
            city="Ciudad de México",
            description="Sabores locales, servicio cercano.",
        )
    )
    db.flush()
    for tid, label, seats, status in [
        ("t1", "Mesa 1", 2, "free"),
        ("t2", "Mesa 2", 4, "occupied"),
        ("t3", "Mesa 3", 4, "waiting"),
        ("t4", "Mesa 4", 6, "free"),
        ("t5", "Terraza 1", 2, "bill"),
        ("t6", "Terraza 2", 4, "free"),
    ]:
        db.add(Table(id=tid, restaurant_id="demo", label=label, seats=seats, status=status))
    encoded = password_hash("demo1234")
    for uid, rid, name, address, role in [
        ("u-admin", None, "Administrador plataforma", "plataforma@demo.local", "platform_admin"),
        ("u-manager", "demo", "Gerente Demo", "admin@demo.local", "gerente"),
        ("u-waiter", "demo", "Mesero Demo", "mesero@demo.local", "mesero"),
        ("u-kitchen", "demo", "Cocina Demo", "cocina@demo.local", "cocina"),
        ("u-customer", None, "Cliente Demo", "cliente@demo.local", "customer"),
    ]:
        db.add(User(id=uid, restaurant_id=rid, name=name, email=address, role=role, password_hash=encoded))
    for pid, name, category, price in [
        ("p1", "Tacos de temporada", "Platillos", 12000),
        ("p2", "Ensalada de la casa", "Platillos", 9500),
        ("p3", "Agua fresca", "Bebidas", 3500),
        ("p4", "Postre del día", "Postres", 6500),
    ]:
        db.add(
            Product(
                id=pid, restaurant_id="demo", name=name, category=category, description="", price_cents=price
            )
        )
    html = '<section class="hero"><h1>Casa Demo</h1><p>Sabores locales, servicio cercano.</p></section><section id="menu"><h2>Especialidades</h2><p>Tacos de temporada · Ensalada de la casa · Postre del día</p></section>'
    db.add(
        RestaurantPage(
            restaurant_id="demo",
            draft_json=json.dumps({"pages": [{"component": html}]}),
            draft_html=html,
            draft_css="body{margin:0;font-family:system-ui,sans-serif}.hero{padding:60px;text-align:center;background:#235638;color:white}#menu{padding:32px}",
        )
    )
    db.flush()
