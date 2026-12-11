from datetime import datetime
from uuid import uuid4

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from restaurant_backend.core.security import utcnow

MONEY_CENTS = BigInteger().with_variant(Integer(), "sqlite")
ACTIVE_OWNER_INDEX = "uq_users_active_owner_per_restaurant"
ACTIVE_OWNER_PREDICATE = text("role = 'owner' AND active")


def new_id():
    return str(uuid4())


class Base(DeclarativeBase):
    pass


class Restaurant(Base):
    __tablename__ = "restaurants"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    slug: Mapped[str] = mapped_column(String(60), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    city: Mapped[str] = mapped_column(String(200))
    cuisine: Mapped[str] = mapped_column(String(200), default="Mexicana")
    description: Mapped[str] = mapped_column(Text, default="")
    address: Mapped[str] = mapped_column(String(300), default="")
    opening_time: Mapped[str] = mapped_column(String(5), default="09:00")
    closing_time: Mapped[str] = mapped_column(String(5), default="23:00")
    threshold_seconds: Mapped[int] = mapped_column(default=900)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        Index(
            ACTIVE_OWNER_INDEX,
            "restaurant_id",
            unique=True,
            postgresql_where=ACTIVE_OWNER_PREDICATE,
            sqlite_where=ACTIVE_OWNER_PREDICATE,
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str | None] = mapped_column(ForeignKey("restaurants.id"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str] = mapped_column(Text)
    role: Mapped[str] = mapped_column(String(32))
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class AuthSession(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Table(Base):
    __tablename__ = "restaurant_tables"
    __table_args__ = (
        CheckConstraint("seats >= 1 AND seats <= 30", name="table_seats_range"),
        Index("uq_table_restaurant_id", "restaurant_id", "id", unique=True),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    label: Mapped[str] = mapped_column(String(200))
    seats: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(32), default="free")
    occupied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_service_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (CheckConstraint("price_cents >= 0", name="product_price_positive"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    price_cents: Mapped[int] = mapped_column(MONEY_CENTS)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    table_id: Mapped[str] = mapped_column(ForeignKey("restaurant_tables.id"))
    item: Mapped[str] = mapped_column(Text)
    quantity: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(32), default="new")
    notes: Mapped[str] = mapped_column(String(500), default="")
    total_cents: Mapped[int] = mapped_column(MONEY_CENTS)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class OrderItem(Base):
    __tablename__ = "order_items"
    __table_args__ = (CheckConstraint("quantity > 0 AND price_cents >= 0", name="order_item_values"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"), index=True)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"))
    name: Mapped[str] = mapped_column(String(200))
    quantity: Mapped[int] = mapped_column(Integer)
    price_cents: Mapped[int] = mapped_column(MONEY_CENTS)


class Reservation(Base):
    __tablename__ = "reservations"
    __table_args__ = (
        Index("reservation_slot", "restaurant_id", "table_id", "starts_at", "ends_at", "status"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"))
    table_id: Mapped[str] = mapped_column(ForeignKey("restaurant_tables.id"))
    customer_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    customer_name: Mapped[str] = mapped_column(String(200))
    email: Mapped[str] = mapped_column(String(254))
    guests: Mapped[int] = mapped_column(Integer)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(32), default="confirmed")
    secret: Mapped[str] = mapped_column(String(64))
    consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TableVisit(Base):
    __tablename__ = "table_visits"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    table_id: Mapped[str] = mapped_column(ForeignKey("restaurant_tables.id"))
    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    first_service_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RestaurantImage(Base):
    """Foto de portada para Zomak-Go (tarjetas, banners y perfil).

    Tabla aparte para no tocar ``restaurants``: así las migraciones antiguas y
    los datos ya cargados siguen igual. ``url`` es https://… o una ruta de la web
    pública (p. ej. /restaurantes/mi-slug.webp). Sin fila = logo o color.
    """

    __tablename__ = "restaurant_images"
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), primary_key=True)
    url: Mapped[str] = mapped_column(String(500))


class ProductImage(Base):
    """Foto de un platillo para el menú (Gestión, página digital y Zomak-Go).

    Igual que ``RestaurantImage``: tabla aparte para no tocar ``products``.
    ``url`` es https://… o una ruta de la web pública (p. ej.
    /platillos/tacos.webp). Sin fila = ícono.
    """

    __tablename__ = "product_images"
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"), primary_key=True)
    url: Mapped[str] = mapped_column(String(500))


class RestaurantPage(Base):
    __tablename__ = "restaurant_pages"
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), primary_key=True)
    draft_json: Mapped[str] = mapped_column(Text)
    draft_html: Mapped[str] = mapped_column(Text)
    draft_css: Mapped[str] = mapped_column(Text)
    published_html: Mapped[str | None] = mapped_column(Text)
    published_css: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PageVersion(Base):
    __tablename__ = "page_versions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    project_json: Mapped[str] = mapped_column(Text)
    html: Mapped[str] = mapped_column(Text)
    css: Mapped[str] = mapped_column(Text)
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class MailOutbox(Base):
    __tablename__ = "mail_outbox"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    recipient: Mapped[str] = mapped_column(String(254))
    subject: Mapped[str] = mapped_column(String(300))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Zone(Base):
    __tablename__ = "zones"
    __table_args__ = (UniqueConstraint("restaurant_id", "table_id", name="zone_per_table"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"))
    table_id: Mapped[str] = mapped_column(ForeignKey("restaurant_tables.id"))
    points_json: Mapped[str] = mapped_column(Text)


class VisionEvent(Base):
    __tablename__ = "vision_events"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    table_id: Mapped[str | None] = mapped_column(ForeignKey("restaurant_tables.id"))
    event_type: Mapped[str] = mapped_column(String(64))
    severity: Mapped[str] = mapped_column(String(16))
    source: Mapped[str] = mapped_column(String(100))
    payload_json: Mapped[str] = mapped_column(Text)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class VisionState(Base):
    __tablename__ = "vision_state"
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), primary_key=True)
    table_id: Mapped[str] = mapped_column(ForeignKey("restaurant_tables.id"), primary_key=True)
    elapsed_seconds: Mapped[int] = mapped_column(default=0)
    guests: Mapped[int] = mapped_column(default=0)


class VisionSource(Base):
    __tablename__ = "vision_sources"
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(16), default="frames")
    label: Mapped[str] = mapped_column(String(100), default="simulacion.1")
    url: Mapped[str] = mapped_column(String(500), default="")
    # Calibración: foto de referencia tomada desde Gestión y si el análisis de mesas corre.
    reference_jpeg: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True, default=None)
    reference_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    analysis_active: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("false"), nullable=False
    )


