# Arquitetura — PUC Smart

## Visão geral
```
Navegador (React SPA)  ──/api──▶  FastAPI (app/)  ──▶ app/ia.py ──▶ Vertex AI Gemini (rótulo participante)
                                       │
                                       ├──▶ Store  : Firestore      | local JSON (saida/db.json)
                                       └──▶ Blob   : Cloud Storage  | disco (saida/uploads/)
```
Um único serviço Cloud Run: o FastAPI serve a API **e** o build do frontend (`public/`). Sem microserviços.

## Decisões
| # | Decisão | Motivo |
|---|---|---|
| D1 | Manter o backend do template em `app/` (Python 3.12+, FastAPI, `app/ia.py`) em vez de criar `backend/` | O template exige um único módulo de IA com rótulo `participante` e os comandos do `AGENTS.md` apontam para `app.server`. |
| D2 | Frontend React + TS + Vite + Tailwind v4 em `frontend/`, build para `public/` | Stack pedida; um só deploy. Em dev o Vite (5173) faz proxy de `/api` para 8000. |
| D3 | Persistência com interface mínima `Store` (get/put/delete/where) e duas implementações: `FirestoreStore` e `LocalStore` | Permite desenvolver/testar sem credenciais GCP; em produção `DATA_BACKEND=firestore`. Não é mock: LocalStore persiste em disco e é declarado no `/api/health`. |
| D4 | Arquivos com interface `Blob` (`GcsBlob` / `LocalBlob`), bucket privado, PDF servido por proxy autenticado do backend | Requisito de não expor bucket; evita URLs assinadas (precisam de chave de conta de serviço). |
| D5 | Recuperação **lexical (BM25) por chunk** como padrão; embeddings como melhoria opcional | Nenhum modelo de embedding está na lista liberada do evento (`ia.MODELOS`); chamadas fora da lista são bloqueadas pela política da organização. BM25 em memória por disciplina é suficiente para dezenas de PDFs e não gasta crédito. Se um modelo de embedding for liberado, `rag.py` troca o ranker sem mudar contrato. |
| D6 | Modelo devolve só `chunk_id`s; backend monta `Reference` | Elimina páginas/arquivos inventados. Chunks citados fora do conjunto recuperado são descartados. |
| D7 | Limiar de evidência: score BM25 mínimo + o modelo devolve `grounded:false` quando não há suporte | Recusa dupla (recuperação e geração). |
| D8 | Tópicos canônicos por disciplina (`topics`), criados na ingestão/geração; o schema de saída do Gemini usa `enum` com os `topic_id` existentes | Evita "Observer" vs "Padrão Observer" duplicado no dashboard. |
| D9 | Resposta por questão travada no servidor (`POST /quiz/{id}/answer`) | O Figma mostra feedback imediato por questão; travar a resposta antes de revelar o gabarito cumpre "gabarito só após responder". |
| D10 | Tentativa idempotente: `attempt_id = hash(quiz_id, ra)` | Duplo clique / reenvio não conta duas vezes. |
| D11 | `quiz_type ∈ {regular, private_review}` filtrado **na consulta** de analytics e integração | Revisão privada nunca entra no coletivo. |
| D12 | Visualizador de PDF = visualizador nativo do navegador em `<iframe src="/api/materials/{id}/view?ra=…#page=N">` | Zero dependência; Chrome/Edge respeitam `#page=`. pdf.js fica como melhoria se precisarmos destacar trecho. |
| D13 | Sem WebSocket: dashboard refaz `GET analytics` após submissão e a cada 15 s na aba Relatório | Requisito permite polling. |
| D14 | Limite de IA: token bucket em memória por RA/IP (`AI_RATE_LIMIT_PER_MIN`) + `max_output_tokens` + `thinking_level="LOW"` | Créditos do evento são limitados. |
| D15 | Python local via `.venv` (pip) quando `uv` não está instalado; dependências declaradas no `pyproject.toml` | Máquina de dev sem `uv`; `uv sync` continua funcionando. |

