from datetime import datetime

from pydantic.alias_generators import to_camel
from sqlalchemy import inspect

from restaurant_backend.core.security import timestamp


def serialize(entity, *, exclude=()):
    result = {}
    for column in inspect(entity).mapper.column_attrs:
        if column.key in exclude:
            continue
        value = getattr(entity, column.key)
        result[to_camel(column.key)] = timestamp(value) if isinstance(value, datetime) else value
    return result


def user_view(user):
    return {
        key: value for key, value in serialize(user, exclude=("password_hash",)).items() if key != "active"
    }
