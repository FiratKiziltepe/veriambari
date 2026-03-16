from google import genai
from google.genai import types
import base64
from config import get_settings

settings = get_settings()
client = None
_api_key_valid = None


def is_api_configured() -> bool:
    key = settings.GEMINI_API_KEY
    return bool(key and key != "your-gemini-api-key-here" and len(key) > 10)


def get_client():
    global client
    if client is None:
        if not is_api_configured():
            raise RuntimeError("Gemini API key yapılandırılmamış. backend/.env dosyasını kontrol edin.")
        client = genai.Client(api_key=settings.GEMINI_API_KEY)
    return client


async def generate_text(prompt: str, system_instruction: str = "") -> str:
    c = get_client()
    config = types.GenerateContentConfig(
        temperature=0.3,
        max_output_tokens=8192,
    )
    if system_instruction:
        config.system_instruction = system_instruction

    response = c.models.generate_content(
        model="gemini-2.5-flash",
        contents=prompt,
        config=config,
    )
    return response.text or ""


async def generate_text_with_context(prompt: str, context: str, system_instruction: str = "") -> str:
    full_prompt = f"Bağlam:\n{context}\n\nSoru/İstek:\n{prompt}"
    return await generate_text(full_prompt, system_instruction)


async def describe_image(image_path: str) -> str:
    c = get_client()
    with open(image_path, "rb") as f:
        image_data = f.read()

    import mimetypes
    mime_type = mimetypes.guess_type(image_path)[0] or "image/png"

    response = c.models.generate_content(
        model="gemini-2.5-flash",
        contents=[
            types.Content(parts=[
                types.Part(inline_data=types.Blob(mime_type=mime_type, data=image_data)),
                types.Part(text="Bu görseli detaylı olarak Türkçe açıkla. Görseldeki nesneleri, eylemleri ve bağlamı belirt. Sonuçları virgülle ayrılmış etiketler halinde de ver. Format: AÇIKLAMA: ... ETIKETLER: etiket1, etiket2, ..."),
            ])
        ],
    )
    return response.text


async def get_embedding(text: str) -> list[float]:
    c = get_client()
    result = c.models.embed_content(
        model="text-embedding-004",
        contents=text,
    )
    return result.embeddings[0].values


async def get_embeddings_batch(texts: list[str]) -> list[list[float]]:
    c = get_client()
    result = c.models.embed_content(
        model="text-embedding-004",
        contents=texts,
    )
    return [e.values for e in result.embeddings]


async def chat_with_documents(question: str, document_contexts: list[dict], chat_history: list[dict] = None) -> str:
    system = (
        "Sen TTKB Veri Ambarı asistanısın. Sana verilen doküman bağlamlarını kullanarak soruları yanıtla. "
        "Her zaman Türkçe yanıt ver. Kaynak belirtirken doküman adı ve sayfa numarasını göster. "
        "Eğer bilgi dokümanlardan bulunamıyorsa bunu açıkça belirt."
    )

    context_text = ""
    for ctx in document_contexts:
        context_text += f"\n--- Doküman: {ctx['name']} (Sayfa {ctx.get('page', '?')}) ---\n{ctx['text']}\n"

    messages = []
    if chat_history:
        for msg in chat_history:
            messages.append(f"{msg['role'].upper()}: {msg['content']}")

    full_prompt = f"Doküman Bağlamları:\n{context_text}\n"
    if messages:
        full_prompt += "\nÖnceki Konuşma:\n" + "\n".join(messages) + "\n"
    full_prompt += f"\nKullanıcı Sorusu: {question}"

    return await generate_text(full_prompt, system)
