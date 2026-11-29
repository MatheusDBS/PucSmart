import pymupdf
import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path, monkeypatch):
    """App com Store/Blob locais isolados em tmp_path e dados demo semeados."""
    monkeypatch.setenv("DATA_BACKEND", "local")
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("LOCAL_DATA_DIR", str(tmp_path))
    from app.blob import blob
    from app.config import settings
    from app.services import gemini_tasks, rag
    from app.store import store

    caches = (settings, store, blob)
    for f in caches:
        f.cache_clear()
    rag._cache.clear()
    gemini_tasks._hits.clear()
    from app.server import app

    with TestClient(app) as c:
        yield c
    for f in caches:
        f.cache_clear()
    rag._cache.clear()


def make_pdf(pages: list[str]) -> bytes:
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        if text:
            page.insert_textbox(pymupdf.Rect(50, 50, 550, 800), text, fontsize=11)
    data = doc.tobytes()
    doc.close()
    return data


OBSERVER = (
    "Padrão Observer. O Subject mantém uma lista de observadores inscritos e os notifica automaticamente "
    "chamando update quando seu estado muda. Os observadores se registram com attach e saem com detach."
)
STRATEGY = (
    "Padrão Strategy. Encapsula uma família de algoritmos em classes separadas e os torna intercambiáveis. "
    "No Strategy o cliente escolhe externamente qual algoritmo aplicar, eliminando condicionais extensas."
)
