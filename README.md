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
| Frontend | React 19 + Vite 8 + TailwindCSS 4 |
| Veritabanı | SQLite + FTS5 |
| Vektör DB | ChromaDB |
| LLM | Gemini 2.5 Flash API |
| OCR | Tesseract |

## Gereksinimler

Başlamadan önce sisteminizde aşağıdakilerin kurulu olduğundan emin olun:

- **Python 3.10+** → [python.org](https://www.python.org/downloads/)
- **Node.js 18+** → [nodejs.org](https://nodejs.org/)
- **Git** → [git-scm.com](https://git-scm.com/)
- **Gemini API Anahtarı** → [Google AI Studio](https://aistudio.google.com/apikey)
- **Tesseract OCR** (opsiyonel, görsel içeren PDF'ler için) → [Tesseract Wiki](https://github.com/UB-Mannheim/tesseract/wiki)

## Adım Adım Kurulum

### Adım 1 — Projeyi Klonlayın

```bash
git clone https://github.com/FiratKiziltepe/veriambari.git
cd veriambari
```

### Adım 2 — Backend Bağımlılıklarını Kurun

```bash
cd backend
pip install -r requirements.txt
```

> **Not:** Sanal ortam (venv) kullanmanız önerilir:
> ```bash
> python -m venv venv
> venv\Scripts\activate      # Windows
> source venv/bin/activate   # macOS / Linux
> pip install -r requirements.txt
> ```

### Adım 3 — Ortam Değişkenlerini Ayarlayın

`backend/` klasörü içinde `.env` dosyası oluşturun:

```env
GEMINI_API_KEY=buraya-kendi-api-anahtarinizi-yazin
```

API anahtarını [Google AI Studio](https://aistudio.google.com/apikey) adresinden ücretsiz alabilirsiniz.

### Adım 4 — Tesseract OCR Kurulumu (Opsiyonel)

Görsel içeren PDF dosyalarından metin çıkarmak istiyorsanız:

**Windows:**
1. [Tesseract Installer](https://github.com/UB-Mannheim/tesseract/wiki) sayfasından indirin
2. Kurulum sırasında **Turkish** dil paketini seçin
3. Kurulum dizinini PATH'e ekleyin (varsayılan: `C:\Program Files\Tesseract-OCR`)

**macOS:**
```bash
brew install tesseract tesseract-lang
```

**Linux (Ubuntu/Debian):**
```bash
sudo apt install tesseract-ocr tesseract-ocr-tur
```

### Adım 5 — Backend'i Başlatın

```bash
cd backend
python main.py
```

Backend `http://localhost:8000` adresinde çalışmaya başlayacaktır.

> İlk çalıştırmada veritabanı (`veriambari.db`) ve gerekli tablolar otomatik oluşturulur.

### Adım 6 — Frontend Bağımlılıklarını Kurun

Yeni bir terminal açın:

```bash
cd frontend
npm install --legacy-peer-deps
```

### Adım 7 — Frontend'i Başlatın

```bash
npm run dev
```

Frontend `http://localhost:5173` adresinde çalışmaya başlayacaktır.

## Kullanım

1. Tarayıcınızda **http://localhost:5173** adresine gidin
2. Aşağıdaki varsayılan hesaplardan biriyle giriş yapın:

| Kullanıcı | Şifre | Rol |
|-----------|-------|-----|
| `admin` | `admin123` | Yönetici — tam yetki |
| `editor` | `editor123` | Editör — doküman yükleme ve düzenleme |
| `user` | `user123` | Kullanıcı — arama ve görüntüleme |

3. **Doküman Yükleme:** Sol menüden "Yükle" sayfasına gidin, dosyalarınızı sürükleyin
4. **Arama:** "Arama" sayfasından tam metin veya anlamsal arama yapın
5. **Sohbet:** "Sohbet" sayfasından yüklenen dokümanlar hakkında AI ile konuşun
6. **Görsel Arama:** "Görsel Arama" sayfasından resim yükleyin veya metin girin

## Proje Yapısı

```
veriambari/
├── backend/
│   ├── main.py                 # FastAPI uygulama giriş noktası
│   ├── config.py               # Ortam değişkenleri ve ayarlar
│   ├── database.py             # SQLAlchemy + FTS5 veritabanı
│   ├── models.py               # Veritabanı modelleri
│   ├── auth.py                 # JWT kimlik doğrulama
│   ├── requirements.txt        # Python bağımlılıkları
│   ├── routers/                # API endpoint'leri
│   │   ├── auth_router.py
│   │   ├── documents.py
│   │   ├── search.py
│   │   ├── analysis.py
│   │   ├── visual.py
│   │   └── admin.py
│   └── services/               # İş mantığı servisleri
│       ├── document_processor.py
│       ├── embedding_service.py
│       ├── gemini_service.py
│       ├── ocr_service.py
│       └── text_analysis.py
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
│       ├── main.tsx            # React giriş noktası
│       ├── App.tsx             # Routing yapısı
│       ├── lib/                # API istemcisi ve auth
│       ├── components/         # Ortak bileşenler
│       └── pages/              # Sayfa bileşenleri
└── README.md
```

## API Dokümantasyonu

Backend çalışırken otomatik oluşturulan API dokümantasyonuna erişebilirsiniz:

- **Swagger UI:** http://localhost:8000/docs
- **ReDoc:** http://localhost:8000/redoc

## Sorun Giderme

| Sorun | Çözüm |
|-------|-------|
| `GEMINI_API_KEY` hatası | `.env` dosyasında geçerli bir API anahtarı olduğundan emin olun |
| `npm install` hata veriyor | `--legacy-peer-deps` bayrağını eklediğinizden emin olun |
| Tesseract bulunamıyor | PATH ortam değişkenine Tesseract dizinini ekleyin |
| Port 8000 meşgul | `netstat -ano | findstr :8000` ile portu kullanan işlemi bulup kapatın |
| Port 5173 meşgul | `netstat -ano | findstr :5173` ile portu kullanan işlemi bulup kapatın |
