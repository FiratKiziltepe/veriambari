from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import event, text
from config import get_settings

settings = get_settings()

engine = create_async_engine(settings.DATABASE_URL, echo=False)
async_session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db():
    async with async_session() as session:
        yield session


async def init_db():
    async with engine.begin() as conn:
        from models import User, Document, DocumentMetadata, DocumentPage, Image, AuditLog
        await conn.run_sync(Base.metadata.create_all)
        # FTS5 virtual table
        await conn.execute(text("""
            CREATE VIRTUAL TABLE IF NOT EXISTS document_pages_fts
            USING fts5(text_content, content='document_pages', content_rowid='id')
        """))
        # Triggers to keep FTS in sync
        await conn.execute(text("""
            CREATE TRIGGER IF NOT EXISTS document_pages_ai AFTER INSERT ON document_pages BEGIN
                INSERT INTO document_pages_fts(rowid, text_content) VALUES (new.id, new.text_content);
            END
        """))
        await conn.execute(text("""
            CREATE TRIGGER IF NOT EXISTS document_pages_ad AFTER DELETE ON document_pages BEGIN
                INSERT INTO document_pages_fts(document_pages_fts, rowid, text_content) VALUES('delete', old.id, old.text_content);
            END
        """))
        await conn.execute(text("""
            CREATE TRIGGER IF NOT EXISTS document_pages_au AFTER UPDATE ON document_pages BEGIN
                INSERT INTO document_pages_fts(document_pages_fts, rowid, text_content) VALUES('delete', old.id, old.text_content);
                INSERT INTO document_pages_fts(rowid, text_content) VALUES (new.id, new.text_content);
            END
        """))

        # Add new columns if missing (safe for re-runs)
        for col, col_type, default in [
            ("progress", "INTEGER", "0"),
            ("progress_detail", "VARCHAR(500)", "''"),
        ]:
            try:
                await conn.execute(text(f"ALTER TABLE documents ADD COLUMN {col} {col_type} DEFAULT {default}"))
            except Exception:
                pass
