import json
import re

import bleach
from bleach.css_sanitizer import CSSSanitizer
from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import timestamp, utcnow
from restaurant_backend.database.models import PageVersion, RestaurantPage
from restaurant_backend.schemas.inputs import PageInput
from restaurant_backend.services import catalog

UNSAFE_HTML = re.compile(
    r"<\s*(script|iframe|object|embed|link|meta|base)\b|\son[a-z]+\s*=|javascript\s*:", re.I
)
UNSAFE_CSS = re.compile(
    r"@import\b|expression\s*\(|javascript\s*:|data\s*:\s*text/html|<\s*/?\s*(script|style|iframe)", re.I
)


def validate_page(data: PageInput):
    encoded = json.dumps(data.project_data, ensure_ascii=False)
    require(len(encoded) <= 1_000_000, "La página supera el tamaño permitido")
    require(
        not UNSAFE_HTML.search(data.html)
        and not UNSAFE_HTML.search(encoded)
        and not UNSAFE_CSS.search(data.css),
        "La página contiene código no permitido",
    )


def get_page(db, rid):
    row = db.get(RestaurantPage, rid)
    require(row is not None, "Página no encontrada", 404)
    return row


def page_view(row):
    return {
        "projectData": json.loads(row.draft_json),
        "html": row.draft_html,
        "css": row.draft_css,
        "updatedAt": timestamp(row.updated_at),
        "publishedAt": timestamp(row.published_at),
    }


def save_page(db, rid, data):
    validate_page(data)
    row = get_page(db, rid)
    row.draft_json, row.draft_html, row.draft_css, row.updated_at = (
        json.dumps(data.project_data),
        data.html,
        data.css,
        utcnow(),
    )
    db.flush()
    return page_view(row)


def publish(db, rid, settings):
    catalog.restaurant(db, rid, lock=True)
    row = get_page(db, rid)
    validate_page(PageInput(project_data=json.loads(row.draft_json), html=row.draft_html, css=row.draft_css))
    html = bleach.clean(
        row.draft_html,
        tags={
            "a",
            "p",
            "div",
            "span",
            "h1",
            "h2",
            "h3",
            "h4",
            "h5",
            "h6",
            "section",
            "article",
            "header",
            "footer",
            "nav",
            "main",
            "img",
            "ul",
            "ol",
            "li",
            "strong",
            "em",
            "br",
            "hr",
            "table",
            "thead",
            "tbody",
            "tr",
            "th",
            "td",
            "small",
            "blockquote",
        },
        attributes={
            "*": ["class", "id", "style"],
            "a": ["href", "title", "target", "rel"],
            "img": ["src", "alt", "width", "height"],
        },
        protocols={"http", "https", "mailto", "tel"},
        css_sanitizer=CSSSanitizer(),
    )
    row.published_html, row.published_css, row.published_at = html, row.draft_css, utcnow()
    db.add(PageVersion(restaurant_id=rid, project_json=row.draft_json, html=html, css=row.draft_css))
    db.flush()
    return {
        "publishedAt": timestamp(row.published_at),
        "publicUrl": settings.public_origin + "/" + catalog.restaurant(db, rid).slug,
    }


def restore(db, rid, version_id):
    row = db.scalar(select(PageVersion).where(PageVersion.id == version_id, PageVersion.restaurant_id == rid))
    require(row is not None, "Versión no encontrada", 404)
    return save_page(
        db, rid, PageInput(project_data=json.loads(row.project_json), html=row.html, css=row.css)
    )
