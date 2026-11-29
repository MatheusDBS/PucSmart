"""Servidor da aplicação PUC Smart. O navegador chama /api/...; só o servidor fala com o Gemini (via app/ia.py).

uvicorn app.server:app --reload --port 8000      (Swagger em /docs)
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

from app import ia
from app.blob import blob
from app.config import settings
from app.routes import academic, ai, analytics, materials, pedagogy, quiz
from app.seed import seed_if_empty
from app.store import store

PUBLIC = Path(__file__).resolve().parent.parent / "public"


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings().seed_demo_data:
        seed_if_empty(store())
    yield


app = FastAPI(
    title="PUC Smart API",
    description="Inteligência pedagógica sobre os materiais do AVA (MVP hackathon PUCPR). Contratos: docs/API.md",
    version="0.1.0",
    lifespan=lifespan,
)

for r in (academic, materials, pedagogy, ai, quiz, analytics):
    app.include_router(r.router)


@app.get("/api/health", tags=["saúde"])
def health():
    return {
        "status": "ok",
        "data_backend": store().backend,
        "storage_backend": blob().backend,
        "model": ia.MODELOS["texto"],
    }


@app.get("/api/quem-sou", tags=["saúde"])
def quem_sou():
    """Mostra qual conta está fazendo as chamadas ao Gemini e o rótulo que vai junto."""
    return {"conta": ia.conta(), "projeto": ia.projeto(), "rotulos": ia.rotulos()}


@app.get("/{path:path}", include_in_schema=False)
def spa(path: str):
    """Serve o build do frontend (public/) com fallback para index.html (rotas do React)."""
    if path.startswith("api/"):
        raise HTTPException(404, "Rota da API não encontrada.")
    root = PUBLIC.resolve()
    f = (root / path).resolve()
    if path and f.is_file() and f.is_relative_to(root):
        return FileResponse(f)
    index = root / "index.html"
    if not index.exists():
        raise HTTPException(404, "Frontend não compilado. Rode: cd frontend && npm run build")
    return FileResponse(index)
