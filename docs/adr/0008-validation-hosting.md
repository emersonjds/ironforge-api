# ADR 0008 — Hospedagem da fase de validação: Fly.io (gru) + Neon + R2

- **Status:** aceito · **Data:** 2026-08-25 · **Decisor:** `arc` · **Contexto:** validação de produto, 1–3 meses, 20–200 usuários reais
- **Substitui:** [ADR 0004 — Cloud, IaC e deploy: GCP](../../../ironforge-web/docs/adr/0004-cloud-provider-gcp.md) **para a fase de validação apenas**
- **Depende de:** [ADR 0005](../../../ironforge-web/docs/adr/0005-multi-tenant-rls.md) (RLS é critério eliminatório aqui), [ADR 0006](../../../ironforge-web/docs/adr/0006-offline-sync-contract.md), [ADR 0007](./0007-video-delivery.md)

> **Update 2026-12-27:** the pilot runs on Railway (API, panel, landing page and Postgres), described in `.railway/railway.ts`. The migration command below was corrected to the compiled one.

> Todos os preços foram consultados em **2026-08-25** nas páginas oficiais, com a fonte citada linha a linha. Preços de PaaS mudaram materialmente em 2025–2026 — reconferir antes de assinar.

---

## Contexto

O ADR 0004 escolheu GCP (Cloud Run + Cloud SQL + GCS + Cloud CDN + Transcoder API + Terraform + Cloud Armor + Secret Manager) para um sistema de 500 personais e 10.000 atletas. É um desenho correto para aquele destino e **errado para o mês que vem**: cada peça dele exige provisionamento, IaC e uma conta que não fecha em dois dígitos.

O objetivo mudou. O dono quer **produto no ar**, com 20 a 200 usuários reais, por 1 a 3 meses, ao menor custo e menor trabalho de setup. Descartou explicitamente "aprender AWS agora". Se validar, migra.

Estado real do código hoje (verificado, não presumido):

| Peça | Estado |
|---|---|
| API | Fastify 5 + Node ≥22, `npm run build` → `tsc`, `npm start` → `node dist/server.js`, healthcheck `GET /health` |
| **Dockerfile** | **não existe** (só `docker-compose.yml` para dev local) |
| Migrations | `npm run db:migrate` → `src/shared/db/migrate.ts`, abre conexão com `max = 1` e fecha (`client.end()`). Usa `tsx`, ausente da imagem de produção: o release command é `node dist/shared/db/migrate.js` (`npm run db:migrate:prod`) |
| Driver | `postgres` (postgres.js) + `drizzle-orm/postgres-js`; `createDatabase(url, max = 10)` — **pool client-side já existe** |
| Tenancy | `src/shared/tenancy/with-tenant.ts`: `db.transaction()` → `select set_config('app.current_coach_id', $1, true)` → query |
| Storage | `src/shared/storage/s3.ts`: `@aws-sdk/client-s3` com `forcePathStyle: true` + `getSignedUrl` — hoje contra MinIO |
| Painel | Next.js 16, `next build` / `next start`, **sem** `output: 'standalone'` |
| Mobile | Expo; precisa só de `EXPO_PUBLIC_API_URL` estável e build via EAS |

Duas consequências disso governam a decisão:

1. **O código já é portátil.** SDK S3 genérico, driver Postgres genérico, sem nada de GCP. Não há o que "desfazer" do ADR 0004 — ele nunca foi implementado. O que se decide aqui é onde plugar, não o que reescrever.
2. **`withTenant` custa 4 round-trips ao banco por request** (`BEGIN`, `set_config`, query, `COMMIT`). Isso torna a **colocalização API↔DB o termo dominante de latência**, não a distância do usuário até a API. Um deploy com API nos EUA e banco em São Paulo paga ~130 ms × 4 = **~520 ms por request**. Esse número elimina combinações, não preferências.

---

## Decisão

