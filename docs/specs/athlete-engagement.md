# Spec — IronForge API: athlete engagement (triagem de risco, não ranking)

- **Data:** 2026-08-24
- **Status:** aprovado, não implementado
- **Repo:** `ironforge-api`
- **Origem:** demanda "ranking de alunos do João — quem faz mais check-in, quem pega mais peso, com desconto na renovação"
- **Veredito do PO:** o valor entra, o formato não. Ranking entre alunos e desconto automático por volume ficam fora, permanentemente.
- **Depende de:** `backend-foundation.md` (sessions, set_logs, load_history_entries, coach_athlete_relations)
- **Consumido por:** `ironforge-web/docs/specs/coach-dashboard.md` (P0, hoje bloqueado na pergunta aberta "definição exata de adesão")

## Problema

O personal com 20 alunos não sabe quem está sumindo até o aluno cancelar. A informação existe — cada sessão e cada série estão no banco — mas só é legível abrindo aluno por aluno. O trabalho de varrer 20 perfis à mão é exatamente a hora administrativa que a tese do produto promete não deixar crescer com N.

A demanda chegou como ranking porque ranking é o formato que quem pediu já viu em outro lugar. A dor por trás dela tem duas leituras, e elas não são o mesmo problema:

- **(a) Visibilidade de risco** — "quem está engajado e quem está sumindo, para eu agir antes de perder". É um problema de **triagem**: o personal quer uma fila ordenada por quem precisa dele hoje. Resolve-se com dado agregado, e o dado já existe.
- **(b) Incentivo de retenção** — "quero reduzir churn com desconto". É um problema de **precificação e cobrança**, não de treino. Mora em `billing`, não aqui, e a versão automática dele é perigosa (ver "O que não será feito").

Esta spec resolve **(a)**. A leitura **(b)** é respondida com um veredito, não com código.

## Decisão

**Inverter a ordenação.** O pedido era uma lista ordenada pelos melhores. O que entra é uma lista ordenada pelos que precisam de atenção — pior primeiro. Mesmos dados, incentivo oposto, e é o que o personal realmente faz às oito da noite de domingo: procurar quem sumiu, não celebrar quem apareceu.

**Métrica é por aluno contra ele mesmo, nunca contra outro aluno.** Comparar o aluno com o próprio histórico é feedback de treino, e todo treinador dá esse feedback. Comparar aluno com aluno num placar é a "comparação social" do anti-escopo, e o custo dela é assimétrico: o aluno de topo já estava engajado e ganha pouco, o iniciante em último lugar desiste — e é exatamente ele quem mais precisa do produto e quem o personal tem mais chance de perder. O produto não pode ter uma tela cuja função é informar ao usuário mais frágil que ele é o pior.

**Ranking visível ao personal não é a mesma coisa que ranking visível ao aluno.** O personal precisa comparar alunos entre si — é o trabalho dele, é triagem de carteira, e ele já faz isso de cabeça. O aluno não pode ver isso em hipótese alguma. A separação é de superfície e de contrato: as rotas de coach devolvem N alunos, a rota de athlete devolve exatamente um, e o schema de resposta dela **não tem** campo de rank, percentil, coorte ou média da turma. A ausência é parte do contrato, não descuido.

**"Quem pega mais peso" não entra como métrica.** Peso absoluto é a métrica quebrada da demanda, por quatro motivos, e vale registrar antes que alguém a implemente:

1. Compara pessoas de biotipo, categoria de peso, altura, alavanca e objetivo diferentes. Um agachamento de 140 kg de alguém de 95 kg e um de 80 kg de alguém de 55 kg não são o mesmo evento — o segundo pode ser o feito mais impressionante da turma.
2. Premia quem já chegou forte e pune quem mais progrediu. O aluno que saiu de 40 kg para 60 kg em oito semanas progrediu 50% e apareceria em último lugar; o veterano estagnado em 120 kg lideraria sem ter melhorado nada. A métrica mede passado, não trabalho.
3. Ignora que carga só é comparável dentro do mesmo exercício, faixa de repetição e RIR. 100 kg × 5 com RIR 3 e 100 kg × 5 com RIR 0 são esforços diferentes; o número é idêntico.
4. Incentiva carga acima da técnica. Um placar por peso absoluto é um convite documentado a subir carga sacrificando execução, e o profissional que prescreveu responde por isso. Risco de lesão não é preço aceitável por uma coluna de tabela.

