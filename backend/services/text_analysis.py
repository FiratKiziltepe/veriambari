import re
from collections import Counter
from typing import Optional


def word_frequency(text: str, top_n: int = 50) -> list[dict]:
    """Return word frequency analysis for given text."""
    words = re.findall(r'\b[a-zA-ZçÇğĞıİöÖşŞüÜ]{2,}\b', text.lower())
    stopwords = _turkish_stopwords()
    filtered = [w for w in words if w not in stopwords]
    counter = Counter(filtered)
    return [{"word": word, "count": count} for word, count in counter.most_common(top_n)]


def morphological_analysis(text: str, top_n: int = 30) -> list[dict]:
    """Basic morphological analysis using zeyrek."""
    try:
        import zeyrek
        analyzer = zeyrek.MorphAnalyzer()
        words = re.findall(r'\b[a-zA-ZçÇğĞıİöÖşŞüÜ]{2,}\b', text)
        unique_words = list(set(words))[:top_n * 3]

        results = []
        seen = set()
        for word in unique_words:
            if word.lower() in seen:
                continue
            seen.add(word.lower())
            try:
                parses = analyzer.analyze(word)
                if parses:
                    best = parses[0]
                    results.append({
                        "word": word,
                        "root": str(best[0]) if best else word,
                        "analysis": str(best) if best else "Bilinmiyor",
                    })
            except Exception:
                results.append({"word": word, "root": word, "analysis": "Analiz edilemedi"})
            if len(results) >= top_n:
                break

        return results
    except ImportError:
        return [{"word": "zeyrek kütüphanesi yüklü değil", "root": "", "analysis": ""}]


def _turkish_stopwords() -> set:
    return {
        "bir", "ve", "bu", "da", "de", "ile", "için", "çok", "daha", "en",
        "olan", "olarak", "gibi", "kadar", "her", "var", "ancak", "ama",
        "veya", "ya", "hem", "ne", "ki", "mi", "mu", "den", "dan",
        "dir", "dır", "olan", "üzerinde", "sonra", "önce", "arasında",
        "tarafından", "olan", "olduğu", "olup", "yapılan", "ise", "ben",
        "sen", "biz", "siz", "onlar", "şu", "hangi", "nasıl", "neden",
    }
