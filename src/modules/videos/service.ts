import { randomUUID } from 'node:crypto';
import type { Database } from '../../shared/db/client.js';
import type { Storage } from '../../shared/storage/s3.js';
import { withTenant, type Transaction } from '../../shared/tenancy/with-tenant.js';
import {
  checkYoutubeEmbeddable,
  extractYoutubeVideoId,
  youtubeUrls,
  type YoutubeCheck,
} from '../../shared/storage/youtube.js';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/http/errors.js';
import type { VideoRecord, VideosRepository } from './repository.js';
import type {
  CreateUploadBody,
  CreateYoutubeBody,
  LinkDemoBody,
  ListVideosQuery,
  Playback,
  UpdateDemoBody,
  UpdateVideoBody,
} from './schema.js';

/** 300 MB on gym wifi takes longer than 15 minutes; the URL must outlive the upload it authorizes. */
const UPLOAD_URL_TTL_SECONDS = 60 * 60;
const PLAYBACK_URL_TTL_SECONDS = 60 * 60;

const EXTENSION_BY_MIME: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/x-matroska': 'mkv',
};

export interface AthletePreferenceReader {
  getOwnProfile: (athleteId: string) => Promise<{
    gender: 'male' | 'female' | null;
    videoPerformerPref: 'same' | 'any';
  }>;
}

