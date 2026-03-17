import os
import uuid
import shutil
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from pydantic import BaseModel

from database import get_db
from models import User, Document, DocumentMetadata, DocumentPage, Image
from auth import get_current_user, require_role, log_action
from config import get_settings

settings = get_settings()
router = APIRouter(prefix="/api/documents", tags=["documents"])

ALLOWED_EXTENSIONS = {".pdf", ".doc", ".docx", ".ppt", ".pptx", ".txt", ".xlsx", ".epub", ".png", ".jpg", ".jpeg"}


class MetadataItem(BaseModel):
    key: str
    value: str


class DocumentResponse(BaseModel):
    id: int
    filename: str
    original_name: str
    file_type: str
    file_size: int
    version: int
    parent_id: Optional[int] = None
    uploaded_by: Optional[int] = None
    status: str
    progress: int = 0
    progress_detail: str = ""
    created_at: str
    metadata: List[MetadataItem] = []

    class Config:
        from_attributes = True


class DocumentListResponse(BaseModel):
    documents: List[DocumentResponse]
    total: int
    page: int
    page_size: int


def _doc_to_response(doc: Document) -> DocumentResponse:
    return DocumentResponse(
        id=doc.id,
        filename=doc.filename,
        original_name=doc.original_name,
        file_type=doc.file_type,
        file_size=doc.file_size,
        version=doc.version,
        parent_id=doc.parent_id,
        uploaded_by=doc.uploaded_by,
        status=doc.status,
        progress=doc.progress or 0,
        progress_detail=doc.progress_detail or "",
        created_at=doc.created_at.isoformat() if doc.created_at else "",
        metadata=[MetadataItem(key=m.key, value=m.value) for m in doc.metadata_items] if doc.metadata_items else [],
    )


@router.post("/upload", response_model=DocumentResponse)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    metadata_json: str = Form(default="[]"),
    parent_id: Optional[int] = Form(default=None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("admin", "editor")),
):
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Desteklenmeyen dosya formatı: {ext}")

    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)

    # Preserve original filename, add suffix if collision
    import re
    safe_name = re.sub(r'[<>:"/\\|?*]', '_', file.filename)
    base, fext = os.path.splitext(safe_name)
    file_path = os.path.join(settings.UPLOAD_DIR, safe_name)
    counter = 1
    while os.path.exists(file_path):
        file_path = os.path.join(settings.UPLOAD_DIR, f"{base}_{counter}{fext}")
        counter += 1
    unique_name = os.path.basename(file_path)

    # Stream to disk in chunks to handle large files
    try:
        with open(file_path, "wb") as f:
            while chunk := await file.read(1024 * 1024):  # 1MB chunks
                f.write(chunk)
    except Exception as e:
        if os.path.exists(file_path):
            os.remove(file_path)
        raise HTTPException(status_code=500, detail=f"Dosya yazma hatası: {str(e)}")

    file_size = os.path.getsize(file_path)

    version = 1
    if parent_id:
        parent_result = await db.execute(select(Document).where(Document.id == parent_id))
        parent_doc = parent_result.scalar_one_or_none()
        if parent_doc:
            version = parent_doc.version + 1

    doc = Document(
        filename=unique_name,
        original_name=file.filename,
        file_type=ext.lstrip("."),
        file_path=file_path,
        file_size=file_size,
        version=version,
        parent_id=parent_id,
        uploaded_by=current_user.id,
        status="processing",
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)

    import json
    try:
        meta_list = json.loads(metadata_json)
        for item in meta_list:
            m = DocumentMetadata(document_id=doc.id, key=item.get("key", ""), value=item.get("value", ""))
            db.add(m)
        await db.commit()
    except (json.JSONDecodeError, TypeError):
        pass

    await db.refresh(doc, attribute_names=["metadata_items"])
    await log_action(db, current_user.id, "upload_document", "document", doc.id, file.filename)

    from services.document_processor import process_document
    background_tasks.add_task(process_document, doc.id)

    return _doc_to_response(doc)


@router.get("/", response_model=DocumentListResponse)
async def list_documents(
    page: int = 1,
    page_size: int = 20,
    file_type: Optional[str] = None,
    status: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(Document).order_by(Document.created_at.desc())
    count_query = select(func.count(Document.id))

    if file_type:
        query = query.where(Document.file_type == file_type)
        count_query = count_query.where(Document.file_type == file_type)
    if status:
        query = query.where(Document.status == status)
        count_query = count_query.where(Document.status == status)

    total_result = await db.execute(count_query)
    total = total_result.scalar()

    query = query.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    docs = result.scalars().all()

    for doc in docs:
        await db.refresh(doc, attribute_names=["metadata_items"])

    return DocumentListResponse(
        documents=[_doc_to_response(d) for d in docs],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{doc_id}", response_model=DocumentResponse)
async def get_document(
    doc_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Document).where(Document.id == doc_id))
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Doküman bulunamadı")
    await db.refresh(doc, attribute_names=["metadata_items"])
    await log_action(db, current_user.id, "view_document", "document", doc.id)
    return _doc_to_response(doc)


@router.get("/{doc_id}/download")
async def download_document(
    doc_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Document).where(Document.id == doc_id))
    doc = result.scalar_one_or_none()
    if not doc or not os.path.exists(doc.file_path):
        raise HTTPException(status_code=404, detail="Doküman bulunamadı")
    await log_action(db, current_user.id, "download_document", "document", doc.id, doc.original_name)
    from fastapi.responses import FileResponse
    return FileResponse(doc.file_path, filename=doc.original_name, media_type="application/octet-stream")


