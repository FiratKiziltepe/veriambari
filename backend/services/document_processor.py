import os
import asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from database import async_session
from models import Document, DocumentPage, Image


async def _update_progress(db, doc, pct: int, detail: str):
    doc.progress = pct
    doc.progress_detail = detail
    await db.commit()


async def process_document(doc_id: int):
    """Main background task: extract text, images, create embeddings."""
    async with async_session() as db:
        result = await db.execute(select(Document).where(Document.id == doc_id))
        doc = result.scalar_one_or_none()
        if not doc:
            return

        try:
            ext = doc.file_type.lower()
            text_pages = []
            print(f"[İşleniyor] doc_id={doc_id}, dosya={doc.original_name}, tür={ext}")
            await _update_progress(db, doc, 5, "Metin çıkarılıyor...")

            if ext == "pdf":
                text_pages = extract_pdf(doc.file_path)
            elif ext in ("doc", "docx"):
                text_pages = extract_docx(doc.file_path)
            elif ext in ("ppt", "pptx"):
                text_pages = extract_pptx(doc.file_path)
            elif ext == "xlsx":
                text_pages = extract_xlsx(doc.file_path)
            elif ext == "txt":
                text_pages = extract_txt(doc.file_path)
            elif ext == "epub":
                text_pages = extract_epub(doc.file_path)
            elif ext in ("png", "jpg", "jpeg"):
                text_pages = await extract_image_text(doc.file_path)

            total_pages = len(text_pages)
            print(f"[Metin çıkarıldı] {total_pages} sayfa")
            await _update_progress(db, doc, 20, f"{total_pages} sayfa çıkarıldı, veritabanına yazılıyor...")

            for page_num, text in text_pages:
                page = DocumentPage(
                    document_id=doc.id,
                    page_number=page_num,
                    text_content=text,
                )
                db.add(page)
            await db.commit()
            await _update_progress(db, doc, 35, "Görseller çıkarılıyor...")

            if ext in ("pdf", "docx", "pptx"):
                await extract_and_save_images(db, doc)

            await _update_progress(db, doc, 50, "Embedding oluşturuluyor...")

            from services.gemini_service import is_api_configured
            if is_api_configured():
                page_result = await db.execute(
                    select(DocumentPage).where(DocumentPage.document_id == doc.id)
                )
                pages = page_result.scalars().all()
                embeddable = [p for p in pages if p.text_content and len(p.text_content.strip()) > 10]
                total_embeddable = len(embeddable)

                from services.embedding_service import index_page
                indexed = 0
                for i, page in enumerate(embeddable):
                    try:
                        await index_page(
                            page.id, doc.id, page.page_number,
                            page.text_content, doc.original_name,
                        )
                        indexed += 1
                        pct = 50 + int((i + 1) / max(total_embeddable, 1) * 45)
                        if (i + 1) % 5 == 0 or i == total_embeddable - 1:
                            await _update_progress(db, doc, pct, f"Embedding: {indexed}/{total_embeddable} sayfa")
                    except Exception as e:
                        print(f"Embedding hatası (sayfa {page.page_number}): {e}")
                        break
                print(f"[Embedding] {indexed} sayfa indekslendi")
            else:
                print("[Uyarı] Gemini API key yapılandırılmamış, embedding atlanıyor")

            doc.status = "ready"
            doc.progress = 100
            doc.progress_detail = "Tamamlandı"
            await db.commit()
            print(f"[Tamamlandı] doc_id={doc_id}")

        except Exception as e:
            print(f"Doküman işleme hatası (doc_id={doc_id}): {e}")
            import traceback
            traceback.print_exc()
            doc.status = "error"
            doc.progress_detail = str(e)[:200]
            await db.commit()


