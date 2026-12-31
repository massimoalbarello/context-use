import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import { wgslVitePlugin } from '@vgpu/wgsl/loader-vite';
import react from '@vitejs/plugin-react';
import { defaultAllowedOrigins, defineConfig, normalizePath } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { pdfjsDirectory, pdfjsLegacyEntry } from '../scripts/pdfjs-build.ts';
import { DEFAULT_BACKEND_PORT, DEFAULT_FRONTEND_PORT } from '../server/runtime-config.ts';

const BACKEND_ORIGIN = `http://localhost:${process.env.PORT || DEFAULT_BACKEND_PORT}`;
const MCP_TRANSPORT_PROXY_CONTEXT = '^/mcp/?(?:\\?.*)?$';
const MCP_ASSET_TRANSFERS_PROXY_CONTEXT = '^/mcp/asset-transfers(?:/|\\?|$)';
// Asset preview documents are client routes; public file bytes stay on the backend.
const PUBLIC_RESOURCES_PROXY_CONTEXT = '^/public(?!/assets/[^/]+/preview/?(?:\\?|$))(?:/|\\?|$)';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  resolve: {
    // PDF.js's default build depends on Map.prototype.getOrInsertComputed, which WebKit does not
    // implement. The legacy build includes the compatibility polyfill; keep its worker in sync.
    alias: [{ find: /^pdfjs-dist$/, replacement: pdfjsLegacyEntry }],
  },
  build: {
    outDir: fileURLToPath(new URL('../dist/instance/public', import.meta.url)),
    emptyOutDir: true,
  },
  server: {
    port: Number(process.env.FRONTEND_PORT || DEFAULT_FRONTEND_PORT),
    strictPort: true,
    // Let the transfer endpoint answer its own sandbox preflight.
    cors: { origin: defaultAllowedOrigins, preflightContinue: true },
    // Vite is the public origin in development. Better Auth's BASE_URL points here, so preserve
    // the browser's Origin header while proxying instead of pretending it came from the backend.
    proxy: {
      '^/(?:\\?.*)?$': { target: BACKEND_ORIGIN },
      '^/(?:robots\\.txt|llms\\.txt|sitemap\\.xml)(?:\\?|$)': { target: BACKEND_ORIGIN },
      '/api': { target: BACKEND_ORIGIN },
      [PUBLIC_RESOURCES_PROXY_CONTEXT]: { target: BACKEND_ORIGIN },
      // Vite treats keys beginning with ^ as regular expressions. Keep the frontend-owned
      // /app/mcp/authorize route out of the proxy while preserving the transport (with query strings
      // or a trailing slash) and the separate asset-transfer endpoints.
      [MCP_TRANSPORT_PROXY_CONTEXT]: { target: BACKEND_ORIGIN },
      [MCP_ASSET_TRANSFERS_PROXY_CONTEXT]: { target: BACKEND_ORIGIN },
      '/.well-known': { target: BACKEND_ORIGIN },
      // The docs page and the spec it fetches are served by the backend, so the dev server
      // has to hand both over rather than answering with the SPA.
      '/openapi': { target: BACKEND_ORIGIN },
    },
  },
  plugins: [
    {
      name: 'pdfjs-preview-cors',
      configureServer(server) {
        // biome-ignore lint/complexity/useMaxParams: Connect middleware receives request, response, and next.
        server.middlewares.use('/pdfjs/', (_req, res, next) => {
          res.setHeader('Access-Control-Allow-Origin', '*');
          next();
        });
      },
    },
    viteStaticCopy({
      targets: [
        {
          src: normalizePath(
            fileURLToPath(
              new URL('../../../shortcuts/Context Use Assets.shortcut', import.meta.url),
            ),
          ),
          dest: 'shortcuts',
          rename: { stripBase: true, name: 'assets.shortcut' },
        },
        {
          src: normalizePath(join(pdfjsDirectory, 'legacy/build/pdf.worker.min.mjs')),
          dest: 'pdfjs',
          rename: { stripBase: true },
        },
        ...['cmaps', 'standard_fonts', 'wasm'].map((folder) => ({
          src: normalizePath(join(pdfjsDirectory, folder)),
          dest: `pdfjs/${folder}`,
          rename: { stripBase: true as const },
        })),
      ],
    }),
    wgslVitePlugin(),
    tailwindcss(),
    tanstackRouter({
      target: 'react',
      routesDirectory: fileURLToPath(new URL('./src/routes', import.meta.url)),
      generatedRouteTree: fileURLToPath(new URL('./src/routeTree.gen.ts', import.meta.url)),
      autoCodeSplitting: true,
    }),
    react(),
  ],
});
