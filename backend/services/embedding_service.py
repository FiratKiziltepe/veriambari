import chromadb
from chromadb.config import Settings as ChromaSettings
import os
from config import get_settings

settings = get_settings()
_chroma_client = None
_page_collection = None
_image_collection = None


def get_chroma_client():
    global _chroma_client
    if _chroma_client is None:
        os.makedirs(settings.CHROMA_DIR, exist_ok=True)
        _chroma_client = chromadb.PersistentClient(path=settings.CHROMA_DIR)
    return _chroma_client


def get_page_collection():
    global _page_collection
    if _page_collection is None:
        _page_collection = get_chroma_client().get_or_create_collection(
            name="document_pages",
            metadata={"hnsw:space": "cosine"},
        )
    return _page_collection


def get_image_collection():
    global _image_collection
    if _image_collection is None:
        _image_collection = get_chroma_client().get_or_create_collection(
            name="images",
            metadata={"hnsw:space": "cosine"},
        )
    return _image_collection


async def index_page(page_id: int, document_id: int, page_number: int, text: str, doc_name: str):
    if not text or len(text.strip()) < 10:
        return

    from services.gemini_service import get_embedding

    chunks = _chunk_text(text, chunk_size=500, overlap=50)
    collection = get_page_collection()

    for i, chunk in enumerate(chunks):
        try:
            embedding = await get_embedding(chunk)
            chunk_id = f"page_{page_id}_chunk_{i}"
            collection.upsert(
                ids=[chunk_id],
                embeddings=[embedding],
                documents=[chunk],
                metadatas=[{
                    "page_id": page_id,
                    "document_id": document_id,
                    "page_number": page_number,
                    "document_name": doc_name,
                    "chunk_index": i,
                }],
            )
        except Exception as e:
            print(f"Embedding hatası (page {page_id}, chunk {i}): {e}")


async def index_image(image_id: int, document_id: int, description: str, doc_name: str, page_number: int = 0):
    if not description or len(description.strip()) < 5:
        return

    from services.gemini_service import get_embedding

    try:
        embedding = await get_embedding(description)
        collection = get_image_collection()
        collection.upsert(
            ids=[f"image_{image_id}"],
            embeddings=[embedding],
            documents=[description],
            metadatas=[{
                "image_id": image_id,
                "document_id": document_id,
                "document_name": doc_name,
                "page_number": page_number,
            }],
        )
    except Exception as e:
        print(f"Görsel embedding hatası (image {image_id}): {e}")


async def search_pages(query: str, n_results: int = 20) -> list[dict]:
    from services.gemini_service import get_embedding

    try:
        embedding = await get_embedding(query)
    except Exception:
        return []

    collection = get_page_collection()
    if collection.count() == 0:
        return []

    results = collection.query(
        query_embeddings=[embedding],
        n_results=min(n_results, collection.count()),
    )

    items = []
    if results and results["ids"] and results["ids"][0]:
        for i, doc_id in enumerate(results["ids"][0]):
            items.append({
                "chunk_id": doc_id,
                "text": results["documents"][0][i] if results["documents"] else "",
                "metadata": results["metadatas"][0][i] if results["metadatas"] else {},
                "distance": results["distances"][0][i] if results["distances"] else 1.0,
            })
    return items


async def search_images(query: str, n_results: int = 10) -> list[dict]:
    from services.gemini_service import get_embedding

    try:
        embedding = await get_embedding(query)
    except Exception:
        return []

    collection = get_image_collection()
    if collection.count() == 0:
        return []

    results = collection.query(
        query_embeddings=[embedding],
        n_results=min(n_results, collection.count()),
    )

    items = []
    if results and results["ids"] and results["ids"][0]:
        for i, img_id in enumerate(results["ids"][0]):
            items.append({
                "id": img_id,
                "description": results["documents"][0][i] if results["documents"] else "",
                "metadata": results["metadatas"][0][i] if results["metadatas"] else {},
                "distance": results["distances"][0][i] if results["distances"] else 1.0,
            })
    return items


async def search_images_by_embedding(embedding: list[float], n_results: int = 10) -> list[dict]:
    collection = get_image_collection()
    if collection.count() == 0:
        return []

    results = collection.query(
        query_embeddings=[embedding],
        n_results=min(n_results, collection.count()),
    )

    items = []
    if results and results["ids"] and results["ids"][0]:
        for i, img_id in enumerate(results["ids"][0]):
            items.append({
                "id": img_id,
                "description": results["documents"][0][i] if results["documents"] else "",
                "metadata": results["metadatas"][0][i] if results["metadatas"] else {},
                "distance": results["distances"][0][i] if results["distances"] else 1.0,
            })
    return items


def _chunk_text(text: str, chunk_size: int = 500, overlap: int = 50) -> list[str]:
    words = text.split()
    chunks = []
    start = 0
    while start < len(words):
        end = start + chunk_size
        chunk = " ".join(words[start:end])
        if chunk.strip():
            chunks.append(chunk)
        start = end - overlap
    return chunks if chunks else [text[:2000]]
