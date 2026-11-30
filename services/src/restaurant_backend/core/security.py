import hashlib
import hmac
import secrets
from datetime import UTC, datetime

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

hasher = PasswordHasher()


def utcnow():
    return datetime.now(UTC)


def aware(value: datetime):
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def timestamp(value: datetime | None):
    return aware(value).isoformat(timespec="milliseconds").replace("+00:00", "Z") if value else None


def digest(value: str):
    return hashlib.sha256(value.encode()).hexdigest()


def token():
    return secrets.token_hex(32)


def password_hash(password: str):
    return hasher.hash(password)


def password_matches(password: str, stored: str):
    try:
        if stored.startswith("$argon2"):
            return hasher.verify(stored, password)
        # Compatibility only for the explicit import of the previous Node beta.
        salt, expected = stored.split(":", 1)
        actual = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=64)
        return hmac.compare_digest(actual.hex(), expected)
    except (VerificationError, InvalidHashError, ValueError):
        return False
