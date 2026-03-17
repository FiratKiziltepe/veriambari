import os
import sys
import asyncio

sys.path.insert(0, os.path.dirname(__file__))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager
from sqlalchemy import select

from config import get_settings
from database import init_db, async_session
from models import User, Document
from auth import get_password_hash

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    # Seed default admin user
    async with async_session() as db:
        result = await db.execute(select(User).where(User.username == "admin"))
        if not result.scalar_one_or_none():
            admin = User(
                username="admin",
                password_hash=get_password_hash("admin123"),
                full_name="Sistem Yöneticisi",
                role="admin",
            )
            db.add(admin)
            editor = User(
                username="editor",
                password_hash=get_password_hash("editor123"),
                full_name="Editör Kullanıcı",
                role="editor",
            )
            db.add(editor)
            user = User(
                username="user",
                password_hash=get_password_hash("user123"),
                full_name="Standart Kullanıcı",
                role="user",
            )
            db.add(user)
            await db.commit()
            print("Varsayılan kullanıcılar oluşturuldu: admin/admin123, editor/editor123, user/user123")

    async with async_session() as db:
        stuck = await db.execute(
            select(Document).where(Document.status == "processing")
        )
        stuck_docs = stuck.scalars().all()
        if stuck_docs:
            print(f"[Başlangıç] {len(stuck_docs)} takılı doküman bulundu, yeniden işleniyor...")
            from services.document_processor import process_document
            for doc in stuck_docs:
                doc.progress = 0
                doc.progress_detail = "Yeniden işleniyor..."
            await db.commit()
            for doc in stuck_docs:
                asyncio.create_task(process_document(doc.id))

    yield


app = FastAPI(
    title=settings.APP_NAME,
    description="TTKB Veri Ambarı - Ders Kitabı ve Eğitim Materyali Yönetim Sistemi",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve uploaded files
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

# Routers
from routers.auth_router import router as auth_router
from routers.documents import router as documents_router
from routers.search import router as search_router
from routers.analysis import router as analysis_router
from routers.visual import router as visual_router
from routers.admin import router as admin_router

app.include_router(auth_router)
app.include_router(documents_router)
app.include_router(search_router)
app.include_router(analysis_router)
app.include_router(visual_router)
app.include_router(admin_router)


@app.get("/api/health")
async def health():
    return {"status": "ok", "app": settings.APP_NAME}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        timeout_keep_alive=120,
        h11_max_incomplete_event_size=0,  # no limit
    )
