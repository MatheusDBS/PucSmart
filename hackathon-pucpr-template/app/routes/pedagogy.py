"""Parâmetros pedagógicos da disciplina (RF02) — configuração única, persistida."""

from __future__ import annotations

from fastapi import APIRouter

from app.deps import require_professor_discipline
from app.models import PedagogicalSettings, PedagogicalSettingsIn, now_iso
from app.store import store

router = APIRouter(prefix="/api", tags=["parâmetros"])


def load_settings(discipline_id: str) -> PedagogicalSettings:
    """Usado também pelos serviços de IA para aplicar os parâmetros automaticamente."""
    saved = store().get("pedagogical_settings", discipline_id)
    return PedagogicalSettings(**saved) if saved else PedagogicalSettings(discipline_id=discipline_id)


@router.get("/disciplines/{discipline_id}/settings", response_model=PedagogicalSettings)
def get_settings(discipline_id: str):
    require_professor_discipline(discipline_id)
    return load_settings(discipline_id)


@router.put("/disciplines/{discipline_id}/settings", response_model=PedagogicalSettings)
def put_settings(discipline_id: str, body: PedagogicalSettingsIn):
    require_professor_discipline(discipline_id)
    clean = body.model_copy(update={
        "priority_topics": [t.strip() for t in body.priority_topics if t.strip()],
        "assessment_topics": [t.strip() for t in body.assessment_topics if t.strip()],
    })
    cfg = PedagogicalSettings(**clean.model_dump(), discipline_id=discipline_id, updated_at=now_iso())
    store().put("pedagogical_settings", discipline_id, cfg.model_dump())
    return cfg
