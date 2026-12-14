<div align="center">

# ⚙️ IronForge API

**O backend que conecta o personal e o aluno — um contrato, dois clientes.**

API REST que serve o painel web do personal ([`ironforge-web`](../ironforge-web)) e o app do aluno ([`ironforge`](../ironforge)), com contrato OpenAPI gerado do próprio servidor.

<p align="center">
  <img src="https://img.shields.io/badge/Node-22_LTS-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node" />
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Fastify-5-000000?style=for-the-badge&logo=fastify&logoColor=white" alt="Fastify" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Drizzle-0.45-C5F74F?style=flat-square&logo=drizzle&logoColor=black" alt="Drizzle" />
  <img src="https://img.shields.io/badge/Zod-4-3E67B1?style=flat-square&logo=zod&logoColor=white" alt="Zod" />
  <img src="https://img.shields.io/badge/OpenAPI-3.1-6BA539?style=flat-square&logo=openapiinitiative&logoColor=white" alt="OpenAPI" />
  <img src="https://img.shields.io/badge/Vitest-4-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest" />
  <img src="https://img.shields.io/badge/tests-112_passed-2EA043?style=flat-square&logo=vitest&logoColor=white" alt="Tests" />
  <img src="https://img.shields.io/badge/coverage-86.1%25-2EA043?style=flat-square&logo=vitest&logoColor=white" alt="Coverage" />
  <img src="https://img.shields.io/badge/license-Proprietary-555?style=flat-square" alt="License" />
</p>

</div>

## Como rodar do zero

Pré-requisitos: **Node 22+**, **npm 10+** e **Docker**.

```bash
npm install
cp .env.example .env
docker compose up -d          # Postgres 16 em :5432 e S3 local (RustFS) em :9000
npm run db:migrate               # aplica as migrations
npm run db:seed                  # popula o catálogo global de exercícios
npm run db:seed:demo             # cria o personal, o roster de alunos, as fichas e o histórico de demonstração
npm run dev                      # API em http://localhost:3333
```

Swagger UI: **http://localhost:3333/docs** · Health check: `GET /health`

`npm run db:seed:demo` é o único comando de demonstração: cria um personal com perfil completo, sete alunos com objetivos e níveis variados (incluindo um suspenso e um sem ficha), um convite pendente, três fichas reais (ABCD, full body e upper/lower) com semanas configuradas, 6 a 8 semanas de histórico de treino para os alunos ativos e vincula os vídeos de demonstração do YouTube aos exercícios usados. É idempotente — rodar de novo atualiza os dados sem duplicar. Ele falha com uma mensagem clara se `npm run db:seed` ainda não rodou, e se recusa a rodar com `NODE_ENV=production` a menos que `SEED_DEMO_ALLOW_PRODUCTION=true` esteja setado. A senha de todas as contas de demonstração vem de `SEED_DEMO_PASSWORD` (`.env.example` traz um default de desenvolvimento) e é impressa no terminal ao final, junto com a URL do painel (`SEED_DEMO_PANEL_URL`). Para criar outro personal de teste, `SEED_DEMO_COACH_EMAIL`, `SEED_DEMO_COACH_NAME` e `SEED_DEMO_COACH_SLUG` trocam o personal, e `SEED_DEMO_ATHLETE="email|Nome"` troca o roster por um único aluno com plano e histórico.

Para rodar os testes é preciso um banco separado, criado uma única vez:

```bash
docker exec ironforge-postgres psql -U ironforge -d postgres -c "create database ironforge_test"
npm run test
```

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Sobe a API com reload |
| `npm run typecheck` | Checagem de tipos |
| `npm run lint` | Biome (lint, format, imports) |
| `npm run test` | Testes de integração contra Postgres real |
| `npm run test:coverage` | Testes com relatório de cobertura |
| `npm run db:generate` | Gera migration a partir do schema Drizzle |
| `npm run db:migrate` | Aplica as migrations |
| `npm run db:seed` | Popula o catálogo global de exercícios |
| `npm run db:seed:videos` | Vincula os vídeos de demonstração ao catálogo |
| `npm run db:seed:demo` | Cria o roster de demonstração completo (personal, alunos, fichas, histórico, vídeos) |
| `npm run smoke:pilot` | Smoke ponta a ponta contra o piloto (`SMOKE_API_URL`, `SMOKE_COACH_EMAIL`, `SMOKE_ATHLETE_EMAIL`, `SMOKE_PASSWORD`); apaga o que cria |
| `npm run check:storage` | Testa upload e download assinados contra o storage |
| `npm run db:studio` | Drizzle Studio |
| `npm run openapi:generate` | Regenera `docs/openapi.json` |
| `npm run build` / `npm run start` | Compila e roda em produção |

## Estrutura

```
src/
  modules/            um vertical slice por domínio
    auth/             registro, login, rotação de refresh token
    coaches/          perfil do personal e página pública
    athletes/         alunos, convites, limite de plano
    exercises/        catálogo global e exercícios customizados
    plan-templates/   fichas editáveis do personal
    assignments/      atribuição como snapshot congelado
    sessions/         execução, sets, histórico de carga e PR
    videos/           biblioteca de vídeo e demonstrações por exercício
  shared/
    config/           env validado no boot
    db/               client e schema Drizzle
    auth/             hash de senha, tokens, guards
    tenancy/          transação com contexto de tenant
    http/             app Fastify, tratamento de erro
    domain/           enums e schemas Zod compartilhados
tests/integration/    um arquivo por módulo, banco real
drizzle/              migrations versionadas
docs/                 spec e contrato OpenAPI
```