O que substitui, e mede de verdade o que o pedido queria medir:

| Em vez de | Entra | Por quê |
|---|---|---|
| "mais check-ins" | `completedSessions` + `plannedSessions` + `adherenceRate` na janela | Volume bruto de check-in premia quem tem plano de 5x/semana. Adesão é sessão feita sobre sessão prescrita — comparável entre alunos porque o denominador é o plano de cada um. |
| "quem sumiu" | `daysSinceLastSession`, `streakWeeks` | Absolutos, não precisam de plano, funcionam para o aluno recém-chegado. É o sinal de churn mais barato que existe. |
| "quem pega mais peso" | `bestWeightDeltaPercent` por exercício, contra a janela anterior **do próprio aluno** | Evolução percentual do próprio histórico. Não compara biotipos, premia progresso e não posição de largada. |
| — | `tonnage` (Σ `weight × reps` das séries de trabalho) por sessão e por janela | Proxy honesto de trabalho realizado, sensível a quem fez mais séries com carga menor. Usado como tendência do próprio aluno, jamais como coluna de ordenação entre alunos. |

**Nada disso é gamificação.** Não há ponto, medalha, badge, nível, troféu, XP nem notificação de conquista. O produto devolve número e status; quem interpreta e age é o profissional.

**Zero coluna nova no banco.** Todas as métricas saem de `sessions`, `set_logs`, `load_history_entries`, `assigned_plans` e `coach_athlete_relations`, com os índices que já existem. Ver "Dados".

### Prioridade

| Prioridade | Escopo | Justificativa |
|---|---|---|
| **P0** | `GET /engagement/athletes` — fila de triagem por aluno ativo, ordenada por risco | Desbloqueia o `coach-dashboard` (P0 na web, parado na definição de adesão) e ataca churn com dado que já está no banco; nenhuma migração. |
| **P1** | `GET /engagement/athletes/:athleteId` — detalhe com progressão por exercício e série de tonelagem | Depois que o personal sabe *quem* está em risco, ele precisa saber *o quê* mudar; sem a fila, o detalhe não tem porta de entrada. |
| **P1** | `GET /engagement/me` — mesmas métricas do próprio aluno, sem qualquer dado de terceiro | Progresso visível é retenção do lado do aluno, e o app já é a superfície onde ele registra; sai junto com o detalhe porque reaproveita o mesmo cálculo. |
| **P2** | Registro de contato ("já falei com esse aluno", silenciar alerta por N dias) | Só faz sentido depois que existir alerta suficiente para incomodar; hoje é tabela nova sem demanda comprovada. |
| **P2** | Desconto **manual** por aluno na assinatura personal→aluno | Pertence a `billing` (P1 na web) e só depois dele; é um campo de valor, não um motor de regra — o personal decide o motivo e o valor. |
| **Nunca** | Ranking entre alunos exposto ao aluno, placar, badge, e desconto **automático** atrelado a volume de treino | Ver "O que não será feito". |

## O que não será feito

**Ranking, placar ou classificação visível ao aluno — nunca.** Anti-escopo explícito da plataforma ("gamificação cringe", "comparação social entre alunos"), e o motivo é comportamental, não estético: o produto perderia primeiro o usuário que ele mais precisa reter. Nenhuma rota exposta ao aluno pode devolver posição, percentil, média da turma, contagem de alunos acima dele ou identidade de outro aluno.

**Ordenação entre alunos por peso absoluto ou por PR — nem para o personal.** Não porque o personal não aguente ver, mas porque a coluna existiria só para gerar um vencedor, e nenhuma decisão de treino sai dela. A ordenação da fila é por risco. Se o personal quer saber quem está mais forte num exercício, `GET /load-history/personal-records` já responde, por aluno, sem produzir placar.

**Desconto automático calculado sobre volume de treino — nunca.** Cinco problemas, cada um suficiente:

