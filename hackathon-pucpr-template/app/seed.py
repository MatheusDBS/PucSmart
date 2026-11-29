"""Dados demonstrativos 100% fictícios. Todos marcados com demo=True.

Recriados só quando a coleção `disciplines` está vazia (SEED_DEMO_DATA=true).
"""

from __future__ import annotations

from app.store import Store

PROFESSORS = [
    {"professor_id": "P001", "name": "Prof. Demo Silva", "discipline_ids": ["DP-6A", "BD-4B"], "demo": True},
]

DISCIPLINES = [
    {
        "discipline_id": "DP-6A", "name": "Design Patterns", "class_name": "Turma 6º A", "term": "2026/2",
        "professor_id": "P001", "professor_name": "Prof. Demo Silva",
        "description": "Padrões de projeto orientados a objetos.", "demo": True,
    },
    {
        "discipline_id": "BD-4B", "name": "Banco de Dados", "class_name": "Turma 4º B", "term": "2026/2",
        "professor_id": "P001", "professor_name": "Prof. Demo Silva",
        "description": "Modelagem relacional e SQL.", "demo": True,
    },
]

OUTCOMES = [
    {"outcome_id": "RA1", "discipline_id": "DP-6A", "name": "Padrões criacionais e SOLID",
     "description": "Fundamentos de OO, SOLID, Factory Method, Singleton.", "order": 1, "demo": True},
    {"outcome_id": "RA2", "discipline_id": "DP-6A", "name": "Padrões comportamentais",
     "description": "Strategy, State, Observer.", "order": 2, "demo": True},
    {"outcome_id": "RA1", "discipline_id": "BD-4B", "name": "Modelagem e normalização",
     "description": "Modelo ER e formas normais.", "order": 1, "demo": True},
    {"outcome_id": "RA2", "discipline_id": "BD-4B", "name": "SQL",
     "description": "Consultas, junções e agregações.", "order": 2, "demo": True},
]

STUDENTS = [
    {"ra": "20260001", "name": "Maria Souza", "discipline_ids": ["DP-6A", "BD-4B"], "demo": True},
    {"ra": "20260002", "name": "Lucas Ferreira", "discipline_ids": ["DP-6A"], "demo": True},
    {"ra": "20260003", "name": "Ana Clara Lima", "discipline_ids": ["DP-6A"], "demo": True},
    {"ra": "00260004", "name": "Pedro Almeida", "discipline_ids": ["BD-4B"], "demo": True},  # zero à esquerda
]


def outcome_doc_id(discipline_id: str, outcome_id: str) -> str:
    return f"{discipline_id}:{outcome_id}"


def seed_if_empty(s: Store) -> bool:
    if s.where("disciplines"):
        return False
    for p in PROFESSORS:
        s.put("professors", p["professor_id"], p)
    for d in DISCIPLINES:
        s.put("disciplines", d["discipline_id"], d)
    for o in OUTCOMES:
        s.put("learning_outcomes", outcome_doc_id(o["discipline_id"], o["outcome_id"]), o)
    for st in STUDENTS:
        s.put("students", st["ra"], st)
    return True
