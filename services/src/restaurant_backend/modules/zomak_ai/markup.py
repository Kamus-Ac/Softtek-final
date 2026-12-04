import re
from dataclasses import dataclass, field
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlsplit

import tinycss2

from restaurant_backend.core.errors import DomainError
from restaurant_backend.modules.zomak_ai.contracts import WIDGET_CLASS, WIDGET_MARKER
from restaurant_backend.schemas.inputs import PageInput
from restaurant_backend.services.pages import (
    PUBLISHED_ATTRIBUTES,
    PUBLISHED_TAGS,
    sanitize_page_html,
    validate_page,
)

VOID = set("area base br col embed hr img input link meta param source track wbr".split())
IDENTIFIER = re.compile(r"^[a-zA-Z_][a-zA-Z0-9_-]{0,79}$")
PRIVATE = re.compile(
    r"(?:\b(?:bearer|password|passwd|contrase(?:ñ|n)a|api[-_ ]?key|secret|access[-_ ]?token|"
    r"refresh[-_ ]?token)\s*[:= ]\s*[^\s,;<>]+|\bAIza[a-zA-Z0-9_-]{30,}|"
    r"\b(?:sk-|gh[pousr]_)[a-zA-Z0-9_-]{20,}|"
    r"(?:nombre del cliente|customer name|correo del cliente|teléfono del cliente)\s*[:=][^\n<]+|"
    r"\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+|"
    r"\b[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}|(?<!\w)\+?\d(?:[ .()\d-]*\d){8,}(?!\w))",
    re.I,
)
OPERATIONS = re.compile(
    r"(?:[$€£]\s*\d|\b\d+(?:[.,]\d+)?\s*(?:MXN|USD|pesos)\b|"
    r"\b(?:[01]?\d|2[0-3]):[0-5]\d\b|\b\d+\s+(?:mesas?|lugares?|cupos?)\s+(?:disponibles?|libres?)\b|"
    r"\b(?:calle|avenida|av\.|boulevard)\s+[\w .-]{1,45}\s+#?\d+\b|"
    r"\b(?:abierto|cerrado)\s+(?:todos los días|24 horas|desde|hasta|de lunes)\b|"
    r"\b(?:hay|tenemos|quedan)\s+(?:mesas|cupos|lugares)\s+(?:disponibles|libres)\b)",
    re.I,
)
TOKEN = re.compile(r"ZOMAK_(?:COPY|LINK)_\d+_END")


@dataclass
class Element:
    tag: str
    attrs: dict[str, str]
    children: list["Element | str"] = field(default_factory=list)

    @property
    def id(self):
        return self.attrs.get("id")

    @property
    def widget(self):
        return WIDGET_CLASS in self.attrs.get("class", "").split()

    def walk(self):
        for child in self.children:
            if isinstance(child, Element):
                yield child
                yield from child.walk()


class Fragment(HTMLParser):
    def __init__(self, html, *, strict=False):
        super().__init__()
        self.root = Element("", {})
        self.stack = [self.root]
        self.strict = strict
        self.count = 0
        self.ids = {}
        try:
            self.feed(html)
            self.close()
        except AssertionError:
            raise ValueError("El HTML contiene una declaración no válida") from None
        if strict and len(self.stack) != 1:
            raise ValueError("El HTML contiene etiquetas sin cerrar")

    def handle_starttag(self, tag, attrs):
        self.count += 1
        if self.count > 4000 or len(self.stack) > 48:
            raise ValueError("La estructura HTML supera sus límites")
        element = Element(tag, {name: value or "" for name, value in attrs})
        if len(attrs) != len(element.attrs):
            raise ValueError("El HTML contiene atributos duplicados")
        if element.id:
            if element.id in self.ids:
                raise ValueError("El HTML contiene IDs duplicados")
            self.ids[element.id] = element
        self.stack[-1].children.append(element)
        if tag not in VOID:
            self.stack.append(element)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            if self.strict:
                raise ValueError("Solo las etiquetas vacías admiten autocierre")
            self.stack.pop()

    def handle_endtag(self, tag):
        if len(self.stack) > 1 and self.stack[-1].tag == tag:
            self.stack.pop()
        elif self.strict:
            raise ValueError("El HTML contiene cierres de etiquetas incompatibles")

    def handle_data(self, data):
        self.stack[-1].children.append(data)

    def handle_decl(self, decl):
        if self.strict:
            raise ValueError("Se requiere un fragmento HTML")