1. **Quem paga é o personal, do próprio bolso.** A plataforma calcularia um corte na receita dele a partir de uma fórmula que ele não escreveu. Isso não é feature, é gerador de ticket de suporte.
2. **Interage mal com o SaaS.** O personal paga assinatura por faixa de alunos e a plataforma cobra take-rate (~10%) sobre a transação intermediada. Desconto reduz o bruto, logo reduz o take-rate: a plataforma automatizaria a queda da própria receita, disparada por comportamento de terceiro.
3. **Transforma métrica de saúde em dinheiro.** No instante em que check-in vale desconto, check-in deixa de ser sinal de treino e vira moeda. O dado que a feature P0 depende para funcionar é o mesmo dado que o incentivo corrompe — o remédio envenena o diagnóstico.
4. **Incentiva treinar lesionado e inflar registro.** Abrir sessão sem treinar, registrar série que não aconteceu, ir à academia com dor para não perder o desconto do mês. É trivial fraudar (`POST /sessions` sem série custa uma requisição) e caro detectar.
5. **Responsabilidade profissional.** Um sistema que paga por volume de treino, assinado por um profissional com CREF, é exposição desnecessária se alguém se machucar perseguindo a meta.

A versão que pode existir um dia é **manual**: em `billing`, o personal aplica um desconto ou crédito na assinatura de um aluno específico, pelo motivo que ele quiser — inclusive olhando a fila de engajamento e decidindo premiar. A plataforma registra a decisão dele; não a toma. P2, depois de `billing`.

**Notificação/push de alerta.** Push não existe no backend ainda; a fila é lida quando o personal abre o painel. Aditivo depois.

**Adesão por dia específico do plano.** Saber que o aluno pulou *especificamente* o dia de perna exigiria materializar o calendário (ver "Dados — o que falta"). A granularidade entregue é semanal.

## Dados

Nenhuma tabela nova, nenhuma coluna nova, nenhum índice novo.

| Origem | Campos usados | Serve para |
|---|---|---|
| `coach_athlete_relations` | `coachId`, `athleteId`, `status = 'active'` | Universo da fila e fronteira de tenant |
| `sessions` | `athleteId`, `startedAt`, `endedAt`, `deletedAt` | Check-in, recência, streak. Índice `sessions_athlete_started_idx` (`athlete_id`, `started_at`) cobre a agregação por janela |
| `set_logs` | `sessionId`, `type`, `deletedAt` | Distinguir sessão com trabalho real de sessão aberta e abandonada |
| `load_history_entries` | `athleteId`, `exerciseId`, `weight`, `reps`, `setType`, `performedAt`, `invalidatedAt` | Tonelagem e progressão. Já exclui warmup na escrita e carrega `invalidatedAt`; índice `load_history_athlete_exercise_idx` (`athlete_id`, `exercise_id`, `performed_at`) cobre a consulta por exercício |
| `assigned_plans` | `athleteId`, `status`, `startDate`, `weeks`, `days` (jsonb), `deletedAt` | Denominador de adesão, via `days[].targetDaysOfWeek` |
| `athlete_profiles` | `goal`, `experienceLevel` | Contexto exibido na linha, nunca entra em cálculo |

### Regras de derivação

**`completedSessions`** — sessões com `deletedAt IS NULL`, `startedAt` dentro da janela, e **pelo menos uma** `set_logs` não deletada com `type <> 'warmup'`. Sessão aberta sem série de trabalho não conta como treino; ela é contada à parte em `emptyCheckIns`, no detalhe, como sinal de qualidade de dado (app fechado no meio, ou registro inflado).

**`plannedSessions`** — para cada `assigned_plans` do aluno com `status = 'active'`, `deletedAt IS NULL` e período `[startDate, startDate + weeks × 7)` sobreposto à janela:

```
weeklyTarget = Σ length(day.targetDaysOfWeek) sobre days[]
se weeklyTarget = 0 → weeklyTarget = length(days)      // plano montado sem dia da semana
overlapDays     = dias de interseção entre o plano e a janela
plannedSessions = round(weeklyTarget × overlapDays / 7)
```

