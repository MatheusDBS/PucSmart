"""Tópicos canônicos por disciplina (decisão D8): evita "Observer" e "Padrão Observer" duplicados no dashboard."""

from __future__ import annotations

import re

from app.services.rag import normalize
from app.store import store

_PREFIXES = r"^(o |a )?(padrao de projeto |padrao |pattern |capitulo \d+ ?[-—:]? ?|cap\.? ?\d+ ?[-—:]? ?)"


def canon(name: str) -> str:
    n = normalize(name).strip()
    n = re.sub(_PREFIXES, "", n)
    n = re.sub(r"\b(pattern|padrao)\b", "", n)
    return re.sub(r"[^a-z0-9]+", " ", n).strip()


def list_topics(discipline_id: str) -> list[dict]:
    return sorted(store().where("topics", discipline_id=discipline_id), key=lambda t: t["topic_id"])


def resolve(discipline_id: str, name: str, cache: list[dict] | None = None) -> dict:
    """Devolve o tópico existente equivalente ou cria um novo (id estável DISC-Tnn)."""
    topics = cache if cache is not None else list_topics(discipline_id)
    key = canon(name)
    if not key:
        key, name = "geral", "Geral"
    for t in topics:
        if t["key"] == key:
            return t
    for t in topics:  # "observer" ⊂ "observer subject" e vice-versa
        if len(key) >= 4 and len(t["key"]) >= 4 and (key in t["key"].split() or t["key"] in key.split()):
            return t
    topic = {
        "topic_id": f"{discipline_id}-T{len(topics) + 1:02d}", "discipline_id": discipline_id,
        "name": name.strip()[:80], "key": key, "description": "",
    }
    store().put("topics", topic["topic_id"], topic)
    topics.append(topic)
    return topic


def ensure_from_settings(discipline_id: str, names: list[str]) -> list[dict]:
    topics = list_topics(discipline_id)
    for n in names:
        resolve(discipline_id, n, topics)
    return topics
