# Diário da equipe

Uma linha por decisão, teste ou mudança de rumo. Vira base do material de apoio.

| Hora | Quem | O quê |
|---|---|---|
| 28/11 | Agente | Mantido backend do template em `app/` (ia.py com rótulo `participante`); frontend React+Vite+Tailwind em `frontend/` com build para `public/`. |
| 28/11 | Agente | Anotações do Figma interpretadas: "RA" = Resultado de Aprendizagem (RA1, RA2) para agrupar materiais/simulados; matrícula do aluno = `ra`. Confirmado pela equipe. |
| 28/11 | Agente | Recuperação BM25 como padrão: nenhum modelo de embedding está na lista liberada do evento. |
| 28/11 | Agente | Persistência com Store local (saida/db.json) ou Firestore via `DATA_BACKEND`; PDFs em disco ou GCS via `STORAGE_BACKEND`. |
| 28/11 | Agente | Feedback por questão (Figma) com resposta travada no servidor antes de revelar o gabarito. |
| 28/11 | Agente | Questões descritivas e curadoria editável ficam como visão futura (fora do MVP). |
| 28/11 | Agente | Testes: 10 pytest ok; build do front ok; fluxo RA → disciplinas → materiais e professor → RAs verificado no navegador. |
| 28/11 | Agente | Etapa 2 (P0): ingestão PyMuPDF por página, BM25, geração de simulado validada (chunk_ids conferidos, questões sem fonte descartadas), tópicos canônicos, resposta travada, submissão idempotente, indicadores só de simulados regulares, API /v1. |
| 28/11 | Agente | Telas: Gerenciar Materiais por RA, Simulados do aluno (lista por RA, gerar por RA/PDF, feedback por questão, resultado), Simulados do professor (curadoria somente leitura), Relatório (filtros, KPIs, curva de erro, polling 15 s). |
| 28/11 | Agente | Sem credenciais GCP: geração mostra "IA indisponível" após ~10 s (o google-auth tenta o metadata server). Com ADC configurado isso some. |
| 28/11 | Agente | Etapa 3 (P1): ChatBot com recusa em 2 camadas e histórico; Revisões com cobertura total do escopo, map-reduce e cache; Insights com números conferidos contra o backend e sem dados pessoais; "Revisar meus erros" (private_review). |
| 28/11 | Agente | Figma: Parâmetros ficou só com regras de Revisões/ChatBot; dificuldade, estilo, quantidade, tópicos prioritários e conteúdos de avaliação foram para a aba Simulados ("Salvar regras"). |
| 28/11 | Agente | Aba Simulados (professor): removidos tópicos prioritários/conteúdos de avaliação e aviso de discursivas; feedback de salvamento (carregando, notificação, não salvo, data), modal "Visualizar regras salvas" com dados persistidos e aviso antes de gerar com alterações pendentes. A geração usa sempre as regras salvas. |
| 28/11 | Agente | P2: validados os 5 fluxos reais com Gemini (chat, recusa, resumo, simulado, revisão privada e insight) com rótulo `participante`; adicionados testes 502 (retry), 503 e 429 (33 pytest passando); criados `Dockerfile` multi-stage, `.dockerignore`, `README.md` final e PDFs demo em `demo_pdfs/`. |
| 28/11 | Agente | Centralizada a seleção de disciplinas do professor no chip "Disciplina ativa" do cabeçalho (`AppShell` + `TeacherLayout`), com persistência em `localStorage`, preservação da aba atual, confirmação ao trocar com alterações não salvas, isolamento via `key={disciplineId}` e validação de vínculo do professor no backend. |
| 28/11 | Agente | Integrado "Gerenciar Materiais" com a aba "Módulos" do AVA: removido upload duplicado de "Gerenciar RAs", adicionada aba `Modules.tsx`, controle `ai_enabled` (autorizar/desautorizar para IA) e vínculo de RA sem reenviar PDF (`PATCH/PUT materials`), `sync_status` nos cards de RA e filtragem no RAG. |
| 28/11 | Agente | Implementada Revisão Adaptativa completa: questões inéditas (3–10) com dificuldade adaptativa, ciclo contínuo revisão-sobre-revisão, evolução individual por tópico, endpoint privado `GET /students/{ra}/adaptive-reviews`, card de recomendação e seção "Minhas Revisões". |
| 28/11 | Agente | Corrigida tela branca ao abrir resultado de simulado: `Result` quebrava quando `topic_evolution` vinha ausente de tentativa antiga/servidor anterior. Adicionado `ErrorBoundary`, estado `loadingResult`/`resultError`, validação de payload, fallbacks em `QuizRunner.tsx` e recálculo de `topic_evolution` no retorno idempotente de `submit()`. |
| 28/11 | Agente | Aprimorada experiência de Simulados do aluno: ChatBot contextualizado em painel lateral direito (`QuizChatPanel.tsx`), salvamento automático de progresso (`PUT /quiz/{id}/progress`), 3 categorias (`PROFESSOR`, `PERSONAL`, `ADAPTIVE_REVIEW`) com filtro por status e isolamento de `PERSONAL` nos relatórios do professor. |
| 28/11 | Agente | Implementada Curadoria Acadêmica Inteligente do professor (`services/curation.py` + `CurationPanel.tsx`): pesquisa real em OpenAlex e Crossref orientada pelos PDFs e dificuldades da turma, biblioteca com filtros, governança explícita (salvar, aprovar, adicionar aos Módulos com `ai_enabled=false`, autorizar IA) e separação rigorosa da base dos alunos. |
