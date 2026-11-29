"""PDF → páginas → chunks (Frente A). Sem IA: a ingestão funciona mesmo com o Gemini fora do ar."""

from __future__ import annotations

import re
from dataclasses import dataclass

import pymupdf

CHUNK_CHARS = 900
OVERLAP = 150
MIN_PAGE_CHARS = 20  # página com menos que isso é tratada como sem texto


class InvalidPdf(ValueError):
    pass


@dataclass
class PageChunk:
    page: int  # 1-based
    index: int  # ordem dentro da página, 1-based
    text: str


def validate_pdf(filename: str, data: bytes, max_mb: int) -> None:
    if not filename.lower().endswith(".pdf"):
        raise InvalidPdf(f"{filename}: apenas arquivos .pdf são aceitos.")
    if len(data) > max_mb * 1024 * 1024:
        raise InvalidPdf(f"{filename}: arquivo maior que {max_mb} MB.")
    if not data.startswith(b"%PDF"):
        raise InvalidPdf(f"{filename}: o conteúdo não é um PDF válido.")


def extract_pages(data: bytes) -> list[str]:
    """Texto de cada página (índice 0 = página 1). Levanta InvalidPdf se o arquivo não abrir."""
    try:
        with pymupdf.open(stream=data, filetype="pdf") as doc:
            if doc.is_encrypted:
                raise InvalidPdf("PDF protegido por senha.")
            return [_clean(p.get_text("text")) for p in doc]
    except InvalidPdf:
        raise
    except Exception as e:  # PyMuPDF levanta vários tipos
        raise InvalidPdf(f"Não foi possível ler o PDF ({type(e).__name__}).") from e


def _clean(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def chunk_pages(pages: list[str], size: int = CHUNK_CHARS, overlap: int = OVERLAP) -> list[PageChunk]:
    """Divide cada página em pedaços sem cruzar páginas (a citação sempre aponta para uma página)."""
    out: list[PageChunk] = []
    for pno, text in enumerate(pages, start=1):
        if len(text) < MIN_PAGE_CHARS:
            continue
        start, idx = 0, 1
        while start < len(text):
            end = min(len(text), start + size)
            if end < len(text):  # tenta cortar num espaço
                cut = text.rfind(" ", start + size // 2, end)
                end = cut if cut > 0 else end
            piece = text[start:end].strip()
            if piece:
                out.append(PageChunk(page=pno, index=idx, text=piece))
                idx += 1
            if end >= len(text):
                break
            start = max(end - overlap, start + 1)
    return out


def chunk_id(material_id: str, page: int, index: int) -> str:
    return f"{material_id}-P{page:02d}-C{index:02d}"
