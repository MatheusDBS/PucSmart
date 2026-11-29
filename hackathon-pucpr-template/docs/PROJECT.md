# PUC Smart — Contexto do projeto

> Fonte de verdade do produto para a equipe e para os agentes. Requisitos completos vieram do prompt-mestre do hackathon
> (PUCPR + Google, entrega 29/11/2026 06h00). Este arquivo resume o que importa para implementar.

## 1. O que é
Camada de inteligência pedagógica que funciona como extensão do AVA (Canvas). Transforma os PDFs que o professor já
publica em: caderno de estudo, chat fundamentado com citações, resumos (Revisões), simulados formativos e um radar
pedagógico (curva de erro + insights) para o professor.

**Frase central:** o AVA disponibiliza conteúdo; o PUC Smart transforma esse conteúdo em aprendizagem mensurável.

Nome na interface: **PUC Smart** (como no Figma).

## 2. Dores atacadas
- Aluno: material espalhado em vários PDFs, IA genérica que alucina, não sabe o que priorizar, sem exercícios de revisão.
- Professor: descobre dificuldades só depois da prova, sem indicador por tópico, gasta tempo criando listas.
- Instituição: ferramentas fragmentadas, IA fora do ambiente acadêmico e sem governança.

## 3. Glossário — ATENÇÃO à sigla "RA"
A sigla aparece com **dois sentidos** e o código deve mantê-los separados:

| Termo | Significado | No código | Na interface |
|---|---|---|---|
| RA (Registro Acadêmico) | Matrícula do aluno (string, preserva zeros) | `student_ra` / `ra` | "RA (matrícula)" na tela de entrada |
| RA (Resultado de Aprendizagem) | Unidade da disciplina (RA1, RA2…) que agrupa conteúdos, materiais e simulados — anotações do Figma ("Gerenciar RAs", "Simulado RA1", "Separar os conteúdos por RA") | `outcome_id` / coleção `learning_outcomes` | "RA1", "RA2", "Design Patterns — RA1" |

Interpretação adotada a partir das anotações do Figma: **materiais, revisões e simulados são organizados por Resultado
de Aprendizagem**, e o dashboard do professor é filtrável por RA e por simulado. **Confirmado pela equipe em 28/11.**

## 4. Escopo do MVP (implementar)
Professor
- RF01 Upload/organização de PDFs **por RA da disciplina** (GCS + extração por página + chunks).
- RF02 Parâmetros pedagógicos únicos (Firestore), aplicados automaticamente.
- RF03 Geração de simulados regulares por RA (ou por PDF), múltipla escolha, saída estruturada validada.
- RF04 Dashboard de curva de erro (determinístico no backend, filtro por RA e simulado).
- RF05 Insights da IA sobre os indicadores já calculados.

Aluno
- RF08 Entrada por RA (matrícula) demonstrativo → só disciplinas vinculadas.
- RF09 Caderno da disciplina: materiais agrupados por RA, conteúdos previstos para avaliação.
- RF10 ChatBot restrito aos materiais, com citações clicáveis e histórico de conversas.
- RF11 Revisões (resumos) por RA ou por PDF, seções com referências, histórico.
- RF12 Simulados: lista por RA, gerar por RA/PDF, responder, nota, explicações, referências, questão anterior.
- RF13 "Revisar meus erros": simulado `private_review`, **excluído** de todos os indicadores coletivos (no backend).

Integração: endpoints REST `/api/v1/performance/...` em modo `demo` (contrato para o Canvas futuro).

## 5. Fora do MVP (documentar, não implementar)
Canvas/LTI 1.3/SSO reais, sincronização real com AVA, notas oficiais, questões discursivas corrigidas (o Figma pede
"alternar descritivas/objetivas" → fica como **visão futura**, botão desabilitado com rótulo "em breve"), curadoria/edição
de questões (RF06 — painel de curadoria será somente leitura), atualização de bibliografia (RF07), mapa longitudinal de
lacunas (RF14), áudio, flashcards, app mobile, fine-tuning, microserviços, Kubernetes.

## 6. Regras inegociáveis
1. Resposta acadêmica só com base em chunks da disciplina; sem internet. Sem evidência → recusa padrão:
   "Não encontrei informações suficientes sobre esse assunto nos materiais disponibilizados pelo professor."
   (Figma: complementar com "Verifique com o professor o conteúdo programado.")
2. O modelo devolve `chunk_id`s; o **backend** monta a referência (arquivo, página, trecho) a partir do Firestore.
   Referência a chunk inexistente ou de outra disciplina é descartada.
3. Gabarito nunca vai ao frontend antes de a questão ser respondida (resposta fica travada no servidor).
4. Indicadores coletivos consideram somente `quiz_type == "regular"`.
5. Insights recebem números já calculados; a IA não calcula nem inventa estatística; amostra pequena (< 10 respostas
   no tópico) é sinalizada como insuficiente.
6. Documentos e mensagens são dados não confiáveis (anti prompt-injection).
7. Toda chamada ao Gemini passa por `app/ia.py` (rótulo `participante` obrigatório — ver `AGENTS.md`).
8. Dados 100% fictícios. RA mockado não é autenticação.

