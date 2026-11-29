# Contrato da API — PUC Smart

Base: `/api`. JSON UTF-8. Swagger vivo em `http://localhost:8000/docs` (os modelos Pydantic em `app/models.py` são
a fonte de verdade; os tipos TypeScript espelho estão em `frontend/src/types/api.ts`).
**Mudou um contrato? Avise a equipe antes, atualize os três: este arquivo, `app/models.py` e `api.ts`.**

Legenda: ✅ implementado e testado (as chamadas reais ao Gemini ainda não foram exercitadas sem credenciais GCP).

## Convenções
- Erros: `{"detail": "mensagem em pt-BR"}` com 400 (entrada inválida), 403 (aluno sem vínculo / disciplina errada),
  404 (não existe), 409 (conflito/duplicado), 413 (arquivo grande), 422 (validação), 429 (limite de IA),
  501 (não implementado), 502 (falha/resposta inválida do Gemini), 503 (IA indisponível).
- Nunca há resposta "fake" silenciosa: falha de IA vira 502/503.
- `ra` (matrícula) é sempre **string**. `outcome_id` é o Resultado de Aprendizagem (`"RA1"`).
- Datas: ISO 8601 UTC.
- Identificação demo: o aluno envia `ra` no corpo/rota; o professor é implícito (demo, sem auth). Ver limitações.

## Tipos compartilhados

```jsonc
// Reference — sempre montada pelo backend a partir do chunk persistido
{ "document_id": "DOC001", "filename": "Aula_03.pdf", "page": 12, "chunk_id": "DOC001-P12-C01",
  "excerpt": "Trecho original…", "viewer_url": "/api/materials/DOC001/view#page=12" }
// o frontend acrescenta ?ra=<matrícula> antes do #page para o backend checar o vínculo

// Discipline
{ "discipline_id": "DP-6A", "name": "Design Patterns", "class_name": "Turma 6º A", "term": "2026/2",
  "professor_id": "P001", "professor_name": "Prof. Demo", "description": "…", "demo": true }

// LearningOutcome (RA = Resultado de Aprendizagem)
{ "outcome_id": "RA1", "discipline_id": "DP-6A", "name": "Padrões criacionais", "description": "…", "order": 1,
  "material_count": 2, "quiz_count": 1, "sync_status": "synced|indexing|empty|error" }

// Material
{ "material_id": "DOC001", "discipline_id": "DP-6A", "outcome_id": "RA1", "module_id": "MOD-RA1",
  "module_name": "Módulo 1", "ai_enabled": true, "filename": "Aula_02.pdf",
  "page_count": 24, "processing_status": "processing|ready|no_text|error", "error": null,
  "chunk_count": 40, "created_at": "…", "updated_at": null }

// PedagogicalSettings
{ "discipline_id": "DP-6A", "difficulty": "basico|intermediario|avancado",
  "question_style": "conceitual|pratico|estudo_de_caso|misto", "question_format": "multipla_escolha",
  "question_count": 5, "priority_topics": ["Observer"], "assessment_topics": ["Strategy"],
  "summary_tone": "neutro|didatico|formal", "summary_depth": "topicos_diretos|explicativo|mapa_conceitual",
  "custom_instructions": "texto livre", "updated_at": "…" }
```

## Saúde e identidade
| Método | Rota | Status | Descrição |
|---|---|---|---|
| GET | `/api/health` | ✅ | `{status:"ok", data_backend:"local|firestore", storage_backend:"local|gcs", model:"…"}` |
| GET | `/api/quem-sou` | ✅ | Conta Google + rótulo `participante` (do template; exige ADC) |

## Acadêmico
| Método | Rota | Status | Resposta |
|---|---|---|---|
| GET | `/api/students/{ra}` | ✅ | `{ra, name, discipline_ids}` · 404 RA inexistente |
| GET | `/api/students/{ra}/disciplines` | ✅ | `Discipline[]` vinculadas |
| GET | `/api/disciplines` | ✅ | `Discipline[]` (visão do professor demo) |
| GET | `/api/disciplines/{discipline_id}` | ✅ | `Discipline & {outcomes: LearningOutcome[], assessment_topics: string[]}`. Query opcional `ra` → 403 se não vinculado |
| GET | `/api/disciplines/{discipline_id}/outcomes` | ✅ | `LearningOutcome[]` com `material_count` e `quiz_count` |

