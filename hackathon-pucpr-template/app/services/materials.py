"""Ingestão, atualização, vinculação e remoção de materiais (Frente C, usando services/pdf.py)."""

from __future__ import annotations

import uuid

from fastapi import HTTPException

from app.blob import blob
from app.config import settings
from app.models import Chunk, Material, MaterialUpdate, now_iso
from app.seed import outcome_doc_id
from app.services import rag
from app.services.pdf import InvalidPdf, chunk_id, chunk_pages, extract_pages, validate_pdf
from app.store import store


def _index_pdf_chunks(mat: Material, pages: list[str]) -> Material:
    s = store()
    try:
        pieces = chunk_pages(pages)
        for p in pieces:
            ch = Chunk(
                chunk_id=chunk_id(mat.material_id, p.page, p.index),
                document_id=mat.material_id,
                discipline_id=mat.discipline_id,
                outcome_id=mat.outcome_id,
                filename=mat.filename,
                page_number=p.page,
                text=p.text,
            )
            s.put("chunks", ch.chunk_id, ch.model_dump(exclude={"embedding"}))
        mat.chunk_count = len(pieces)
        mat.processing_status = "ready" if pieces else "no_text"
        mat.error = None if pieces else "Nenhum texto extraível (PDF escaneado?). OCR não faz parte do MVP."
    except Exception as e:  # noqa: BLE001 — registra o status em vez de deixar o material "processando"
        mat.processing_status, mat.error = "error", f"Falha no processamento: {type(e).__name__}"
    s.put("materials", mat.material_id, mat.model_dump())
    return mat


def ingest(
    discipline_id: str,
    outcome_id: str | None,
    files: list[tuple[str, bytes]],
    *,
    module_id: str | None = None,
    module_name: str | None = None,
    ai_enabled: bool = True,
) -> list[Material]:
    cfg = settings()
    if not files:
        raise HTTPException(400, "Envie pelo menos um PDF.")
    if len(files) > cfg.max_pdfs_per_upload:
        raise HTTPException(400, f"Envie no máximo {cfg.max_pdfs_per_upload} PDFs por vez.")

    clean_outcome = outcome_id.strip() if outcome_id else None
    clean_outcome = clean_outcome or None

    # 1) valida tudo antes de gravar qualquer coisa
    parsed: list[tuple[str, bytes, list[str]]] = []
    for name, data in files:
        try:
            validate_pdf(name, data, cfg.max_pdf_mb)
            parsed.append((name, data, extract_pages(data)))
        except InvalidPdf as e:
            code = 413 if "maior que" in str(e) else 400
            raise HTTPException(code, str(e)) from e

    s, b = store(), blob()
    out: list[Material] = []
    for name, data, pages in parsed:
        material_id = "DOC" + uuid.uuid4().hex[:8].upper()
        path = f"disciplines/{discipline_id}/materials/{material_id}.pdf"
        mat = Material(
            material_id=material_id,
            discipline_id=discipline_id,
            outcome_id=clean_outcome,
            module_id=module_id or (f"MOD-{clean_outcome}" if clean_outcome else None),
            module_name=module_name,
            ai_enabled=ai_enabled,
            filename=_safe_name(name),
            storage_path=path,
            page_count=len(pages),
            processing_status="processing",
        )
        b.save(path, data)
        s.put("materials", material_id, mat.model_dump())
        out.append(_index_pdf_chunks(mat, pages))

    rag.invalidate(discipline_id)
    return out


def update_material(discipline_id: str, material_id: str, patch: MaterialUpdate) -> Material:
    """Atualiza vínculo com RA/módulo ou autorização para uso pela IA sem reenviar o PDF."""
    s = store()
    raw = s.get("materials", material_id)
    if not raw or raw.get("discipline_id") != discipline_id:
        raise HTTPException(404, "Material não encontrado nesta disciplina.")

    mat = Material(**raw)
    fields = patch.model_fields_set

    if "outcome_id" in fields:
        new_oid = (patch.outcome_id or "").strip() or None
        if new_oid and not s.get("learning_outcomes", outcome_doc_id(discipline_id, new_oid)):
            raise HTTPException(400, f"{new_oid} não existe nesta disciplina.")
        if new_oid != mat.outcome_id:
            mat.outcome_id = new_oid
            for ch in s.where("chunks", document_id=material_id):
                ch["outcome_id"] = new_oid
                s.put("chunks", ch["chunk_id"], ch)

    if "module_id" in fields:
        mat.module_id = patch.module_id
    if "module_name" in fields:
        mat.module_name = patch.module_name
    if "ai_enabled" in fields and patch.ai_enabled is not None:
        mat.ai_enabled = patch.ai_enabled

    mat.updated_at = now_iso()
    s.put("materials", material_id, mat.model_dump())
    rag.invalidate(discipline_id)
    return mat


def replace_file(discipline_id: str, material_id: str, filename: str, data: bytes) -> Material:
    """Atualiza o arquivo PDF de um material nos módulos e reindexa sua base de conhecimento."""
    cfg = settings()
    s = store()
    raw = s.get("materials", material_id)
    if not raw or raw.get("discipline_id") != discipline_id:
        raise HTTPException(404, "Material não encontrado nesta disciplina.")

    try:
        validate_pdf(filename, data, cfg.max_pdf_mb)
        pages = extract_pages(data)
    except InvalidPdf as e:
        code = 413 if "maior que" in str(e) else 400
        raise HTTPException(code, str(e)) from e

    for ch in s.where("chunks", document_id=material_id):
        s.delete("chunks", ch["chunk_id"])

    mat = Material(**raw)
    mat.filename = _safe_name(filename)
    mat.page_count = len(pages)
    mat.processing_status = "processing"
    mat.error = None
    mat.updated_at = now_iso()

    blob().save(mat.storage_path, data)
    s.put("materials", material_id, mat.model_dump())
    updated = _index_pdf_chunks(mat, pages)
    rag.invalidate(discipline_id)
    return updated


def remove(discipline_id: str, material_id: str) -> None:
    s = store()
    mat = s.get("materials", material_id)
    if not mat or mat.get("discipline_id") != discipline_id:
        raise HTTPException(404, "Material não encontrado nesta disciplina.")
    for ch in s.where("chunks", document_id=material_id):
        s.delete("chunks", ch["chunk_id"])
    try:
        blob().delete(mat["storage_path"])
    except Exception:  # noqa: BLE001 — o arquivo pode já não existir; metadados saem mesmo assim
        pass
    s.delete("materials", material_id)
    rag.invalidate(discipline_id)


def _safe_name(name: str) -> str:
    name = name.replace("\\", "/").rsplit("/", 1)[-1]
    return "".join(c for c in name if c.isprintable())[:150] or "documento.pdf"
