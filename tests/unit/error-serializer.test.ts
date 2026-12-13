import { describe, expect, it } from 'vitest';
import { serializeError } from '../../src/shared/http/app.js';

const PIX_KEY = '11144477735';
const PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$hashvalue';
const BODY_WEIGHT = '82.4';

function driverError() {
  const error = Object.assign(new Error('duplicate key value violates unique constraint'), {
    name: 'PostgresError',
    code: '23505',
    query: 'UPDATE coach_profiles SET pix_key = $1, password_hash = $2, bodyweight_kg = $3',
    parameters: [PIX_KEY, PASSWORD_HASH, BODY_WEIGHT],
  });

  return error;
}

describe('serializeError', () => {
  it('keeps the query and its parameters out of the serialized error', () => {
    const serialized = JSON.stringify(serializeError(driverError()));

    expect(serialized).not.toContain(PIX_KEY);
    expect(serialized).not.toContain(PASSWORD_HASH);
    expect(serialized).not.toContain(BODY_WEIGHT);
    expect(serialized).not.toContain('coach_profiles');
  });

  it('would fail if the default serializer copied every own property', () => {
    const serialized = JSON.stringify({ ...driverError(), message: 'x' });

    expect(serialized).toContain(PIX_KEY);
  });

  it('keeps what an operator needs to diagnose', () => {
    const serialized = serializeError(driverError());

    expect(serialized.type).toBe('PostgresError');
    expect(serialized.code).toBe('23505');
    expect(serialized.message).toContain('unique constraint');
    expect(serialized.stack).not.toBe('');
  });

  it('fills the missing fields of a bare error with empty values', () => {
    const bareError = new Error('boom');
    bareError.stack = undefined;

    expect(serializeError(bareError)).toEqual({
      type: 'Error',
      message: 'boom',
      code: '',
      statusCode: 0,
      stack: '',
    });
  });
});
