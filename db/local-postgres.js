// Runs a real PostgreSQL server on port 5433 without Docker. Data is kept in your home folder,
// not in the project, because OneDrive and similar tools can lock database files.
// Usage: npm run db   (leave it running, stop it with Ctrl+C)
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const dataDir = join(homedir(), '.shramii-voice-agent-postgres');
const server = new EmbeddedPostgres({
  databaseDir: dataDir, user: 'shramii', password: 'local_dev_only', port: 5433, persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: (e) => e && console.error(String(e)),
});
const firstRun = !existsSync(join(dataDir, 'PG_VERSION'));
if (firstRun) await server.initialise();
await server.start();
if (firstRun) await server.createDatabase('repairs');
console.log('PostgreSQL is running on localhost:5433. Press Ctrl+C to stop.');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await server.stop(); process.exit(0); });
