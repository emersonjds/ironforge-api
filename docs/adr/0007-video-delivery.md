# ADR 0007 — Entrega de vídeo: playback resolvido no servidor, YouTube como fonte primária

- **Status:** aceito · **Data:** 2026-08-24 · **Decisor:** `arc` · **Contexto:** [`specs/video-library.md`](../specs/video-library.md) · **Depende de:** [ADR 0004](../../../ironforge-web/docs/adr/0004-cloud-provider-gcp.md), [ADR 0005](../../../ironforge-web/docs/adr/0005-multi-tenant-rls.md), [ADR 0006](../../../ironforge-web/docs/adr/0006-offline-sync-contract.md)

> Primeiro ADR hospedado em `ironforge-api`. A numeração continua a sequência de `ironforge-web/docs/adr/` porque a série é da plataforma, não do repositório.

## Contexto

`src/modules/videos/` entrega uma biblioteca de vídeos por coach, ligada a exercícios por `exercise_demos`, com duas fontes (`youtube`, `upload`) e um objeto `playback` resolvido no servidor. O binário nunca passa pela API: `POST /videos/uploads` devolve um presigned PUT, o cliente sobe direto para o object storage, `POST /videos/:id/complete` confirma.

Dois clientes consomem isso e não se parecem:

| | Painel do personal (Next.js) | App do aluno (Expo) |
|---|---|---|
| Rede | banda boa, estável | Wi-Fi de academia, 3G no subsolo, offline frequente |
| Tela | grande, player nativo do browser | pequena, YouTube só dentro de WebView |
| Operação dominante | **upload** de arquivo grande | **leitura** durante a série |
| Tolerância a falha | recarrega a página | está no meio de um treino |

A mecânica está construída e testada, mas nunca foi avaliada contra escala, custo, offline e as invariantes de tenancy do ADR 0005. Este ADR fecha essas seis questões antes de a implementação virar dívida.

## Decisão

### 1. A fronteira de `playback` no servidor está certa. A tenancy de `exercise_demos` está errada.

`playback` como união discriminada (`youtube | file | unavailable`) resolvida no servidor é a melhor decisão do módulo e fica. O cliente faz `switch (playback.kind)`, não política: ele escolhe **player**, o servidor escolhe **alvo**. É isso que mantém o bucket privado e que permite trocar MP4 → HLS → signed cookie de CDN sem tocar em nenhum dos dois clientes.

O que está sub-modelado é a tabela de junção. `exercise_demos` **não tem coluna de dono**. Consequências reais, não hipotéticas:

- `service.linkDemo` não repete o guard de `PLATFORM_VIDEO_IMMUTABLE` que `updateDemo` e `unlinkDemo` já têm. Como `findVisible` enxerga vídeos de plataforma, **qualquer coach autenticado pode, com uma requisição, gravar seu `coachNote` na linha de um vídeo do catálogo global e promovê-lo a primary** — e `repository.linkDemo` demote todos os demos de plataforma daquele exercício (`v.coach_id is not distinct from null`). O texto injetado é servido a **todos os atletas da plataforma**, porque `listDemos` libera `coachId is null` para qualquer viewer. É escrita cross-tenant com leitura cross-tenant, exploitable hoje.
- Não existe coluna sobre a qual escrever uma policy de RLS, então o buraco não tem rede de segurança.
- Não existe lugar legítimo para o caso de produto oposto: o coach que quer **sua própria nota** sobre um vídeo do catálogo.

Decisão: `exercise_demos` ganha `coachId uuid null` (null = catálogo da plataforma), promovido à chave primária composta `(exerciseId, videoId, coachId)`. É a coluna de tenancy que a tabela já deveria ter — não é abstração especulativa, é o requisito do ADR 0005 aplicado a uma tabela que escapou dele.

O único ponto onde o servidor decide **de menos** é `performerGender`: `AthleteProfile.videoPerformerPref` (`same|any`) não tem contra o quê resolver `same`, então o backend empurra a decisão para um query param do cliente. Preferência que nada consegue honrar é config morta — ou o perfil ganha o campo e o servidor resolve, ou `videoPerformerPref` sai do modelo.

### 2. Vídeo exige conexão. O que sincroniza é metadado, nunca playback.

Posição escolhida entre as três: **aceitar que vídeo exige conexão**, e tornar a ausência um estado de primeira classe em vez de um erro.

O que entra no pull por cursor do ADR 0006 é a **identidade do demo** — `videoId`, `title`, `coachNote`, `source`, `youtubeVideoId`, `thumbnailUrl`, `isPrimary`. O que **nunca** entra é `playback`: URL assinada é estado que expira dentro de uma representação que não expira, e sincronizar isso garante um cache envenenado às 19h. O app resolve `playback` sob demanda pelo endpoint que já existe.