class VisionDevice(Base):
    __tablename__ = "vision_devices"
    __table_args__ = (UniqueConstraint("restaurant_id", "id", name="uq_vision_device_restaurant_id"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class VisionReceipt(Base):
    __tablename__ = "vision_receipts"
    __table_args__ = (
        ForeignKeyConstraint(
            ["restaurant_id", "device_id"],
            ["vision_devices.restaurant_id", "vision_devices.id"],
            name="fk_vision_receipt_device",
        ),
    )
    restaurant_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    event_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    device_id: Mapped[str] = mapped_column(String(36))
    fingerprint: Mapped[str] = mapped_column(String(64))
    response_json: Mapped[str] = mapped_column(Text)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class VisionTracking(Base):
    __tablename__ = "vision_tracking"
    __table_args__ = (
        ForeignKeyConstraint(
            ["restaurant_id", "table_id"],
            ["restaurant_tables.restaurant_id", "restaurant_tables.id"],
            name="fk_vision_tracking_table",
        ),
        ForeignKeyConstraint(
            ["restaurant_id", "device_id"],
            ["vision_devices.restaurant_id", "vision_devices.id"],
            name="fk_vision_tracking_device",
        ),
    )
    restaurant_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    table_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    analysis_id: Mapped[str] = mapped_column(String(36))
    device_id: Mapped[str] = mapped_column(String(36))
    alert_id: Mapped[str | None] = mapped_column(String(36))
    previous_status: Mapped[str | None] = mapped_column(String(32))