## Materiais (RF01)
| Método | Rota | Status | Detalhes |
|---|---|---|---|
| POST | `/api/disciplines/{id}/materials` | ✅ | `multipart/form-data`: `files` (1..5 PDFs, ≤ 20 MB cada), `outcome_id?`, `module_id?`, `module_name?`, `ai_enabled?`. → `201 Material[]`. 400 não-PDF, 413 grande |
| GET | `/api/disciplines/{id}/materials` | ✅ | `Material[]`. Query `outcome_id` filtra; `ra` valida vínculo e filtra apenas `ai_enabled=true` |
| PATCH | `/api/disciplines/{id}/materials/{material_id}` | ✅ | `{outcome_id?, module_id?, module_name?, ai_enabled?}` → `Material` (vincula RA ou autoriza/desautoriza na IA sem reenviar) |
| PUT | `/api/disciplines/{id}/materials/{material_id}/file` | ✅ | `multipart/form-data`: `file` (PDF) → atualiza e reindexa material nos módulos |
| DELETE | `/api/disciplines/{id}/materials/{material_id}` | ✅ | Remove arquivo, metadados e chunks → `204` |
| GET | `/api/materials/{material_id}/view?ra=` | ✅ | Stream do PDF (`application/pdf`, inline) após checar vínculo. Bucket **privado**; o backend faz proxy |

## Parâmetros (RF02)
| Método | Rota | Status | Detalhes |
|---|---|---|---|
| GET | `/api/disciplines/{id}/settings` | ✅ | `PedagogicalSettings` (padrão se nunca salvo) |
| PUT | `/api/disciplines/{id}/settings` | ✅ | corpo `PedagogicalSettings` sem `discipline_id/updated_at` → salvo |

## IA para o aluno
### POST `/api/ai/chat` (RF10) ✅
```jsonc
// req
{ "ra": "20260001", "discipline_id": "DP-6A", "question": "Diferença entre Strategy e State?",
  "conversation_id": null, "outcome_id": null }
// res
{ "conversation_id": "c_…", "answer": "texto em markdown simples", "grounded": true,
  "references": [Reference], "refusal": false }
// sem evidência → grounded:false, refusal:true, references:[], answer = mensagem padrão de recusa
```
`GET /api/students/{ra}/chats?discipline_id=` ✅ → `[{conversation_id, title, updated_at, messages:[{role, text, references, refusal, at}]}]`

Recusa = `REFUSAL` + " Verifique com o professor o conteúdo programado." Se nenhum trecho cobre ≥ 34% dos termos da pergunta, recusa **sem chamar a IA**.

### POST `/api/ai/summary` (RF11) ✅
```jsonc
// req: escopo = outcome (RA) OU material(is) OU tópico
{ "ra": "20260001", "discipline_id": "DP-6A", "outcome_id": "RA1", "material_ids": [], "topic": null }
// res
{ "summary_id": "s_…", "title": "Revisão Guiada — RA1", "scope_label": "RA1",
  "sections": [ { "heading": "Conceitos-chave",
                  "items": [ { "text": "Padrão Observer: …", "references": [Reference] } ] } ],
  "created_at": "…", "cached": false }
```
`GET /api/students/{ra}/summaries?discipline_id=&outcome_id=` ✅ → histórico (`summary_id, title, scope_label, outcome_id, material_ids, created_at, cited_documents`).
`GET /api/summaries/{summary_id}?ra=` ✅ → `SummaryResponse` (só do próprio aluno).
Cobertura: usa **todos** os trechos do escopo (map-reduce acima de ~60 mil caracteres). Cache por hash(trechos + formato/tom/observações do professor) → `cached:true`.

## Simulados
### Questão pública (nunca contém gabarito)
```jsonc
{ "question_id": "q_…", "topic_id": "DP-6A-T03", "topic_name": "Observer", "difficulty": "intermediario",
  "statement": "…", "options": [ {"key":"A","text":"…"}, {"key":"B","text":"…"}, {"key":"C","text":"…"}, {"key":"D","text":"…"} ] }
```
### Questão completa (persistida; vai ao aluno só após responder, e à curadoria do professor)
`QuestionPublic & { correct_option: "B", explanation: "…", references: [Reference] }`

| Método | Rota | Status | Detalhes |
|---|---|---|---|
| POST | `/api/ai/quiz` | ✅ | `{discipline_id, outcome_id?, material_ids?, ra?, question_count?, difficulty?}` → `Quiz` público `{quiz_id, quiz_type:"regular", title, outcome_id, questions: QuestionPublic[], created_by:"professor|student", created_at}`. Sem `ra` = gerado pelo professor (publicado para a turma) |
| GET | `/api/disciplines/{id}/quizzes?outcome_id=&ra=` | ✅ | Lista `QuizSummary {quiz_id, title, outcome_id, material_ids, quiz_type, created_by, question_count, difficulty, topics, attempts, avg_accuracy, my_status: not_started|in_progress|completed, my_accuracy, created_at}` (com `ra`, só regulares + revisões privadas **do próprio** aluno) |
| GET | `/api/quizzes/{quiz_id}?ra=` | ✅ | `QuizStudentView` = `Quiz` público + `answers: AnswerResult[]` (respostas já travadas) + `attempt_id` (se finalizado) |
| GET | `/api/quizzes/{quiz_id}/teacher` | ✅ | `TeacherQuiz {quiz_id, title, outcome_id, created_by, attempts, avg_accuracy, questions: QuestionFull & {answered, error_rate}}`. 403 para revisão privada |
| POST | `/api/quiz/{quiz_id}/answer` | ✅ | `{ra, question_id, selected_option}` → `{question_id, selected_option, correct, correct_option, explanation, references}`. Trava a resposta: reenviar outra alternativa → 409; reenviar a mesma → resposta idêntica (idempotente) |
| POST | `/api/quiz/submit` | ✅ | `{ra, quiz_id, answers?: [{question_id, selected_option}], client_attempt_id}` → `AttemptResult`. Finaliza usando respostas travadas (+ as enviadas ainda não travadas). Idempotente por `(quiz_id, ra)`: 2º envio devolve o mesmo resultado com `duplicate:true` |
| POST | `/api/quiz/{quiz_id}/review` | ✅ | `{ra}` → novo `Quiz` com `quiz_type:"private_review"`, `source_quiz_id`, focado nos tópicos errados (3–10 questões inéditas, dificuldade adaptada). 400 se a tentativa não existe ou não houve erros |
| GET | `/api/students/{ra}/adaptive-reviews?discipline_id=` | ✅ | `AdaptiveReviewsOverview`: revisões recomendadas, pendentes, concluídas, tópicos de atenção e evolução individual (privado do aluno) |

