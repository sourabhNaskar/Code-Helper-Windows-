// Runs FreeLLMAPI's server (engine/server.mjs, MIT licence) in its own background process.
import path from 'node:path';
const [dataDir, webDir] = process.argv.slice(2);
try {
  const m = await import('./engine/server.mjs');
  const { port } = await m.startServer({ dbPath: path.join(dataDir, 'freeapi.db'), clientDist: webDir, host: '127.0.0.1', preferredPort: 31500 });
  process.parentPort.postMessage({ port, token: m.ensureSessionToken(), key: m.getUnifiedApiKey() });
  process.parentPort.on('message', () => process.parentPort.postMessage({ token: m.ensureSessionToken() }));
} catch (e) {
  process.parentPort.postMessage({ error: String(e && e.message || e) });
}
