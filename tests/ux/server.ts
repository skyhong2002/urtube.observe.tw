// Serves the synthetic worlds for captures and for trying the UI by hand:
//   npx tsx tests/ux/server.ts   then open the printed sign-in links.
import { ORIGIN, PORT } from './env.js';
import { readFileSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { syntheticWorld, type SyntheticWorld } from './synthetic.js';

export const LONELY_ORIGIN = `http://127.0.0.1:${PORT + 1}`;
const extension = new URL('../../chrome-extension/', import.meta.url);
const types: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png' };

function handler(world: SyntheticWorld) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const file = url.pathname.match(/^\/__extension\/([\w-]+\.(html|js|css|png))$/);
    if (file) return new Response(readFileSync(new URL(file[1]!, extension)), { headers: { 'content-type': types[file[2]!]! } });
    const login = url.pathname.match(/^\/__login\/([\w-]+)$/);
    if (login) {
      const session = world.sessions[login[1] as keyof typeof world.sessions];
      if (!session) return new Response('unknown synthetic session', { status: 404 });
      return new Response(null, { status: 302, headers: { location: url.searchParams.get('to') ?? `/${session.handle}`, 'set-cookie': `urtube_session=${session.token}; Path=/; HttpOnly` } });
    }
    return world.app.fetch(request);
  };
}

export async function start() {
  const busy = syntheticWorld('busy'), lonely = syntheticWorld('lonely');
  const servers = [serve({ fetch: handler(busy), port: PORT, hostname: '127.0.0.1' }), serve({ fetch: handler(lonely), port: PORT + 1, hostname: '127.0.0.1' })];
  await Promise.all(servers.map(server => new Promise<void>(resolve => server.listening ? resolve() : server.once('listening', () => resolve()))));
  return { busy, lonely, stop: () => servers.forEach(server => { server.close(); if ('closeAllConnections' in server) server.closeAllConnections(); }) };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { busy } = await start();
  for (const name of Object.keys(busy.sessions)) console.log(`${ORIGIN}/__login/${name}`);
}