```jsonc
// AttemptResult
{ "attempt_id": "a_…", "quiz_id": "…", "quiz_type": "regular", "ra": "20260001", "discipline_id": "DP-6A",
  "correct_count": 3, "incorrect_count": 2, "accuracy": 60.0,
  "topic_results": [ {"topic_id":"DP-6A-T03","name":"Observer","answered":2,"correct":0,"error_rate":100.0} ],
  "questions": [QuestionFull & {"selected_option":"C","correct":false}],
  "weak_topics": ["DP-6A-T03"], "completed_at": "…", "duplicate": false }
```

## Professor — indicadores
### GET `/api/disciplines/{id}/analytics?outcome_id=&quiz_id=` ✅
Somente tentativas `regular`. Taxa de erro por tópico = incorretas / respostas válidas do tópico × 100.
```jsonc
{ "discipline_id": "DP-6A", "filters": {"outcome_id": "RA1", "quiz_id": null},
  "participants": 3, "enrolled": 3, "completed_quizzes": 5, "answers": 25,
  "accuracy": 64.0, "error_rate": 36.0,
  "topics": [ {"topic_id":"…","name":"Observer","answered":10,"incorrect":6,"error_rate":60.0,
               "severity":"critical|attention|ok","low_sample":false} ],          // ordenado por error_rate desc
  "questions": [ {"quiz_id":"…","question_id":"…","label":"Simulado RA1 — Questão 5","answered":8,"error_rate":62.5} ],
  "students": [ {"ra":"20260001","name":"Maria Souza","completed_quizzes":2,"accuracy":60.0,"main_difficulty":"Observer"} ],
  "critical_topic": {"topic_id":"…","name":"Observer","error_rate":60.0},
  "has_demo_data": true, "updated_at": "…" }
```
Severidade: `critical` > 50 %, `attention` 25–50 %, `ok` < 25 % (legenda do Figma). `low_sample` quando `answered < 10`.

### POST `/api/disciplines/{id}/insight` ✅
`{outcome_id?, quiz_id?}` → `{insights: [{title, text, topic_ids, material_refs: Reference[]}], sample_warning: string|null, based_on: {answers, participants}, generated_at}`.
O backend calcula os indicadores e envia ao Gemini apenas os números; números citados no texto são conferidos contra eles.

### Curadoria Acadêmica (Professor) ✅
- `GET /api/disciplines/{id}/curation` → `CurationRecommendation[]` (biblioteca persistida por disciplina, isolada dos alunos).
- `POST /api/disciplines/{id}/curation/search` → `{outcome_id?, query?}` → pesquisa real em OpenAlex e Crossref + análise IA → `CurationSearchResponse`.
- `PATCH /api/disciplines/{id}/curation/{recommendation_id}` → `{action: "save|discard|approve|add_to_modules|authorize_ai|restore", outcome_id?}` → `CurationRecommendation`. Incorporação nos Módulos/IA exige acesso aberto com PDF válido.

## Integração institucional (demo)
| Método | Rota | Status |
|---|---|---|
| GET | `/api/v1/performance/{ra}/{discipline_id}` | ✅ |
| GET | `/api/v1/disciplines/{discipline_id}/performance` | ✅ |

Resposta por aluno (somente `regular`):
```json
{ "ra": "20260001", "discipline_id": "DP-6A", "discipline_name": "Design Patterns",
  "completed_quizzes": 2, "total_questions": 10, "correct_answers": 6, "incorrect_answers": 4,
  "accuracy": 60.0, "error_rate": 40.0,
  "topics": [ {"topic_id": "DP-6A-T03", "name": "Observer", "answered": 5, "correct": 2, "error_rate": 60.0} ],
  "recommended_topics": ["Observer"], "assessment_type": "formative", "source": "PUCSmart", "integration_mode": "demo" }
```
Por disciplina: mesmos campos agregados + `participants`, sem lista de alunos identificados.
