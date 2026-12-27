# Deploy — checklist

Guia prático para subir o `ironforge-api` numa plataforma de container (Railway, Render, Fly ou equivalente). Sem enfeite: siga a ordem.

## 1. Build

A plataforma constrói a imagem a partir do `Dockerfile` na raiz (multi-stage: builda com `devDependencies`, roda `npm run build` e entrega uma imagem final só com `dist/`, dependências de produção e usuário não-root). Não precisa de configuração extra de build — só apontar a plataforma para o `Dockerfile`.

## 2. Variáveis de ambiente obrigatórias

| Variável | Obrigatória | O que é |
|---|---|---|
| `DATABASE_URL` | sim | Connection string do Postgres (`postgres://user:pass@host:5432/db`). |
| `DATABASE_SSL` | não | Default `verify-full` (TLS com certificado e hostname verificados). Use `disable` só quando o banco é alcançado por rede privada criptografada, como `postgres.railway.internal` no Railway, cujo Postgres não serve TLS na rede interna. |
| `JWT_SECRET` | sim | Segredo dos tokens de acesso/refresh. Mínimo 32 caracteres, gere um valor novo por ambiente (nunca reaproveite o de dev). |
| `PORT` | não | A plataforma injeta essa variável sozinha (Railway, Render e Fly todas fazem isso); o servidor já escuta em `process.env.PORT`. Não defina manualmente a menos que a plataforma exija. |
| `HOST` | não | Default `0.0.0.0`, já correto para container. Não mude. |
| `NODE_ENV` | recomendado | `production`. Desliga o Swagger UI (`/docs`) e a formatação de log de desenvolvimento. |
| `CORS_ORIGINS` | sim em produção | Lista de origens separadas por vírgula (ex.: `https://painel.ironforge.app`). **Se ficar vazio, o CORS desliga (`false`)** e o painel web não consegue chamar a API do browser. |
| `ACCESS_TOKEN_TTL` | não | Default `15m`. |
| `REFRESH_TOKEN_TTL_DAYS` | não | Default `30`. |
| `LOG_LEVEL` | não | Default `info`. |

### Storage (upload de vídeo — opcional)

Sem essas variáveis, upload de vídeo próprio fica indisponível (rota responde `503 STORAGE_UNAVAILABLE`) mas vídeos do YouTube continuam funcionando normalmente. Configure só se for habilitar upload:

| Variável | O que é |
|---|---|
| `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` | Credenciais do bucket. Sem as duas, storage fica desligado. |
| `STORAGE_BUCKET` | Nome do bucket. Default `ironforge-videos`. |
| `STORAGE_REGION` | Região. Default `us-east-1`. |
| `STORAGE_ENDPOINT` | **Omitir** para AWS S3 (o SDK resolve o endpoint da região sozinho). **Obrigatório** para o S3 local do `docker compose` (RustFS) ou Cloudflare R2 (ex.: `https://<account-id>.r2.cloudflarestorage.com`). |
| `STORAGE_FORCE_PATH_STYLE` | Normalmente não precisa setar — o padrão já é `true` quando `STORAGE_ENDPOINT` está definido (RustFS local/R2) e `false` quando não está (S3). Só use `true`/`false` para forçar o outro comportamento. |

## 3. Primeira subida: migrations

`db:migrate` usa `tsx`, que não existe na imagem de produção — a imagem já vem com as migrations compiladas em `dist/shared/db/migrate.js`.

**Rode as migrations como um passo separado, antes do deploy assumir tráfego**, configurando o comando de release/pre-deploy da plataforma (Railway: `preDeploy` em `.railway/railway.ts`, aplicado com `railway config plan` e `railway config apply`, porque o `railway.json` deixou de ser lido em 2026-12-01; Render: "Pre-Deploy Command"; Fly: `release_command` no `fly.toml`):

```
node dist/shared/db/migrate.js
```

**Não** rode migration no boot do servidor (`server.ts`). Com mais de uma instância, dois processos rodando `migrate()` ao mesmo tempo correm risco real de colidir — o migrator do Drizzle não usa lock (advisory lock ou equivalente), só confere a última migration aplicada antes de rodar as pendentes. Um comando de release roda uma única vez por deploy, independente de quantas instâncias a plataforma sobe depois — resolve a concorrência sem precisar de lock manual.

