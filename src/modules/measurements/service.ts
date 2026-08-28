import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../shared/auth/guard.js';
import type { Database } from '../../shared/db/client.js';
import { AppError, ConflictError, NotFoundError } from '../../shared/http/errors.js';
import type { Storage } from '../../shared/storage/s3.js';
import { withTenant, type Transaction } from '../../shared/tenancy/with-tenant.js';
import type { MeasurementsRepository, PhotoRecord } from './repository.js';
import type { CreateMeasurementBody, CreatePhotoUploadBody, UpdateMeasurementBody } from './schema.js';

/**
 * A signed photo URL is a bearer token embedded in a string: whoever holds it can
 * fetch the image, no further auth check. Body photos are health data under LGPD,
 * so the window it stays valid is 5 minutes, not the 1 hour videos use for playback.
 */
const PHOTO_URL_TTL_SECONDS = 5 * 60;

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function createMeasurementsService(deps: {
  repository: MeasurementsRepository;
  db: Database;
  storage: Storage | null;
}) {
  const { repository, db, storage } = deps;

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

  async function toPhotoView(photo: PhotoRecord) {
    return {
      id: photo.id,
      athleteId: photo.athleteId,
      measurementId: photo.measurementId,
      angle: photo.angle,
      status: photo.status,
      takenAt: photo.takenAt,
      createdAt: photo.createdAt,
      url:
        photo.status === 'ready' && storage
          ? await storage.presignGet(photo.storageKey, PHOTO_URL_TTL_SECONDS)
          : null,
    };
  }

  function runAsCoach<T>(coachId: string, athleteId: string, fn: (tx: Transaction) => Promise<T>) {
    return withTenant(db, coachId, async (tx) => {
      const active = await repository.findActiveRelation(tx, coachId, athleteId);

      if (!active) {
        throw new NotFoundError('ATHLETE_NOT_FOUND', 'Athlete not found.');
      }

      return fn(tx);
    });
  }

  async function requireOwnMeasurement(tx: Transaction, coachId: string, id: string) {
    const measurement = await repository.findById(tx, id);

    if (!measurement) {
      throw new NotFoundError('MEASUREMENT_NOT_FOUND', 'Measurement not found.');
    }

    const active = await repository.findActiveRelation(tx, coachId, measurement.athleteId);

    if (!active) {
      throw new NotFoundError('MEASUREMENT_NOT_FOUND', 'Measurement not found.');
    }

    return measurement;
  }

  return {
    create(coachId: string, athleteId: string, body: CreateMeasurementBody) {
      return runAsCoach(coachId, athleteId, (tx) =>
        repository.insertMeasurement(tx, athleteId, coachId, body),
      );
    },

    list(coachId: string, athleteId: string) {
      return runAsCoach(coachId, athleteId, () => repository.listForAthlete(athleteId));
    },

    listOwn(athleteId: string) {
      return repository.listForAthlete(athleteId);
    },

    update(coachId: string, id: string, patch: UpdateMeasurementBody) {
      return withTenant(db, coachId, async (tx) => {
        await requireOwnMeasurement(tx, coachId, id);

        return repository.update(tx, id, patch);
      });
    },

    async remove(coachId: string, id: string) {
      await withTenant(db, coachId, async (tx) => {
        await requireOwnMeasurement(tx, coachId, id);
        await repository.softDelete(tx, id);
      });
    },

    async createPhotoUpload(coachId: string, measurementId: string, body: CreatePhotoUploadBody) {
      const objectStorage = requireStorage();
      const extension = EXTENSION_BY_MIME[body.contentType.toLowerCase()]!;

      return withTenant(db, coachId, async (tx) => {
        const measurement = await requireOwnMeasurement(tx, coachId, measurementId);

        const photoId = randomUUID();
        const storageKey = `athletes/${measurement.athleteId}/measurements/${measurementId}/photos/${photoId}.${extension}`;

        await repository.insertPhoto(tx, {
          id: photoId,
          athleteId: measurement.athleteId,
          measurementId,
          storageKey,
          angle: body.angle,
          mimeType: body.contentType,
          sizeBytes: body.sizeBytes,
          takenAt: body.takenAt,
        });

        return {
          photoId,
          uploadUrl: await objectStorage.presignPut(
            storageKey,
            body.contentType,
            body.sizeBytes,
            PHOTO_URL_TTL_SECONDS,
          ),
          expiresAt: new Date(Date.now() + PHOTO_URL_TTL_SECONDS * 1000),
        };
      });
    },

    async completePhotoUpload(coachId: string, photoId: string) {
      const objectStorage = requireStorage();

      const photo = await withTenant(db, coachId, async (tx) => {
        const found = await repository.findPhotoById(tx, photoId);

        if (!found) {
          throw new NotFoundError('PHOTO_NOT_FOUND', 'Photo not found.');
        }

        const active = await repository.findActiveRelation(tx, coachId, found.athleteId);

        if (!active) {
          throw new NotFoundError('PHOTO_NOT_FOUND', 'Photo not found.');
        }

        const storedSize = await objectStorage.objectSize(found.storageKey);

        if (storedSize === null) {
          throw new ConflictError('UPLOAD_NOT_FOUND', 'No uploaded object found for this photo.');
        }

        if (storedSize !== found.sizeBytes) {
          throw new ConflictError(
            'UPLOAD_SIZE_MISMATCH',
            'The stored file does not match the size declared when the upload was requested.',
            { declared: found.sizeBytes, stored: storedSize },
          );
        }

        return repository.updatePhoto(tx, photoId, { status: 'ready' });
      });

      return toPhotoView(photo);
    },

    async listPhotos(user: AuthenticatedUser, measurementId: string) {
      const measurement = await repository.findById(db, measurementId);

      if (!measurement) {
        throw new NotFoundError('MEASUREMENT_NOT_FOUND', 'Measurement not found.');
      }

      const photos = await (async () => {
        if (user.athleteId && measurement.athleteId === user.athleteId) {
          return repository.listPhotosForMeasurement(db, measurementId);
        }

        if (user.coachId) {
          const rows = await withTenant(db, user.coachId, async (tx) => {
            const active = await repository.findActiveRelation(tx, user.coachId!, measurement.athleteId);

            return active ? repository.listPhotosForMeasurement(tx, measurementId) : null;
          });

          if (rows) {
            return rows;
          }
        }

        throw new NotFoundError('MEASUREMENT_NOT_FOUND', 'Measurement not found.');
      })();

      return Promise.all(photos.map(toPhotoView));
    },

    async getPhoto(user: AuthenticatedUser, photoId: string) {
      const photo = await repository.findPhotoById(db, photoId);

      if (!photo) {
        throw new NotFoundError('PHOTO_NOT_FOUND', 'Photo not found.');
      }

      if (user.athleteId && photo.athleteId === user.athleteId) {
        return toPhotoView(photo);
      }

      if (user.coachId) {
        const active = await withTenant(db, user.coachId, (tx) =>
          repository.findActiveRelation(tx, user.coachId!, photo.athleteId),
        );

        if (active) {
          return toPhotoView(photo);
        }
      }

      throw new NotFoundError('PHOTO_NOT_FOUND', 'Photo not found.');
    },
  };
}

export type MeasurementsService = ReturnType<typeof createMeasurementsService>;
