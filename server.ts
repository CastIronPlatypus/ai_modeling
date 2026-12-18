import { join, normalize } from 'node:path';
import { handleChat } from './server/chat';

const dist = join(import.meta.dir, 'dist');
const port = Number(process.env.PORT ?? 3000);

const server = Bun.serve({
  hostname: '127.0.0.1',
  port,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/chat') return handleChat(request);
    if (url.pathname === '/api/health') return Response.json({ ok: true });

    const relative = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\]|\.\.([/\\]|$))+/, '');
    const candidate = join(dist, relative === '' ? 'index.html' : relative);
    const file = Bun.file(candidate);
    if (await file.exists()) return new Response(file);
    return new Response(Bun.file(join(dist, 'index.html')));
  },
});

console.log(`Forma is running at http://127.0.0.1:${server.port}`);
