/** Starts the API. `npm run api` from the repository root. */
import { serve } from '@hono/node-server';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { createApp } from './app.ts';
import { ffmpegAvailable } from './media.ts';

const root = resolve(import.meta.dirname, '../../..');
const dataDir = resolve(root, process.env.DATA_DIR ?? 'data');
const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '0.0.0.0';

const { app, bootstrap } = createApp({ dataDir, webDir: join(root, 'apps/web/dist'), log: (line) => console.log(line) });
const created = await bootstrap();

serve({ fetch: app.fetch, port, hostname: host }, async () => {
  const lan = Object.values(networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal)?.address;
  console.log(`Player+ API listening on http://localhost:${port}${lan ? ` and http://${lan}:${port} (use this address from a phone)` : ''}`);
  console.log(`Data directory: ${dataDir}`);
  if (!(await ffmpegAvailable())) console.log('FFmpeg not found: clips are stored but not checked, transcoded or screened.');
  if (created) {
    console.log('\nFirst run. An administrator account was created:');
    console.log(`  email:    ${created.email}`);
    console.log(`  password: ${created.password}`);
    console.log('Sign in and change the password. It is not shown again.\n');
  }
});
