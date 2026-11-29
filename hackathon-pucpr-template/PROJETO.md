# PUC Smart

> O contexto completo está em `docs/PROJECT.md`; contratos em `docs/API.md`; arquitetura em `docs/ARCHITECTURE.md`;
> checklist por prioridade em `docs/TASKS.md`.

## Problema e público
Alunos da PUCPR perdem tempo procurando conteúdo em vários PDFs e usam IA genérica que alucina; professores só
descobrem as dificuldades da turma depois da prova.

## O que o app faz
1. Transforma os PDFs do professor (por RA — Resultado de Aprendizagem) em base de conhecimento fechada com citações.
2. Aluno: ChatBot fundamentado, Revisões (resumos), Simulados com correção e "Revisar meus erros" privado.
3. Professor: parâmetros únicos, geração de simulados por RA, curva de erro e insights da IA.

## O que fica de fora
Canvas/LTI/SSO reais, notas oficiais, questões discursivas, curadoria/edição de questões, bibliografia automática,
flashcards, áudio, app mobile.

## Como testar
Roteiro de aceite em `docs/PROJECT.md` §8 e testes em `docs/TASKS.md`.

## Fatias e donos
| # | Fatia | Dono | Capacidade do Gemini |
|---|---|---|---|
| 1 | Upload de PDF por RA → chunks por página | Frente A + C | — |
| 2 | Simulado gerado → resposta → curva de erro | A + C + B | Texto com saída estruturada (JSON) |
| 3 | ChatBot e Revisões com citações clicáveis | A + B | Texto fundamentado (RAG) |
| 4 | Insights + revisão adaptativa privada + API institucional | A + C + B | Texto sobre indicadores calculados |

## Ferramentas e modelos de IA usados
Gemini Flash (`ia.MODELOS["texto"]`) via Vertex AI · recuperação lexical BM25 (sem modelo de embedding liberado) ·
FastAPI · React/Vite/Tailwind · Firestore · Cloud Storage · Cloud Run.
