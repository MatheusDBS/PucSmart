"""Resumos fundamentados (RF11) com cobertura completa do escopo e cache por (conteúdo + parâmetros)."""

from __future__ import annotations

import hashlib
import uuid

from fastapi import HTTPException

from app.models import SummaryItem, SummaryResponse, SummarySection, now_iso
from app.routes.pedagogy import load_settings
from app.seed import outcome_doc_id
from app.services import gemini_tasks, rag
from app.store import store

PART_CHARS = 60_000  # por chamada; acima disso, map-reduce
MAX_CHUNKS = 400


def generate(*, ra: str, discipline: dict, outcome_id: str | None, material_ids: list[str], topic: str | None) -> SummaryResponse:
    did = discipline["discipline_id"]
    s = store()
    mats = {m["material_id"]: m for m in s.where("materials", discipline_id=did)}
    for mid in material_ids:
        if mid not in mats or mats[mid].get("processing_status") != "ready" or not mats[mid].get("ai_enabled", True):
            raise HTTPException(400, "Material inválido, desautorizado ou ainda não disponível para a IA.")
    outcome = None
    if outcome_id:
        outcome = s.get("learning_outcomes", outcome_doc_id(did, outcome_id))
        if not outcome:
            raise HTTPException(400, f"{outcome_id} não existe nesta disciplina.")

    if topic and topic.strip():
        chunks = [h[0] for h in rag.search(did, topic, k=12, outcome_id=outcome_id, material_ids=material_ids or None)]
        scope_label = f"Tópico: {topic.strip()}"
    else:
        chunks = rag.scope_chunks(did, outcome_id, material_ids or None)  # TODOS os trechos (cobertura)
        if material_ids:
            scope_label = ", ".join(mats[m]["filename"] for m in material_ids)
        elif outcome:
            scope_label = f"{outcome_id} — {outcome['name']}"
        else:
            scope_label = "Todos os materiais"
    if not chunks:
        raise HTTPException(400, "Não há conteúdo nos materiais para este escopo." if not topic else
                            "Não encontrei esse tópico nos materiais disponibilizados pelo professor.")
    chunks = chunks[:MAX_CHUNKS]

    cfg = load_settings(did)
    key = hashlib.sha256("|".join([
        did, scope_label, ",".join(c["chunk_id"] for c in chunks), cfg.summary_tone, cfg.summary_depth,
        cfg.custom_instructions, ",".join(cfg.assessment_topics),
    ]).encode()).hexdigest()[:24]

    cached = next(iter(s.where("summaries", discipline_id=did, cache_key=key)), None)
    if cached:
        sections = [SummarySection(**x) for x in cached["sections"]]
        title = cached["title"]
    else:
        title, sections = _generate(discipline["name"], scope_label, chunks, cfg, did)

    doc = {
        "summary_id": "s_" + uuid.uuid4().hex[:10], "student_ra": ra, "discipline_id": did, "outcome_id": outcome_id,
        "material_ids": material_ids, "topic": topic, "title": title, "scope_label": scope_label,
        "sections": [x.model_dump() for x in sections], "cache_key": key, "created_at": now_iso(),
        "cited_documents": len({r.document_id for sec in sections for it in sec.items for r in it.references}),
    }
    s.put("summaries", doc["summary_id"], doc)
    return to_response(doc, cached=bool(cached))


def _generate(discipline_name, scope_label, chunks, cfg, did):
    groups, cur, size = [], [], 0
    for c in chunks:
        if cur and size + len(c["text"]) > PART_CHARS:
            groups.append(cur)
            cur, size = [], 0
        cur.append(c)
        size += len(c["text"])
    groups.append(cur)

    parts = [gemini_tasks.summary_part(discipline_name=discipline_name, scope_label=scope_label, chunks=g, cfg=cfg,
                                       part=i + 1, parts=len(groups)) for i, g in enumerate(groups)]
    gen = parts[0] if len(parts) == 1 else gemini_tasks.summary_merge(
        discipline_name=discipline_name, scope_label=scope_label, parts=parts, cfg=cfg)

    allowed = {c["chunk_id"] for c in chunks}
    sections = []
    for sec in gen.sections:
        items = []
        for it in sec.items:
            refs = rag.resolve_references(did, it.chunk_ids, allowed)
            if refs and it.text.strip():  # item sem fonte verificável não entra
                items.append(SummaryItem(text=it.text.strip(), references=refs))
        if items:
            sections.append(SummarySection(heading=sec.heading.strip(), items=items))
    if not sections:
        raise HTTPException(502, "A IA não produziu um resumo fundamentado nos materiais. Tente novamente.")
    return (gen.title.strip() or f"Revisão Guiada — {scope_label}")[:140], sections


def to_response(doc: dict, cached: bool = False) -> SummaryResponse:
    return SummaryResponse(summary_id=doc["summary_id"], title=doc["title"], scope_label=doc["scope_label"],
                           sections=[SummarySection(**x) for x in doc["sections"]], created_at=doc["created_at"],
                           cached=cached)


def get(summary_id: str, ra: str) -> SummaryResponse:
    doc = store().get("summaries", summary_id)
    if not doc or doc["student_ra"] != ra:
        raise HTTPException(404, "Revisão não encontrada.")
    return to_response(doc)


def history(ra: str, discipline_id: str, outcome_id: str | None) -> list[dict]:
    docs = [d for d in store().where("summaries", student_ra=ra) if d["discipline_id"] == discipline_id]
    if outcome_id:
        docs = [d for d in docs if d.get("outcome_id") == outcome_id]
    keys = ("summary_id", "title", "scope_label", "outcome_id", "material_ids", "created_at", "cited_documents")
    return sorted(({k: d.get(k) for k in keys} for d in docs), key=lambda d: d["created_at"], reverse=True)