@router.get("/{doc_id}/view")
async def view_document(
    doc_id: int,
    token: str = None,
    db: AsyncSession = Depends(get_db),
):
    if not token:
        raise HTTPException(status_code=401, detail="Token gerekli")

    from jose import JWTError, jwt as jose_jwt
    try:
        payload = jose_jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        username = payload.get("sub")
        if not username:
            raise HTTPException(status_code=401, detail="Geçersiz token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Geçersiz token")

    result = await db.execute(select(Document).where(Document.id == doc_id))
    doc = result.scalar_one_or_none()
    if not doc or not os.path.exists(doc.file_path):
        raise HTTPException(status_code=404, detail="Doküman bulunamadı")

    import mimetypes
    mime = mimetypes.guess_type(doc.file_path)[0] or "application/octet-stream"
    from fastapi.responses import FileResponse
    return FileResponse(
        doc.file_path,
        media_type=mime,
        headers={"Content-Disposition": f"inline; filename=\"{doc.original_name}\""},
    )


@router.get("/{doc_id}/pages")
async def get_document_pages(
    doc_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from models import DocumentPage
    result = await db.execute(
        select(DocumentPage).where(DocumentPage.document_id == doc_id).order_by(DocumentPage.page_number)
    )
    pages = result.scalars().all()
    return [{"page_number": p.page_number, "text_content": p.text_content[:500]} for p in pages]


@router.delete("/{doc_id}")
async def delete_document(
    doc_id: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_role("admin")),
):
    result = await db.execute(select(Document).where(Document.id == doc_id))
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Doküman bulunamadı")

    if os.path.exists(doc.file_path):
        os.remove(doc.file_path)

    # Delete extracted images folder
    import shutil
    images_dir = os.path.join(settings.UPLOAD_DIR, "images", str(doc_id))
    if os.path.isdir(images_dir):
        shutil.rmtree(images_dir, ignore_errors=True)

    # Remove from vector DB
    try:
        from services.embedding_service import get_page_collection, get_image_collection
        pc = get_page_collection()
        ic = get_image_collection()
        page_result = await db.execute(select(DocumentPage).where(DocumentPage.document_id == doc_id))
        for p in page_result.scalars().all():
            try:
                pc.delete(where={"page_id": p.id})
            except Exception:
                pass
        img_result = await db.execute(select(Image).where(Image.document_id == doc_id))
        for img in img_result.scalars().all():
            try:
                ic.delete(ids=[f"image_{img.id}"])
            except Exception:
                pass
    except Exception:
        pass

    await db.delete(doc)
    await db.commit()
    await log_action(db, admin.id, "delete_document", "document", doc_id)
    return {"message": "Doküman silindi"}


@router.post("/{doc_id}/reprocess", response_model=DocumentResponse)
async def reprocess_document(
    doc_id: int,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_role("admin")),
):
    result = await db.execute(select(Document).where(Document.id == doc_id))
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Doküman bulunamadı")

    doc.status = "processing"
    doc.progress = 0
    doc.progress_detail = "Yeniden işleniyor..."
    await db.commit()
    await db.refresh(doc, attribute_names=["metadata_items"])
    await log_action(db, admin.id, "reprocess_document", "document", doc.id)

    from services.document_processor import process_document
    background_tasks.add_task(process_document, doc.id)

    return _doc_to_response(doc)


@router.put("/{doc_id}/metadata")
async def update_metadata(
    doc_id: int,
    items: List[MetadataItem],
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("admin", "editor")),
):
    result = await db.execute(select(Document).where(Document.id == doc_id))
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Doküman bulunamadı")

    existing = await db.execute(select(DocumentMetadata).where(DocumentMetadata.document_id == doc_id))
    for m in existing.scalars().all():
        await db.delete(m)

    for item in items:
        db.add(DocumentMetadata(document_id=doc_id, key=item.key, value=item.value))

    await db.commit()
    await log_action(db, current_user.id, "update_metadata", "document", doc_id)
    return {"message": "Metadata güncellendi"}
