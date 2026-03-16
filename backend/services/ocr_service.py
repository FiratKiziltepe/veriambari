import io


def ocr_page_image(image_bytes: bytes) -> str:
    """OCR from raw image bytes (PNG)."""
    try:
        from PIL import Image
        import pytesseract

        img = Image.open(io.BytesIO(image_bytes))
        text = pytesseract.image_to_string(img, lang="tur+eng")
        return text.strip()
    except Exception as e:
        print(f"OCR hatası: {e}")
        return ""


def ocr_file(file_path: str) -> str:
    """OCR from an image file on disk."""
    try:
        from PIL import Image
        import pytesseract

        img = Image.open(file_path)
        text = pytesseract.image_to_string(img, lang="tur+eng")
        return text.strip()
    except Exception as e:
        print(f"OCR dosya hatası: {e}")
        return ""