def validate_page_code(html, css):
    if "\x00" in html or "\x00" in css:
        raise ValueError("El código contiene caracteres no admitidos")
    validate_page(PageInput(project_data={}, html=html, css=css))


def redact(text):
    return PRIVATE.sub("[dato omitido]", text)


def private_instruction(text):
    return bool(PRIVATE.search(text))


def source_css(css):
    def project(tokens, depth):
        if depth > 32:
            raise DomainError("El CSS supera sus límites de anidamiento", 422, "ai_invalid_input")
        result = []
        for token in tokens:
            if token.type in {"comment", "error"}:
                continue
            if token.type == "url" or token.type == "function" and token.lower_name in {"url", "src"}:
                result.extend(tinycss2.parse_component_value_list("none"))
                continue
            if token.type == "string" or private_instruction(str(getattr(token, "value", ""))):
                result.extend(tinycss2.parse_component_value_list('""'))
                continue
            for name in ("content", "arguments"):
                nested = getattr(token, name, None)
                if nested:
                    setattr(token, name, project(nested, depth + 1))
            result.append(token)
        return result

    try:
        return redact(tinycss2.serialize(project(tinycss2.parse_component_value_list(css), 0)))
    except RecursionError:
        raise DomainError("El CSS supera sus límites de anidamiento", 422, "ai_invalid_input") from None


@dataclass
class DraftMarkup:
    copies: dict[str, str] = field(default_factory=dict)
    links: dict[str, str] = field(default_factory=dict)

    def project(self, node):
        def mask(value, kind, storage):
            token = f"ZOMAK_{kind}_{len(storage) + 1}_END"
            storage[token] = value
            return token

        def render(element):
            safe = {}
            for key, value in element.attrs.items():
                if key in {"id", "class"}:
                    filtered = [
                        token
                        for token in value.split()
                        if IDENTIFIER.fullmatch(token)
                        and not PRIVATE.search(token)
                        and not token.startswith(WIDGET_MARKER)
                    ]
                    if filtered:
                        safe[key] = " ".join(filtered)
                elif key in {"href", "src"} and _allowed_url(key, value):
                    safe[key] = (
                        value
                        if re.fullmatch(r"#[a-zA-Z_][a-zA-Z0-9_-]*", value)
                        else mask(value, "LINK", self.links)
                    )
                elif key == "style":
                    safe[key] = source_css(value)
                elif key in {"width", "height"} and value.isascii() and value.isdigit():
                    safe[key] = value
            if element.tag in {"input", "textarea", "select", "option"}:
                return ""
            body = "".join(
                render(child)
                if isinstance(child, Element)
                else mask(child, "COPY", self.copies)
                if child.strip()
                else child
                for child in element.children
            )
            return _element(element.tag, safe, body)

        return render(node)

    def materialize(self, node):
        def render(element):
            attrs = dict(element.attrs)
            allowed = set(PUBLISHED_ATTRIBUTES["*"]) | set(PUBLISHED_ATTRIBUTES.get(element.tag, ()))
            if element.tag and (element.tag not in PUBLISHED_TAGS or attrs.keys() - allowed):
                raise ValueError("La propuesta contiene etiquetas o atributos no admitidos")
            classes = attrs.get("class", "").split()
            if any(token.startswith(WIDGET_MARKER) for token in classes):
                raise ValueError("La propuesta debe declarar los widgets mediante el manifiesto")
            if element.id is not None and not IDENTIFIER.fullmatch(element.id):
                raise ValueError("La propuesta contiene un ID no válido")
            for key, value in attrs.items():
                if key in {"href", "src"}:
                    if value in self.links:
                        value = self.links[value]
                    elif key == "src" or not re.fullmatch(r"#[a-zA-Z_][a-zA-Z0-9_-]*", value):
                        raise ValueError("La propuesta contiene un recurso o destino nuevo")
                    if not _allowed_url(key, value):
                        raise ValueError("La propuesta contiene una dirección no admitida")
                    attrs[key] = value
                elif TOKEN.search(value):
                    raise ValueError("Un marcador se usó en un atributo no admitido")
                elif key == "style":
                    validate_css(value, declarations=True)
                elif PRIVATE.search(value) or OPERATIONS.search(value):
                    raise ValueError("La propuesta contiene datos sensibles u operativos fuera de un widget")
            body = []
            for child in element.children:
                if isinstance(child, Element):
                    body.append(render(child))
                else:
                    if PRIVATE.search(child) or OPERATIONS.search(child):
                        raise ValueError("Usa un widget para mostrar datos operativos")
                    body.append(escape(TOKEN.sub(restore_copy, child), quote=False))
            return _element(element.tag, attrs, "".join(body))

        def restore_copy(match):
            token = match[0]
            if token not in self.copies:
                raise ValueError("La propuesta contiene un marcador desconocido")
            return self.copies[token]

        return sanitize_page_html(render(node))