Custo aceito, explícito: **o aluno no subsolo vê o poster e a dica do coach, não o movimento.** Isso é defensável porque `coachNote` ("cotovelo a 45 graus") é texto, viaja de graça no payload do plano, e é a maior parte do valor da instrução. O vídeo é o luxo, a dica é o produto.

Para `exercise_demos` sequer poder entrar nesse contrato, ela precisa de `updatedAt`, `version` e `deletedAt` — hoje tem só `createdAt`, e `unlinkDemo` (e o `softDelete` de vídeo, que faz `tx.delete(exerciseDemos)`) apaga a linha em hard delete. Sem tombstone, o cliente offline nunca aprende que o link sumiu. Isso viola tanto o ADR 0006 quanto a regra de soft delete do `CLAUDE.md`.

### 3. YouTube: validar no cadastro com oEmbed, cachear só a thumbnail, revalidar periodicamente.

Dentro do Expo, YouTube é WebView (`react-native-youtube-iframe`) — sem player nativo, sem tela cheia decente, sem offline. **Não funciona offline e não pode ser feito funcionar:** os Termos de Serviço do YouTube proíbem download e cache do conteúdo. Isso não é limitação técnica a contornar, é uma restrição que o desenho tem de respeitar.

A **thumbnail** é outra coisa: `i.ytimg.com/vi/<id>/hqdefault.jpg` é uma imagem comum. Cachear no cache de imagem do app vale a pena e é o que dá ao aluno offline um cartão reconhecível em vez de um retângulo cinza. Custo desprezível (~15 KB por demo).

O risco de `embeddable: false` é real e hoje é **descoberto na frente do aluno**: `createFromYoutube` extrai o id por regex, grava `status: 'ready'` e nunca pergunta nada ao YouTube. Vídeo privado, deletado, com restrição de idade, bloqueado por região ou com embed desabilitado pelo dono entra na biblioteca como saudável. Agrava: `resolvePlayback` testa `source === 'youtube'` **antes** de olhar `status`, então mesmo um vídeo marcado `error` continua devolvendo `kind: 'youtube'` — a revalidação não teria como se expressar.

O backend deve, no cadastro, chamar **oEmbed** (`https://www.youtube.com/oembed?url=…&format=json`): sem chave, sem quota, resposta não-2xx para privado/deletado/não-embeddável, e de quebra devolve `title`, `author_name` e `thumbnail_url` reais. Não-2xx → `422 YOUTUBE_NOT_EMBEDDABLE`. É o degrau da escada que segura; a Data API v3 (`part=status` → `embeddable`, `regionRestriction`, `duration`) exige chave e quota e só se justifica se a taxa de falso-positivo do oEmbed incomodar.

Como um vídeo pode sair do ar depois, um job periódico revalida a biblioteca e move para `status: 'error'` com `errorReason`. O contrato já suporta isso sem mudança: `playback.kind = 'unavailable'` carrega o motivo.

### 4. Upload resumable é otimização prematura. O problema é o tamanho do arquivo, e o limite de 500 MB é decorativo.

Um clipe de 2 min de celular moderno em 4K tem ~300 MB. O mesmo clipe em 720p H.264 tem ~25 MB — **12× menor**, e 720p é mais do que suficiente para demonstrar um agachamento numa tela de 6". Resolver 300 MB com multipart é resolver o problema errado: o passo menor é **não subir 300 MB**.

Ordem decidida:

1. **Compressão no cliente antes do upload** (`react-native-compressor` no Expo, `MediaRecorder`/canvas no web). Zero trabalho de backend, resolve o custo de egress do item 5 e a maior parte das falhas de rede de uma vez.
2. **Fechar o limite, que hoje não existe.** `sizeBytes` é declarado pelo cliente e nunca conferido: o presign não assina `ContentLength`, então um coach declara 1 KB e faz PUT de 5 GB. Assinar `ContentLength` no `PutObjectCommand` (o SDK inclui o header na assinatura) e ler o `ContentLength` real do `HeadObjectCommand` no `complete`, rejeitando divergência. Duas linhas cada, e é a única verdade server-side sobre tamanho.
3. **Subir o TTL do presign de 15 min para 1 h.** 300 MB a 2 Mbps são 20 minutos: a URL expira no meio do upload que ela mesma autorizou.
4. **Só então**, se a telemetria pedir: multipart. A telemetria é de graça — contar vídeos parados em `pending` há mais de 1 h já mede a taxa de upload abortado.

Multipart S3 fica registrado como próximo passo, não como agora. Nota de portabilidade para quando chegar: MinIO fala multipart S3, GCS resumable de sessão é semântica própria (`x-goog-resumable: start`) — escolher multipart S3 preserva o caminho único de código que o ADR 0004 comprou.