## Módulos do backend (dono por frente)
| Arquivo | Responsabilidade | Frente |
|---|---|---|
| `app/ia.py` | **Único** acesso ao Gemini (não alterar o contrato do rótulo) | A |
| `app/config.py` | Variáveis de ambiente | C |
| `app/models.py` | Contratos Pydantic (compartilhado — mudança avisada) | todos |
| `app/store.py` | Store local/Firestore | C |
| `app/blob.py` | Blob local/GCS | C |
| `app/seed.py` | Dados demo fictícios | C |
| `app/deps.py` | Validação de vínculo aluno↔disciplina, erros comuns | C |
| `app/services/pdf.py` | PyMuPDF: páginas → texto → chunks | A |
| `app/services/rag.py` | Índice BM25 por disciplina, recuperação, limiar, montagem de `Reference` | A |
| `app/services/gemini_tasks.py` | Prompts, schemas de saída, chamadas via `ia.py`, validação | A |
| `app/services/quiz.py` | Correção, tentativas, idempotência, revisão adaptativa | C |
| `app/services/analytics.py` | Indicadores determinísticos | C |
| `app/routes/*.py` | Rotas finas (validação → serviço) | dono do serviço |

## Pipeline RAG
1. **Ingestão** (`POST materials`): valida extensão/MIME/magic `%PDF`, tamanho; grava blob em
   `disciplines/{id}/materials/{material_id}.pdf`; cria `materials` (`processing`); PyMuPDF extrai texto por página
   (página 1-based); chunks de ~900 caracteres com sobreposição de 150, sem cruzar páginas;
   `chunk_id = {material_id}-P{page:02d}-C{n:02d}`; grava `chunks`; status `ready` ou `no_text` (sem texto extraível).
   Processamento síncrono na requisição (PDFs pequenos) — simples e suficiente no MVP.
2. **Recuperação**: valida vínculo; carrega chunks `ready` da disciplina (cache em memória invalidado por upload/delete);
   BM25 com normalização (minúsculas, sem acento, stopwords pt); top-k = 8; filtro opcional por `outcome_id`/`material_ids`.
3. **Geração**: system instruction fixa (regras da seção 10 do prompt-mestre) + parâmetros do professor como dados +
   chunks delimitados `<chunk id="…">…</chunk>`; `response_mime_type="application/json"` + `response_schema`.
4. **Validação**: Pydantic no JSON; `chunk_id`s ∈ recuperados ∧ mesma disciplina; referências montadas do Store;
   resposta sem referência válida → recusa. Malformado → 1 nova tentativa → 502.
5. **Resumos completos de documento**: percorre **todos** os chunks do(s) material(is) em ordem (map por blocos de páginas
   → reduce), em vez de top-k, para garantir cobertura.

## Coleções (Firestore / LocalStore)
`students`, `professors`, `disciplines`, `learning_outcomes`, `materials`, `chunks`, `topics`,
`pedagogical_settings`, `quizzes`, `quiz_answers` (respostas travadas, id `{quiz_id}:{ra}:{question_id}`),
`quiz_attempts`, `summaries`, `chats`. Campos conforme o prompt-mestre + `outcome_id` em materials/chunks/quizzes
e `demo: true` nos registros semeados. Embeddings: campo `embedding` reservado em `chunks` (vazio com BM25).

## Variáveis de ambiente
Ver `.env.example`. Principais: `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION`, `MODELO_TEXTO`, `DATA_BACKEND`,
`FIRESTORE_DATABASE`, `STORAGE_BACKEND`, `GCS_BUCKET`, `LOCAL_DATA_DIR`, `MAX_PDF_MB`, `MAX_PDFS_PER_UPLOAD`,
`AI_RATE_LIMIT_PER_MIN`, `SEED_DEMO_DATA`.

## Deploy (Cloud Run)
Dockerfile multi-stage: Node build do `frontend/` → `public/`; Python 3.12 slim com dependências; `uvicorn app.server:app
--host 0.0.0.0 --port $PORT`. Conta de serviço do Cloud Run com `roles/datastore.user`, `roles/storage.objectAdmin`
(no bucket) e `roles/aiplatform.user`. O rótulo `participante` usa o e-mail da conta de serviço (o `ia.conta()` já lê
`service_account_email`). Confirmar com a organização se isso é aceito no evento.

## Limitações conhecidas (demo)
- RA mockado sem senha; professor sem autenticação. Não usar com dados reais.
- LTI 1.3 / SSO / Canvas: não implementados; o contrato REST `/api/v1/...` demonstra a integração pretendida.
- BM25 não entende sinônimos tão bem quanto embeddings.
- Limite de taxa em memória (por instância do Cloud Run).
