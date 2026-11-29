"""Configuração via variáveis de ambiente (.env). Nada de credenciais aqui."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

ROOT = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class Settings:
    data_backend: str  # "local" | "firestore"
    storage_backend: str  # "local" | "gcs"
    firestore_database: str
    gcs_bucket: str
    local_data_dir: Path
    max_pdf_mb: int
    max_pdfs_per_upload: int
    ai_rate_limit_per_min: int
    seed_demo_data: bool


@lru_cache(maxsize=1)
def settings() -> Settings:
    data_dir = Path(os.getenv("LOCAL_DATA_DIR", "saida"))
    if not data_dir.is_absolute():
        data_dir = ROOT / data_dir
    return Settings(
        data_backend=os.getenv("DATA_BACKEND", "local").lower(),
        storage_backend=os.getenv("STORAGE_BACKEND", "local").lower(),
        firestore_database=os.getenv("FIRESTORE_DATABASE", "(default)"),
        gcs_bucket=os.getenv("GCS_BUCKET", ""),
        local_data_dir=data_dir,
        max_pdf_mb=int(os.getenv("MAX_PDF_MB", "20")),
        max_pdfs_per_upload=int(os.getenv("MAX_PDFS_PER_UPLOAD", "5")),
        ai_rate_limit_per_min=int(os.getenv("AI_RATE_LIMIT_PER_MIN", "20")),
        seed_demo_data=os.getenv("SEED_DEMO_DATA", "true").lower() == "true",
    )
