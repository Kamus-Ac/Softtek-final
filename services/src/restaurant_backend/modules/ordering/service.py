import json

from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import timestamp, utcnow
from restaurant_backend.database.models import OrderItem, Product
from restaurant_backend.modules.ordering.models import OrderLineDetails, ProductOptions
from restaurant_backend.modules.ordering.schemas import OptionsDocument
from restaurant_backend.services import catalog
from restaurant_backend.services.serialization import serialize


def product(db, rid, pid):
    row = db.scalar(select(Product).where(Product.id == pid, Product.restaurant_id == rid))
    require(row is not None, "Producto no encontrado", 404)
    return row


def options_view(db, rid, pid):
    product(db, rid, pid)
    row = db.scalar(
        select(ProductOptions).where(ProductOptions.product_id == pid, ProductOptions.restaurant_id == rid)
    )
    return {
        "revision": row.revision if row else 0,
        "groups": json.loads(row.document_json)["groups"] if row else [],
        "updatedAt": timestamp(row.updated_at) if row else None,
    }


def save_options(db, rid, pid, data, user):
    catalog.restaurant(db, rid, lock=True)
    product(db, rid, pid)
    row = db.get(ProductOptions, pid)
    require(row is None or row.restaurant_id == rid, "Producto no encontrado", 404)
    require(
        data.expected_revision == (row.revision if row else 0),
        "Las opciones cambiaron. Actualiza y revisa antes de guardar.",
        409,
    )
    if row is None:
        row = ProductOptions(product_id=pid, restaurant_id=rid, revision=0)
        db.add(row)
    row.revision += 1
    row.document_json = OptionsDocument(groups=data.groups).model_dump_json(by_alias=True)
    row.updated_at, row.updated_by = utcnow(), user.id
    db.flush()
    return options_view(db, rid, pid)


def option_documents(db, rid):
    return {
        row.product_id: (row.revision, OptionsDocument.model_validate_json(row.document_json))
        for row in db.scalars(select(ProductOptions).where(ProductOptions.restaurant_id == rid))
    }


def menu(db, rid):
    catalog.restaurant(db, rid)
    documents = option_documents(db, rid)
    rows = []
    for row in catalog.products(db, rid, True):
        revision, options = documents.get(row.id, (0, OptionsDocument()))
        rows.append(
            {
                **serialize(row, exclude=("restaurant_id",)),
                "options": {
                    "revision": revision,
                    **options.model_dump(by_alias=True),
                },
                "orderable": all(
                    sum(choice.active for choice in group.choices) >= group.min_selections
                    for group in options.groups
                ),
            }
        )
    return rows


def resolve_lines(db, rid, lines):
    from restaurant_backend.modules.kitchen.profiles import documents
    from restaurant_backend.modules.kitchen.schemas import KitchenSnapshot

    kitchen_profiles = documents(db, rid)
    available = {row.id: row for row in catalog.products(db, rid, True)}
    documents = option_documents(db, rid)
    result = []
    for position, line in enumerate(lines, start=1):
        product_row = available.get(line.product_id)
        require(product_row is not None, "Producto no disponible", 409)
        revision, options = documents.get(line.product_id, (0, OptionsDocument()))
        require(
            line.options_revision is None or line.options_revision == revision,
            "Las opciones cambiaron. Reabre el catálogo y revisa tu pedido.",
            409,
        )
        require(len(line.choices) == len(set(line.choices)), "No repitas una opción")
        choices = {choice.id: (group, choice) for group in options.groups for choice in group.choices}
        require(
            all(key in choices and choices[key][1].active for key in line.choices),
            "Opción no disponible. Actualiza el catálogo.",
            409,
        )
        selected = [choices[key] for key in line.choices]
        for group in options.groups:
            count = sum(parent.id == group.id for parent, _ in selected)
            require(
                group.min_selections <= count <= group.max_selections,
                f"{group.name}: selecciona entre {group.min_selections} y {group.max_selections} opciones",
            )
        unit = product_row.price_cents + sum(choice.price_delta_cents for _, choice in selected)
        require(
            line.expected_unit_cents is None or line.expected_unit_cents == unit,
            "El precio cambió. Reabre el catálogo y revisa tu pedido.",
            409,
        )
        snapshot = {
            "kitchen": kitchen_profiles.get(
                line.product_id, KitchenSnapshot(profile_revision=0).model_dump(by_alias=True)
            ),
            "position": position,
            "notes": line.notes,
            "choices": [
                {
                    "id": choice.id,
                    "groupId": group.id,
                    "groupName": group.name,
                    "kind": group.kind,
                    "name": choice.name,
                    "priceDeltaCents": choice.price_delta_cents,
                }
                for group, choice in selected
            ],
        }
        result.append(
            {
                "product": product_row,
                "quantity": line.quantity,
                "unit": unit,
                "snapshot": snapshot,
            }
        )
    require(
        sum(row["unit"] * row["quantity"] for row in result) <= 9_223_372_036_854_775_807,
        "El total supera el límite permitido",
    )
    return result


def save_line_details(db, rid, item_id, snapshot):
    db.add(
        OrderLineDetails(
            order_item_id=item_id,
            restaurant_id=rid,
            document_json=json.dumps(snapshot, ensure_ascii=False),
        )
    )


def line_details(db, rid, oid=None):
    query = (
        select(OrderLineDetails)
        .join(OrderItem, OrderItem.id == OrderLineDetails.order_item_id)
        .where(OrderLineDetails.restaurant_id == rid, OrderItem.restaurant_id == rid)
    )
    if oid is not None:
        query = query.where(OrderItem.order_id == oid)
    rows = db.scalars(query)
    return {row.order_item_id: json.loads(row.document_json) for row in rows}