| Camada | Serviço | Região | Custo de entrada |
|---|---|---|---|
| API (Node) | **Fly.io Machines** | `gru` (São Paulo) | US$ 5,15/mês (`shared-cpu-1x` 512 MB) |
| Postgres | **Neon** | `aws-sa-east-1` (São Paulo) | Launch, sem taxa mínima (~US$ 5/mês no volume A) |
| Vídeos / objetos | **Cloudflare R2** | `auto` | US$ 0 (dentro do free tier) |
| Painel web | **Vercel Hobby** enquanto o beta for gratuito → **Fly.io** (2ª machine) quando cobrar | — | US$ 0 → US$ 5–9/mês |
| Secrets | `fly secrets` | — | US$ 0 |
| CI/CD | GitHub Actions → `flyctl deploy` | — | US$ 0 (repo público/free tier) |
| Migrations | `release_command = "node dist/shared/db/migrate.js"` no `fly.toml` | — | — |
| Dev local | `docker-compose` (Postgres + MinIO) — **mantido como está** | — | — |

**Fica de fora, deliberadamente:** IaC (Terraform/OpenTofu), CDN, transcodificação, Redis, WAF, pooler externo, réplicas, multi-região. Nenhum desses itens tem um segundo caso concreto em 200 usuários. Voltam com o ADR sucessor.

### O que muda no código

1. **Criar `Dockerfile`** multi-stage (Node 22, `npm ci` → `tsc` → `npm ci --omit=dev` → `node dist/server.js`). É a única peça nova, ~15 linhas, e é **exatamente o artefato que a AWS vai querer depois** — não é trabalho jogado fora.
2. **Criar `fly.toml`**: `primary_region = "gru"`, `[http_service]` na `PORT`, health check em `GET /health`, `release_command`.
3. **Storage → R2, sem tocar em código:** `STORAGE_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com`, `STORAGE_REGION=auto`, bucket e chaves. `forcePathStyle: true` já está no `s3.ts` e o R2 aceita.
4. **`DATABASE_URL` = endpoint *unpooled* do Neon** (o host **sem** o sufixo `-pooler`). Justificativa na seção seguinte.
5. **Domínio próprio desde o dia 1** para a API (`api.<dominio>`), para que `EXPO_PUBLIC_API_URL` compilado no app não aponte para um hostname descartável.
6. **Checklist de RLS no deploy:** a app conecta com **role não-owner** e as tabelas usam `FORCE ROW LEVEL SECURITY`. Sem isso, o dono da tabela ignora as policies silenciosamente e o `set_config` vira decoração — o teste passa, o isolamento não existe.

**Proibido nesta fase (é o que cria lock-in):** `@neondatabase/serverless`, Supabase Auth/Storage/`supabase-js`, DNS interno `.internal` do Fly no `DATABASE_URL`, variáveis `RAILWAY_*`/`FLY_*` lidas em regra de negócio.

---

## Critério eliminatório: RLS + `SET LOCAL` funcionando

O ADR 0005 define a invariante: contexto de tenant setado com `set_config(..., is_local => true)` **dentro da transação**. Cada candidato foi avaliado contra isso, não contra o marketing.

| Candidato | Postgres real? | RLS + `SET LOCAL` | Observação que decide |
|---|---|---|---|
| **Neon** | sim (Postgres gerenciado, extensões, roles) | **OK** | Endpoint *pooled* é PgBouncer em transaction mode. `SET LOCAL` dentro de transação funciona por construção — mas prepared statements do postgres.js são o problema real, não o `SET LOCAL`. **Resolvido usando o endpoint unpooled**: postgres.js já mantém pool próprio (`max = 10`), um pooler externo não compra nada com 1 instância. |
| **Supabase** | sim | OK, com dois footguns | (a) conexão direta `:5432` é **IPv6-only**; IPv4 só com add-on pago. (b) transaction pooler `:6543` **não suporta prepared statements** — exigiria `prepare: false` em `createDatabase`, que hoje não está lá. Usável, mas com duas armadilhas que não pagam nada em troca. |
| **Railway Postgres** | sim (container, conexão direta) | OK | Sem pooler por padrão, então `SET LOCAL` é trivialmente correto. Perde por outro motivo (região). |
| **Render Postgres** | sim | OK | Free **expira em 30 dias** e é apagado após 14 dias de carência — inaceitável para uma janela de 1–3 meses. |
| **Fly Managed Postgres** | sim (Postgres 16, pooling incluso) | OK | Eliminado por preço: plano mínimo **US$ 38/mês**. |

