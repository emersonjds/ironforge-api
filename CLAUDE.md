# IronForge API — guia para IAs (leia primeiro)

`ironforge-api` é o **backend da plataforma IronForge** (B2B2C personal↔aluno). Serve os dois clientes: o painel web do personal ([`ironforge-web`](../ironforge-web), Next.js) e o app do aluno ([`ironforge`](../ironforge), Expo/RN). **Não é monorepo** — os três repos são separados e se encontram no contrato HTTP que este projeto gera (`docs/openapi.json`).

## Regras de ouro da plataforma IronForge

> Bloco idêntico nos três repositórios (`ironforge-api`, `ironforge-web`, `ironforge`). Mudou aqui, muda nos três no mesmo dia.

### Commits
Micro commits, um por contexto, **Conventional Commits** em inglês (`feat(auth): add refresh token rotation`). Git flow: `master` (estável) ← `developer` (integração) ← `feature/…` · `fix/…` · `docs/…`; feature sai de `developer` e volta pra ela com merge `--no-ff`.

**Autoria é exclusivamente do Emerson** (`Emerson Silva <emerson_jdss@hotmail.com>`). **Zero lastro de LLM:** nenhum `Co-Authored-By`, nenhum 🤖, nenhuma menção a Claude/Anthropic/IA em mensagem, corpo, PR ou comentário. Rodar `typecheck` + `lint` + `test` antes de cada commit. Commitar e pushar **só quando pedido**.

### Código
- **Clean code e clean architecture em todo lugar.** Qualquer dev — júnior, pleno ou sênior — entende um arquivo em até 10 segundos. Se precisa de esforço, o arquivo está errado.
- **Padrão de projeto certo para o contexto:** backend em vertical slices (rota → serviço → repositório, sem camada especulativa); front e mobile em **FSD** (`app → widgets → features → entities → shared`, imports só para baixo).
- **Sem comentários** — o código se explica. Comentário só onde a lógica é genuinamente complexa e o "porquê" não cabe no nome.
- **Tudo em inglês:** código, nomes, commits, documentação técnica. **Português apenas no que o usuário final lê** (UI, mensagens de erro exibidas, copy).
- **Zod é a fonte única** de tipo e validação (`z.infer<>`), do banco à borda da API à tela. Sem `any` — use `unknown`.
- Sem abstração sem segundo caso concreto: nada de interface com uma implementação, factory de um produto, config para valor que nunca muda.

### Testes
Toda entrega vem com teste. Não existe "teste depois".
**Cobertura mínima de 90% em todas as quatro métricas** — statements, branches, functions e lines. Não é meta, é regra: o limiar fica configurado no runner de teste, então a suíte **falha** abaixo disso e o PR não passa. `branches` é a métrica que mais escapa e a que mais importa — é onde estão os caminhos de erro.
- **Backend:** testes de **integração** contra banco real, exercitando o fluxo ponta a ponta (rota → validação → auth → transação → SQL). Unitário só para lógica pura e ramificada.
- **Front e mobile:** unitário (Vitest / Jest) + **integração com MSW** para tudo que fala com a API + **e2e com Playwright** quando o fluxo é crítico.

### Documentação
- **Swagger sempre em dia.** O backend gera OpenAPI a partir dos schemas das rotas; nova rota ou mudança de contrato regenera `docs/openapi.json` no mesmo commit.
- **README matador em todo repo:** o que é, como rodar do zero, badges de stack e cobertura de testes, comandos, estrutura de pastas.
- **Licença proprietária** em todo repo, com as sanções da Lei 9.610/1998, Lei 9.609/1998 e art. 184 do Código Penal.

### Orquestração — `spp`
Mensagem começando com **`spp`** é ordem de orquestração Superpowers para a feature ou correção que segue. Fluxo obrigatório, sem pular etapa:
1. **brainstorming** → alinhar intenção, apresentar design, obter aprovação.
2. **spec** → `docs/specs/<feature>.md`.
3. **writing-plans** → plano de implementação.
4. **Implementação orquestrada** → delegar aos subagentes de `.claude/agents/`.
5. **Verificar** → `typecheck` + `lint` + `test` + rodar de verdade.

