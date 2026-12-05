import os
from sqlalchemy import create_engine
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


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
