"""Recuperação sobre a base fechada da disciplina (Frente A).

BM25 lexical em memória, por disciplina (decisão D5: nenhum modelo de embedding está liberado no evento).
As referências finais são SEMPRE montadas aqui, a partir dos chunks persistidos — nunca a partir do texto do modelo.
"""

from __future__ import annotations

import math
import re
import threading
import unicodedata
from collections import Counter

from app.models import Reference
from app.store import store

STOPWORDS = set("""
a o e é de do da dos das em no na nos nas um uma uns umas para por com sem se que qual quais quando como onde
ao aos à às ou mas mais menos muito pouco ser são foi era está estão isso isto esse essa este esta esses essas
seu sua seus suas ele ela eles elas nao não sim the of and to in is for on it as be by this that
explique explicar conceito conceitos defina definicao resuma resumo dar resposta questao alternativa alternativas
ajude ajudar sobre pode poderia fale diga raciocinar
""".split())

_cache: dict[str, dict] = {}
_lock = threading.Lock()


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in text if not unicodedata.combining(c))


def tokenize(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9_]+", normalize(text)) if len(t) > 1 and t not in STOPWORDS]


def invalidate(discipline_id: str) -> None:
    with _lock:
        _cache.pop(discipline_id, None)


def ready_material_ids(discipline_id: str) -> set[str]:
    return {
        m["material_id"]
        for m in store().where("materials", discipline_id=discipline_id)
        if m.get("processing_status") == "ready" and m.get("ai_enabled", True)
    }


def _index(discipline_id: str) -> dict:
    with _lock:
        if discipline_id in _cache:
            return _cache[discipline_id]
    ready = ready_material_ids(discipline_id)
    chunks = [c for c in store().where("chunks", discipline_id=discipline_id) if c["document_id"] in ready]
    chunks.sort(key=lambda c: (c["document_id"], c["page_number"], c["chunk_id"]))
    toks = [tokenize(c["text"]) for c in chunks]
    df: Counter = Counter()
    for t in toks:
        df.update(set(t))
    idx = {
        "chunks": chunks,
        "tf": [Counter(t) for t in toks],
        "len": [len(t) for t in toks],
        "avg": (sum(len(t) for t in toks) / len(toks)) if toks else 0.0,
        "df": df,
        "n": len(chunks),
    }
    with _lock:
        _cache[discipline_id] = idx
    return idx


def scope_chunks(discipline_id: str, outcome_id: str | None = None, material_ids: list[str] | None = None) -> list[dict]:
    """Todos os chunks prontos do escopo, em ordem de documento/página."""
    out = _index(discipline_id)["chunks"]
    if outcome_id:
        out = [c for c in out if c.get("outcome_id") == outcome_id]
    if material_ids:
        ids = set(material_ids)
        out = [c for c in out if c["document_id"] in ids]
    return out


def search(discipline_id: str, query: str, k: int = 8, outcome_id: str | None = None,
           material_ids: list[str] | None = None) -> list[tuple[dict, float, float]]:
    """Retorna [(chunk, score_bm25, cobertura_dos_termos)] ordenado por relevância."""
    idx = _index(discipline_id)
    q = list(dict.fromkeys(tokenize(query)))
    if not q or not idx["n"]:
        return []
    allowed = {c["chunk_id"] for c in scope_chunks(discipline_id, outcome_id, material_ids)}
    k1, b, n, avg = 1.5, 0.75, idx["n"], idx["avg"] or 1.0
    res = []
    for i, ch in enumerate(idx["chunks"]):
        if ch["chunk_id"] not in allowed:
            continue
        tf, dl = idx["tf"][i], idx["len"][i]
        score, hit = 0.0, 0
        for term in q:
            f = tf.get(term, 0)
            if not f:
                continue
            hit += 1
            idf = math.log(1 + (n - idx["df"][term] + 0.5) / (idx["df"][term] + 0.5))
            score += idf * f * (k1 + 1) / (f + k1 * (1 - b + b * dl / avg))
        if score > 0:
            res.append((ch, score, hit / len(q)))
    res.sort(key=lambda r: r[1], reverse=True)
    return res[:k]


def spread(chunks: list[dict], limit: int) -> list[dict]:
    """Amostra uniforme ao longo dos documentos (cobertura em vez de só os mais 'parecidos')."""
    if len(chunks) <= limit:
        return chunks
    step = len(chunks) / limit
    return [chunks[int(i * step)] for i in range(limit)]


def build_reference(chunk: dict, excerpt_chars: int = 320) -> Reference:
    text = chunk["text"]
    excerpt = text if len(text) <= excerpt_chars else text[:excerpt_chars].rsplit(" ", 1)[0] + "…"
    return Reference(
        document_id=chunk["document_id"], filename=chunk["filename"], page=chunk["page_number"],
        chunk_id=chunk["chunk_id"], excerpt=excerpt,
        viewer_url=f"/api/materials/{chunk['document_id']}/view#page={chunk['page_number']}",
    )


def resolve_references(discipline_id: str, chunk_ids: list[str], allowed: set[str] | None = None) -> list[Reference]:
    """Valida chunk_ids citados pelo modelo: existem, são da disciplina, de material pronto e (se dado) do conjunto enviado."""
    ready = ready_material_ids(discipline_id)
    refs, seen = [], set()
    for cid in chunk_ids:
        if cid in seen or (allowed is not None and cid not in allowed):
            continue
        ch = store().get("chunks", cid)
        if ch and ch.get("discipline_id") == discipline_id and ch.get("document_id") in ready:
            refs.append(build_reference(ch))
            seen.add(cid)
    return refs