def _fix_turkish_chars(text: str) -> str:
    """Fix common Turkish character encoding issues from PDF extraction."""
    replacements = {
        'Ģ': 'Ş', 'ģ': 'ş',
        'Ĥ': 'Ş', 'ĥ': 'ş',
        'ġ': 'ş', 'Ġ': 'Ş',
        'Ş': 'Ş', 'ş': 'ş',  # combining cedilla normalization
        '\u015e': 'Ş', '\u015f': 'ş',
        'İ': 'İ', 'ı': 'ı',
        'ð': 'ğ', 'Ð': 'Ğ',
        'ĝ': 'ğ', 'Ĝ': 'Ğ',
        '\u011e': 'Ğ', '\u011f': 'ğ',
    }
    for bad, good in replacements.items():
        text = text.replace(bad, good)

    import unicodedata
    text = unicodedata.normalize('NFC', text)
    return text


def extract_pdf(file_path: str) -> list[tuple[int, str]]:
    import fitz
    pages = []
    try:
        pdf = fitz.open(file_path)
        for i, page in enumerate(pdf):
            text = page.get_text("text")
            text = _fix_turkish_chars(text)
            if text.strip():
                pages.append((i + 1, text))
            else:
                from services.ocr_service import ocr_page_image
                pix = page.get_pixmap(dpi=200)
                img_data = pix.tobytes("png")
                ocr_text = ocr_page_image(img_data)
                if ocr_text.strip():
                    pages.append((i + 1, _fix_turkish_chars(ocr_text)))
        pdf.close()
    except Exception as e:
        print(f"PDF çıkarma hatası: {e}")
    return pages


def extract_docx(file_path: str) -> list[tuple[int, str]]:
    from docx import Document as DocxDocument
    pages = []
    try:
        doc = DocxDocument(file_path)
        full_text = []
        for para in doc.paragraphs:
            full_text.append(para.text)
        text = "\n".join(full_text)
        if text.strip():
            chunk_size = 3000
            chunks = [text[i:i+chunk_size] for i in range(0, len(text), chunk_size)]
            for i, chunk in enumerate(chunks):
                pages.append((i + 1, chunk))
    except Exception as e:
        print(f"DOCX çıkarma hatası: {e}")
    return pages


def extract_pptx(file_path: str) -> list[tuple[int, str]]:
    from pptx import Presentation
    pages = []
    try:
        prs = Presentation(file_path)
        for i, slide in enumerate(prs.slides):
            texts = []
            for shape in slide.shapes:
                if hasattr(shape, "text"):
                    texts.append(shape.text)
            text = "\n".join(texts)
            if text.strip():
                pages.append((i + 1, text))
    except Exception as e:
        print(f"PPTX çıkarma hatası: {e}")
    return pages


def extract_xlsx(file_path: str) -> list[tuple[int, str]]:
    from openpyxl import load_workbook
    pages = []
    try:
        wb = load_workbook(file_path, data_only=True)
        for i, sheet_name in enumerate(wb.sheetnames):
            ws = wb[sheet_name]
            rows = []
            for row in ws.iter_rows(values_only=True):
                row_text = " | ".join(str(c) if c is not None else "" for c in row)
                rows.append(row_text)
            text = f"Sayfa: {sheet_name}\n" + "\n".join(rows)
            if text.strip():
                pages.append((i + 1, text))
    except Exception as e:
        print(f"XLSX çıkarma hatası: {e}")
    return pages


def extract_txt(file_path: str) -> list[tuple[int, str]]:
    pages = []
    try:
        with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
            text = f.read()
        if text.strip():
            chunk_size = 3000
            chunks = [text[i:i+chunk_size] for i in range(0, len(text), chunk_size)]
            for i, chunk in enumerate(chunks):
                pages.append((i + 1, chunk))
    except Exception as e:
        print(f"TXT çıkarma hatası: {e}")
    return pages


def extract_epub(file_path: str) -> list[tuple[int, str]]:
    pages = []
    try:
        import ebooklib
        from ebooklib import epub
        from bs4 import BeautifulSoup

        book = epub.read_epub(file_path)
        page_num = 1
        for item in book.get_items_of_type(ebooklib.ITEM_DOCUMENT):
            soup = BeautifulSoup(item.get_body_content(), "html.parser")
            text = soup.get_text()
            if text.strip():
                pages.append((page_num, text))
                page_num += 1
    except Exception as e:
        print(f"EPUB çıkarma hatası: {e}")
    return pages