**`adherenceRate` = `completedSessions / plannedSessions`, e é `null` quando `plannedSessions = 0`.** Nunca zero. Zero lê-se como "o aluno falhou"; a verdade quando não há plano ativo é "ninguém mandou ficha", que é tarefa do personal, não falta do aluno. A distinção é a diferença entre uma fila que ajuda e uma que acusa a pessoa errada.

**`status`** — classificação única por aluno, avaliada em ordem, primeira que casa vence:

| Status | Condição | Ação que o personal toma |
|---|---|---|
| `no_plan` | Relação ativa, nenhum `assigned_plan` ativo | Mandar ficha — o ganho mais barato da carteira |
| `never_started` | Tem plano ativo, zero sessões desde `relation.startedAt` | Ativação travada; é a métrica-norte do aluno ("logou a 1ª sessão após receber a ficha") |
| `inactive` | `daysSinceLastSession >= 14` | Ligar. É pré-cancelamento |
| `at_risk` | `daysSinceLastSession >= 7`, ou `adherenceRate < 0.5` | Mensagem, ajuste de volume ou de horário |
| `slipping` | `0.5 <= adherenceRate < 0.8` | Observar, checar na próxima conversa |
| `on_track` | Restante | Nada |

**Ordenação padrão da fila:** pela ordem dos status acima, e dentro de cada faixa por `daysSinceLastSession` desc. O topo da lista é sempre quem precisa de ação, nunca quem treinou mais.

**`streakWeeks`** — semanas consecutivas, contando de trás para frente a partir da semana corrente, com ao menos uma sessão completada. Compara o aluno com ele mesmo e não depende de plano.

**`tonnage`** — `Σ (weight × reps)` sobre `load_history_entries` com `invalidatedAt IS NULL` e `setType <> 'warmup'`. Só aparece como série temporal ou delta do próprio aluno. **Proibido** usar como chave de ordenação em qualquer resposta que contenha mais de um aluno.

**Progressão por exercício** (detalhe, P1) — janela atual contra janela anterior de mesmo tamanho, sobre `load_history_entries` não invalidadas:

- `bestWeight` = maior `weight`, desempate por `reps` — a mesma regra de PR já implementada em `GET /load-history/personal-records`. Não é 1RM estimado.
- `bestWeightDeltaPercent` = variação percentual contra a janela anterior; `null` quando não há histórico anterior — sem histórico não há progressão, e inventar 0% ou 100% mente.
- `tonnage` e `tonnageDeltaPercent` no mesmo par de janelas.
- Máximo 8 exercícios, ordenados por `tonnage` desc na janela atual.

**Fuso horário** — semanas e "hoje" são calculados em `America/Sao_Paulo`, fixo. O produto é BR-only no MVP e nem `coach_profiles` nem `athlete_profiles` têm coluna de timezone. Quando entrar o primeiro coach fora do fuso, o custo é uma coluna `timezone text` nullable em `coach_profiles` mais uma migração — barato, e prematuro hoje.

### O que falta no banco, e quanto custa

1. **Calendário materializado de sessões previstas.** `assigned_plans.days[].targetDaysOfWeek` dá o padrão semanal, mas nenhuma linha diz "dia de perna era terça 12/08 e não aconteceu" — `sessions.planDayId` é nullable e preenchido pelo cliente. Sem isso, adesão é semanal, não por dia. Custo para ter: tabela `scheduled_sessions` nova, job de materialização na atribuição do plano, backfill dos planos existentes, e tratamento de fuso e de plano editado no meio. **Não vale no P0** — a granularidade semanal responde "esse aluno está sumindo", que é a pergunta que o personal faz.
2. **Registro de contato do personal com o aluno.** Não existe onde guardar "já liguei para esse". Custo: tabela `athlete_engagement_nudges` (`coachId`, `athleteId`, `createdAt`, `snoozedUntil`) e filtro na fila. P2, quando a fila estiver grande o bastante para repetir alerta já tratado.
3. Nada mais. As métricas P0 e P1 desta spec saem inteiras do schema atual.

## Endpoints

