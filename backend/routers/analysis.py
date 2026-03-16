from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text
from pydantic import BaseModel

from database import get_db
from models import User, Document, DocumentPage
from auth import get_current_user, log_action

router = APIRouter(prefix="/api/analysis", tags=["analysis"])


class FrequencyResult(BaseModel):
    word: str
    count: int


class MorphResult(BaseModel):
    word: str
    root: str
    analysis: str


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    question: str
    document_ids: List[int] = []
    history: List[ChatMessage] = []


class ChatResponse(BaseModel):
    answer: str
    sources: List[dict] = []


class ConceptRequest(BaseModel):
    concept: str
    document_ids: List[int] = []


@router.get("/frequency/{doc_id}")
async def word_frequency(
    doc_id: int,
    top_n: int = 50,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pages = await db.execute(select(DocumentPage).where(DocumentPage.document_id == doc_id))
    all_pages = pages.scalars().all()
    if not all_pages:
        raise HTTPException(status_code=404, detail="Doküman sayfaları bulunamadı")

    full_text = "\n".join(p.text_content for p in all_pages if p.text_content)

    from services.text_analysis import word_frequency as wf
    result = wf(full_text, top_n)
    await log_action(db, current_user.id, "frequency_analysis", "document", doc_id)
    return {"document_id": doc_id, "total_words": len(full_text.split()), "frequencies": result}


@router.get("/morphology/{doc_id}")
async def morphology(
    doc_id: int,
    top_n: int = 30,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pages = await db.execute(select(DocumentPage).where(DocumentPage.document_id == doc_id))
    all_pages = pages.scalars().all()
    if not all_pages:
        raise HTTPException(status_code=404, detail="Doküman sayfaları bulunamadı")

    full_text = "\n".join(p.text_content for p in all_pages if p.text_content)

    from services.text_analysis import morphological_analysis
    result = morphological_analysis(full_text, top_n)
    return {"document_id": doc_id, "analysis": result}


@router.post("/chat", response_model=ChatResponse)
async def chat_with_documents(
    request: ChatRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    contexts = []

    if request.document_ids:
        for doc_id in request.document_ids:
            pages = await db.execute(
                select(DocumentPage).where(DocumentPage.document_id == doc_id).order_by(DocumentPage.page_number)
            )
            all_pages = pages.scalars().all()
            doc_result = await db.execute(select(Document).where(Document.id == doc_id))
            doc = doc_result.scalar_one_or_none()
            doc_name = doc.original_name if doc else f"Doküman {doc_id}"

            for page in all_pages:
                if page.text_content:
                    contexts.append({
                        "name": doc_name,
                        "page": page.page_number,
                        "text": page.text_content[:2000],
                    })
    else:
        # Try semantic search first, fallback to LIKE search
        from services.gemini_service import is_api_configured
        if is_api_configured():
            try:
                from services.embedding_service import search_pages
                results = await search_pages(request.question, 10)
                for item in results:
                    meta = item.get("metadata", {})
                    contexts.append({
                        "name": meta.get("document_name", "Bilinmiyor"),
                        "page": meta.get("page_number", 0),
                        "text": item.get("text", ""),
                    })
            except Exception:
                pass

        # LIKE fallback for chat context
        if not contexts:
            terms = request.question.split()[:3]
            for term in terms:
                if len(term) < 3:
                    continue
                rows = await db.execute(
                    text("SELECT dp.text_content, dp.page_number, d.original_name FROM document_pages dp JOIN documents d ON d.id = dp.document_id WHERE LOWER(dp.text_content) LIKE :term LIMIT 5"),
                    {"term": f"%{term.lower()}%"},
                )
                for row in rows.fetchall():
                    contexts.append({"name": row[2], "page": row[1], "text": row[0][:2000]})

    if not contexts:
        return ChatResponse(answer="İlgili doküman içeriği bulunamadı. Lütfen önce doküman yükleyin veya belirli dokümanlar seçin.", sources=[])

    # Limit context to avoid token limits
    limited_contexts = contexts[:15]

    from services.gemini_service import is_api_configured as chat_api_check
    if not chat_api_check():
        return ChatResponse(
            answer="Gemini API key yapılandırılmamış. Chat özelliği için backend/.env dosyasına geçerli bir GEMINI_API_KEY ekleyin.",
            sources=[{"name": c["name"], "page": c["page"]} for c in limited_contexts[:5]],
        )

    try:
        from services.gemini_service import chat_with_documents as gemini_chat
        history = [{"role": m.role, "content": m.content} for m in request.history]
        answer = await gemini_chat(request.question, limited_contexts, history)
    except Exception as e:
        answer = f"LLM yanıt hatası: {str(e)}"

    sources = [{"name": c["name"], "page": c["page"]} for c in limited_contexts]
    unique_sources = []
    seen = set()
    for s in sources:
        key = (s["name"], s["page"])
        if key not in seen:
            unique_sources.append(s)
            seen.add(key)

    await log_action(db, current_user.id, "chat", details=request.question[:200])
    return ChatResponse(answer=answer, sources=unique_sources[:10])


@router.post("/concept")
async def concept_analysis(
    request: ConceptRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from services.gemini_service import is_api_configured

    occurrences = []
    context_text = ""

    # Try semantic search first
    if is_api_configured():
        try:
            from services.embedding_service import search_pages
            results = await search_pages(request.concept, 20)
            if request.document_ids:
                results = [r for r in results if r.get("metadata", {}).get("document_id") in request.document_ids]
            for item in results[:15]:
                meta = item.get("metadata", {})
                txt = item.get("text", "")
                doc_name = meta.get("document_name", "Bilinmiyor")
                page_num = meta.get("page_number", 0)
                context_text += f"\n[{doc_name}, Sayfa {page_num}]: {txt}\n"
                occurrences.append({
                    "document_name": doc_name,
                    "document_id": meta.get("document_id", 0),
                    "page_number": page_num,
                    "snippet": txt[:300],
                    "relevance": max(0, 1 - item.get("distance", 1)),
                })
        except Exception as e:
            print(f"Kavram analizi semantic arama hatası: {e}")

    # LIKE fallback
    if not occurrences:
        terms = request.concept.split()[:3]
        like_clauses = " AND ".join([f"LOWER(dp.text_content) LIKE :term{i}" for i in range(len(terms))])
        params = {f"term{i}": f"%{t.lower()}%" for i, t in enumerate(terms)}

        sql = f"""
            SELECT dp.text_content, dp.page_number, d.original_name, d.id, d.file_type
            FROM document_pages dp
            JOIN documents d ON d.id = dp.document_id
            WHERE {like_clauses}
            LIMIT 20
        """
        rows = await db.execute(text(sql), params)
        for row in rows.fetchall():
            txt, page_num, doc_name, doc_id, ftype = row
            context_text += f"\n[{doc_name}, Sayfa {page_num}]: {txt[:2000]}\n"
            occurrences.append({
                "document_name": doc_name,
                "document_id": doc_id,
                "page_number": page_num,
                "snippet": txt[:300],
                "relevance": 0.5,
            })

    if not occurrences:
        return {"concept": request.concept, "analysis": "Bu kavramla ilgili içerik bulunamadı.", "occurrences": []}

    # Generate analysis with Gemini or return basic results
    if is_api_configured():
        try:
            from services.gemini_service import generate_text_with_context
            prompt = (
                f"'{request.concept}' kavramını aşağıdaki doküman bağlamlarında analiz et.\n"
                "1. Bu kavram hangi kitaplarda, hangi sayfalarda geçiyor?\n"
                "2. Hangi bağlamda kullanılmış?\n"
                "3. Sınıf düzeyi ve konu alanı ne?\n"
                "Detaylı bir bilgi notu hazırla."
            )
            analysis = await generate_text_with_context(prompt, context_text,
                "Sen bir eğitim içeriği analisti'sin. Türkçe yanıt ver. Kaynak belirt.")
        except Exception as e:
            analysis = f"LLM analiz hatası: {str(e)}. Aşağıda eşleşen sayfa bilgileri gösterilmektedir."
    else:
        doc_names = list(set(o["document_name"] for o in occurrences))
        analysis = (
            f"'{request.concept}' kavramı {len(occurrences)} farklı sayfada, "
            f"{len(doc_names)} dokümanda bulundu: {', '.join(doc_names[:5])}. "
            "Detaylı AI analizi için Gemini API key yapılandırın."
        )

    await log_action(db, current_user.id, "concept_analysis", details=request.concept)
    return {"concept": request.concept, "analysis": analysis, "occurrences": occurrences}


@router.get("/report/{doc_id}")
async def generate_report(
    doc_id: int,
    format: str = Query(default="json", description="json, csv, xlsx"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pages = await db.execute(select(DocumentPage).where(DocumentPage.document_id == doc_id))
    all_pages = pages.scalars().all()
    if not all_pages:
        raise HTTPException(status_code=404, detail="Doküman bulunamadı")

    doc_result = await db.execute(select(Document).where(Document.id == doc_id))
    doc = doc_result.scalar_one_or_none()

    full_text = "\n".join(p.text_content for p in all_pages if p.text_content)

    from services.text_analysis import word_frequency as wf, morphological_analysis
    freq = wf(full_text, 100)
    morph = morphological_analysis(full_text, 50)

    if format == "csv":
        from fastapi.responses import StreamingResponse
        import io
        output = io.StringIO()
        output.write("Kelime,Frekans\n")
        for item in freq:
            output.write(f"{item['word']},{item['count']}\n")
        output.seek(0)
        return StreamingResponse(
            iter([output.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=report_{doc_id}.csv"},
        )

    if format == "xlsx":
        from fastapi.responses import StreamingResponse
        import io
        import pandas as pd

        output = io.BytesIO()
        with pd.ExcelWriter(output, engine='xlsxwriter') as writer:
            df_freq = pd.DataFrame(freq)
            df_freq.columns = ['Kelime', 'Frekans']
            df_freq.to_excel(writer, sheet_name='Kelime Frekansı', index=False)

            if morph:
                df_morph = pd.DataFrame(morph)
                df_morph.columns = ['Kelime', 'Kök', 'Analiz']
                df_morph.to_excel(writer, sheet_name='Morfolojik Analiz', index=False)

            info = pd.DataFrame([{
                'Doküman': doc.original_name if doc else f'#{doc_id}',
                'Toplam Sayfa': len(all_pages),
                'Toplam Kelime': len(full_text.split()),
            }])
            info.to_excel(writer, sheet_name='Genel Bilgi', index=False)

        output.seek(0)
        filename = f"rapor_{doc_id}.xlsx"
        return StreamingResponse(
            output,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f"attachment; filename={filename}"},
        )

    await log_action(db, current_user.id, "generate_report", "document", doc_id)
    return {
        "document_id": doc_id,
        "document_name": doc.original_name if doc else "",
        "total_pages": len(all_pages),
        "total_words": len(full_text.split()),
        "frequencies": freq,
        "morphology": morph,
    }
