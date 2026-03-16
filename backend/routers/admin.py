from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, text
from pydantic import BaseModel

from database import get_db
from models import User, Document, AuditLog
from auth import get_current_user, require_role, get_password_hash, log_action

router = APIRouter(prefix="/api/admin", tags=["admin"])


class UserResponse(BaseModel):
    id: int
    username: str
    full_name: str
    role: str
    created_at: str

    class Config:
        from_attributes = True


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    role: Optional[str] = None
    password: Optional[str] = None


class AuditLogResponse(BaseModel):
    id: int
    user_id: Optional[int]
    username: str = ""
    action: str
    target_type: Optional[str]
    target_id: Optional[int]
    details: str
    timestamp: str


class StatsResponse(BaseModel):
    total_documents: int
    total_pages: int
    total_images: int
    total_users: int
    documents_by_type: dict
    recent_uploads: list


@router.get("/users", response_model=List[UserResponse])
async def list_users(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_role("admin")),
):
    result = await db.execute(select(User).order_by(User.created_at.desc()))
    users = result.scalars().all()
    return [
        UserResponse(
            id=u.id, username=u.username, full_name=u.full_name,
            role=u.role, created_at=u.created_at.isoformat() if u.created_at else "",
        )
        for u in users
    ]


@router.put("/users/{user_id}")
async def update_user(
    user_id: int,
    data: UserUpdate,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_role("admin")),
):
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Kullanıcı bulunamadı")

    if data.full_name is not None:
        user.full_name = data.full_name
    if data.role is not None:
        user.role = data.role
    if data.password:
        user.password_hash = get_password_hash(data.password)

    await db.commit()
    await log_action(db, admin.id, "update_user", "user", user_id)
    return {"message": "Kullanıcı güncellendi"}


@router.delete("/users/{user_id}")
async def delete_user(
    user_id: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_role("admin")),
):
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="Kendinizi silemezsiniz")

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Kullanıcı bulunamadı")

    await db.delete(user)
    await db.commit()
    await log_action(db, admin.id, "delete_user", "user", user_id)
    return {"message": "Kullanıcı silindi"}


@router.get("/audit-logs", response_model=List[AuditLogResponse])
async def get_audit_logs(
    page: int = 1,
    page_size: int = 50,
    user_id: Optional[int] = None,
    action: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_role("admin")),
):
    query = select(AuditLog).order_by(AuditLog.timestamp.desc())
    if user_id:
        query = query.where(AuditLog.user_id == user_id)
    if action:
        query = query.where(AuditLog.action == action)

    query = query.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    logs = result.scalars().all()

    responses = []
    for log in logs:
        username = ""
        if log.user_id:
            u_result = await db.execute(select(User).where(User.id == log.user_id))
            u = u_result.scalar_one_or_none()
            username = u.username if u else ""

        responses.append(AuditLogResponse(
            id=log.id, user_id=log.user_id, username=username,
            action=log.action, target_type=log.target_type,
            target_id=log.target_id, details=log.details or "",
            timestamp=log.timestamp.isoformat() if log.timestamp else "",
        ))
    return responses


@router.get("/stats", response_model=StatsResponse)
async def get_stats(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    docs = await db.execute(text("SELECT COUNT(*) FROM documents"))
    pages = await db.execute(text("SELECT COUNT(*) FROM document_pages"))
    images = await db.execute(text("SELECT COUNT(*) FROM images"))
    users = await db.execute(text("SELECT COUNT(*) FROM users"))

    by_type = await db.execute(
        text("SELECT file_type, COUNT(*) as cnt FROM documents GROUP BY file_type")
    )

    recent = await db.execute(
        text("SELECT id, original_name, file_type, status, created_at FROM documents ORDER BY created_at DESC LIMIT 10")
    )

    return StatsResponse(
        total_documents=docs.scalar() or 0,
        total_pages=pages.scalar() or 0,
        total_images=images.scalar() or 0,
        total_users=users.scalar() or 0,
        documents_by_type={row[0]: row[1] for row in by_type.fetchall()},
        recent_uploads=[
            {"id": r[0], "name": r[1], "type": r[2], "status": r[3], "date": r[4]}
            for r in recent.fetchall()
        ],
    )


@router.post("/reindex")
async def reindex_vectors(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_role("admin")),
):
    """Manually trigger vector reindexing for all documents."""
    from sqlalchemy import select as sa_select
    from models import DocumentPage
    from services.embedding_service import index_page, get_page_collection, get_image_collection

    # Clear existing collections
    try:
        get_page_collection().delete(where={})
    except Exception:
        pass
    try:
        get_image_collection().delete(where={})
    except Exception:
        pass

    result = await db.execute(sa_select(DocumentPage))
    all_pages = result.scalars().all()

    indexed = 0
    for page in all_pages:
        if page.text_content and len(page.text_content.strip()) > 10:
            doc_result = await db.execute(sa_select(Document).where(Document.id == page.document_id))
            doc = doc_result.scalar_one_or_none()
            doc_name = doc.original_name if doc else ""
            try:
                await index_page(page.id, page.document_id, page.page_number, page.text_content, doc_name)
                indexed += 1
            except Exception as e:
                print(f"Reindex hatası (page {page.id}): {e}")

    await log_action(db, admin.id, "reindex", details=f"Reindexed {indexed} pages")
    return {"message": f"{indexed} sayfa yeniden indekslendi"}


@router.post("/fix-turkish")
async def fix_turkish_chars_in_db(
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_role("admin")),
):
    """Fix Turkish characters (Ģ→Ş etc.) in all existing document pages."""
    from services.document_processor import _fix_turkish_chars

    result = await db.execute(text("SELECT id, text_content FROM document_pages"))
    all_pages = result.fetchall()

    fixed = 0
    for page_id, content in all_pages:
        if not content:
            continue
        fixed_content = _fix_turkish_chars(content)
        if fixed_content != content:
            await db.execute(
                text("UPDATE document_pages SET text_content = :content WHERE id = :id"),
                {"content": fixed_content, "id": page_id},
            )
            fixed += 1

    await db.commit()
    await log_action(db, admin.id, "fix_turkish", details=f"Fixed {fixed} pages")
    return {"message": f"{fixed} sayfa düzeltildi", "total_pages": len(all_pages), "fixed_pages": fixed}
