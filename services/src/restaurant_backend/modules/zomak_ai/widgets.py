from restaurant_backend.modules.zomak_ai.contracts import (
    MAX_WIDGETS,
    WIDGET_CLASS,
    WIDGET_DECLARATION,
    WIDGETS,
    Widget,
)
from restaurant_backend.modules.zomak_ai.diagnostics import ProposalError, Reason, Subreason
from restaurant_backend.modules.zomak_ai.markup import Element, Fragment, valid_id

# Flow containers that can hold a section without the browser moving it elsewhere.
WIDGET_CONTAINERS = {
    "",
    "article",
    "blockquote",
    "div",
    "footer",
    "header",
    "li",
    "main",
    "nav",
    "section",
    "td",
    "th",
}
WIDGET_ANCESTORS = WIDGET_CONTAINERS | {"ol", "ul", "table", "thead", "tbody", "tr"}
STRUCTURAL_CHILDREN = {
    "ol": {"li"},
    "ul": {"li"},
    "table": {"thead", "tbody", "tr"},
    "thead": {"tr"},
    "tbody": {"tr"},
    "tr": {"td", "th"},
}


def widget_ids(fragment: Fragment):
    return {node.id for node in fragment.root.walk() if node.widget}


def empty_section(node: Element):
    return node.tag == "section" and all(
        isinstance(child, str) and not child.strip() for child in node.children
    )


def prepare_widgets(fragment: Fragment, source: Fragment, expected: set[str]) -> list[Widget]:
    used_ids = source.ids.keys() | fragment.ids.keys()
    available = MAX_WIDGETS - len(widget_ids(source))
    existing = set()
    additions = []
    suffix = 0

    def next_id():
        nonlocal suffix
        while True:
            suffix += 1
            candidate = f"zomak-ai-widget-{suffix}"
            if candidate not in used_ids:
                used_ids.add(candidate)
                return candidate

    def visit(parent, inside_flow):
        for node in parent.children:
            if not isinstance(node, Element):
                continue
            if WIDGET_DECLARATION in node.attrs:
                kind = node.attrs.pop(WIDGET_DECLARATION)
                if kind not in WIDGETS:
                    raise ProposalError(Reason.INCOMPATIBLE_WIDGETS, subreason=Subreason.WIDGET_UNKNOWN_TYPE)
                if node.id in source.ids:
                    subreason = (
                        Subreason.WIDGET_UNEXPECTED_ADDITION
                        if node.id in expected
                        else Subreason.WIDGET_ID_MISMATCH
                    )
                    raise ProposalError(Reason.INCOMPATIBLE_WIDGETS, subreason=subreason)
                if not empty_section(node) or not inside_flow or parent.tag not in WIDGET_CONTAINERS:
                    raise ProposalError(
                        Reason.INCOMPATIBLE_WIDGETS, subreason=Subreason.WIDGET_INVALID_CONTAINER
                    )
                if "id" in node.attrs and not valid_id(node.id):
                    raise ProposalError(Reason.INCOMPATIBLE_WIDGETS, subreason=Subreason.WIDGET_ID_MISMATCH)
                if node.id is None:
                    node.attrs["id"] = next_id()
                classes = node.attrs.get("class", "").split()
                if WIDGET_CLASS not in classes:
                    classes.append(WIDGET_CLASS)
                    node.attrs["class"] = " ".join(classes)
                options = {key: field["initial"] for key, field in WIDGETS[kind]["fields"].items()}
                additions.append(Widget(elementId=node.id, type=kind, options=options))
                if len(additions) > available:
                    raise ProposalError(
                        Reason.INCOMPATIBLE_WIDGETS, subreason=Subreason.WIDGET_LIMIT_EXCEEDED
                    )
            elif node.widget:
                if node.id not in expected:
                    subreason = (
                        Subreason.WIDGET_ID_MISMATCH
                        if node.id in source.ids
                        else Subreason.WIDGET_MISSING_DECLARATION
                    )
                    raise ProposalError(Reason.INCOMPATIBLE_WIDGETS, subreason=subreason)
                if not empty_section(node) or not inside_flow or parent.tag not in WIDGET_CONTAINERS:
                    raise ProposalError(
                        Reason.INCOMPATIBLE_WIDGETS, subreason=Subreason.WIDGET_INVALID_CONTAINER
                    )
                existing.add(node.id)
            else:
                children = STRUCTURAL_CHILDREN.get(parent.tag, WIDGET_ANCESTORS)
                visit(node, inside_flow and node.tag in children)

    visit(fragment.root, True)
    if existing != expected:
        raise ProposalError(Reason.INCOMPATIBLE_WIDGETS, subreason=Subreason.WIDGET_MISSING_IN_HTML)
    return additions
