"""Chat acadêmico restrito aos materiais (RF10). Recusa em duas camadas: recuperação e geração."""

from __future__ import annotations

import uuid

from fastapi import HTTPException

from app.models import ChatResponse, QuizChatContext, now_iso
from app.routes.pedagogy import load_settings
from app.services import gemini_tasks, rag
from app.store import store

MIN_COVERAGE = 0.34  # fração mínima dos termos da pergunta encontrada no melhor trecho
TOP_K = 8


def refusal_text() -> str:
    return f"{gemini_tasks.REFUSAL} {gemini_tasks.REFUSAL_HINT}"


def ask(*, ra: str, discipline: dict, question: str, conversation_id: str | None, outcome_id: str | None,
        quiz_context: QuizChatContext | None = None) -> ChatResponse:
    did = discipline["discipline_id"]
    s = store()
    conv = None
    if conversation_id:
        conv = s.get("chats", conversation_id)
        if not conv or conv["student_ra"] != ra or conv["discipline_id"] != did:
            raise HTTPException(404, "Conversa não encontrada.")
    history = conv["messages"] if conv else []

    effective_outcome = outcome_id or (quiz_context.outcome_id if quiz_context else None)
    hits = rag.search(did, question, k=TOP_K, outcome_id=effective_outcome)
    has_evidence = bool(hits and max(h[2] for h in hits) >= MIN_COVERAGE)
    if quiz_context and not has_evidence:
        ctx_hits = rag.search(did, quiz_context.topic_name, k=TOP_K, outcome_id=effective_outcome)
        if ctx_hits and max(h[2] for h in ctx_hits) >= MIN_COVERAGE:
            hits = ctx_hits
            has_evidence = True
    answer, refs, grounded = refusal_text(), [], False
    if has_evidence:  # só chama a IA se há evidência mínima (poupa créditos)
        chunks = [h[0] for h in hits]
        gen = gemini_tasks.chat_answer(
            discipline_name=discipline["name"], question=question, chunks=chunks,
            cfg=load_settings(did), history=history, quiz_context=quiz_context,
        )
        refs = rag.resolve_references(did, gen.chunk_ids, {c["chunk_id"] for c in chunks})
        if gen.grounded and gen.answer.strip() and refs:
            answer, grounded = gen.answer.strip(), True
        else:
            refs = []

    now = now_iso()
    if not conv:
        conv = {"conversation_id": "c_" + uuid.uuid4().hex[:10], "student_ra": ra, "discipline_id": did,
                "title": question.strip()[:80], "messages": [], "created_at": now}
    conv["messages"] += [
        {"role": "user", "text": question.strip(), "references": [], "refusal": False, "at": now},
        {"role": "assistant", "text": answer, "references": [r.model_dump() for r in refs], "refusal": not grounded, "at": now},
    ]
    conv["messages"] = conv["messages"][-60:]
    conv["updated_at"] = now
    s.put("chats", conv["conversation_id"], conv)
    return ChatResponse(conversation_id=conv["conversation_id"], answer=answer, grounded=grounded,
                        refusal=not grounded, references=refs)


def history(ra: str, discipline_id: str) -> list[dict]:
    convs = [c for c in store().where("chats", student_ra=ra) if c["discipline_id"] == discipline_id]
    out = [{k: c[k] for k in ("conversation_id", "title", "messages")} | {"updated_at": c.get("updated_at")} for c in convs]
    return sorted(out, key=lambda c: c["updated_at"] or "", reverse=True)
