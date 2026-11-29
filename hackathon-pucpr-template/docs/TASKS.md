# Checklist de implementação

Frentes: **A** = backend de IA · **B** = frontend · **C** = dados/infra. Cada tarefa lista dependências (`←`).
Marque `[x]` só depois de testar. Contratos em `docs/API.md`.

## Etapa 0 — Fundação (feita nesta etapa)
- [x] Docs: PROJECT, API, ARCHITECTURE, TASKS
- [x] Backend: config, Store local/Firestore, Blob local/GCS, seed demo, rotas com contrato (stubs 501)
- [x] Implementados: health, alunos/disciplinas/RAs, listagem de materiais, parâmetros GET/PUT
- [x] Frontend: Vite+React+TS+Tailwind, shell do Figma (trilho, navegação, cabeçalho, alternador, abas), entrada por RA,
      rotas de aluno e professor com placeholders, cliente HTTP e tipos
- [x] Testes pytest básicos; build do frontend servido pelo FastAPI

## P0 — Fluxo indispensável
> Etapa 2 (28/11): itens 2–12 implementados e testados (21 pytest + navegador). A geração real pelo Gemini **não**
> foi exercitada (sem credenciais na máquina): o fluxo foi validado com o gerador substituído nos testes. Rodar o item 1
> e gerar um simulado real antes da demonstração.
| # | Tarefa | Frente | ← |
|---|---|---|---|
| 1 | [ ] Configurar GCP: projeto, Firestore (modo nativo), bucket privado, ADC (`gcloud auth application-default login`), rodar `python -m app.verificar` | C | — |
| 2 | [x] `services/pdf.py`: validação PDF, extração por página, chunking, status `no_text` | A | — |
| 3 | [x] `POST/DELETE materials` + `GET materials/{id}/view` (proxy do blob, checa vínculo) | C | 2 |
| 4 | [x] `services/rag.py`: BM25 por disciplina com cache, filtro por RA/material, limiar de evidência, `build_reference` | A | 2 |
| 5 | [x] `services/gemini_tasks.py`: system instruction, schemas, chamada via `ia.py`, retry 1x, validação de chunk_ids | A | 4 |
| 6 | [x] Topics canônicos (`topics`) + geração de simulado `POST /ai/quiz` (enum de topic_id, 4 alternativas, gabarito só no servidor) | A | 5 |
| 7 | [x] `services/quiz.py`: `answer` (travar), `submit` idempotente, `GET quizzes`, `GET quizzes/{id}` | C | 6 |
| 8 | [x] `services/analytics.py`: indicadores (somente regular), severidade, low_sample, por questão e por aluno | C | 7 |
| 9 | [x] `/api/v1/performance/...` (aluno e disciplina) | C | 8 |
| 10 | [x] Front professor: Gerenciar RAs + Gerenciar Materiais (upload por RA, status, remover) | B | 3 |
| 11 | [x] Front aluno: Simulados (lista por RA, gerar por RA/PDF, responder com feedback, anterior/próxima, resultado) | B | 7 |
| 12 | [x] Front professor: Relatório (filtro RA/simulado, KPIs, curva de erro Recharts, tabela alunos, polling 15 s) | B | 8 |

## P1 — Completar o MVP
> Etapa 3 (28/11): itens 13–20 implementados; 30 pytest com o Gemini substituído e telas conferidas no navegador
> (recusa fora do escopo funciona sem IA; com IA, sem credenciais, aparece "IA indisponível"). Validar prompts com o
> Gemini real depois do item 1.
| # | Tarefa | Frente | ← |
|---|---|---|---|
| 13 | [x] `POST /ai/chat` + histórico (`chats`) + recusa padrão | A | 5 |
| 14 | [x] Front ChatBot: conversa, chips de citação, painel "Fonte Verificada", sugestões, histórico, recusa | B | 13 |
| 15 | [x] `POST /ai/summary` (cobertura completa por RA/PDF, map-reduce) + histórico + cache por hash(materiais+settings) | A | 5 |
| 16 | [x] Front Revisões: escopo RA/PDF, seções com citações, "Tirar dúvida no ChatBot", histórico, "Praticar no Simulado" | B | 15 |
| 17 | [x] Front Parâmetros (formato dos resumos, tom, observações) e aba Simulados do professor (nível, formato, quantidade, gerar por RA, curadoria somente leitura com % erro) | B | 6, 8 |
| 18 | [x] `POST /insight` (números do backend → Gemini → validação de números citados, aviso de amostra) + card "Insights da IA" | A+B | 8 |
| 19 | [x] `POST /quiz/{id}/review` (private_review) + botão "Revisar meus erros" + teste de exclusão nos indicadores | A+C+B | 7, 8 |
| 20 | [x] Visualizador: chip de citação abre `iframe …/view#page=N` com trecho destacado ao lado | B | 3 |

## P2 — Entrega
| # | Tarefa | Frente | ← |
|---|---|---|---|
| 21 | [ ] Estados: loading, processando PDF, gerando IA, erro de conexão, vazio, sem evidência, sucesso, 429/503 | B | — |
| 22 | [x] Testes de integração (lista abaixo) | todos | P0/P1 |
| 23 | [x] Dockerfile multi-stage + deploy Cloud Run + conta de serviço (Dockerfile pronto; deploy depende de permissão no projeto GCP) | C | 1 |
| 24 | [x] README (rodar, deploy, limitações) | C | 23 |
| 25 | [x] PDFs de demonstração autorizados/fictícios + dados demo marcados + ensaio do roteiro (docs/PROJECT.md §8) | todos | tudo |

## Testes obrigatórios (P2-22)
- [x] PDF inválido → 400 · PDF sem texto → `no_text` · disciplina sem materiais → estado vazio
- [x] RA inexistente → 404 · aluno acessando outra disciplina → 403 (materiais, view, chat, quiz)
- [x] Pergunta sem evidência → recusa padrão · referência a chunk inválido → descartada
- [x] JSON malformado do Gemini → retry → 502 · Gemini indisponível → 503 com mensagem · rate limit → 429
- [x] Submissão duplicada → mesmo resultado, `duplicate:true`, analytics inalterado
- [x] Revisão privada → analytics e `/api/v1/...` inalterados (tentativa private_review forçada no teste)
- [x] Backend fora do ar → front mostra erro de conexão

## Regras de colaboração
- Uma branch por frente (`frente-a-ia`, `frente-b-front`, `frente-c-dados`); merge frequente em `main`.
- Arquivos têm dono (ver ARCHITECTURE.md). `app/models.py`, `frontend/src/types/api.ts` e `docs/API.md`: avisar antes de mudar.
- Frontend: páginas em `frontend/src/pages/{student,teacher}/` — uma pessoa por página; componentes compartilhados em
  `frontend/src/components/`.