def _element(tag, attrs, body):
    if not tag:
        return body
    opening = "<" + tag + "".join(f' {name}="{escape(value)}"' for name, value in attrs.items()) + ">"
    return opening if tag in VOID else opening + body + f"</{tag}>"


def _allowed_url(key, value):
    if not value or re.search(r"[\s\\\x00-\x1f\x7f]", value):
        return False
    try:
        parts = urlsplit(value)
    except ValueError:
        return False
    return (
        not parts.username
        and not parts.password
        and (
            not parts.scheme
            and not parts.netloc
            or parts.scheme in ({"http", "https"} if key == "src" else {"http", "https", "mailto", "tel"})
        )
    )


def validate_css(css, target=None, *, declarations=False):
    def validate_tokens(tokens, depth):
        if depth > 32:
            raise ValueError("El CSS supera sus límites de anidamiento")
        for token in tokens:
            if token.type in {"error", "url"} or (
                token.type == "function"
                and token.lower_name
                in {"url", "expression", "image", "image-set", "-webkit-image-set", "src"}
            ):
                raise ValueError("El CSS contiene sintaxis o recursos externos no admitidos")
            if token.type == "string" and (PRIVATE.search(token.value) or OPERATIONS.search(token.value)):
                raise ValueError("El CSS contiene datos sensibles u operativos")
            inner = getattr(token, "content", None) or getattr(token, "arguments", None)
            if inner:
                validate_tokens(inner, depth + 1)

    def selector(tokens):
        if not target:
            return
        significant = [token for token in tokens if token.type not in {"comment", "whitespace"}]
        start = True
        for token in significant:
            if start and (token.type != "hash" or token.value != target or not token.is_identifier):
                raise ValueError("Cada selector debe comenzar con el ID del componente")
            if token.type == "literal" and token.value in {"+", "~", "|", ";"}:
                raise ValueError("La propuesta no puede afectar a componentes hermanos")
            start = token.type == "literal" and token.value == ","
        if start:
            raise ValueError("Selector CSS vacío")

    def rules(items, depth):
        if depth > 16:
            raise ValueError("El CSS supera sus límites de anidamiento")
        for item in items:
            if item.type == "qualified-rule":
                selector(item.prelude)
                properties(
                    tinycss2.parse_declaration_list(item.content, skip_comments=True, skip_whitespace=True)
                )
            elif (
                item.type == "at-rule"
                and item.lower_at_keyword
                in (
                    {"media", "supports", "container"}
                    if target
                    else {"media", "supports", "container", "keyframes"}
                )
                and item.content is not None
            ):
                rules(
                    tinycss2.parse_rule_list(item.content, skip_comments=True, skip_whitespace=True),
                    depth + 1,
                )
            else:
                raise ValueError("El CSS contiene reglas no admitidas")

    def properties(items):
        if any(item.type != "declaration" for item in items):
            raise ValueError("El CSS contiene declaraciones no admitidas")

    validate_tokens(tinycss2.parse_component_value_list(css), 0)
    if declarations:
        properties(tinycss2.parse_declaration_list(css, skip_comments=True, skip_whitespace=True))
    else:
        rules(tinycss2.parse_stylesheet(css, skip_comments=True, skip_whitespace=True), 0)


def checked_input(html, css):
    try:
        validate_page_code(html, css)
        return Fragment(html)
    except (ValueError, DomainError) as error:
        raise DomainError(str(error), 422, "ai_invalid_input") from None