### 5. Custo: egress é a conta inteira, e o tamanho do arquivo é o multiplicador.

**Premissas à vista:** 500 personais × 20 vídeos = 10.000 vídeos · 500 × 20 alunos ativos = 10.000 atletas · 3 treinos/semana × 6 exercícios × 30% de consulta a demo ≈ 22 visualizações/atleta/mês → **220.000 visualizações/mês** · clipe de 2 min: 300 MB cru, 25 MB em 720p · GCS Standard `southamerica-east1` US$ 0,020/GB/mês · egress GCS→internet América do Sul US$ 0,12/GB · Cloud CDN América do Sul ~US$ 0,08/GB.

| Cenário | Storage | Egress | Total/mês |
|---|---|---|---|
| A — 100% upload, arquivo cru (hoje) | 3 TB → US$ 60 | 66 TB → US$ 7.920 | **~US$ 8.000** |
| B — 100% upload, 720p | 250 GB → US$ 5 | 5,5 TB → US$ 660 | **~US$ 665** |
| B+CDN — 90% hit rate | US$ 5 | US$ 396 + US$ 66 origem | **~US$ 470** |
| C — 70% YouTube / 30% upload, 720p | 75 GB → US$ 1,50 | 1,65 TB → US$ 198 | **~US$ 200** |
| C+CDN | US$ 1,50 | ~US$ 139 | **~US$ 140** |
| D — 90% YouTube, 720p | 25 GB → US$ 0,50 | 0,55 TB → US$ 66 | **~US$ 67** |

Leitura: A → C é **40×**. Compressão no cliente sozinha vale 12×; a participação do YouTube é linear (cada ponto percentual de YouTube tira ~1% da conta de vídeo, e a 70% já corta US$ 660 → US$ 198); CDN vale ~30%. **O desenho quebra primeiro no egress, e o gatilho é o tamanho do arquivo, não a quantidade de usuários** — 500 personais com arquivo cru custam mais que 5.000 com 720p.

Antes do custo, porém, quebra uma coisa estrutural: **a URL assinada por requisição é hostil a CDN por construção.** `resolvePlayback` gera `expiresAt = now + 1h` a cada chamada, produzindo uma query string diferente para cada viewer e cada request. Nenhuma camada de cache — Cloud CDN, cache HTTP do device, retomada de download parcial — consegue reaproveitar nada. Colocar Cloud CDN na frente hoje compra zero. Correção: arredondar a expiração para uma fronteira fixa (a hora cheia seguinte), tornando a URL byte-idêntica para todos os viewers dentro da janela. É a pré-condição dos 90% de hit rate da tabela.

Registrado como não-problema, para não gastar atenção: `presignGet` é HMAC local, sem chamada de rede e sem custo — regenerar por requisição não custa nada em dinheiro, só em cacheabilidade. E a transcodificação, quando vier, custa ~US$ 0,03/min no Transcoder API → ~US$ 180 pelo corpus inteiro. Transcodificação **não é problema de custo**: ela se paga porque ABR serve 480p (~8 MB) a um celular em 3G em vez de 25 MB, cortando egress ~3× e o tempo até o primeiro frame.

### 6. Ordem de risco para produção

1. **Tenancy de `exercise_demos`** — sem `withTenant`, sem RLS, sem coluna de dono, com escrita cross-tenant aberta em `linkDemo`. Único item exploitable hoje.
2. **Limite de upload não enforçado** — `sizeBytes` decorativo, presign sem `ContentLength`, sem quota por plano do personal. Um coach autenticado gera custo ilimitado.
3. **YouTube não validado no cadastro** — demo morto na frente do aluno; sem revalidação; `resolvePlayback` ignora `status` para YouTube.
4. **URL assinada não-cacheável** — bloqueia CDN e retomada de download.
5. **`exercise_demos` fora do contrato de sync** — faltam `updatedAt`/`version`/`deletedAt`; unlink em hard delete não gera tombstone.
6. **Sem transcodificação** — MP4 progressivo em 3G; egress 3× maior que ABR.
7. **Verificação de conteúdo é rótulo, não moderação** — `verifiedBy` recebe o próprio `coachId`: o coach verifica a si mesmo. Sem denúncia, sem triagem NSFW. Risco reputacional e de LGPD.
8. **Resiliência de upload** — presign de 15 min contra upload de 20 min, sem resumable, sem visibilidade de `pending` preso.
9. **Paginação por offset em `GET /videos`** — contraria o ADR 0006 para qualquer coisa que venha a sincronizar; `ilike '%…%'` faz scan (irrelevante a 10 mil linhas, anotado).
10. **`videoPerformerPref` é config morta** — resolver no servidor ou remover.

## Justificativa

