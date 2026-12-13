import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const publicModules = Object.values(manifest.exports).map(
  (entry) => `^packages/context-use/${entry.slice(2).replaceAll('.', '\\.')}$`,
);
const backend = '^packages/context-use/src/';

export default {
  forbidden: [
    {
      name: 'library-independent-of-dashboard',
      severity: 'error',
      from: { path: backend },
      to: { path: '^apps/' },
    },
    {
      name: 'dashboard-uses-package-exports',
      severity: 'error',
      from: { path: '^apps/context-use/(server|frontend|scripts)/' },
      to: {
        path: backend,
        pathNot: publicModules,
      },
    },
    {
      name: 'frontend-uses-browser-exports',
      severity: 'error',
      from: { path: '^apps/context-use/frontend/src/' },
      to: {
        path: '^packages/context-use/',
        pathNot: [`${backend}(client|markdown|mcp)\\.ts$`],
      },
    },
    {
      name: 'demo-overrides-stay-isolated',
      severity: 'error',
      comment:
        'Only the demo may import its anonymous identity, read-only adapters, or UI overrides.',
      from: { path: '^(apps/context-use/(frontend|server)/|packages/context-use/src/)' },
      to: { path: '^(apps/context-use/demo/|fixtures/context-use-demo/)' },
    },
    {
      name: 'resolve-backend-imports',
      severity: 'error',
      comment: 'Fix the internal import so architecture checks can resolve its owner.',
      from: { path: backend },
      to: { path: '^(#backend/|\\.)', couldNotResolve: true },
    },
    {
      name: 'inner-layers-stay-independent',
      severity: 'error',
      comment: 'Models and technical support must not depend on persistence or application layers.',
      from: { path: `${backend}(models|lib)/` },
      to: { path: `${backend}(db|repositories|routes|services)/` },
    },
    {
      name: 'database-stays-independent',
      severity: 'error',
      comment: 'Database infrastructure must not depend on repositories, services, or routes.',
      from: { path: `${backend}db/` },
      to: { path: `${backend}(repositories|routes|services)/` },
    },
    {
      name: 'repositories-receive-infrastructure',
      severity: 'error',
      comment: 'Repositories receive their database and must not depend on services or routes.',
      from: { path: `${backend}repositories/` },
      to: { path: `${backend}(db|routes|services)/` },
    },
    {
      name: 'repository-capabilities-stay-independent',
      severity: 'error',
      comment:
        'Services coordinate repository capabilities. Keep persistence helpers with their owner.',
      from: { path: `${backend}repositories/([^/]+)/` },
      to: {
        path: `${backend}repositories/[^/]+/`,
        pathNot: [
          `${backend}repositories/$1/`,
          // Entity mutations retire stale face references within the same transaction.
          `${backend}repositories/faces/portrait-links\\.ts$`,
        ],
      },
    },
    {
      name: 'portrait-cleanup-stays-with-its-transaction',
      severity: 'error',
      comment: 'Only face persistence and the entity transaction share portrait cleanup.',
      from: {
        path: `${backend}repositories/`,
        pathNot: `${backend}repositories/(faces/|entities/repository\\.ts$)`,
      },
      to: { path: `${backend}repositories/faces/portrait-links\\.ts$` },
    },
    {
      name: 'services-use-repository-contracts',
      severity: 'error',
      comment: 'Import repository contracts with import type; main.ts supplies the implementation.',
      from: { path: `${backend}services/` },
      to: { path: `${backend}repositories/`, dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'services-stay-transport-independent',
      severity: 'error',
      comment: 'Services depend on repository contracts, never database bootstrap or routes.',
      from: { path: `${backend}services/` },
      to: { path: `${backend}(db|routes)/` },
    },
    {
      name: 'service-capabilities-stay-independent',
      severity: 'error',
      comment:
        'Depend on the required repository contracts instead of coordinating another service.',
      from: { path: `${backend}services/([^/]+)/` },
      to: { path: `${backend}services/`, pathNot: `${backend}services/$1/` },
    },
    {
      name: 'controllers-use-services',
      severity: 'error',
      comment:
        'Controllers and the application factory receive services, never persistence modules.',
      from: { path: `${backend}(routes/|app\\.ts$)` },
      to: { path: `${backend}(db|repositories)/` },
    },
    {
      name: 'route-schemas-stay-independent',
      severity: 'error',
      comment: 'Route schemas describe transport contracts without depending on services.',
      from: { path: `${backend}routes/.*/model\\.ts$` },
      to: { path: `${backend}services/` },
    },
    {
      name: 'main-owns-production-infrastructure',
      severity: 'error',
      comment: 'Only main.ts selects production configuration and creates infrastructure clients.',
      from: { path: backend, pathNot: `${backend}main\\.ts$` },
      to: { path: `${backend}(db/client|lib/storage/client)\\.ts$` },
    },
    {
      name: 'retrieval-service-owns-search',
      severity: 'error',
      comment: 'Search must enter through HypermediaRetrievalService.',
      from: { path: `${backend}services/`, pathNot: `${backend}services/hypermedia-retrieval/` },
      to: { path: `${backend}repositories/hypermedia-retrieval/` },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      conditionNames: ['import', 'node', 'default'],
      exportsFields: ['exports'],
    },
  },
};
