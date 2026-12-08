from enum import StrEnum


class Reason(StrEnum):
    INVALID_RESPONSE = "invalid_response"
    UNEXPECTED_FINISH = "unexpected_finish"
    EMPTY_RESPONSE = "empty_response"
    INVALID_JSON = "invalid_json"
    INVALID_SCHEMA = "invalid_schema"
    LENGTH_EXCEEDED = "length_exceeded"
    INVALID_HTML = "invalid_html"
    INVALID_CSS = "invalid_css"
    UNSAFE_CONTENT = "unsafe_content"
    SCOPE_MISMATCH = "scope_mismatch"
    ELEMENT_IDENTITY = "element_identity"
    INCOMPATIBLE_WIDGETS = "incompatible_widgets"
    UNKNOWN_MARKER = "unknown_marker"
    SANITIZATION_FAILED = "sanitization_failed"
    SENSITIVE_DATA = "sensitive_data"


class Subreason(StrEnum):
    WIDGET_MISSING_IN_HTML = "widget_missing_in_html"
    WIDGET_MISSING_DECLARATION = "widget_missing_declaration"
    WIDGET_UNEXPECTED_MANIFEST = "widget_unexpected_manifest"
    WIDGET_UNKNOWN_TYPE = "widget_unknown_type"
    WIDGET_ID_MISMATCH = "widget_id_mismatch"
    WIDGET_DUPLICATE_ID = "widget_duplicate_id"
    WIDGET_INVALID_CONTAINER = "widget_invalid_container"
    WIDGET_UNEXPECTED_ADDITION = "widget_unexpected_addition"
    WIDGET_LEGACY_MARKER = "widget_legacy_marker"
    WIDGET_LIMIT_EXCEEDED = "widget_limit_exceeded"
    FORBIDDEN_HTML_TAG = "forbidden_html_tag"
    FORBIDDEN_SCRIPT = "forbidden_script"
    FORBIDDEN_EVENT_HANDLER = "forbidden_event_handler"
    FORBIDDEN_HTML_ATTRIBUTE = "forbidden_html_attribute"
    FORBIDDEN_URL_PROTOCOL = "forbidden_url_protocol"
    FORBIDDEN_EXTERNAL_RESOURCE = "forbidden_external_resource"
    UNAUTHORIZED_URL = "unauthorized_url"
    FORBIDDEN_CSS_CONSTRUCT = "forbidden_css_construct"
    FORBIDDEN_CONTROL_CHARACTER = "forbidden_control_character"


class ProposalError(ValueError):
    def __init__(self, reason: Reason, message: str = "", *, subreason: Subreason | None = None):
        super().__init__(message or reason)
        self.reason = reason
        self.subreason = subreason