`spp` sozinho retoma a orquestração ativa. **Subagente nunca herda o modelo da sessão:** `haiku` para tarefa mecânica, `sonnet` como padrão, `opus` só para raciocínio difícil (arquitetura, segurança, estratégia).

### Gerenciador de pacotes
**npm em todos os três repositórios.** Nada de pnpm ou bun: um só lockfile (`package-lock.json`), um só comando na cabeça, e nenhum problema de resolução que só aparece num deles. Dependência nova entra com `npm install`; no app Expo, sempre com `npx expo install`, que escolhe a versão compatível com o SDK.

### MCPs
`context-mode` (economia de contexto), `context7` (documentação de biblioteca atualizada) e o plugin `superpowers`. Saída grande vai para `ctx_batch_execute`/`ctx_execute` — log bruto nunca entra no contexto.

## Arquitetura — vertical slices

```
src/modules/<domínio>/   route.ts · service.ts · repository.ts · schema.ts
src/shared/              config · db (client + schema) · auth · tenancy · http · domain
```

**Contrato de camada, sem exceção:** `route.ts` só mapeia HTTP e declara os schemas Zod (que geram o OpenAPI). `service.ts` tem a regra de negócio e **não importa nada do Fastify**. `repository.ts` é o **único** lugar onde Drizzle aparece. Um service nunca importa o repository de outro módulo — precisa de algo do vizinho, chama o service dele.

Rota nova entra em `src/modules/index.ts`, que é o único registrador.

## Multi-tenant — a invariante que não se negocia

Toda operação com escopo de coach roda dentro de `withTenant(db, coachId, tx => …)`, que abre transação e executa `set_config('app.current_coach_id', …, true)` **dentro dela**. Com PgBouncer em transaction mode, um `SET` de sessão vazaria para a próxima request no pool — por isso é `SET LOCAL`, sempre.

O `coachId` vem **exclusivamente** do JWT verificado (`requireCoach`/`requireAthlete`). Nunca de header, query ou body. O repositório **também** filtra por `coachId` no `WHERE`: RLS é rede de segurança, não mecanismo.

**Recurso de outro tenant responde 404, nunca 403** — 403 confirma que o recurso existe.

## Domínio — o que não pode ser quebrado
- **Identidades paralelas, não coluna `role`.** `users` é a identidade; `coach_profiles` e `athlete_profiles` penduram nela. A mesma pessoa pode ser as duas.
- **Template → snapshot.** `plan_templates` é editável; `assigned_plans` é cópia congelada. Editar o template **nunca** altera plano já atribuído.
- **Histórico indexado por `exerciseId`**, jamais por `planExerciseId` — é o que faz a carga sobreviver a troca e arquivamento de plano.
- **Soft delete** (`deletedAt`) em tudo que tem histórico; FK `ON DELETE RESTRICT`. Leitura ignora soft-deleted por padrão.
- Entidade sincronizável carrega `updatedAt`, `version` e `deletedAt` — contrato de sync offline (ADR 0006).

## Fonte de verdade (`docs/`)
`specs/backend-foundation.md` (arquitetura e módulos P0) · `openapi.json` (contrato gerado, consumido por web e app) · ADRs 0001–0006 em [`../ironforge-web/docs/adr/`](../ironforge-web/docs/adr/) · modelo de domínio canônico em [`../ironforge/docs/07-data-model-v2.md`](../ironforge/docs/07-data-model-v2.md).

## Comandos
`npm run dev` · `npm run typecheck` · `npm run lint` · `npm run test` · `npm run test:coverage`
`docker compose up -d` (Postgres) · `npm run db:generate` · `npm run db:migrate` · `npm run db:seed` · `npm run openapi:generate`

Swagger UI em `http://localhost:3333/docs` fora de produção.

## Agentes (`.claude/agents/`)
arquitetura e decisão estrutural → `arc` · implementação de módulo → `dev` · banco e migration → `data` · testes de integração → `test` · segurança e multi-tenant → `guard` · contrato OpenAPI e docs → `scribe` · domínio de treino → `coach` · prioridade e mercado (palavra final) → `po`
