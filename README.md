# TTKB Veri Ambarı

Talim ve Terbiye Kurulu Başkanlığı için ders kitabı ve eğitim materyali yönetim sistemi.

## Özellikler

- **Doküman Yönetimi:** PDF, DOCX, PPTX, XLSX, TXT, EPUB yükleme ve indeksleme
- **Tam Metin Arama:** SQLite FTS5 ile hızlı metin araması
- **Anlamsal Arama:** Gemini embedding + ChromaDB ile yakın anlamlı kelime araması
- **ChatWithPDF:** Dokümanlar üzerinde yapay zeka destekli doğal dil sohbeti
- **Kavram Analizi:** Belirli kavramların kitaplardaki kullanımını analiz etme
- **Görsel Arama:** Görsel yükleme veya metin ile benzer görselleri bulma
- **Metin Analizi:** Kelime frekansı, morfolojik analiz, grafik raporlar
- **Raporlama:** CSV, XLSX formatında rapor indirme
- **Yetkilendirme:** Admin, Editör, Kullanıcı rolleri (JWT)
- **Denetim Logları:** Tüm kullanıcı işlemleri kayıt altında

## Teknoloji

| Katman | Teknoloji |
|--------|-----------|
| Backend | Python FastAPI |
| Frontend | React + Vite + TailwindCSS |
| Veritabanı | SQLite + FTS5 |
| Vektör DB | ChromaDB |
| LLM | Gemini 2.5 Flash API |
| OCR | Tesseract |

## Kurulum

### 1. Backend

```bash
cd backend
pip install -r requirements.txt
```

`.env` dosyasına Gemini API anahtarınızı yazın:
```
GEMINI_API_KEY=your-api-key-here
```

OCR için Tesseract kurulumu (opsiyonel):
- Windows: https://github.com/UB-Mannheim/tesseract/wiki
- Kurulumda Türkçe dil paketini seçin

Backend'i başlatın:
```bash
cd backend
python main.py
```

### 2. Frontend

```bash
cd frontend
npm install --legacy-peer-deps
npm run dev
```

### 3. Kullanım

- Tarayıcıda `http://localhost:5173` adresine gidin
- Varsayılan kullanıcılar:
  - **admin** / admin123 (Yönetici)
  - **editor** / editor123 (Editör)
  - **user** / user123 (Kullanıcı)

## API Dokümantasyonu

Backend çalışırken: http://localhost:8000/docs
