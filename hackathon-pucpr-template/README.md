# PUC Smart — Hackathon IA PUCPR + Google (2026)

Camada de inteligência pedagógica sobre o AVA (Canvas). Transforma os PDFs disponibilizados pelo professor em caderno de estudo, ChatBot fundamentado com citações clicáveis, Revisões (resumos), Simulados formativos, revisão adaptativa de erros ("Revisar meus erros") e radar pedagógico (curva de erro + Insights da IA + API institucional demo).

Documentação completa:
- [Contexto e escopo](docs/PROJECT.md)
- [Contrato da API](docs/API.md)
- [Arquitetura](docs/ARCHITECTURE.md)
- [Checklist de tarefas](docs/TASKS.md)
- [Diário de decisões](DIARIO.md)

---

## Como rodar localmente

### Pré-requisitos
- Python 3.12+ (`.venv` ou `uv`)
- Node.js 20+ (para o frontend em `frontend/`)
- [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) (`gcloud`) com a conta do hackathon autenticada:
  ```bash
  gcloud auth application-default login
  ```

### 1. Configurar ambiente e verificar Gemini
```bash
cp .env.example .env
# Com .venv:
py -3.13 -m venv .venv
.venv\Scripts\pip install fastapi google-auth google-genai python-dotenv python-multipart "uvicorn[standard]" pymupdf numpy google-cloud-firestore google-cloud-storage pytest httpx
.venv\Scripts\python -m app.verificar
```
> O comando `app.verificar` deve imprimir a conta Google, o rótulo `{'participante': '...'}` e `Gemini: pronto.`.

### 2. Backend + Frontend (produção local)
```bash
cd frontend && npm install && npm run build && cd ..
.venv\Scripts\python -m uvicorn app.server:app --port 8000
```
Acesse `http://localhost:8000` (Swagger da API em `/docs`).

Para desenvolvimento do frontend com hot-reload (porta 5173 com proxy `/api` → `8000`):
```bash
cd frontend && npm run dev
```

### 3. Testes
```bash
.venv\Scripts\python -m pytest -q
cd frontend && npm run lint
```

---

## Deploy no Google Cloud Run

O `Dockerfile` multi-stage compila o frontend (`public/`) e empacota o backend FastAPI em um único serviço.

### Permissões da conta de serviço
- `roles/aiplatform.user` (Vertex AI / Gemini)
- `roles/datastore.user` (Firestore em modo nativo)
- `roles/storage.objectAdmin` (bucket privado do Cloud Storage)

### Build e deploy
```bash
gcloud run deploy puc-smart \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars "GOOGLE_CLOUD_PROJECT=hackathon-pucpr-shared,GOOGLE_CLOUD_LOCATION=global,DATA_BACKEND=firestore,STORAGE_BACKEND=gcs,GCS_BUCKET=<SEU_BUCKET_PRIVADO>"
```

---

## Dados demo e roteiro de demonstração

RAs fictícios semeados automaticamente (`SEED_DEMO_DATA=true`):
- `20260001` (DP-6A "Design Patterns" e BD-4B "Banco de Dados")
- `20260002`, `20260003` (DP-6A)
- `00260004` (BD-4B)

Roteiro resumido (`docs/PROJECT.md` §8):
1. Professor envia PDF no RA1 de `DP-6A` e ajusta parâmetros.
2. Aluno entra com RA `20260001` → consulta Materiais → gera Revisão com citações clicáveis.
3. No ChatBot, faz pergunta dentro do material (citação clicável) e pergunta fora do escopo (recusa padrão).
4. Responde simulado → confere Relatório do professor atualizado → gera Insights da IA.
5. Aluno usa "Revisar meus erros" (`private_review`) e comprova que os indicadores coletivos e `/api/v1/performance/{ra}/{discipline}` não mudam.

---

## Limitações conhecidas (MVP)
- Identificação por RA demonstrativo sem senha; visão do professor sem autenticação.
- Integração real com Canvas / LTI 1.3 / SSO fica como visão futura (demonstrada pelo contrato `/api/v1/performance/...`).
- Recuperação lexical (BM25) por disciplina (nenhum modelo de embedding está liberado no evento).
- Questões discursivas e edição/curadoria de questões ficam como visão futura (somente leitura no MVP).
- Não versionar `.env`, `saida/` ou arquivos de credenciais.