Localmente (fora do container), o mesmo efeito é `npm run db:migrate` (usa `tsx` + `.env`).

> Se a plataforma for **Fly.io** (ver [ADR 0008](./adr/0008-validation-hosting.md)): o `release_command` do `fly.toml` roda a **mesma imagem final**, sem `devDependencies` — `npm run db:migrate` (que chama `tsx`) falharia ali. Use `release_command = "node dist/shared/db/migrate.js"`.



## 4. Seed inicial (opcional, mas necessário pro catálogo de exercícios existir)

Depois da primeira migration, popule o catálogo de exercícios:

```bash
npm run db:seed         # catálogo de exercícios global
npm run db:seed:videos  # vídeos demo dos exercícios
```

Esses dois scripts usam `tsx`, então rode-os localmente (ou num shell dentro do container de build, nunca na imagem final de produção, que não tem `tsx`) apontando `DATABASE_URL` para o banco de produção. São seed de **catálogo**: dado público e reutilizável, seguro em produção.

**`npm run db:seed:demo` nunca roda em produção.** Cria duas contas de teste (`personal@ironforge.test` / `aluno@ironforge.test`) só para validar o produto em ambiente local ou de staging. O script recusa rodar com `NODE_ENV=production` e exige a variável `SEED_DEMO_PASSWORD` (sem valor padrão, sem imprimir a senha no log):

```bash
SEED_DEMO_PASSWORD=$(openssl rand -base64 24) npm run db:seed:demo
```

## 5. Confirmar que subiu

1. `GET /health` deve responder `200 {"status":"ok"}`. Esse é o endpoint que a plataforma deve usar como health check.
2. `GET /docs` (Swagger UI) só existe fora de produção — com `NODE_ENV=production` ele fica desligado de propósito, não é bug se der 404.
3. Para validar contrato contra o painel web ou o app, use o `docs/openapi.json` do repo — em produção o Swagger UI fica desligado, não existe rota HTTP servindo o JSON.
4. `docker logs` (ou o painel de logs da plataforma) não deve ter nenhum erro de conexão com `DATABASE_URL` nem de `Invalid environment configuration` (erro do `loadEnv` quando falta variável obrigatória).

## 6. Backup and restore

Railway backs up the Postgres volume on three schedules, active since 2026-12-14:

| Schedule | Kept for |
|---|---|
| Daily | 6 days |
| Weekly | 27 days |
| Monthly | 89 days |

The most data a restore can lose is one day. Point-in-time recovery is available (`railway postgres pitr enable --service Postgres`) and is off during the pilot: it adds a bucket, a recurring cost and a database redeploy.

Check the schedules and the backups:

```bash
railway postgres pitr schedule list --service Postgres
railway postgres pitr backup list --service Postgres
```

### Restore into a new service (production untouched)

1. Get the volume instance id:

   ```bash
   railway api 'query($e:String!){environment(id:$e){volumeInstances{edges{node{id serviceId}}}}}' --raw-var e=<environment-id>
   ```

2. Restore the chosen backup. `NEW_SERVICE` matters: the default, `IN_PLACE`, swaps the production volume.

   ```bash
   railway api 'mutation($b:String!,$v:String!){volumeInstanceBackupRestore(volumeInstanceBackupId:$b,volumeInstanceId:$v,destination:NEW_SERVICE){workflowId}}' --raw-var b=<backup-id> --raw-var v=<volume-instance-id>
   ```

3. The new service `Postgres-restored-<date>` arrives as a staged change. Review it in the dashboard (it must only create that service) and deploy it.
4. Compare it with production, running the same query on both services:

   ```bash
   railway ssh --service <service> -- psql -U postgres -d railway -Atc "select count(*) from load_history_entries"
   ```

5. For a test, delete the restored service and its volume. For a real recovery, point `DATABASE_URL` of the `api` service at the restored one and redeploy.

### Last test

2026-12-27, backup of the same day at 11:22 UTC: 20 s to restore the volume and 15 s to deploy the service. Users, exercises, sessions, set logs, load history, assigned plans and migrations had the same counts as production, and the load history had the same hash.
