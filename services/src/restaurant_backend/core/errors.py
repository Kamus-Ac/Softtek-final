class DomainError(Exception):
    def __init__(self, message: str, status: int = 400, code: str = "validation_error"):
        super().__init__(message)
        self.status = status
        self.code = code


def require(condition: bool, message: str, status: int = 400):
    if not condition:
        raise DomainError(message, status)
