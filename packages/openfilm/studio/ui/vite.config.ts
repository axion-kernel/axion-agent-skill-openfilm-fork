import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { managedWorkbenchModules, workbenchImportMap, workbenchInputs } from './workbenches';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/* Studio's editor: built once into dist/ and served by Studio's own server (studio/server/server.mjs), with the
   workbenches of OpenFilm's own plugins as entries of their own (workbenches.ts) */
export default defineConfig(({ mode }) => {
  const managed = mode === 'user-service';
  return {
    root: __dirname,
    base: './',
    plugins: [react(), tailwind(), ...(managed ? [managedWorkbenchModules(), {
      name: 'openfilm-managed-entry',
      transformIndexHtml: {
        order: 'post' as const,
        handler(html: string) {
          return html.replace('<script type="module"', '<script type="module" data-axion-service-entry');
        },
      },
    }] : [workbenchImportMap()])],
    resolve: { alias: { '@': at('./src') } },
    ...(managed ? {
      experimental: {
        renderBuiltUrl(filename: string, { hostType }: { hostType: string }) {
          if (hostType === 'js') return { runtime: JSON.stringify('/' + filename) };
        },
      },
    } : {}),
    build: {
      outDir: managed ? 'dist/axion' : 'dist', emptyOutDir: true, target: 'es2022', sourcemap: false,
      ...(managed ? { assetsInlineLimit: () => true } : {}),
      /* native workbenches keep their own entries; the isolated host loads a single editor module */
      rollupOptions: managed
        ? { input: at('./index.html'), output: { inlineDynamicImports: true } }
        : { preserveEntrySignatures: 'exports-only', input: { main: at('./index.html'), ...workbenchInputs() } },
    },
  };
});
