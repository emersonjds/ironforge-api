import { randomUUID } from 'node:crypto';
import type { Storage } from '../../shared/storage/s3.js';
import { extractYoutubeVideoId, youtubeUrls } from '../../shared/storage/youtube.js';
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

const UPLOAD_URL_TTL_SECONDS = 15 * 60;
const PLAYBACK_URL_TTL_SECONDS = 60 * 60;

const EXTENSION_BY_MIME: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/x-matroska': 'mkv',
};

export function createVideosService(deps: {
  repository: VideosRepository;
  storage: Storage | null;
}) {
  const { repository, storage } = deps;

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
    if (video.source === 'youtube' && video.youtubeVideoId) {
      return { kind: 'youtube', youtubeVideoId: video.youtubeVideoId, ...youtubeUrls(video.youtubeVideoId) };
    }

    if (video.status !== 'ready' || !video.storageKey) {
      return { kind: 'unavailable', reason: video.errorReason ?? `Video is ${video.status}.` };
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

  async function requireOwnVideo(coachId: string, id: string) {
    const { row, isPlatform } = await repository.findOwned(coachId, id);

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
      return repository.list(coachId, query);
    },

    async getById(coachId: string, id: string) {
      const video = await repository.findVisible(coachId, id);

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

      await repository.insert({
        id,
        coachId,
        source: 'upload',
        title: body.title,
        status: 'pending',
        storageKey,
        mimeType: body.contentType,
        sizeBytes: body.sizeBytes,
        performerGender: body.performerGender,
      });

      return {
        videoId: id,
        storageKey,
        uploadUrl: await objectStorage.presignPut(
          storageKey,
          body.contentType,
          UPLOAD_URL_TTL_SECONDS,
        ),
        expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000),
      };
    },

    async completeUpload(coachId: string, id: string) {
      const objectStorage = requireStorage();
      const video = await requireOwnVideo(coachId, id);

      if (video.source !== 'upload' || !video.storageKey) {
        throw new BadRequestError('NOT_AN_UPLOAD', 'This video was not created as an upload.');
      }

      if (!(await objectStorage.objectExists(video.storageKey))) {
        throw new ConflictError('UPLOAD_NOT_FOUND', 'No uploaded object found for this video.');
      }

      const updated = await repository.update(id, { status: 'ready', errorReason: null });

      return { ...updated, playback: await resolvePlayback(updated) };
    },

    async createFromYoutube(coachId: string, body: CreateYoutubeBody) {
      const youtubeVideoId = extractYoutubeVideoId(body.url);

      if (!youtubeVideoId) {
        throw new BadRequestError('INVALID_YOUTUBE_URL', 'Could not read a YouTube id from this URL.');
      }

      const created = await repository.insert({
        coachId,
        source: 'youtube',
        title: body.title,
        status: 'ready',
        youtubeVideoId,
        thumbnailUrl: youtubeUrls(youtubeVideoId).thumbnailUrl,
        performerGender: body.performerGender,
      });

      return { ...created, playback: await resolvePlayback(created) };
    },

    async update(coachId: string, id: string, body: UpdateVideoBody) {
      await requireOwnVideo(coachId, id);

      const verification =
        body.verified === undefined
          ? {}
          : body.verified
            ? { verifiedBy: coachId, verifiedAt: new Date() }
            : { verifiedBy: null, verifiedAt: null };

      return repository.update(id, {
        ...(body.title === undefined ? {} : { title: body.title }),
        ...(body.performerGender === undefined ? {} : { performerGender: body.performerGender }),
        ...verification,
      });
    },

    async remove(coachId: string, id: string) {
      await requireOwnVideo(coachId, id);
      await repository.softDelete(id);
    },

    async linkDemo(coachId: string, exerciseId: string, body: LinkDemoBody) {
      if (!(await repository.exerciseVisible(coachId, exerciseId))) {
        throw new NotFoundError('EXERCISE_NOT_FOUND', 'Exercise not found.');
      }

      const video = await repository.findVisible(coachId, body.videoId);

      if (!video) {
        throw new NotFoundError('VIDEO_NOT_FOUND', 'Video not found.');
      }

      return repository.linkDemo({
        exerciseId,
        videoId: body.videoId,
        isPrimary: body.isPrimary,
        coachNote: body.coachNote,
        ownerCoachId: video.coachId,
      });
    },

    async updateDemo(coachId: string, exerciseId: string, videoId: string, body: UpdateDemoBody) {
      const demo = await repository.findDemo(exerciseId, videoId);
      const video = demo ? await repository.findVisible(coachId, videoId) : undefined;

      if (!demo || !video) {
        throw new NotFoundError('DEMO_NOT_FOUND', 'Demo link not found.');
      }

      if (video.coachId === null) {
        throw new ForbiddenError(
          'PLATFORM_VIDEO_IMMUTABLE',
          'Platform catalog demos cannot be changed.',
        );
      }

      return repository.linkDemo({
        exerciseId,
        videoId,
        isPrimary: body.isPrimary ?? demo.isPrimary,
        coachNote: body.coachNote === undefined ? demo.coachNote : body.coachNote,
        ownerCoachId: video.coachId,
      });
    },

    async unlinkDemo(coachId: string, exerciseId: string, videoId: string) {
      const demo = await repository.findDemo(exerciseId, videoId);
      const video = demo ? await repository.findVisible(coachId, videoId) : undefined;

      if (!demo || !video) {
        throw new NotFoundError('DEMO_NOT_FOUND', 'Demo link not found.');
      }

      if (video.coachId === null) {
        throw new ForbiddenError(
          'PLATFORM_VIDEO_IMMUTABLE',
          'Platform catalog demos cannot be changed.',
        );
      }

      await repository.unlinkDemo(exerciseId, videoId);
    },

    async listDemos(
      viewer: { coachId?: string; athleteId?: string },
      exerciseId: string,
      performerGender?: string,
    ) {
      const coachId = viewer.coachId
        ? viewer.coachId
        : viewer.athleteId
          ? await repository.findAthleteCoachId(viewer.athleteId)
          : null;

      if (!(await repository.exerciseVisible(coachId, exerciseId))) {
        throw new NotFoundError('EXERCISE_NOT_FOUND', 'Exercise not found.');
      }

      const rows = await repository.listDemos(exerciseId, coachId, performerGender);

      return Promise.all(
        rows.map(async ({ demo, video }) => ({
          exerciseId: demo.exerciseId,
          videoId: demo.videoId,
          isPrimary: demo.isPrimary,
          coachNote: demo.coachNote,
          title: video.title,
          source: video.source,
          performerGender: video.performerGender,
          ownedByCoach: video.coachId !== null,
          playback: await resolvePlayback(video),
        })),
      );
    },
  };
}

export type VideosService = ReturnType<typeof createVideosService>;
