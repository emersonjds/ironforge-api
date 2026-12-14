import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';

type OpenApiOperation = {
  operationId?: string;
  summary?: string;
  tags?: string[];
  security?: unknown[];
  responses?: Record<string, unknown>;
};

type OpenApiDocument = {
  tags?: { name: string }[];
  components?: { securitySchemes?: Record<string, unknown> };
  paths: Record<string, Record<string, OpenApiOperation>>;
};

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'options', 'head']);

const { app } = await createTestApp();

const document = app.swagger() as unknown as OpenApiDocument;

const operations = Object.entries(document.paths).flatMap(([path, methods]) =>
  Object.entries(methods)
    .filter(([method]) => HTTP_METHODS.has(method))
    .map(([method, operation]) => ({ path, method, ...operation })),
);

describe('openapi document', () => {
  it('declares the bearer auth security scheme', () => {
    expect(document.components?.securitySchemes?.bearerAuth).toBeDefined();
  });

  it('gives every operation a unique operationId', () => {
    const ids = operations.map((operation) => operation.operationId);

    for (const operation of operations) {
      expect(operation.operationId, `${operation.method.toUpperCase()} ${operation.path}`).toBeTruthy();
    }

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every operation a summary and at least one tag', () => {
    for (const operation of operations) {
      const label = `${operation.method.toUpperCase()} ${operation.path}`;

      expect(operation.summary, label).toBeTruthy();
      expect(operation.tags?.length ?? 0, label).toBeGreaterThan(0);
    }
  });

  it('documents the 401 response for every authenticated operation', () => {
    for (const operation of operations) {
      if (!operation.security || operation.security.length === 0) {
        continue;
      }

      const label = `${operation.method.toUpperCase()} ${operation.path}`;

      expect(operation.responses?.['401'], label).toBeDefined();
    }
  });

  it('documents the 404 response for every operation with a path parameter', () => {
    for (const operation of operations) {
      if (!operation.path.includes('{')) {
        continue;
      }

      const label = `${operation.method.toUpperCase()} ${operation.path}`;

      expect(operation.responses?.['404'], label).toBeDefined();
    }
  });

  it('only uses tags declared in the document tag list', () => {
    const declared = new Set((document.tags ?? []).map((tag) => tag.name));

    for (const operation of operations) {
      for (const tag of operation.tags ?? []) {
        expect(
          declared.has(tag),
          `${operation.method.toUpperCase()} ${operation.path} uses undeclared tag "${tag}"`,
        ).toBe(true);
      }
    }
  });
});