Cada módulo segue a mesma divisão: `route.ts` só faz HTTP e declara os schemas Zod que geram o OpenAPI, `service.ts` tem a regra de negócio e não conhece Fastify, `repository.ts` é o único lugar com Drizzle.

## O contrato é o OpenAPI

Os schemas Zod das rotas geram `docs/openapi.json`. Web e app produzem seu SDK tipado a partir desse arquivo — uma mudança de contrato quebra o build deles, não o runtime do usuário. Toda rota nova regenera o contrato no mesmo commit:

```bash
npm run openapi:generate
```

## Isolamento entre personais

Um personal nunca enxerga aluno de outro, e a garantia tem três camadas:

1. **Guard de aplicação** — o `coachId` vem exclusivamente do JWT verificado, nunca de header, query ou body.
2. **Filtro no repositório** — toda query com escopo de coach filtra por `coachId` no `WHERE`.
3. **Row-Level Security** — policies no Postgres como rede de segurança contra bug nas camadas acima.

O contexto do tenant é definido com `set_config('app.current_coach_id', …, true)` **dentro da transação**. Com PgBouncer em transaction mode, um `SET` de sessão vazaria para a próxima requisição que pegasse a mesma conexão do pool — `tests/integration/tenancy.test.ts` cobre exatamente esse cenário.

Recurso de outro tenant responde **404**, nunca 403: um 403 confirmaria que o id existe.

## Vídeo: o aluno vê o movimento antes de executar

Um vídeo entra na biblioteca do personal por dois caminhos. **Link do YouTube** leva cinco segundos e já nasce pronto para tocar. **Arquivo próprio** passa por URL pré-assinada: o cliente pede a URL, envia o binário direto para o storage e confirma — **o arquivo nunca atravessa a API**.

O servidor devolve um objeto `playback` já resolvido (embed do YouTube, URL assinada de arquivo, ou o motivo da indisponibilidade), então nenhum cliente monta URL de vídeo na mão.

Ao tocar num exercício da ficha, o aluno recebe **primeiro a demonstração do próprio personal**, depois o catálogo da plataforma — que já vem com 37 vídeos curados cobrindo os exercícios mais comuns. O aluno segue o treinador dele, não um vídeo genérico.

Sem storage configurado, só o upload responde `503 STORAGE_UNAVAILABLE`; YouTube, vínculos e reprodução seguem funcionando.

**Um vídeo do YouTube só entra se tocar dentro do app.** No cadastro a API consulta o oEmbed (que pega vídeo privado ou removido) e também o `playableInEmbed` da página do vídeo — que é o que denuncia o dono ter bloqueado reprodução em outros sites. Sem essa segunda checagem o vídeo entra como saudável e só falha na frente do aluno, na academia.

Cada exercício do catálogo carrega `instructions`: os passos de execução em português, um por linha. Quando existe um erro que machuca, ele vem na última linha prefixada com `Erro comum:`, para o cliente destacá-lo sem precisar adivinhar qual linha é.

## Regras de domínio que sustentam o produto

- **Identidades paralelas, não coluna `role`.** `users` é a identidade; `coach_profiles` e `athlete_profiles` penduram nela. A mesma pessoa pode ser personal e aluno.
- **Template → snapshot.** O personal edita `plan_templates`; o aluno recebe `assigned_plans`, uma cópia congelada. Editar o template nunca altera plano já atribuído.
- **Histórico indexado por exercício.** A carga registrada aponta para `exerciseId`, jamais para a posição na ficha — é o que faz o histórico sobreviver a troca e arquivamento de plano.
- **Aquecimento não é carga de trabalho.** Set do tipo `warmup` fica fora do histórico e do cálculo de recorde.
- **Soft delete** em tudo que tem histórico, com FK `ON DELETE RESTRICT`.

## Testes

A aposta é **teste de integração**: cada caso sobe o app com `app.inject` e bate em Postgres de verdade, exercitando roteamento, validação Zod, guard de autenticação, transação de tenancy e SQL de uma só vez. Não há mock de banco.

Todo módulo cobre o caminho feliz, a fronteira de isolamento entre tenants, cada regra de negócio da spec, e as rejeições de payload inválido e requisição sem token.

## Documentação

- [`docs/specs/backend-foundation.md`](./docs/specs/backend-foundation.md) — arquitetura e módulos
- [`docs/openapi.json`](./docs/openapi.json) — contrato gerado, consumido por web e app
- ADRs 0001–0006 em [`../ironforge-web/docs/adr/`](../ironforge-web/docs/adr/)
- Modelo de domínio canônico em [`../ironforge/docs/07-data-model-v2.md`](../ironforge/docs/07-data-model-v2.md)

## Licença

Software proprietário. Copyright © 2026 Emerson Silva. Uso, cópia, modificação ou distribuição não autorizados constituem infração civil e criminal sob as Leis 9.610/1998 e 9.609/1998 e o art. 184 do Código Penal. Ver [LICENSE](./LICENSE).
