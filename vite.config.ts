import { Buffer } from 'node:buffer';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { handleApi } from './server/api';

const MAX_API_BODY = 5_000_000;

function formaApi(): Plugin {
  return {
    name: 'forma-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/api/')) return next();
        const method = req.method ?? 'GET';
        if (!['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) return next();
        try {
          let body: string | undefined;
          if (method !== 'GET' && method !== 'HEAD') {
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const chunk of req) {
              const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
              size += buf.length;
              if (size > MAX_API_BODY) {
                res.statusCode = 413;
                res.setHeader('content-type', 'application/json');
                res.end(JSON.stringify({ error: 'Request too large.' }));
                return;
              }
              chunks.push(buf);
            }
            body = Buffer.concat(chunks).toString('utf8');
          }
          const headers = new Headers();
          const contentType = req.headers['content-type'];
          if (contentType) headers.set('content-type', contentType);
          const cookie = req.headers.cookie;
          if (cookie) headers.set('cookie', cookie);
          const request = new Request(`http://127.0.0.1${req.url}`, { method, headers, body });
          const response = await handleApi(request);
          if (!response) return next();
          res.statusCode = response.status;
          const responseType = response.headers.get('content-type');
          if (responseType) res.setHeader('content-type', responseType);
          res.setHeader('cache-control', 'no-store');
          const setCookie = response.headers.get('set-cookie');
          if (setCookie) res.setHeader('set-cookie', setCookie);
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          console.error(
            JSON.stringify({
              event: 'forma_api_error',
              message: error instanceof Error ? error.message.slice(0, 240) : 'unknown',
            }),
          );
          res.statusCode = 500;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ error: 'The studio server hit an unexpected error.' }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), formaApi()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
});
