import { defineRailway, github, project, service } from 'railway/iac';
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = 'api';
export default defineRailway(() => {
  const api = service('api', {
    source: github('emersonjds/ironforge-api', { branch: 'main', checkSuites: false }),
    build: { buildEnvironment: 'V3', builder: 'DOCKERFILE' },
    healthcheck: '/health',
    preDeploy: 'node dist/shared/db/migrate.js',
    replicas: { sfo: 1 },
  });

  return project('ironforge', {
    variables: { managed: false },
    resources: [api],
  });
});
