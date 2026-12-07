"""Request-scoped SQLAlchemy sessions for MySQL. Tests override get_session."""
import logging
from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session, sessionmaker

from app.database.connection import get_mysql_engine
from shared.errors import AppError

logger = logging.getLogger("user_service.database")
UNAVAILABLE_MYSQL_CODES = {1049, 1146, 2002, 2003, 2006, 2013}


@lru_cache
def _factory() -> sessionmaker:
    return sessionmaker(bind=get_mysql_engine(), expire_on_commit=False, future=True)


def get_session() -> Iterator[Session]:
    session = _factory()()
    try:
        yield session
    except DBAPIError as exc:
        args = exc.orig.args
        if not args or args[0] not in UNAVAILABLE_MYSQL_CODES:
            raise
        logger.warning("user_database_unavailable mysql_code=%s", args[0])
        raise AppError(503, "DATABASE_UNAVAILABLE", "The user database is unavailable. Please try again later.") from None
    finally:
        session.close()
