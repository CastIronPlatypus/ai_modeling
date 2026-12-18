import { Buffer } from 'node:buffer';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { handleChat } from './server/chat';

function formaApi(): Plugin {
  return {
    name: 'forma-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/api/chat')) return next();
        if (req.method !== 'GET' && req.method !== 'POST') return next();
        try {
          let body: string | undefined;
          if (req.method === 'POST') {
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const chunk of req) {
              const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
              size += buf.length;
              if (size > 300_000) {
                res.statusCode = 413;
                res.setHeader('content-type', 'application/json');
                res.end(JSON.stringify({ error: 'Request too large.' }));
                return;
              }
              chunks.push(buf);
            }
            body = Buffer.concat(chunks).toString('utf8');
          }
          const request = new Request('http://127.0.0.1/api/chat', {
            method: req.method,
            headers: { 'content-type': req.headers['content-type'] ?? 'application/json' },
            body,
          });
          const response = await handleChat(request);
          res.statusCode = response.status;
          res.setHeader('content-type', response.headers.get('content-type') ?? 'application/json');
          res.setHeader('cache-control', 'no-store');
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          console.error(JSON.stringify({ event: 'forma_api_error', message: error instanceof Error ? error.message.slice(0, 240) : 'unknown' }));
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
