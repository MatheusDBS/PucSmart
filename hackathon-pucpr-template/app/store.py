"""Persistência de documentos: Firestore (produção) ou arquivo JSON local (desenvolvimento).

Interface mínima, igual para os dois:
    get(col, id) -> dict | None
    put(col, id, data)            (substitui o documento)
    delete(col, id)
    where(col, **igualdades) -> list[dict]
    where_in(col, campo, valores) -> list[dict]
    array_contains(col, campo, valor) -> list[dict]
"""

from __future__ import annotations

import json
import threading
import time
from functools import lru_cache
from pathlib import Path
from typing import Any, Protocol

from app.config import settings


class Store(Protocol):
    backend: str

    def get(self, col: str, doc_id: str) -> dict | None: ...
    def put(self, col: str, doc_id: str, data: dict) -> None: ...
    def delete(self, col: str, doc_id: str) -> None: ...
    def where(self, col: str, **eq: Any) -> list[dict]: ...
    def where_in(self, col: str, field: str, values: list) -> list[dict]: ...
    def array_contains(self, col: str, field: str, value: Any) -> list[dict]: ...


class LocalStore:
    """Dicionário em memória persistido em JSON. Seguro para um processo (lock)."""

    backend = "local"

    def __init__(self, path: Path):
        self.path = path
        self._lock = threading.RLock()
        self._data: dict[str, dict[str, dict]] = {}
        if path.exists():
            self._data = json.loads(path.read_text(encoding="utf-8"))

    def _flush(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self._data, ensure_ascii=False), encoding="utf-8")
        for attempt in range(10):  # no Windows, antivírus/indexador às vezes segura o arquivo por instantes
            try:
                tmp.replace(self.path)
                return
            except PermissionError:
                if attempt == 9:
                    raise
                time.sleep(0.05 * (attempt + 1))

    def get(self, col, doc_id):
        with self._lock:
            d = self._data.get(col, {}).get(doc_id)
            return json.loads(json.dumps(d)) if d is not None else None

    def put(self, col, doc_id, data):
        with self._lock:
            self._data.setdefault(col, {})[doc_id] = json.loads(json.dumps(data, default=str))
            self._flush()

    def delete(self, col, doc_id):
        with self._lock:
            self._data.get(col, {}).pop(doc_id, None)
            self._flush()

    def _all(self, col) -> list[dict]:
        with self._lock:
            return json.loads(json.dumps(list(self._data.get(col, {}).values())))

    def where(self, col, **eq):
        return [d for d in self._all(col) if all(d.get(k) == v for k, v in eq.items())]

    def where_in(self, col, field, values):
        vs = set(values)
        return [d for d in self._all(col) if d.get(field) in vs]

    def array_contains(self, col, field, value):
        return [d for d in self._all(col) if value in (d.get(field) or [])]


class FirestoreStore:
    backend = "firestore"

    def __init__(self, database: str):
        from google.cloud import firestore  # import tardio: só exige a lib/credencial quando usado

        self.db = firestore.Client(database=database)

    def get(self, col, doc_id):
        snap = self.db.collection(col).document(doc_id).get()
        return snap.to_dict() if snap.exists else None

    def put(self, col, doc_id, data):
        self.db.collection(col).document(doc_id).set(data)

    def delete(self, col, doc_id):
        self.db.collection(col).document(doc_id).delete()

    def _query(self, col, filters):
        from google.cloud.firestore_v1.base_query import FieldFilter

        q = self.db.collection(col)
        for field, op, value in filters:
            q = q.where(filter=FieldFilter(field, op, value))
        return [s.to_dict() for s in q.stream()]

    def where(self, col, **eq):
        return self._query(col, [(k, "==", v) for k, v in eq.items()])

    def where_in(self, col, field, values):
        out: list[dict] = []
        values = list(values)
        for i in range(0, len(values), 30):  # limite do operador "in"
            out += self._query(col, [(field, "in", values[i : i + 30])])
        return out

    def array_contains(self, col, field, value):
        return self._query(col, [(field, "array_contains", value)])


@lru_cache(maxsize=1)
def store() -> Store:
    s = settings()
    if s.data_backend == "firestore":
        return FirestoreStore(s.firestore_database)
    return LocalStore(s.local_data_dir / "db.json")
