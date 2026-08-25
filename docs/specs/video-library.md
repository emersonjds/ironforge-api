# Spec — Video library: upload, catalog link and playback

- **Date:** 2026-08-24
- **Status:** implemented — see [ADR 0007](../adr/0007-video-delivery.md) for the delivery decisions and the remaining risks
- **Depends on:** [`backend-foundation`](./backend-foundation.md), ADR 0004 (GCS/CDN), `../ironforge-web/docs/specs/video-library.md`

## Problem

An athlete reading "Barbell Bench Press, 3×8-12, RIR 2" on the phone still does not know how the movement looks. The coach has the demonstration in their head and nowhere to put it.

The coach needs one library of movement videos — recorded by them or curated — attachable to any exercise, and the athlete needs to see the right one inside the workout, on the phone, without leaving the set they are logging.

## Decision

A video is a first-class entity owned by a coach, attached to exercises through `exercise_demos`. It arrives from one of two sources:

| Source | How it gets in | Playback |
|---|---|---|
| `youtube` | Coach pastes a YouTube URL; the backend extracts the id | Embed URL plus YouTube thumbnail, `ready` immediately |
| `upload` | Coach requests a pre-signed URL and sends the file straight to object storage | Signed playback URL with short TTL |

**The binary never passes through the API.** `POST /videos/uploads` creates the record as `pending` and returns a pre-signed `PUT`; the browser or the phone uploads directly to storage; `POST /videos/:id/complete` flips it to `ready`. This is the flow ADR 0004 describes for GCS, and it works unchanged against MinIO in development because both speak S3.

**Why YouTube is a first-class source and not a shortcut.** It removes the transcoding pipeline from the critical path: a coach can build a complete, demonstrable library today, and the platform ships with curated demos for the global catalog. Coaches who want their own execution, their own cues, their own gym, upload it. Both live side by side in the same library.

### Not doing now

Transcoding to adaptive HLS, thumbnail and GIF generation, CDN signed cookies, in-browser trimming. The columns (`hlsUrl`, `gifUrl`, `durationSeconds`) already exist and `status` already carries `processing`, so the pipeline is additive: it fills fields and moves the status, changing no contract. Registered in the follow-ups.

## Data

Two tables, both already described in the canonical domain model.

```
videos            id · coachId (null = platform catalog) · source · title
                  youtubeVideoId · storageKey · mimeType · sizeBytes
                  status (pending|processing|ready|error) · errorReason
                  durationSeconds · thumbnailUrl · hlsUrl · gifUrl
                  performerGender · verifiedBy · verifiedAt
                  updatedAt · version · deletedAt

exercise_demos    exerciseId · videoId · isPrimary · coachNote · createdAt
                  (composite primary key, one row per pair)
```

`videos.coachId is null` means the platform catalog — visible to everyone, editable by nobody through the API, the same rule the exercise catalog already follows.

## Endpoints

Coach-scoped unless stated.

| Method | Path | Rule that matters |
|---|---|---|
| `POST` | `/videos/uploads` | Creates a `pending` video and returns `{ videoId, uploadUrl, expiresAt }`. Accepts `contentType` and `sizeBytes`; rejects a non-video mime type and anything over 500 MB before issuing the URL |
| `POST` | `/videos/:id/complete` | Confirms the upload, verifies the object exists in storage, moves to `ready`. Missing object → 409 `UPLOAD_NOT_FOUND` |
| `POST` | `/videos/youtube` | Accepts any YouTube URL form (`watch?v=`, `youtu.be/`, `/embed/`, `/shorts/`), extracts the id, stores as `ready` |
| `GET` | `/videos` | The coach's library plus the platform catalog. Filters: `status`, `source`, `performerGender`, `search`, `linkedToExerciseId` |
| `GET` | `/videos/:id` | Own or platform video; another coach's → 404 |
| `PATCH` | `/videos/:id` | Title, `performerGender`, verification. Platform video → 403 `PLATFORM_VIDEO_IMMUTABLE` |
| `DELETE` | `/videos/:id` | Soft delete, and its demo links go with it |
| `POST` | `/exercises/:id/demos` | Links a video to an exercise. Only one `isPrimary` per exercise per owner — promoting a new primary demotes the previous one in the same transaction |
| `PATCH` | `/exercises/:id/demos/:videoId` | `isPrimary`, `coachNote` |
| `DELETE` | `/exercises/:id/demos/:videoId` | Unlinks, 204 |
| `GET` | `/exercises/:id/demos` | **Coach and athlete.** Returns playable demos for that exercise |