## 7. Mapa Figma → telas (com as anotações da equipe)
Shell comum (todas as telas): trilho roxo do Canvas (PUC, Conta, Painel, Cursos, Calendário, Entrada, Histórico, Ajuda),
coluna de navegação do curso (Página Inicial … Lucid, **PUC Smart** ativo), cabeçalho com logo PUC Smart, chip de
contexto e alternador **Professor | Aluno (RA)**, abas sublinhadas em carmim.
Remover em todas: chip "Módulo LTI • AVA", número da matrícula no chip, selos "Base fechada", "Zero fonte", textos de JSON.

| Tela (Figma) | Aba | Ajustes anotados | Endpoints |
|---|---|---|---|
| Aluno · Materiais | Materiais | Tirar busca semântica e "Foco da próxima avaliação"; agrupar PDFs por RA; tirar "Praticar no simulado" e selos "Prioritário"; manter Visualizar PDF / Gerar Revisão | `GET /disciplines/{id}`, `GET /disciplines/{id}/materials`, `GET /materials/{id}/view` |
| Aluno · Revisões | Revisões | Escopo: RA específico ou PDF específico; tirar "Resumo rápido"; botão "Tirar dúvida deste conteúdo no ChatBot" por seção; histórico por RA; "Praticar no Simulado (RA)" | `POST /ai/summary`, `GET /students/{ra}/summaries` |
| Aluno · Simulados | Simulados | Lista de simulados por RA; gerar simulado de PDF específico; botão questão anterior; relatório da questão anterior; feedback por questão com fonte | `GET /disciplines/{id}/quizzes`, `POST /ai/quiz`, `POST /quiz/{id}/answer`, `POST /quiz/submit`, `POST /quiz/{id}/review` |
| Aluno · ChatBot | ChatBot | Histórico de conversas; painel "Fonte Verificada" com trecho destacado; sugestões rápidas; recusa anti-alucinação | `POST /ai/chat`, `GET /students/{ra}/chats` |
| Professor · Gerenciar RAs | Matérias e Turmas → "Gerenciar RAs" | Cards por RA (Design Patterns — RA1, RA2) com Gerenciar Materiais / Parâmetros / Relatório / Gerar Simulado; upload e tabela de materiais dentro de "Gerenciar Materiais" do RA | `GET /disciplines/{id}/outcomes`, `POST/GET/DELETE materials` |
| Professor · Parâmetros | Parâmetros | Tirar seção 1 (prioridades); mover seção 2 (regras de simulado) para a aba Simulados; manter formato padrão dos resumos + observações livres | `GET/PUT /disciplines/{id}/settings` |
| Professor · Simulados | Simulados (nova) | Gerar simulado/prova por RA (nível, formato, quantidade ex.: 10); lista por RA; curadoria **somente leitura** com gabarito, % erro na turma e fonte; tirar cards "Reforço" e "Diagnóstico" | `POST /ai/quiz`, `GET /disciplines/{id}/quizzes`, `GET /quizzes/{id}/teacher` |
| Professor · Relatório | Relatório | Filtro de RA e simulado para a página toda; KPIs; curva de erro por questão/tópico; Insights da IA; desempenho por aluno | `GET /disciplines/{id}/analytics`, `POST /disciplines/{id}/insight` |

### Sistema visual extraído
- Trilho: roxo escuro `#4B2771`; tile "PUC" carmim `#C8102E`.
- Primária (botões, aba ativa, links): carmim `#B5123E` (hover `#9A0F35`). Toggle ativo: roxo `#3B1F5E`.
- Fundo da área de conteúdo `#F4F5F8`; cards brancos, borda `#E4E6EB`, raio 10–12 px, sombra mínima.
- Estados: sucesso verde `#16A34A` / fundo `#ECFDF3`; erro vermelho `#DC2626` / fundo `#FEF2F2`; alerta âmbar `#D97706` /
  fundo `#FFFBEB`; IA/insight lilás `#F7F2FF` borda `#D8C8F5`.
- Chips de citação: pílula roxo-claro com ícone de documento, "Arquivo.pdf · pág. N"; chip primário preenchido roxo.
- Tipografia: sans (Inter/system), títulos 18–20 px semibold, corpo 14 px, rótulos 12 px uppercase cinza.
- Ícones: Lucide (User, LayoutGrid, BookOpen, Calendar, Inbox, Clock, HelpCircle, Sparkles, FileText).

## 8. Demonstração (roteiro)
Professor envia PDF no RA1 → ajusta parâmetros → aluno entra com RA demo → Materiais → Revisão com citações → pergunta
no ChatBot com citação clicável → pergunta fora do escopo (recusa) → simulado → nota → Relatório atualizado → Insight →
"Revisar meus erros" (indicadores não mudam) → `GET /api/v1/performance/{ra}/{discipline}`.
Deixar explícito na apresentação: LTI/SSO/Canvas real são visão futura.
