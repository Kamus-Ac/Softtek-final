class DomainError(Exception):
    def __init__(
        self,
        message: str,
        status: int = 400,
        code: str = "validation_error",
        *,
        retry_after: int | None = None,
    ):
        super().__init__(message)
        self.status = status
        self.code = code
        self.retry_after = retry_after


def require(condition: bool, message: str, status: int = 400):
    if not condition:
        raise DomainError(message, status)