**Nenhum candidato foi eliminado por RLS.** `SET LOCAL` dentro de transação é justamente o padrão que sobrevive a qualquer pooler. O que elimina é preço, região e prazo de validade.

Fontes: [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) · [Supabase — connecting to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Render — free tier](https://render.com/docs/free) · [Fly — Managed Postgres](https://fly.io/docs/mpg/)

---

## Justificativa

### 1. Onde roda a API — Fly.io, porque é o único com São Paulo

| Plataforma | Entrada | Preço de recurso | Dorme? | Região BR? |
|---|---|---|---|---|
| **Fly.io** | pay-as-you-go | `shared-cpu-1x` 512 MB: US$ 3,19/mês base × **markup `gru` 1,615** = **US$ 5,15** · 1 GB: **US$ 9,21** · egress América do Sul **US$ 0,04/GB** · IPv4 compartilhado grátis (dedicado US$ 2/mês) · certificado por hostname US$ 0,10/mês | não (só se configurar auto-stop) | **sim — `gru`** |
| **Railway** | Hobby **US$ 5/mês com US$ 5 de uso incluso** | RAM US$ 10/GB/mês · CPU US$ 20/vCPU/mês · egress US$ 0,05/GB · volume US$ 0,15/GB/mês | não | **não** — só `us-west2`, `us-east4`, `europe-west4`, `asia-southeast1` |
| **Render** | Free US$ 0 · Starter **US$ 7/mês** | banda 5 GB inclusos, depois US$ 0,15/GB · disco US$ 0,25/GB/mês | **Free dorme após 15 min, ~1 min para acordar** | **não** — Oregon, Ohio, Virginia, Frankfurt, Singapore |

Fontes: [Fly pricing](https://fly.io/docs/about/pricing/) (markups de região extraídos do próprio `regionMarkups` da página: `"gru": 1.615384615`) · [Railway pricing](https://docs.railway.com/reference/pricing) e [Railway regions](https://docs.railway.com/reference/regions) · [Render pricing](https://render.com/pricing), [Render free](https://render.com/docs/free), [Render regions](https://render.com/docs/regions), [Render outbound bandwidth](https://render.com/docs/outbound-bandwidth)

**Custo real, não de tabela.** No Railway, a API do IronForge ociosa (~200 MB residentes, CPU quase zero fora de request) consome ~US$ 2–3/mês de RAM e menos de US$ 1 de CPU — **cabe nos US$ 5 inclusos**. Railway é, em dinheiro, o mais barato e o de menor trabalho: `git push`, Nixpacks detecta Node, sem Dockerfile. Perde por um motivo só, e é decisivo:

**Railway e Render não têm região no Brasil.** Com o banco em São Paulo (única opção gerenciada barata com região BR), os 4 round-trips do `withTenant` cruzam o hemisfério: **~520 ms por request tenant-scoped**. Com API e banco ambos na Virgínia, o round-trip ao banco some, mas cada chamada do app carrega ~120 ms de RTT — tolerável para o app do aluno, que é offline-first por [ADR 0006](../../../ironforge-web/docs/adr/0006-offline-sync-contract.md), e **desagradável no painel do personal**, que é online e conversacional.

O Fly em `gru` custa US$ 0,15/mês a mais que o Railway e coloca API e banco no mesmo metrô (RTT de milissegundos). Por quinze centavos, não há discussão.

**Render Free está fora por dormir.** Um atleta abrindo o app no meio da série e esperando ~1 minuto pela API é a pior primeira impressão possível numa validação. Render Starter (US$ 7) resolve o sono mas não a região.

### 2. Onde roda o Postgres — Neon `aws-sa-east-1`

- **Tem São Paulo** (`aws-sa-east-1`), o que fecha a conta de latência com o Fly `gru`. Supabase também tem; Railway e Render não.
- **Launch não tem taxa mínima mensal** — "you pay only for what you use; there's no minimum monthly fee" ([Neon plans](https://neon.com/docs/introduction/plans)). Isso é uma mudança relevante frente ao modelo antigo de US$ 19/mês fixos; **confirmar no cadastro**. Compute **US$ 0,106/CU-hora**, storage **US$ 0,35/GB-mês**.
- **É Postgres, não uma plataforma.** Nada do nosso código sabe que é Neon. Migrar para RDS é `pg_dump | pg_restore`.

**Por que não o Free plan, sendo grátis.** O Free dá 0,5 GB de storage, 5 GB de transferência e **100 CU-horas por projeto por mês**, com scale-to-zero obrigatório após 5 min ([Neon plans](https://neon.com/docs/introduction/plans)). 100 CU-horas, mesmo no menor passo de autoscale (0,25 CU), são ~400 horas de compute ativo — **menos que as 730 horas de um mês**. Se estourar, "your compute is suspended until the next billing period": o banco para de aceitar escrita no meio da validação. O Launch, sem piso de preço, custa praticamente o mesmo no volume A e **remove o penhasco**. Grátis com desligamento abrupto é mais caro que US$ 5.

**Por que não Supabase.** Só faria sentido pelo pacote (Auth, Storage, Realtime). Já temos auth própria (`@fastify/jwt` + `argon2`) e storage próprio (S3 SDK) — usar Supabase "só como Postgres" paga o preço do lock-in sem receber o benefício, e ainda traz IPv6-only na conexão direta e o problema de prepared statements no pooler transacional. O Free ainda **pausa o projeto após 1 semana de inatividade** e limita a 2 projetos ativos, o que é uma mina para uma demo que fica parada entre reuniões. Pro é US$ 25/mês, mais caro que a pilha inteira aqui proposta.

Fonte: [Supabase pricing](https://supabase.com/pricing)

### 3. Onde ficam os vídeos — R2, e a conta de egress é honesta

| | Cloudflare R2 | AWS S3 `sa-east-1` |
|---|---|---|
| Storage | **US$ 0,015/GB-mês** (10 GB-mês grátis) | **US$ 0,0405/GB-mês** (primeiros 50 TB) |
| Egress p/ internet | **grátis** | **US$ 0,15/GB** (primeiros 10 TB), depois 0,138 / 0,126 / 0,114 — **100 GB/mês grátis** agregados em toda a conta AWS |
| Class A (PUT/LIST) | US$ 4,50/milhão (1M grátis) | US$ 0,000007/req |
| Class B (GET) | US$ 0,36/milhão (10M grátis) | US$ 0,00000056/req |

Fontes: [R2 pricing](https://developers.cloudflare.com/r2/pricing/) · [AWS S3 pricing](https://aws.amazon.com/s3/pricing/) e AWS Price List API (`AWSDataTransfer`, `sa-east-1`, `SAE1-DataTransfer-Out-Bytes`) · [franquia de 100 GB/mês](https://aws.amazon.com/ec2/pricing/on-demand/)

**O achado que contraria a intuição:** na escala de validação, **S3 e R2 custam praticamente o mesmo (~US$ 0)** — porque os 100 GB/mês de egress grátis da AWS cobrem todo o consumo previsto (ver premissas abaixo: 28 GB/mês no cenário de 200 usuários). A vantagem do R2 **não** está no mês que vem.

Ela está no mês seguinte. **A virada acontece em 100 GB/mês de egress**, ou seja ~4.000 visualizações de clipe 720p (25 MB) por mês. Com o mix 70% YouTube / 30% upload do [ADR 0007](./0007-video-delivery.md), isso é atingido por volta de **600 atletas ativos**. A partir daí o S3 cobra US$ 0,15/GB e o R2 continua cobrando zero — exatamente a curva de US$ 660/mês que o ADR 0007 projetou para 10.000 atletas.

**Escolhemos R2 mesmo empatando hoje**, por três razões e nenhuma delas é preço imediato: (a) não tem penhasco, então ninguém precisa vigiar a conta durante a validação; (b) é o mesmo SDK e o mesmo `forcePathStyle` que já estão no `s3.ts` — zero código; (c) não abre conta AWS agora, que é precisamente o que o dono pediu para adiar.

**Storage da plataforma descartado:** o Fly não tem object storage nativo com egress grátis, e usar volume de Machine para vídeo é errado por construção (não é durável, não é servível por URL assinada, e o `presignGet` do `s3.ts` deixaria de funcionar).

### 4. Onde roda o painel — e o que o Hobby da Vercel proíbe

A política de Fair Use da Vercel é literal:

> "Hobby teams are restricted to non-commercial personal use only. All commercial usage of the platform requires either a Pro or Enterprise plan. Commercial usage is defined as any Deployment that is used for the purpose of financial gain of anyone involved in any part of the production of the project, including a paid employee or consultant writing the code."

Fonte: [Vercel Fair Use](https://vercel.com/docs/limits/fair-use-policy) · [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Vercel Pro](https://vercel.com/docs/plans/pro) — Pro = **US$ 20/mês** de platform fee, com 1 assento e US$ 20 de crédito de uso.

Leitura honesta: enquanto o beta for **gratuito para os personais**, sem cobrança, sem checkout, sem anúncio de venda, o Hobby é defensável. **No dia em que o primeiro personal pagar, vira uso comercial** e o Hobby deixa de ser uma opção — não por risco teórico, mas porque o texto cobre o caso diretamente.

Decisão: **Vercel Hobby durante o beta gratuito**, com a saída já escolhida e barata — uma segunda Machine no Fly `gru` (US$ 5,15 a 9,21/mês) roda `next start` ao lado da API, custa menos da metade do Vercel Pro e coloca o painel no mesmo metrô do banco (o painel é o cliente online, é ele que sente latência). Se o painel passar a depender de ISR/Image Optimization a ponto de doer, aí sim Vercel Pro a US$ 20.

O Next.js hoje **não** tem `output: 'standalone'`. Para rodar no Fly, ou se adiciona essa linha (imagem menor) ou se copia `.next` inteiro. Uma linha de config, decidida quando a migração acontecer — não agora.

---

## Custo

**Premissas à vista** (derivadas do [ADR 0007](./0007-video-delivery.md), escaladas para validação):

- Cenário A — **20 usuários**: 3 personais + 17 atletas.
- Cenário B — **200 usuários**: 30 personais + 170 atletas.
- Consumo de vídeo por atleta: 3 treinos/semana × 6 exercícios × 30% de consulta a demo ≈ **22 visualizações/mês**.
- Mix de fonte: **70% YouTube** (egress da Google, custo zero para nós) / **30% upload**.
- Clipe comprimido no cliente: **25 MB** (720p, 2 min).
- Acervo: 20 vídeos por personal, dos quais 30% são upload.
- Compute do banco: 0,25 CU com scale-to-zero — ~6 h/dia ativas no cenário A, ~16 h/dia no cenário B.

Daí: egress de vídeo **2,8 GB/mês** (A) e **28 GB/mês** (B); storage de vídeo **0,45 GB** (A) e **4,5 GB** (B) — ambos dentro do free tier de 10 GB do R2.

### Cenário A — 20 usuários

| Item | Serviço | US$/mês |
|---|---|---|
| API | Fly `shared-cpu-1x` 512 MB @ `gru` | 5,15 |
| Egress da API | ~1 GB × US$ 0,04 | 0,04 |
| Certificado TLS | 1 hostname × US$ 0,10 | 0,10 |
| Postgres | Neon Launch (~45 CU-h + 0,5 GB) | ~5,00 |
| Vídeos | R2 (dentro do free tier) | 0,00 |
| Painel | Vercel Hobby (beta gratuito) | 0,00 |
| **Total** | | **≈ US$ 10/mês** |

*Variante gratuita:* Neon Free zera os US$ 5 → **≈ US$ 5,30/mês**, ao preço do penhasco das 100 CU-horas descrito acima.

### Cenário B — 200 usuários

| Item | Serviço | US$/mês |
|---|---|---|
| API | Fly `shared-cpu-1x` 1 GB @ `gru` | 9,21 |
| Egress da API | ~10 GB × US$ 0,04 | 0,40 |
| Certificados TLS | 2 hostnames | 0,20 |
| Postgres | Neon Launch (~120 CU-h × 0,106 + 2 GB × 0,35) | 13,42 |
| Vídeos | R2 (28 GB de egress, free tier) | 0,00 |
| Painel | Vercel Hobby | 0,00 |
| **Total (beta gratuito)** | | **≈ US$ 23/mês** |
| Painel em Vercel Pro (quando cobrar) | +20,00 | |
| Painel em 2ª Machine Fly 1 GB | +9,21 | |
| **Total (produto cobrando)** | | **US$ 32 a US$ 43/mês** |

**Teto de segurança:** se o compute do Neon nunca suspender (health check batendo no banco, tráfego contínuo), 0,25 CU × 730 h = 182,5 CU-h = US$ 19,35 de compute + US$ 0,70 de storage = **US$ 20,05/mês** em vez de 13,42. O total do cenário B vai a ~US$ 30. Nenhuma linha desta conta tem cauda longa — não há item que possa explodir 10× sem que o número de usuários exploda junto.

**Fora da conta mensal:** domínio (~R$ 50/ano), Apple Developer Program (US$ 99/ano) e Google Play (US$ 25, uma vez) se o app for para as lojas; EAS Build tem free tier com fila.

---

## Alternativas descartadas

- **Manter o ADR 0004 (GCP) agora.** Não há nada errado com o desenho; ele resolve 10.000 atletas. Custa dias de Terraform, Artifact Registry, Cloud SQL, VPC connector e Secret Manager antes do primeiro usuário logar, e o Cloud SQL sozinho não desce de ~US$ 25–30/mês em `southamerica-east1` sem scale-to-zero. Errado para o mês que vem, certo para o ano que vem.
- **AWS agora.** Descartado pelo dono e coerente com o resto: ECS + RDS + S3 é mais setup e mais caro na entrada. O ADR 0004 já registra que **App Runner entrou em maintenance mode (abr/2026)** — a alternativa "simples" da AWS não existe mais.
- **Railway.** O mais barato em dinheiro (US$ 5/mês cobre API e sobra) e o de menor setup (sem Dockerfile). **Sem região no Brasil**; com o banco em São Paulo os 4 round-trips do `withTenant` viram ~520 ms/request, e com o banco na Virgínia o painel do personal come 120 ms em toda interação. Fica como **plano B imediato** se o Fly der problema: a troca custa o mesmo Dockerfile, já pronto.
- **Render Free.** Dorme após 15 min com ~1 min de retomada, e o Postgres Free **expira em 30 dias**. Incompatível com uma janela de validação de 1–3 meses e com um atleta no meio da série.
- **Fly Managed Postgres.** Seria a opção de menor latência (mesma rede privada da Machine), mas o plano mínimo Basic é **US$ 38/mês** — 4× a pilha inteira.
- **Supabase.** Ver seção do critério eliminatório. Descartado por lock-in sem contrapartida, IPv6-only na conexão direta, prepared statements no pooler transacional e pausa do Free após 1 semana.
- **S3 agora.** Empata com R2 no volume de validação (US$ ~0 nos dois), perde em simplicidade e exige abrir a conta AWS que o dono quer adiar. Adotar S3 é a última etapa da migração, não a primeira.
- **CDN, transcodificação, Redis, WAF, IaC.** Nenhum tem segundo caso concreto em 200 usuários. O ADR 0007 já demonstrou que CDN vale ~30% de uma conta de vídeo que aqui é **zero**, e que transcodificação se paga por qualidade de rede, não por custo — em 200 usuários, nenhum dos dois se paga por nada.

---

## Consequências

**Boas**

- Um `Dockerfile` e um `fly.toml` separam o projeto de estar no ar. Nenhuma linha de código de aplicação muda — R2 e Neon entram por variável de ambiente.
- API e banco no mesmo metrô: o custo estrutural dos 4 round-trips do `withTenant` fica em dezenas de milissegundos em vez de meio segundo.
- Conta mensal de dois dígitos baixos, sem item com cauda longa. O egress de vídeo, que o ADR 0007 identificou como "a conta inteira", é **US$ 0** por construção no R2.
- Todo artefato produzido aqui (Dockerfile, migrations como release step, contrato de env) é insumo direto do deploy AWS futuro.

**Ruins, e assumidas**

- **Sem IaC.** O ambiente vira conhecimento tácito em três dashboards. Mitigação mínima e obrigatória: `fly.toml` versionado no repo e um `.env.example` que liste **toda** variável de produção. Reconstruir do zero deve caber em uma tarde, não numa arqueologia.
- **Sem backup gerenciado além do que o Neon oferece por padrão.** Antes de existir usuário pagante, rodar `pg_dump` semanal para fora do Neon. É um cron de uma linha, e é a diferença entre um susto e o fim do projeto.
- **Single point of failure em tudo.** Uma Machine, um banco, sem réplica, sem failover. É a escolha certa para 200 usuários e é inaceitável para 2.000 — e o gatilho de saída é esse número, não uma data.
- **Vercel Hobby tem data de validade contratual**: o primeiro real cobrado a encerra. A alternativa já está precificada e é mais barata que o Pro.
- **O Fly `gru` custa 61,5% a mais que a região base** (markup 1,6154). É o preço de estar em São Paulo e está dentro da conta.
- **Risco maior da escolha:** o Fly.io é a peça com menos folga operacional da pilha — uma Machine, sem réplica, num provedor com histórico de incidentes mais barulhento que o dos hyperscalers. Se `gru` cair, a API cai. Mitigação aceita para a fase: `flyctl scale count 2` custa mais US$ 5,15 e pode ser ligado no dia em que a validação virar demonstração para investidor.

---

## Caminho de saída para AWS

O custo de migração é o que justifica esta escolha, não o preço mensal. Item a item:

| Peça | Trabalho de migração | Bloqueia? |
|---|---|---|
| API | O mesmo `Dockerfile` roda em ECS Fargate. Trocar `fly.toml` por task definition. | não |
| Postgres | `pg_dump` → `pg_restore` em RDS `sa-east-1`. Schema, policies de RLS, roles e migrations do Drizzle são Postgres puro. | não |
| Vídeos | `rclone sync` R2 → S3 e trocar 5 variáveis (`STORAGE_*`). Código inalterado — já é `@aws-sdk/client-s3`. | não |
| Painel | `next build` roda em qualquer lugar; adicionar `output: 'standalone'` se for para container. | não |
| Mobile | Nenhuma mudança se o domínio da API for próprio desde o dia 1. Se for `*.fly.dev`, exige **novo build e nova submissão às lojas**. | **sim, se errar o domínio** |

**Nada nesta pilha prende o projeto** — desde que as três proibições da seção "O que muda no código" sejam respeitadas. Vale repetir a que mais tenta: adotar `@neondatabase/serverless` por conveniência troca uma migração de `pg_dump` por uma reescrita da camada de acesso a dados. Não vale.

O único lock-in real da lista é o **domínio da API compilado no app Expo**. Um binário publicado com `EXPO_PUBLIC_API_URL=https://ironforge.fly.dev` amarra o projeto ao Fly pelo tempo que os usuários levarem para atualizar o app — que, em app de academia, é indefinido. **Domínio próprio no dia 1 é a decisão mais barata e mais irreversível deste ADR.**

---

## Quando o ADR 0004 (ou um sucessor AWS) volta a valer

Este ADR é explicitamente temporário. Ele é substituído quando **qualquer uma** destas condições for verdadeira:

1. **Receita recorrente existe** — há personais pagando assinatura. Aí indisponibilidade custa dinheiro e reputação, e single-node deixa de ser aceitável.
2. **Mais de ~500 atletas ativos**, ou egress de vídeo passando de 100 GB/mês. É onde a curva do ADR 0007 começa a subir e onde CDN e transcodificação passam a se pagar.
3. **Requisito de compliance ou contrato** exigindo isolamento, auditoria, backup com RPO definido ou residência de dados formal (LGPD com DPA assinado).
4. **A validação falhou** — nesse caso nada volta a valer, e o custo total do experimento terá sido de US$ 20 a US$ 70.

Enquanto nenhuma delas for verdadeira, o ADR 0004 fica com status **"suspenso — alvo de migração"**: continua sendo o destino desenhado, não a instrução vigente. O ADR sucessor deve reavaliar GCP vs AWS com o dado que hoje não temos — **o perfil real de uso**, medido por esta validação.