async def extract_image_text(file_path: str) -> list[tuple[int, str]]:
    from services.ocr_service import ocr_file
    text = ocr_file(file_path)
    if text.strip():
        return [(1, text)]
    return []


async def extract_and_save_images(db: AsyncSession, doc: Document):
    from config import get_settings
    settings = get_settings()
    images_dir = os.path.join(settings.UPLOAD_DIR, "images", str(doc.id))
    os.makedirs(images_dir, exist_ok=True)

    extracted = []

    if doc.file_type == "pdf":
        extracted = _extract_images_from_pdf(doc.file_path, images_dir)
    elif doc.file_type in ("docx",):
        extracted = _extract_images_from_docx(doc.file_path, images_dir)

    for img_info in extracted:
        image = Image(
            document_id=doc.id,
            page_number=img_info.get("page", 0),
            file_path=img_info["path"],
            tags=[],
            description="",
        )
        db.add(image)
    await db.commit()

    # Tag images with Gemini only if API is configured
    from services.gemini_service import is_api_configured
    if not is_api_configured():
        print(f"[Uyarı] Gemini API key yok, {len(extracted)} görsel etiketlenmeden kaydedildi")
        return

    img_result = await db.execute(select(Image).where(Image.document_id == doc.id))
    images = img_result.scalars().all()

    from services.gemini_service import describe_image
    from services.embedding_service import index_image

    tagged = 0
    for image in images:
        try:
            desc = await describe_image(image.file_path)
            tags = []
            if "ETIKETLER:" in desc:
                tag_part = desc.split("ETIKETLER:")[-1].strip()
                tags = [t.strip() for t in tag_part.split(",") if t.strip()]
            image.description = desc
            image.tags = tags
            await db.commit()

            await index_image(image.id, doc.id, desc, doc.original_name, image.page_number)
            tagged += 1
        except Exception as e:
            print(f"Görsel etiketleme hatası (image_id={image.id}): {e}")
            break  # API hatası sürekli tekrar edecekse döngüden çık

    print(f"[Görseller] {tagged}/{len(images)} görsel etiketlendi")


def _extract_images_from_pdf(file_path: str, output_dir: str) -> list[dict]:
    import fitz
    extracted = []
    try:
        pdf = fitz.open(file_path)
        for page_idx, page in enumerate(pdf):
            image_list = page.get_images(full=True)
            for img_idx, img in enumerate(image_list):
                xref = img[0]
                base_image = pdf.extract_image(xref)
                if base_image:
                    ext = base_image["ext"]
                    img_bytes = base_image["image"]
                    img_filename = f"page{page_idx+1}_img{img_idx+1}.{ext}"
                    img_path = os.path.join(output_dir, img_filename)
                    with open(img_path, "wb") as f:
                        f.write(img_bytes)
                    extracted.append({"path": img_path, "page": page_idx + 1})
        pdf.close()
    except Exception as e:
        print(f"PDF görsel çıkarma hatası: {e}")
    return extracted


def _extract_images_from_docx(file_path: str, output_dir: str) -> list[dict]:
    from docx import Document as DocxDocument
    extracted = []
    try:
        doc = DocxDocument(file_path)
        for i, rel in enumerate(doc.part.rels.values()):
            if "image" in rel.reltype:
                img_data = rel.target_part.blob
                ext = os.path.splitext(rel.target_part.partname)[1]
                img_filename = f"img_{i+1}{ext}"
                img_path = os.path.join(output_dir, img_filename)
                with open(img_path, "wb") as f:
                    f.write(img_data)
                extracted.append({"path": img_path, "page": 0})
    except Exception as e:
        print(f"DOCX görsel çıkarma hatası: {e}")
    return extracted
