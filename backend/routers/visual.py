import os
import shutil
import uuid
from typing import Optional, List
from fastapi import APIRouter, Depends, UploadFile, File, Form
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel

from database import get_db
from models import User, Image, Document
from auth import get_current_user, log_action
from config import get_settings

settings = get_settings()
router = APIRouter(prefix="/api/visual", tags=["visual"])


class VisualSearchResult(BaseModel):
    image_id: int
    document_id: int
    document_name: str
    page_number: int
    description: str
    tags: list
    image_url: str
    similarity: float


@router.post("/search-by-image", response_model=List[VisualSearchResult])
async def search_by_image(
    file: UploadFile = File(...),
    n_results: int = Form(default=10),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    temp_dir = os.path.join(settings.UPLOAD_DIR, "temp")
    os.makedirs(temp_dir, exist_ok=True)
    temp_path = os.path.join(temp_dir, f"{uuid.uuid4().hex}_{file.filename}")

    with open(temp_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    try:
        from services.gemini_service import is_api_configured, describe_image, get_embedding
        if not is_api_configured():
            from fastapi import HTTPException
            raise HTTPException(status_code=400, detail="Görsel arama için Gemini API key gerekli. backend/.env dosyasını kontrol edin.")

        description = await describe_image(temp_path)
        embedding = await get_embedding(description)

        from services.embedding_service import search_images_by_embedding
        results = await search_images_by_embedding(embedding, n_results)

        # If no indexed images, also search page embeddings with the description
        if not results:
            from services.embedding_service import search_pages
            page_results = await search_pages(description, n_results)
            search_results = []
            for item in page_results:
                meta = item.get("metadata", {})
                search_results.append(VisualSearchResult(
                    image_id=0,
                    document_id=meta.get("document_id", 0),
                    document_name=meta.get("document_name", ""),
                    page_number=meta.get("page_number", 0),
                    description=item.get("text", "")[:200],
                    tags=[],
                    image_url="",
                    similarity=max(0, 1 - item.get("distance", 1)),
                ))
            await log_action(db, current_user.id, "visual_search_by_image", details=file.filename)
            return search_results

        search_results = []
        for item in results:
            meta = item.get("metadata", {})
            image_id = meta.get("image_id", 0)

            img_result = await db.execute(select(Image).where(Image.id == image_id))
            img = img_result.scalar_one_or_none()

            doc_name = meta.get("document_name", "")
            if not doc_name and img:
                doc_result = await db.execute(select(Document).where(Document.id == img.document_id))
                doc = doc_result.scalar_one_or_none()
                doc_name = doc.original_name if doc else ""

            search_results.append(VisualSearchResult(
                image_id=image_id,
                document_id=meta.get("document_id", 0),
                document_name=doc_name,
                page_number=meta.get("page_number", 0),
                description=item.get("description", ""),
                tags=img.tags if img and img.tags else [],
                image_url=f"/api/visual/image/{image_id}" if image_id else "",
                similarity=max(0, 1 - item.get("distance", 1)),
            ))

        await log_action(db, current_user.id, "visual_search_by_image", details=file.filename)
        return search_results

    except Exception as e:
        if "HTTPException" in type(e).__name__:
            raise
        from fastapi import HTTPException
        raise HTTPException(status_code=500, detail=f"Görsel arama hatası: {str(e)}")
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)


@router.get("/search-by-text", response_model=List[VisualSearchResult])
async def search_by_text(
    query: str,
    n_results: int = 10,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from services.gemini_service import is_api_configured
    if not is_api_configured():
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail="Görsel arama için Gemini API key gerekli.")

    from services.embedding_service import search_images
    results = await search_images(query, n_results)

    search_results = []
    for item in results:
        meta = item.get("metadata", {})
        image_id = meta.get("image_id", 0)

        img_result = await db.execute(select(Image).where(Image.id == image_id))
        img = img_result.scalar_one_or_none()

        search_results.append(VisualSearchResult(
            image_id=image_id,
            document_id=meta.get("document_id", 0),
            document_name=meta.get("document_name", ""),
            page_number=meta.get("page_number", 0),
            description=item.get("description", ""),
            tags=img.tags if img and img.tags else [],
            image_url=f"/api/visual/image/{image_id}" if image_id else "",
            similarity=max(0, 1 - item.get("distance", 1)),
        ))

    await log_action(db, current_user.id, "visual_search_by_text", details=query)
    return search_results


@router.get("/image/{image_id}")
async def get_image(
    image_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Image).where(Image.id == image_id))
    img = result.scalar_one_or_none()
    if not img or not os.path.exists(img.file_path):
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Görsel bulunamadı")

    from fastapi.responses import FileResponse
    return FileResponse(img.file_path)


@router.get("/document/{doc_id}/images")
async def get_document_images(
    doc_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Image).where(Image.document_id == doc_id).order_by(Image.page_number))
    images = result.scalars().all()

    return [
        {
            "id": img.id,
            "page_number": img.page_number,
            "description": img.description,
            "tags": img.tags,
            "image_url": f"/api/visual/image/{img.id}",
        }
        for img in images
    ]
