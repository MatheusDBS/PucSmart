"""Materiais (RF01): upload por RA (Resultado de Aprendizagem), listagem, remoção e visualização protegida."""

from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile

from app.blob import blob
from app.deps import require_enrollment, require_professor_discipline
from app.models import Material, MaterialUpdate
from app.seed import outcome_doc_id
from app.services import materials as svc
from app.store import store

router = APIRouter(prefix="/api", tags=["materiais"])


@router.get("/disciplines/{discipline_id}/materials", response_model=list[Material])
def list_materials(discipline_id: str, outcome_id: str | None = None, ra: str | None = None):
    if ra:
        require_enrollment(ra, discipline_id)
    else:
        require_professor_discipline(discipline_id)
    mats = store().where("materials", discipline_id=discipline_id)
    if ra:
        mats = [m for m in mats if m.get("ai_enabled", True)]
    if outcome_id:
        mats = [m for m in mats if m.get("outcome_id") == outcome_id]
    return sorted(mats, key=lambda m: m.get("created_at", ""), reverse=True)


@router.post("/disciplines/{discipline_id}/materials", response_model=list[Material], status_code=201)
async def upload_materials(
    discipline_id: str,
    outcome_id: str | None = Form(None),
    module_id: str | None = Form(None),
    module_name: str | None = Form(None),
    ai_enabled: bool = Form(True),
    files: list[UploadFile] = File(...),
):
    require_professor_discipline(discipline_id)
    clean_oid = (outcome_id or "").strip() or None
    if clean_oid and not store().get("learning_outcomes", outcome_doc_id(discipline_id, clean_oid)):
        raise HTTPException(400, f"{clean_oid} não existe nesta disciplina.")
    data = [(f.filename or "documento.pdf", await f.read()) for f in files]
    return svc.ingest(discipline_id, clean_oid, data, module_id=module_id, module_name=module_name, ai_enabled=ai_enabled)


@router.patch("/disciplines/{discipline_id}/materials/{material_id}", response_model=Material)
def patch_material(discipline_id: str, material_id: str, body: MaterialUpdate):
    require_professor_discipline(discipline_id)
    return svc.update_material(discipline_id, material_id, body)


@router.put("/disciplines/{discipline_id}/materials/{material_id}/file", response_model=Material)
async def replace_material_file(discipline_id: str, material_id: str, file: UploadFile = File(...)):
    require_professor_discipline(discipline_id)
    return svc.replace_file(discipline_id, material_id, file.filename or "documento.pdf", await file.read())


@router.delete("/disciplines/{discipline_id}/materials/{material_id}", status_code=204)
def delete_material(discipline_id: str, material_id: str):
    require_professor_discipline(discipline_id)
    svc.remove(discipline_id, material_id)
    return Response(status_code=204)


@router.get("/materials/{material_id}/view")
def view_material(material_id: str, ra: str | None = None):
    """PDF original por proxy (bucket privado). Com `ra`, exige vínculo; sem `ra` = professor demo."""
    mat = store().get("materials", material_id)
    if not mat:
        raise HTTPException(404, "Material não encontrado.")
    if ra:
        require_enrollment(ra, mat["discipline_id"])
    try:
        data = blob().read(mat["storage_path"])
    except Exception as e:  # noqa: BLE001
        raise HTTPException(404, "Arquivo original indisponível.") from e
    safe = mat["filename"].encode("ascii", "ignore").decode() or "documento.pdf"
    return Response(data, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{safe}"', "Cache-Control": "private, max-age=300"})
