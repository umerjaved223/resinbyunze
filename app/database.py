import os
from pathlib import Path
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("RESINBYUNZE_DATA_DIR", str(BASE_DIR / "data")))
DATA_DIR.mkdir(parents=True, exist_ok=True)

RAW_DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()

if RAW_DATABASE_URL:
    # Normalize postgres:// -> postgresql+psycopg:// or postgresql:// for SQLAlchemy 2.x
    if RAW_DATABASE_URL.startswith("postgres://"):
        DATABASE_URL = RAW_DATABASE_URL.replace("postgres://", "postgresql://", 1)
    else:
        DATABASE_URL = RAW_DATABASE_URL
    engine = create_engine(DATABASE_URL, pool_pre_ping=True, echo=False)
else:
    DATABASE_URL = f"sqlite:///{DATA_DIR / 'resinbyunze.db'}"
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False},
        echo=False,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
