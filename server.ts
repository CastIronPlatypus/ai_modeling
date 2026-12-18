import { join, normalize } from 'node:path';
import { handleApi } from './server/api';

const dist = join(import.meta.dir, 'dist');
const port = Number(process.env.PORT ?? 3000);

const server = Bun.serve({
  hostname: '127.0.0.1',
  port,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const response = await handleApi(request);
      if (response) return response;
      return Response.json({ error: 'Not found.' }, { status: 404 });
    }

    const relative = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\]|\.\.([/\\]|$))+/, '');
    const candidate = join(dist, relative === '' ? 'index.html' : relative);
    const file = Bun.file(candidate);
    if (await file.exists()) return new Response(file);
    return new Response(Bun.file(join(dist, 'index.html')));
  },
});

console.log(`Forma is running at http://127.0.0.1:${server.port}`);
