"""Curadoria Acadêmica Inteligente (exclusiva do professor).

Pesquisa fontes acadêmicas reais (OpenAlex e Crossref), analisa com Gemini apenas sobre metadados reais
verificados e mantém separação rigorosa em relação à base fechada dos alunos.
"""

from __future__ import annotations

import re
import uuid
from typing import Any

import httpx
from fastapi import HTTPException

from app.models import (
    CurationPurpose,
    CurationRecommendation,
    CurationSearchResponse,
    MaterialUpdate,
    now_iso,
)
from app.seed import outcome_doc_id
from app.services import analytics, gemini_tasks, rag
from app.services import materials as materials_svc
from app.store import store

HEADERS = {"User-Agent": "PUCSmart-AcademicCuration/1.0 (mailto:contato@pucsmart.demo)"}
VALID_PURPOSES = {
    "atualizacao_conceito",
    "pesquisa_recente",
    "material_complementar",
    "aplicacao_pratica",
    "reforco_pedagogico",
    "possivel_desatualizacao",
}
PEER_REVIEWED_TYPES = {"article", "journal-article", "proceedings-article", "review"}


def _norm_title(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()


def _norm_doi(doi: str | None) -> str | None:
    if not doi:
        return None
    d = doi.strip().lower()
    d = re.sub(r"^https?://(dx\.)?doi\.org/", "", d)
    return d or None


def _reconstruct_abstract(inv: dict[str, list[int]] | None) -> str:
    if not inv:
        return ""
    words: dict[int, str] = {}
    for word, positions in inv.items():
        for pos in positions:
            words[pos] = word
    text = " ".join(words[k] for k in sorted(words))
    return text if len(text) <= 5000 else text[:5000].rsplit(" ", 1)[0] + "…"


def _clean_xml(text: str | None) -> str:
    if not text:
        return ""
    cleaned = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", text)).strip()
    return cleaned if len(cleaned) <= 5000 else cleaned[:5000].rsplit(" ", 1)[0] + "…"


def search_openalex(query: str, rows: int = 6) -> list[dict[str, Any]]:
    r = httpx.get(
        "https://api.openalex.org/works",
        params={"search": query, "per-page": rows, "sort": "relevance_score:desc"},
        headers=HEADERS,
        timeout=8.0,
    )
    r.raise_for_status()
    out: list[dict[str, Any]] = []
    for w in r.json().get("results", []):
        title = (w.get("title") or "").strip()
        if not title:
            continue
        doi = _norm_doi(w.get("doi"))
        loc = w.get("primary_location") or {}
        source_obj = loc.get("source") or {}
        best_oa = w.get("best_oa_location") or {}
        oa_info = w.get("open_access") or {}
        url = loc.get("landing_page_url") or oa_info.get("oa_url") or (f"https://doi.org/{doi}" if doi else w.get("id"))
        if not url:
            continue
        authors = ", ".join(
            (a.get("author") or {}).get("display_name", "")
            for a in (w.get("authorships") or [])[:4]
            if (a.get("author") or {}).get("display_name")
        ) or "Autor não informado"
        wtype = w.get("type") or "article"
        is_peer = wtype in PEER_REVIEWED_TYPES and bool(source_obj.get("display_name"))
        type_label = (
            "Preprint"
            if wtype == "preprint"
            else "Artigo científico (revisado por pares)"
            if is_peer
            else "Publicação acadêmica"
        )
        abstract = _reconstruct_abstract(w.get("abstract_inverted_index"))
        out.append({
            "title": title,
            "authors": authors,
            "published_date": w.get("publication_date") or str(w.get("publication_year") or "s.d."),
            "year": w.get("publication_year"),
            "material_type": type_label,
            "source_name": source_obj.get("display_name") or "OpenAlex",
            "source_api": "openalex",
            "language": (w.get("language") or "en")[:10],
            "peer_reviewed": is_peer,
            "open_access": bool(oa_info.get("is_oa")),
            "abstract_only": True,
            "summary": abstract or "Resumo não disponibilizado pela base de origem; consulte a publicação oficial.",
            "url": url,
            "doi": doi,
            "pdf_url": best_oa.get("pdf_url") or loc.get("pdf_url"),
        })
    return out


def search_crossref(query: str, rows: int = 5) -> list[dict[str, Any]]:
    r = httpx.get(
        "https://api.crossref.org/works",
        params={"query": query, "rows": rows},
        headers=HEADERS,
        timeout=8.0,
    )
    r.raise_for_status()
    out: list[dict[str, Any]] = []
    for it in (r.json().get("message") or {}).get("items", []):
        titles = it.get("title") or []
        title = (titles[0] if titles else "").strip()
        if not title:
            continue
        doi = _norm_doi(it.get("DOI"))
        url = it.get("URL") or (f"https://doi.org/{doi}" if doi else "")
        if not url:
            continue
        authors = ", ".join(
            f"{a.get('given', '')} {a.get('family', '')}".strip()
            for a in (it.get("author") or [])[:4]
            if a.get("family") or a.get("given")
        ) or (it.get("publisher") or "Autor não informado")
        date_parts = (
            (it.get("published-online") or {}).get("date-parts")
            or (it.get("published-print") or {}).get("date-parts")
            or (it.get("created") or {}).get("date-parts")
            or [[None]]
        )[0]
        year = date_parts[0] if date_parts else None
        pub_date = "-".join(str(x) for x in date_parts if x is not None) or "s.d."
        ctype = it.get("type") or "journal-article"
        is_peer = ctype in PEER_REVIEWED_TYPES
        sources = it.get("container-title") or []
        source_name = sources[0] if sources else (it.get("publisher") or "Crossref")
        pdf_link = next(
            (lk.get("URL") for lk in (it.get("link") or []) if "pdf" in (lk.get("content-type") or "").lower()),
            None,
        )
        out.append({
            "title": title,
            "authors": authors,
            "published_date": pub_date,
            "year": year,
            "material_type": "Artigo científico (revisado por pares)" if is_peer else "Publicação acadêmica",
            "source_name": source_name,
            "source_api": "crossref",
            "language": (it.get("language") or "en")[:10],
            "peer_reviewed": is_peer,
            "open_access": bool(pdf_link),
            "abstract_only": True,
            "summary": _clean_xml(it.get("abstract")) or "Resumo não disponibilizado pela base de origem; consulte a publicação oficial.",
            "url": url,
            "doi": doi,
            "pdf_url": pdf_link,
        })
    return out


def list_for(discipline_id: str) -> list[CurationRecommendation]:
    rows = store().where("curation_items", discipline_id=discipline_id)
    rows.sort(key=lambda x: x.get("created_at", ""), reverse=True)
    return [CurationRecommendation(**r) for r in rows]


def search_and_curate(
    discipline: dict,
    *,
    outcome_id: str | None = None,
    query: str | None = None,
) -> CurationSearchResponse:
    did = discipline["discipline_id"]
    s = store()
    outcomes = sorted(s.where("learning_outcomes", discipline_id=did), key=lambda o: o.get("order", 0))
    if outcome_id and not any(o["outcome_id"] == outcome_id for o in outcomes):
        raise HTTPException(400, f"{outcome_id} não existe nesta disciplina.")

    # Analisa dificuldades reais da turma (EXCLUSIVAMENTE simulados publicados pelo professor)
    an = analytics.discipline_analytics(did, outcome_id, None)
    weak_topics = [t for t in an.topics if t.error_rate >= 25.0][:3]

    queries: list[tuple[str, bool]] = []  # (termo, driven_by_difficulty)
    if query and query.strip():
        queries.append((query.strip(), False))
    for wt in weak_topics[:2]:
        queries.append((f"{wt.name} {discipline['name']}", True))
    if not queries:
        scoped_outcomes = [o for o in outcomes if not outcome_id or o["outcome_id"] == outcome_id]
        for o in scoped_outcomes[:2]:
            queries.append((f"{o['name']} {discipline['name']}", False))
        if not queries:
            queries.append((discipline["name"], False))

    existing = list_for(did)
    seen_dois = {_norm_doi(e.doi) for e in existing if e.doi}
    seen_titles = {_norm_title(e.title) for e in existing}

    candidates: dict[str, dict[str, Any]] = {}
    warnings: list[str] = []
    sources_checked: list[str] = []

    for q_text, is_diff in queries[:3]:
        for source_label, fn in (("OpenAlex", search_openalex), ("Crossref", search_crossref)):
            if source_label not in sources_checked:
                sources_checked.append(source_label)
            try:
                items = fn(q_text)
            except Exception as e:  # noqa: BLE001 — degrada graciosamente se uma API externa falhar
                warnings.append(f"Fonte {source_label} indisponível para '{q_text}': {type(e).__name__}.")
                continue
            for item in items:
                d = _norm_doi(item.get("doi"))
                nt = _norm_title(item["title"])
                if (d and d in seen_dois) or nt in seen_titles:
                    continue
                if d:
                    seen_dois.add(d)
                seen_titles.add(nt)
                cid = "cand_" + str(len(candidates) + 1)
                item["candidate_id"] = cid
                item["driven_by_difficulty"] = is_diff
                candidates[cid] = item

    if not candidates:
        return CurationSearchResponse(
            recommendations=[],
            searched_queries=[q for q, _ in queries],
            sources_checked=sources_checked,
            warnings=warnings or ["Nenhum novo material externo encontrado para os termos pesquisados."],
        )

    # Prepara contexto resumido dos materiais atuais autorizados
    chunks = rag.scope_chunks(did, outcome_id)[:12]
    mats_summary = "\n".join(f"- {c['filename']} (p.{c['page_number']}): {c['text'][:220]}" for c in chunks[:6])
    outcomes_text = "\n".join(f"- {o['outcome_id']}: {o['name']} ({o.get('description', '')})" for o in outcomes)
    weak_text = "\n".join(f"- {t.name}: {t.error_rate}% de erro em {t.answered} respostas" for t in weak_topics)

    import json
    cand_payload = [
        {
            "candidate_id": cid,
            "title": c["title"],
            "authors": c["authors"],
            "year": c["year"],
            "material_type": c["material_type"],
            "source_name": c["source_name"],
            "open_access": c["open_access"],
            "peer_reviewed": c["peer_reviewed"],
            "abstract_only": c["abstract_only"],
            "driven_by_difficulty": c["driven_by_difficulty"],
            "summary": c["summary"][:1600],
        }
        for cid, c in list(candidates.items())[:10]
    ]

    gen = gemini_tasks.curate_academic_materials(
        discipline_name=discipline["name"],
        outcomes_text=outcomes_text,
        weak_topics_text=weak_text,
        materials_summary=mats_summary,
        candidates_json=json.dumps(cand_payload, ensure_ascii=False),
    )

    valid_outcomes = {o["outcome_id"] for o in outcomes}
    created: list[CurationRecommendation] = []
    for g in gen.items:
        cand = candidates.get(g.candidate_id)
        if not cand:
            continue
        purpose: CurationPurpose = (
            g.purpose if g.purpose in VALID_PURPOSES else ("reforco_pedagogico" if cand["driven_by_difficulty"] else "material_complementar")
        )
        oid = g.outcome_id if g.outcome_id in valid_outcomes else outcome_id
        rec = CurationRecommendation(
            recommendation_id="cur_" + uuid.uuid4().hex[:10],
            discipline_id=did,
            outcome_id=oid,
            topic=g.topic.strip() or (weak_topics[0].name if weak_topics else discipline["name"]),
            title=cand["title"],
            authors=cand["authors"],
            published_date=cand["published_date"],
            year=cand["year"],
            material_type=cand["material_type"],
            source_name=cand["source_name"],
            source_api=cand["source_api"],
            language=cand["language"],
            peer_reviewed=cand["peer_reviewed"],
            open_access=cand["open_access"],
            abstract_only=cand["abstract_only"],
            summary=g.concise_summary.strip() or cand["summary"],
            justification=g.justification.strip(),
            classroom_application=g.classroom_application.strip(),
            relation_to_current_materials=g.relation_to_current_materials.strip(),
            divergence_note=g.divergence_note.strip() if g.divergence_note and g.divergence_note.strip() else None,
            purpose=purpose,
            driven_by_difficulty=cand["driven_by_difficulty"],
            url=cand["url"],
            doi=cand["doi"],
            pdf_url=cand["pdf_url"],
            status="new",
        )
        s.put("curation_items", rec.recommendation_id, rec.model_dump())
        created.append(rec)

    return CurationSearchResponse(
        recommendations=created,
        searched_queries=[q for q, _ in queries],
        sources_checked=sources_checked,
        warnings=warnings,
    )


def _download_open_pdf(rec: CurationRecommendation) -> tuple[str, bytes]:
    if not rec.open_access or not rec.pdf_url:
        raise HTTPException(
            400,
            "Este material não possui PDF em acesso aberto para incorporação automática (respeito a direitos autorais). "
            "Acesse a fonte original e, se tiver permissão, publique o PDF manualmente na aba Módulos.",
        )
    try:
        r = httpx.get(rec.pdf_url, headers=HEADERS, follow_redirects=True, timeout=15.0)
        r.raise_for_status()
        data = r.content
    except Exception as e:  # noqa: BLE001
        raise HTTPException(
            502,
            f"Não foi possível baixar o PDF da fonte externa ({type(e).__name__}). Tente acessar o link oficial.",
        ) from e
    if not data.startswith(b"%PDF"):
        raise HTTPException(
            400,
            "O link externo não retornou um arquivo PDF válido para indexação automática. "
            "Baixe o arquivo na fonte original e publique-o na aba Módulos.",
        )
    safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", rec.title)[:60].strip("_") or "artigo"
    return f"{safe}.pdf", data


def apply_action(
    discipline_id: str,
    recommendation_id: str,
    action: str,
    outcome_id: str | None = None,
) -> CurationRecommendation:
    s = store()
    raw = s.get("curation_items", recommendation_id)
    if not raw or raw.get("discipline_id") != discipline_id:
        raise HTTPException(404, "Recomendação não encontrada nesta disciplina.")

    rec = CurationRecommendation(**raw)
    now = now_iso()

    if action == "save":
        rec.status = "saved"
    elif action == "discard":
        rec.status = "discarded"
    elif action == "restore":
        rec.status = "new"
    elif action == "approve":
        rec.status = "approved"
        rec.approved_at = rec.approved_at or now
        if outcome_id:
            if not s.get("learning_outcomes", outcome_doc_id(discipline_id, outcome_id)):
                raise HTTPException(400, f"{outcome_id} não existe nesta disciplina.")
            rec.outcome_id = outcome_id
    elif action in ("add_to_modules", "authorize_ai"):
        target_oid = outcome_id or rec.outcome_id
        if target_oid and not s.get("learning_outcomes", outcome_doc_id(discipline_id, target_oid)):
            raise HTTPException(400, f"{target_oid} não existe nesta disciplina.")
        if not target_oid:
            raise HTTPException(400, "Selecione um Resultado de Aprendizagem (RA) para adicionar aos Módulos.")
        rec.outcome_id = target_oid
        rec.approved_at = rec.approved_at or now

        want_ai = action == "authorize_ai"
        if rec.incorporated_material_id:
            materials_svc.update_material(
                discipline_id,
                rec.incorporated_material_id,
                MaterialUpdate(outcome_id=target_oid, ai_enabled=want_ai),
            )
            rec.ai_authorized = want_ai
        else:
            fname, pdf_bytes = _download_open_pdf(rec)
            ingested = materials_svc.ingest(
                discipline_id,
                target_oid,
                [(fname, pdf_bytes)],
                module_id=f"MOD-{target_oid}",
                ai_enabled=want_ai,
            )
            rec.incorporated_material_id = ingested[0].material_id
            rec.ai_authorized = want_ai
        rec.status = "incorporated"
    else:
        raise HTTPException(400, "Ação de curadoria inválida.")

    rec.updated_at = now
    s.put("curation_items", recommendation_id, rec.model_dump())
    return rec