- **Playback no servidor** é o que sustenta ADR 0004: dá para trocar presigned GCS → Cloud CDN signed URL → signed cookie para HLS mexendo em um arquivo, sem release coordenado de dois clientes em repos separados que versionam independente.
- **YouTube como fonte primária** tira a pipeline de transcodificação do caminho crítico e transfere a conta de egress para o balanço da Google. É a alavanca de custo mais forte do desenho e já está construída.
- **`playback` fora do sync** respeita o ADR 0006 em vez de contorná-lo: entidade sincronizável precisa de `updatedAt`/`version`/`deletedAt`, e uma URL com TTL não tem nenhum dos três. Sincronizar o que não é sincronizável é como se acumula corrupção de cache.
- **Compressão antes de resumable** segue a regra da casa: menos código costuma ser a resposta certa. Multipart é ~150 linhas mais duas divergências entre MinIO e GCS; compressão no cliente é uma chamada de biblioteca e resolve custo e falha de rede ao mesmo tempo.
- **Coluna de dono em `exercise_demos`** não é camada nova: é a coluna de tenancy que ADR 0005 já exige de toda tabela com escopo de coach, e habilita simultaneamente RLS, nota por coach e primary por coach.

## Alternativas descartadas

- **Cachear o arquivo de vídeo no device.** Proibido pelos ToS do YouTube para os ~70% do catálogo que vêm de lá; para os 30% restantes exige prefetch de dezenas de MB exatamente na rede que dissemos ser ruim, mais gestão de storage e política de evicção no app, mais renovação de URL assinada para atualizar. Muito código para cobrir o caso em que o produto ainda funciona sem ele.
- **Renovar a URL sob demanda como resposta ao offline.** Não é solução: renovar exige conexão, que é justamente o que falta. Isso já é o caminho online normal e o código já faz.
- **Upload multipart/resumable agora.** Otimização prematura enquanto o cliente sobe 4K. Volta à mesa quando a telemetria de `pending` preso mostrar taxa de abandono real.
- **YouTube Data API v3 no cadastro.** Dá `embeddable` e `regionRestriction` explícitos, mas exige chave, quota diária e tratamento de rate limit. oEmbed cobre privado/deletado/não-embeddável sem nada disso.
- **Servir vídeo por proxy da API.** Mataria o Cloud Run com bytes que não são dele e jogaria fora o presign. O binário não passa pela API — invariante do ADR 0004, mantida.
- **Engine de sync de terceiros para vídeo.** Já descartada no ADR 0006 para o domínio inteiro; vídeo não é razão para reabrir.
- **`role`/coluna de moderação agora.** Sem o segundo caso concreto (não há operação de moderação, nem denúncia, nem equipe), fica como risco anotado, não como tabela.

## Consequências

**Migration nova** (`drizzle/0004_*.sql`), pendente: `ENABLE ROW LEVEL SECURITY` + policy em `videos` (`coach_id IS NULL OR coach_id = current_coach_id()` no `USING`, `coach_id = current_coach_id()` no `WITH CHECK`) e em `exercise_demos` (mesma forma sobre a nova `coach_id`). `exercise_demos` recebe `coach_id`, `updated_at`, `version`, `deleted_at`, e a PK vira `(exercise_id, video_id, coach_id)`.

**`src/modules/videos/service.ts`:** guard `PLATFORM_VIDEO_IMMUTABLE` em `linkDemo`, igual ao que `updateDemo` e `unlinkDemo` já fazem; `resolvePlayback` passa a checar `status` antes de ramificar por `source`; `expiresAt` arredondado para a hora cheia; chamada oEmbed em `createFromYoutube`; todas as operações com escopo de coach passam a rodar dentro de `withTenant`, como os outros seis módulos.

**`src/modules/videos/repository.ts`:** `update` e `softDelete` filtram por `coachId` no `WHERE`, não só por `id` — RLS é rede, não mecanismo; métodos passam a receber `tx` em vez de fechar sobre `db`; `unlinkDemo` vira soft delete.

**`src/shared/storage/s3.ts`:** `presignPut` assina `ContentLength`; `objectExists` passa a devolver o tamanho real para o `complete` reconciliar.

**Custo de manter:** o app do aluno ganha um estado "vídeo indisponível offline" de verdade — tela, cópia em português, thumbnail cacheada. Não é um erro escondido, é uma tela desenhada. Fica combinado com o time de mobile.

**O que este ADR não decide:** signed cookies de CDN, HLS/ABR, e o momento de ligar o Transcoder API. Todos ficam aditivos sobre o contrato atual — preenchem `hlsUrl`, `durationSeconds`, movem `status`, e nenhum cliente muda. Voltam quando o egress da tabela do item 5 passar de US$ 500/mês ou quando a telemetria de tempo-até-primeiro-frame no app justificar.
