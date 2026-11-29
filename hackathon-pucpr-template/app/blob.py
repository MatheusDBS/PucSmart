"""Armazenamento dos PDFs originais: Cloud Storage (bucket privado) ou disco local."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Protocol

from app.config import settings


class Blob(Protocol):
    backend: str

    def save(self, path: str, data: bytes, content_type: str = "application/pdf") -> None: ...
    def read(self, path: str) -> bytes: ...
    def delete(self, path: str) -> None: ...


class LocalBlob:
    backend = "local"

    def __init__(self, root: Path):
        self.root = root

    def _p(self, path: str) -> Path:
        p = (self.root / path).resolve()
        if not p.is_relative_to(self.root.resolve()):
            raise ValueError("caminho inválido")
        return p

    def save(self, path, data, content_type="application/pdf"):
        p = self._p(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)

    def read(self, path):
        return self._p(path).read_bytes()

    def delete(self, path):
        self._p(path).unlink(missing_ok=True)


class GcsBlob:
    backend = "gcs"

    def __init__(self, bucket: str):
        if not bucket:
            raise RuntimeError("Defina GCS_BUCKET no .env para STORAGE_BACKEND=gcs")
        from google.cloud import storage

        self.bucket = storage.Client().bucket(bucket)

    def save(self, path, data, content_type="application/pdf"):
        self.bucket.blob(path).upload_from_string(data, content_type=content_type)

    def read(self, path):
        return self.bucket.blob(path).download_as_bytes()

    def delete(self, path):
        b = self.bucket.blob(path)
        if b.exists():
            b.delete()


@lru_cache(maxsize=1)
def blob() -> Blob:
    s = settings()
    if s.storage_backend == "gcs":
        return GcsBlob(s.gcs_bucket)
    return LocalBlob(s.local_data_dir / "uploads")