### What the athlete gets

`GET /exercises/:id/demos` is the endpoint the mobile app calls when the athlete taps an exercise mid-workout. It returns, in order:

1. The primary demo from **their own coach**, if there is one.
2. The coach's remaining demos.
3. The platform catalog demos.

The coach's own execution outranks the generic one — that is the product's position: the athlete follows their coach, not a stock video.

Each item carries a resolved `playback` object so the client never builds URLs:

```json
{
  "videoId": "…", "source": "youtube", "title": "…", "coachNote": "…",
  "isPrimary": true, "performerGender": "all",
  "playback": {
    "kind": "youtube",
    "youtubeVideoId": "…", "embedUrl": "…", "watchUrl": "…", "thumbnailUrl": "…"
  }
}
```

For an uploaded video, `kind` is `file` and `playback.url` is a signed URL with a short TTL, regenerated per request. Storage stays private.

**Performer segmentation** is exposed as a filter (`performerGender=male|female|all`), never as a gendered label in the UI — the clients render it as silhouette A / B / both. `AthleteProfile.videoPerformerPref` is `same|any`, but the profile has no gender field to resolve `same` against, so the backend honours the explicit query filter and the resolution of `same` stays a follow-up rather than an invented inference.

## Storage

`src/shared/storage/` wraps the S3 API with three operations: `presignPut`, `presignGet`, `objectExists`. MinIO in development via docker-compose, GCS in production through its S3-compatible endpoint — the same code path, only the endpoint and credentials change.

Object key: `coaches/<coachId>/videos/<videoId>.<ext>`, which gives per-tenant prefix isolation as ADR 0005 requires.

When storage is not configured, upload endpoints answer 503 `STORAGE_UNAVAILABLE` and everything else — YouTube videos, links, playback — keeps working. A developer without MinIO running still gets a usable API.

## Seed

The global catalog gets curated YouTube demos attached to its most common exercises, so a fresh clone shows real demonstrations rather than empty states. Seeded as platform videos (`coachId = null`) and idempotent, like the exercise seed.

## Swagger

The contract is the deliverable, so `/docs` must be usable as a console, not just readable:

- Every route declares its error responses, not only the success one. A shared `errorResponse` helper produces the `{ error: { code, message, details } }` shape for 400/401/403/404/409/422.
- `bearerAuth` is declared and the **Authorize** button works, so an operator can register, paste the token and exercise every endpoint from the browser.
- Every tag carries a description; every operation carries `operationId`, so generated SDKs get sane method names.
- `npm run openapi:generate` writes `docs/openapi.json` in the same commit as the routes.

## Decisions taken during implementation

Three things changed from the design above, each because building it exposed something the design missed.

**A demo link belongs to the coach who created it.** `exercise_demos` originally had no owner column, which meant two coaches attaching the same platform video to the same exercise fought over one row: the second one's note overwrote the first, and the text was served to every athlete on the platform. The table now carries `coachId` (null = the platform's own link). Two coaches attach the same curated video with their own note and their own primary, and neither sees the other's. This also turned a bug into a feature the product wanted anyway — a coach adopting a catalog video and putting their own cue on it.

**The uploaded size is verified, not trusted.** `sizeBytes` came from the client and nothing checked it, so a coach could declare 1 KB and PUT 5 GB. The pre-signed URL now signs `ContentLength`, and `complete` reads the real size from the object, rejecting a mismatch with `409 UPLOAD_SIZE_MISMATCH`. The upload URL also lives an hour instead of fifteen minutes — 300 MB on gym wifi outlasted the URL that authorized it.

**A YouTube video is checked before it enters the library.** The id was extracted by regex and stored as `ready` without asking YouTube anything, so a private, deleted or non-embeddable video only failed in front of the athlete. Registration now calls oEmbed (no key, no quota) and answers `400 YOUTUBE_NOT_EMBEDDABLE`. It fails open when our own network is down — cataloguing must not depend on it — and the periodic revalidation is the backstop.

## Verification

`typecheck` + `lint` + `test` green; integration tests cover the YouTube URL parsing forms, the pre-signed upload lifecycle, primary-demo promotion, tenant isolation on videos and demos, and the athlete ordering (own coach before platform). Plus a real run: seed, open `/docs`, authorize, create a YouTube video, link it to an exercise, and read it back through the athlete endpoint.
