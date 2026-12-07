import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// HTTPS when DEV_TLS_DIR names a folder with tls.crt and tls.key (set in docker-compose.yml,
// which generates a self-signed certificate there); plain HTTP otherwise (the e2e stack).
const devTlsDir = process.env['DEV_TLS_DIR'];
const devHttps =
    devTlsDir === undefined
        ? {}
        : {
              https: {
                  cert: readFileSync(`${devTlsDir}/tls.crt`),
                  key: readFileSync(`${devTlsDir}/tls.key`),
              },
          };

export default defineConfig(({ command }) => ({
    plugins: [react()],
    css: {
        // Short hashed class names in production, readable ones while developing.
        modules: {
            generateScopedName: command === 'build' ? '_[hash:base64:6]' : '[name]__[local]',
        },
    },
    resolve: {
        alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
        host: true,
        port: 5173,
        ...devHttps,
        // Playwright writes its report here; watching it reloads the page on every e2e run.
        watch: { ignored: ['**/e2e-report/**'] },
        // The API keeps the browser's Host: it refuses a write whose Origin is not its own
        // origin (SameOriginRequestSubscriber), as behind nginx in production.
        proxy: {
            '/api': {
                target: 'http://backend:8000',
                changeOrigin: false,
            },
        },
    },
    build: {
        outDir: 'dist',
        // One CSS file per JS chunk, minified by Lightning CSS for browsers with native
        // light-dark(), so the production CSS behaves like the CSS the e2e suite tests.
        cssCodeSplit: true,
        cssMinify: 'lightningcss',
        cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5'],
        reportCompressedSize: true,
    },
}));
