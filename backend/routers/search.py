from typing import Optional, List
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text, select
from pydantic import BaseModel

from database import get_db
from models import User, Document, DocumentPage, DocumentMetadata
from auth import get_current_user, log_action
from config import get_settings

settings = get_settings()
router = APIRouter(prefix="/api/search", tags=["search"])


class SearchResult(BaseModel):
    document_id: int
    document_name: str
    file_type: str
    page_number: int
    snippet: str
    score: float
    metadata: dict = {}


class SearchResponse(BaseModel):
    results: List[SearchResult]
    total: int
    query: str
    mode: str
    filters: dict = {}


@router.get("/", response_model=SearchResponse)
async def search(
    q: str = Query(..., min_length=1),
    mode: str = Query(default="hybrid", description="fts, semantic, hybrid"),
    file_type: Optional[str] = None,
    ders: Optional[str] = Query(default=None, description="Virgülle ayrılmış ders adları"),
    sinif: Optional[str] = Query(default=None, description="Virgülle ayrılmış sınıf düzeyleri"),
    yil: Optional[str] = Query(default=None, description="Virgülle ayrılmış yıllar"),
    doc_name: Optional[str] = Query(default=None, description="Dosya adı filtresi"),
    page: int = 1,
    page_size: int = 20,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Build allowed doc_ids from filters
    allowed_doc_ids = None
    if ders or sinif or yil or doc_name:
        allowed_doc_ids = await _get_filtered_doc_ids(db, ders, sinif, yil, doc_name)
        if not allowed_doc_ids:
            return SearchResponse(results=[], total=0, query=q, mode=mode, filters={})

    results = []

    if mode in ("fts", "hybrid"):
        fts_results = await _fts_search(db, q, file_type, allowed_doc_ids, page_size * 2)
        results.extend(fts_results)

    if mode in ("semantic", "hybrid"):
        sem_results = await _semantic_search(q, page_size * 2)
        if allowed_doc_ids is not None:
            sem_results = [r for r in sem_results if r.document_id in allowed_doc_ids]
        results.extend(sem_results)

    if mode == "hybrid":
        results = _deduplicate_and_merge(results)

    results.sort(key=lambda x: x.score, reverse=True)

    start = (page - 1) * page_size
    paged = results[start:start + page_size]

    await log_action(db, current_user.id, "search", details=f"query={q}, mode={mode}")

    return SearchResponse(
        results=paged,
        total=len(results),
        query=q,
        mode=mode,
        filters={"file_type": file_type, "ders": ders, "sinif": sinif, "yil": yil, "doc_name": doc_name},
    )


@router.get("/filters")
async def get_available_filters(
    q: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ft_result = await db.execute(
        text("SELECT DISTINCT file_type, COUNT(*) as cnt FROM documents GROUP BY file_type ORDER BY cnt DESC")
    )
    file_types = [{"value": row[0], "count": row[1]} for row in ft_result.fetchall()]

    # Ders values from metadata
    ders_result = await db.execute(
        text("SELECT DISTINCT value, COUNT(*) as cnt FROM document_metadata WHERE LOWER(key) = 'ders' GROUP BY value ORDER BY value")
    )
    ders_values = [{"value": row[0], "count": row[1]} for row in ders_result.fetchall()]

    # Sınıf values from metadata
    sinif_result = await db.execute(
        text("SELECT DISTINCT value, COUNT(*) as cnt FROM document_metadata WHERE LOWER(key) = 'sınıf' OR LOWER(key) = 'sinif' GROUP BY value ORDER BY value")
    )
    sinif_values = [{"value": row[0], "count": row[1]} for row in sinif_result.fetchall()]

    # Yıl values from metadata
    yil_result = await db.execute(
        text("SELECT DISTINCT value, COUNT(*) as cnt FROM document_metadata WHERE LOWER(key) = 'yıl' OR LOWER(key) = 'yil' GROUP BY value ORDER BY value DESC")
    )
    yil_values = [{"value": row[0], "count": row[1]} for row in yil_result.fetchall()]

    # All document names for name-based filtering
    doc_names_result = await db.execute(
        text("SELECT id, original_name FROM documents ORDER BY original_name")
    )
    doc_names = [{"id": row[0], "name": row[1]} for row in doc_names_result.fetchall()]

    # General metadata keys
    mk_result = await db.execute(
        text("SELECT DISTINCT key, COUNT(*) as cnt FROM document_metadata GROUP BY key ORDER BY cnt DESC")
    )
    metadata_keys = [{"key": row[0], "count": row[1]} for row in mk_result.fetchall()]

    meta_values = {}
    for mk in metadata_keys[:10]:
        mv_result = await db.execute(
            text("SELECT DISTINCT value, COUNT(*) as cnt FROM document_metadata WHERE key = :key GROUP BY value ORDER BY cnt DESC LIMIT 20"),
            {"key": mk["key"]},
        )
        meta_values[mk["key"]] = [{"value": row[0], "count": row[1]} for row in mv_result.fetchall()]

    return {
        "file_types": file_types,
        "ders_values": ders_values,
        "sinif_values": sinif_values,
        "yil_values": yil_values,
        "doc_names": doc_names,
        "metadata_keys": metadata_keys,
        "metadata_values": meta_values,
    }


@router.get("/word-details")
async def word_details(
    q: str = Query(..., min_length=1),
    ders: Optional[str] = None,
    sinif: Optional[str] = None,
    yil: Optional[str] = None,
    doc_name: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Bir kelimenin hangi kitaplarda, hangi sayfalarda, kaç kez geçtiğini döner."""
    allowed_doc_ids = None
    if ders or sinif or yil or doc_name:
        allowed_doc_ids = await _get_filtered_doc_ids(db, ders, sinif, yil, doc_name)

    terms = q.lower().split()
    like_clauses = " AND ".join([f"LOWER(dp.text_content) LIKE :term{i}" for i in range(len(terms))])
    params = {f"term{i}": f"%{t}%" for i, t in enumerate(terms)}

    sql = f"""
        SELECT d.id as doc_id, d.original_name, d.file_type,
               dp.page_number, dp.text_content
        FROM document_pages dp
        JOIN documents d ON d.id = dp.document_id
        WHERE {like_clauses}
    """

    if allowed_doc_ids is not None:
        if not allowed_doc_ids:
            return {"query": q, "total_occurrences": 0, "total_documents": 0, "total_pages": 0, "documents": []}
        id_list = ",".join(str(i) for i in allowed_doc_ids)
        sql += f" AND d.id IN ({id_list})"

    sql += " ORDER BY d.original_name, dp.page_number"

    rows = await db.execute(text(sql), params)
    all_rows = rows.fetchall()

    documents_map = {}
    total_occurrences = 0

    for row in all_rows:
        doc_id, doc_name_val, file_type, page_num, content = row
        count = 0
        lower_content = content.lower()
        for t in terms:
            start = 0
            while True:
                pos = lower_content.find(t, start)
                if pos == -1:
                    break
                count += 1
                start = pos + 1

        total_occurrences += count

        if doc_id not in documents_map:
            documents_map[doc_id] = {
                "document_id": doc_id,
                "document_name": doc_name_val,
                "file_type": file_type,
                "total_count": 0,
                "pages": [],
            }

        documents_map[doc_id]["total_count"] += count
        snippet = _create_snippet(content, q, 80)
        documents_map[doc_id]["pages"].append({
            "page_number": page_num,
            "count": count,
            "snippet": snippet,
        })

    docs_list = sorted(documents_map.values(), key=lambda x: x["total_count"], reverse=True)

    return {
        "query": q,
        "total_occurrences": total_occurrences,
        "total_documents": len(docs_list),
        "total_pages": len(all_rows),
        "documents": docs_list,
    }


async def _get_filtered_doc_ids(db: AsyncSession, ders: str = None, sinif: str = None, yil: str = None, doc_name: str = None) -> set[int]:
    """Get document IDs matching the given ders/sinif/doc_name filters (intersection)."""
    sets = []

    if ders:
        ders_list = [d.strip() for d in ders.split(",") if d.strip()]
        if ders_list:
            placeholders = ", ".join(f":ders{i}" for i in range(len(ders_list)))
            params = {f"ders{i}": v for i, v in enumerate(ders_list)}
            rows = await db.execute(
                text(f"SELECT DISTINCT document_id FROM document_metadata WHERE LOWER(key) = 'ders' AND value IN ({placeholders})"),
                params,
            )
            sets.append({row[0] for row in rows.fetchall()})

    if sinif:
        sinif_list = [s.strip() for s in sinif.split(",") if s.strip()]
        if sinif_list:
            placeholders = ", ".join(f":sinif{i}" for i in range(len(sinif_list)))
            params = {f"sinif{i}": v for i, v in enumerate(sinif_list)}
            rows = await db.execute(
                text(f"SELECT DISTINCT document_id FROM document_metadata WHERE (LOWER(key) = 'sınıf' OR LOWER(key) = 'sinif') AND value IN ({placeholders})"),
                params,
            )
            sets.append({row[0] for row in rows.fetchall()})

    if yil:
        yil_list = [y.strip() for y in yil.split(",") if y.strip()]
        if yil_list:
            placeholders = ", ".join(f":yil{i}" for i in range(len(yil_list)))
            params = {f"yil{i}": v for i, v in enumerate(yil_list)}
            rows = await db.execute(
                text(f"SELECT DISTINCT document_id FROM document_metadata WHERE (LOWER(key) = 'yıl' OR LOWER(key) = 'yil') AND value IN ({placeholders})"),
                params,
            )
            sets.append({row[0] for row in rows.fetchall()})

    if doc_name:
        name_terms = [n.strip() for n in doc_name.split(",") if n.strip()]
        if name_terms:
            clauses = " OR ".join([f"LOWER(original_name) LIKE :dn{i}" for i in range(len(name_terms))])
            params = {f"dn{i}": f"%{v.lower()}%" for i, v in enumerate(name_terms)}
            rows = await db.execute(text(f"SELECT id FROM documents WHERE {clauses}"), params)
            sets.append({row[0] for row in rows.fetchall()})

    if not sets:
        return set()

    result = sets[0]
    for s in sets[1:]:
        result = result.intersection(s)
    return result


async def _fts_search(db: AsyncSession, query: str, file_type: str = None, allowed_doc_ids: set = None, limit: int = 40) -> list[SearchResult]:
    ctx = settings.FTS_CONTEXT_CHARS
    results = []

    try:
        fts_query = " ".join(f'"{t}"' for t in query.split() if t.strip())
        sql = """
            SELECT dp.id, dp.document_id, dp.page_number, dp.text_content,
                   d.original_name, d.file_type
            FROM document_pages_fts fts
            JOIN document_pages dp ON dp.id = fts.rowid
            JOIN documents d ON d.id = dp.document_id
            WHERE document_pages_fts MATCH :query
        """
        params: dict = {"query": fts_query}

        if file_type:
            sql += " AND d.file_type = :file_type"
            params["file_type"] = file_type

        if allowed_doc_ids is not None:
            if not allowed_doc_ids:
                return []
            id_list = ",".join(str(i) for i in allowed_doc_ids)
            sql += f" AND d.id IN ({id_list})"

        sql += " ORDER BY rank LIMIT :limit"
        params["limit"] = limit

        rows = await db.execute(text(sql), params)

        for row in rows.fetchall():
            page_id, doc_id, page_num, text_content, doc_name, ftype = row
            snippet = _create_snippet(text_content, query, ctx)
            results.append(SearchResult(
                document_id=doc_id, document_name=doc_name, file_type=ftype,
                page_number=page_num, snippet=snippet, score=0.8, metadata={},
            ))
    except Exception as e:
        print(f"FTS MATCH hatası ({e}), LIKE fallback kullanılıyor")

    if not results:
        try:
            terms = query.split()
            like_clauses = " AND ".join([f"LOWER(dp.text_content) LIKE :term{i}" for i in range(len(terms))])
            params2 = {f"term{i}": f"%{t.lower()}%" for i, t in enumerate(terms)}

            sql2 = f"""
                SELECT dp.id, dp.document_id, dp.page_number, dp.text_content,
                       d.original_name, d.file_type
                FROM document_pages dp
                JOIN documents d ON d.id = dp.document_id
                WHERE {like_clauses}
            """
            if file_type:
                sql2 += " AND d.file_type = :file_type"
                params2["file_type"] = file_type

            if allowed_doc_ids is not None:
                if not allowed_doc_ids:
                    return []
                id_list = ",".join(str(i) for i in allowed_doc_ids)
                sql2 += f" AND d.id IN ({id_list})"

            sql2 += " LIMIT :limit"
            params2["limit"] = limit

            rows = await db.execute(text(sql2), params2)
            for row in rows.fetchall():
                page_id, doc_id, page_num, text_content, doc_name, ftype = row
                snippet = _create_snippet(text_content, query, ctx)
                results.append(SearchResult(
                    document_id=doc_id, document_name=doc_name, file_type=ftype,
                    page_number=page_num, snippet=snippet, score=0.6, metadata={},
                ))
        except Exception as e2:
            print(f"LIKE arama hatası: {e2}")

    return results


async def _semantic_search(query: str, limit: int = 40) -> list[SearchResult]:
    from services.gemini_service import is_api_configured
    if not is_api_configured():
        return []

    from services.embedding_service import search_pages
    results = []

    try:
        items = await search_pages(query, limit)
        for item in items:
            meta = item.get("metadata", {})
            score = max(0, 1 - item.get("distance", 1))
            results.append(SearchResult(
                document_id=meta.get("document_id", 0),
                document_name=meta.get("document_name", ""),
                file_type="",
                page_number=meta.get("page_number", 0),
                snippet=item.get("text", "")[:300],
                score=score,
                metadata=meta,
            ))
    except Exception as e:
        print(f"Semantik arama hatası: {e}")

    return results


def _deduplicate_and_merge(results: list[SearchResult]) -> list[SearchResult]:
    seen = {}
    for r in results:
        key = (r.document_id, r.page_number)
        if key in seen:
            seen[key].score = max(seen[key].score, r.score) + 0.1
        else:
            seen[key] = r
    return list(seen.values())


def _create_snippet(text_content: str, query: str, context_chars: int = 100) -> str:
    lower_text = text_content.lower()
    terms = query.lower().split()

    for term in terms:
        pos = lower_text.find(term)
        if pos != -1:
            start = max(0, pos - context_chars)
            end = min(len(text_content), pos + len(term) + context_chars)
            snippet = text_content[start:end]
            if start > 0:
                snippet = "..." + snippet
            if end < len(text_content):
                snippet = snippet + "..."
            return snippet

    return text_content[:context_chars * 2] + ("..." if len(text_content) > context_chars * 2 else "")
