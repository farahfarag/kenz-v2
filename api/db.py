import hashlib
import os
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, DeclarativeBase

# Local default: SQLite file (zero setup). For PostgreSQL set:
# DATABASE_URL=postgresql://shoppilot:shoppilot@localhost:5432/shoppilot
URL = os.getenv("DATABASE_URL", "sqlite:///./shoppilot.db")
# hosts (Neon, Render) hand out "postgres://" or "postgresql://" URLs; SQLAlchemy needs the driver name
for _p in ("postgres://", "postgresql://"):
    if URL.startswith(_p):
        URL = "postgresql+psycopg2://" + URL[len(_p):]
engine = create_engine(URL, connect_args={"check_same_thread": False} if URL.startswith("sqlite") else {}, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False)


# KENZ-EGRESS: Postgres has md5() built in and a listing uses it to fingerprint a picture without
# sending the picture. SQLite (the local file and the tests) has no md5, so it gets the same function.
@event.listens_for(engine, "connect")
def _sqlite_md5(dbapi_conn, _record):
    if URL.startswith("sqlite"):
        dbapi_conn.create_function("md5", 1,
                                   lambda s: None if s is None else hashlib.md5(str(s).encode()).hexdigest())


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