Módulo novo `src/modules/engagement/` (`route.ts` · `service.ts` · `repository.ts` · `schema.ts`), seguindo o contrato de camadas do repositório. Leitura pura: nenhuma rota escreve.

| Rota | Quem | Regras que importam |
|---|---|---|
| `GET /engagement/athletes` (P0) | coach | Uma linha por relação `active` do coach do JWT. Query: `window` (`7`\|`28`\|`90`, default `28`), `status` (filtro opcional, repetível), `limit`/`offset`. Ordenação **fixa** por risco — sem `sortBy` exposto, porque o único uso de ordenação configurável aqui seria montar o placar que a spec recusa. Roda dentro de `withTenant(db, coachId, …)`; `coachId` vem só do JWT. |
| `GET /engagement/athletes/:athleteId` (P1) | coach | Métricas da janela + até 8 exercícios com progressão + série de tonelagem por sessão + `emptyCheckIns`. Aluno de outro coach responde **404**, nunca 403. Reutiliza `findActiveRelation` do módulo `sessions`, via service, nunca via repositório alheio. |
| `GET /engagement/me` (P1) | athlete | Mesmo cálculo do detalhe, escopo `request.user.athleteId`, sem parâmetro de identidade. O schema de resposta **não declara** `rank`, `percentile`, `cohortAverage` nem qualquer campo derivado de outro aluno — a ausência é o contrato. Um coach que também é atleta chamando esta rota vê apenas os próprios dados. |

Sem `GET /engagement/summary` agregado no P0: o painel soma os status da própria lista, e um segundo endpoint devolvendo contadores da mesma query seria caching prematuro.

**Erros** — formato central de `shared/http/errors.ts`. `ATHLETE_NOT_FOUND` (404) para aluno fora da carteira ou relação não-ativa; `403` só quando o papel do JWT não serve para a rota; `422 VALIDATION_ERROR` para janela inválida.

**Contrato** — `npm run openapi:generate` regenera `docs/openapi.json` no mesmo commit das rotas.

## Verificação

Testes de integração em `tests/integration/engagement.test.ts`, contra Postgres real via `app.inject`, no padrão do repositório. A suíte só passa provando cada regra que esta spec inventou:

- **Adesão** — aluno com plano de 3x/semana e 6 sessões em 28 dias devolve `plannedSessions = 12`, `completedSessions = 6`, `adherenceRate = 0.5`, `status = 'at_risk'`.
- **Ausência de plano não vira nota baixa** — aluno ativo sem `assigned_plan` ativo devolve `adherenceRate = null` e `status = 'no_plan'`, **não** `0` e **não** `at_risk`.
- **Check-in vazio não é treino** — sessão aberta sem nenhuma série de trabalho não entra em `completedSessions`, não move `daysSinceLastSession` e aparece em `emptyCheckIns` no detalhe.
- **Warmup fora da conta** — sessão só com séries `warmup` conta como check-in vazio e contribui zero para `tonnage`.
- **Série corrigida e série apagada** — `PATCH /sets/:id` reflete no `tonnage`; `DELETE /sets/:id` invalida a entrada de histórico e a remove do cálculo.
- **Ordenação é por risco** — numa carteira com um aluno `on_track` de tonelagem alta e um `inactive` de tonelagem baixa, o `inactive` vem primeiro. Teste que falha se alguém trocar a ordenação por desempenho.
- **Sem vazamento de comparação** — a resposta de `GET /engagement/me` é validada contra o Zod schema e a asserção exige que nenhuma chave de rank, percentil, média de coorte ou id de outro atleta exista no payload.
- **Fronteira de tenant** — segundo coach recebe 404 em `GET /engagement/athletes/:athleteId` do aluno alheio, e a lista dele não contém esse aluno.
- **Progressão sem histórico anterior** — primeira janela de um aluno novo devolve `bestWeightDeltaPercent = null`, não `0` nem `100`.

Verificação manual antes de fechar: subir o servidor, semear um coach com quatro alunos (um `no_plan`, um `never_started`, um `inactive`, um `on_track`) e conferir que a primeira tela do painel mostra os três primeiros no topo, nessa ordem, e que o `on_track` some do campo de visão sem exigir rolagem.