export function createVideosService(deps: {
  db: Database;
  repository: VideosRepository;
  storage: Storage | null;
  athletes: AthletePreferenceReader;
  checkYoutube?: (videoId: string) => Promise<YoutubeCheck>;
}) {
  const { db, repository, storage, athletes } = deps;
  const checkYoutube = deps.checkYoutube ?? checkYoutubeEmbeddable;

  function requireStorage(): Storage {
    if (!storage) {
      throw new AppError(
        503,
        'STORAGE_UNAVAILABLE',
        'Object storage is not configured on this environment.',
      );
    }

    return storage;
  }

  async function resolvePlayback(video: VideoRecord): Promise<Playback> {
    if (video.status !== 'ready') {
      return { kind: 'unavailable', reason: video.errorReason ?? `Video is ${video.status}.` };
    }

    if (video.source === 'youtube' && video.youtubeVideoId) {
      return {
        kind: 'youtube',
        youtubeVideoId: video.youtubeVideoId,
        ...youtubeUrls(video.youtubeVideoId),
      };
    }

    if (!video.storageKey) {
      return { kind: 'unavailable', reason: 'Video has no stored file.' };
    }

    if (!storage) {
      return { kind: 'unavailable', reason: 'Object storage is not configured.' };
    }

    return {
      kind: 'file',
      url: await storage.presignGet(video.storageKey, PLAYBACK_URL_TTL_SECONDS),
      expiresAt: new Date(Date.now() + PLAYBACK_URL_TTL_SECONDS * 1000),
      thumbnailUrl: video.thumbnailUrl,
    };
  }

  async function resolvePreferredGender(athleteId: string | undefined) {
    if (!athleteId) {
      return undefined;
    }

    const profile = await athletes.getOwnProfile(athleteId);

    return profile.videoPerformerPref === 'same' && profile.gender ? profile.gender : undefined;
  }

  const withViewer = <T>(coachId: string | null, run: (tx: Database | Transaction) => Promise<T>) =>
    coachId ? withTenant(db, coachId, run) : run(db);

  async function requireOwnVideo(tx: Transaction, coachId: string, id: string) {
    const { row, isPlatform } = await repository.findOwned(tx, coachId, id);

    if (isPlatform) {
      throw new ForbiddenError(
        'PLATFORM_VIDEO_IMMUTABLE',
        'Platform catalog videos cannot be changed.',
      );
    }

    if (!row) {
      throw new NotFoundError('VIDEO_NOT_FOUND', 'Video not found.');
    }

    return row;
  }

  return {
    list(coachId: string, query: ListVideosQuery) {
      return withTenant(db, coachId, (tx) => repository.list(tx, coachId, query));
    },

    async getById(coachId: string, id: string) {
      const video = await withTenant(db, coachId, (tx) => repository.findVisible(tx, coachId, id));

      if (!video) {
        throw new NotFoundError('VIDEO_NOT_FOUND', 'Video not found.');
      }

      return { ...video, playback: await resolvePlayback(video) };
    },

    async createUpload(coachId: string, body: CreateUploadBody) {
      const objectStorage = requireStorage();
      const extension = EXTENSION_BY_MIME[body.contentType.toLowerCase()];

      if (!extension) {
        throw new BadRequestError(
          'UNSUPPORTED_VIDEO_TYPE',
          'Supported types are mp4, mov, webm and mkv.',
          { received: body.contentType },
        );
      }

      const id = randomUUID();
      const storageKey = `coaches/${coachId}/videos/${id}.${extension}`;

      await withTenant(db, coachId, (tx) =>
        repository.insert(tx, {
          id,
          coachId,
          source: 'upload',
          title: body.title,
          status: 'pending',
          storageKey,
          mimeType: body.contentType,
          sizeBytes: body.sizeBytes,
          performerGender: body.performerGender,
        }),
      );

      return {
        videoId: id,
        storageKey,
        uploadUrl: await objectStorage.presignPut(
          storageKey,
          body.contentType,
          body.sizeBytes,
          UPLOAD_URL_TTL_SECONDS,
        ),
        expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000),
      };
    },

    async completeUpload(coachId: string, id: string) {
      const objectStorage = requireStorage();
      const video = await withTenant(db, coachId, (tx) => requireOwnVideo(tx, coachId, id));

      if (video.source !== 'upload' || !video.storageKey) {
        throw new BadRequestError('NOT_AN_UPLOAD', 'This video was not created as an upload.');
      }

      const storedSize = await objectStorage.objectSize(video.storageKey);

      if (storedSize === null) {
        throw new ConflictError('UPLOAD_NOT_FOUND', 'No uploaded object found for this video.');
      }

      if (video.sizeBytes !== null && storedSize !== video.sizeBytes) {
        throw new ConflictError(
          'UPLOAD_SIZE_MISMATCH',
          'The stored file does not match the size declared when the upload was requested.',
          { declared: video.sizeBytes, stored: storedSize },
        );
      }

      const confirmed = await withTenant(db, coachId, (tx) =>
        repository.confirmUpload(tx, coachId, id, storedSize),
      );

      if (!confirmed) {
        throw new ConflictError('UPLOAD_NOT_PENDING', 'This upload is no longer pending.');
      }

      return { ...confirmed, playback: await resolvePlayback(confirmed) };
    },

    async createFromYoutube(coachId: string, body: CreateYoutubeBody) {
      const youtubeVideoId = extractYoutubeVideoId(body.url);

      if (!youtubeVideoId) {
        throw new BadRequestError(
          'INVALID_YOUTUBE_URL',
          'Could not read a YouTube id from this URL.',
        );
      }

      if (!(await checkYoutube(youtubeVideoId)).embeddable) {
        throw new BadRequestError(
          'YOUTUBE_NOT_EMBEDDABLE',
          'This video is private, removed, or its owner disabled embedding.',
          { youtubeVideoId },
        );
      }

      const created = await withTenant(db, coachId, (tx) =>
        repository.insert(tx, {
          coachId,
          source: 'youtube',
          title: body.title,
          status: 'ready',
          youtubeVideoId,
          thumbnailUrl: youtubeUrls(youtubeVideoId).thumbnailUrl,
          performerGender: body.performerGender,
        }),
      );

      return { ...created, playback: await resolvePlayback(created) };
    },

    async update(coachId: string, id: string, body: UpdateVideoBody) {
      const verification =
        body.verified === undefined
          ? {}
          : body.verified
            ? { verifiedBy: coachId, verifiedAt: new Date() }
            : { verifiedBy: null, verifiedAt: null };

      const updated = await withTenant(db, coachId, async (tx) => {
        await requireOwnVideo(tx, coachId, id);

        return repository.update(tx, coachId, id, {
          ...(body.title === undefined ? {} : { title: body.title }),
          ...(body.performerGender === undefined ? {} : { performerGender: body.performerGender }),
          ...verification,
        });
      });

      if (!updated) {
        throw new NotFoundError('VIDEO_NOT_FOUND', 'Video not found.');
      }

      return updated;
    },

    async remove(coachId: string, id: string) {
      await withTenant(db, coachId, async (tx) => {
        await requireOwnVideo(tx, coachId, id);
        await repository.softDelete(tx, coachId, id);
      });
    },

    async linkDemo(coachId: string, exerciseId: string, body: LinkDemoBody) {
      return withTenant(db, coachId, async (tx) => {
        if (!(await repository.exerciseVisible(tx, coachId, exerciseId))) {
          throw new NotFoundError('EXERCISE_NOT_FOUND', 'Exercise not found.');
        }

        if (!(await repository.findVisible(tx, coachId, body.videoId))) {
          throw new NotFoundError('VIDEO_NOT_FOUND', 'Video not found.');
        }

        return repository.linkDemo(tx, {
          exerciseId,
          videoId: body.videoId,
          coachId,
          isPrimary: body.isPrimary,
          coachNote: body.coachNote,
        });
      });
    },

    async updateDemo(coachId: string, exerciseId: string, videoId: string, body: UpdateDemoBody) {
      return withTenant(db, coachId, async (tx) => {
        const demo = await repository.findOwnDemo(tx, exerciseId, videoId, coachId);

        if (!demo) {
          throw new NotFoundError('DEMO_NOT_FOUND', 'Demo link not found.');
        }

        return repository.linkDemo(tx, {
          exerciseId,
          videoId,
          coachId,
          isPrimary: body.isPrimary ?? demo.isPrimary,
          coachNote: body.coachNote === undefined ? demo.coachNote : body.coachNote,
        });
      });
    },

    async unlinkDemo(coachId: string, exerciseId: string, videoId: string) {
      await withTenant(db, coachId, async (tx) => {
        if (!(await repository.findOwnDemo(tx, exerciseId, videoId, coachId))) {
          throw new NotFoundError('DEMO_NOT_FOUND', 'Demo link not found.');
        }

        await repository.unlinkDemo(tx, exerciseId, videoId, coachId);
      });
    },

    async listDemos(
      viewer: { coachId?: string; athleteId?: string },
      exerciseId: string,
      performerGender?: string,
    ) {
      const coachId = viewer.coachId
        ? viewer.coachId
        : viewer.athleteId
          ? await repository.findAthleteCoachId(db, viewer.athleteId)
          : null;
      const effectiveGender = performerGender ?? (await resolvePreferredGender(viewer.athleteId));

      const rows = await withViewer(coachId, async (tx) => {
        if (!(await repository.exerciseVisible(tx, coachId, exerciseId))) {
          throw new NotFoundError('EXERCISE_NOT_FOUND', 'Exercise not found.');
        }

        return repository.listDemos(tx, exerciseId, coachId, effectiveGender);
      });

      return Promise.all(
        rows.map(async ({ demo, video, coach }) => ({
          exerciseId: demo.exerciseId,
          videoId: demo.videoId,
          isPrimary: demo.isPrimary,
          coachNote: demo.coachNote,
          title: video.title,
          source: video.source,
          performerGender: video.performerGender,
          ownedByCoach: video.coachId !== null,
          coach: coach?.id ? { id: coach.id, name: coach.name, avatarUrl: coach.avatarUrl } : null,
          playback: await resolvePlayback(video),
        })),
      );
    },
  };
}

export type VideosService = ReturnType<typeof createVideosService>;
