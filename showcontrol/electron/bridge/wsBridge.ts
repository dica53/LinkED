import { WebSocketServer, WebSocket } from 'ws';
import http from 'node:http';
import { StateCache } from './stateCache';
import { startOsc, stopOsc } from './oscBridge';
import { startWled, stopWled, sendWledCommand } from './wledBridge';

const WS_PORT = 3000;

let server: http.Server | null = null;
let wss: WebSocketServer | null = null;
const clients = new Set<WebSocket>();
const stateCache = new StateCache();

function broadcast(data: { address: string; value: unknown }): void {
  const message = JSON.stringify(data);
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

export function startBridge(): void {
  // Minimal HTTP server (only needed as WS transport, no static file serving)
  server = http.createServer((_req, res) => {
    res.writeHead(404);
    res.end();
  });

  wss = new WebSocketServer({ server });

  wss.on('connection', (ws: WebSocket) => {
    clients.add(ws);

    // Send cached state to new client
    for (const [address, value] of stateCache.entries()) {
      ws.send(JSON.stringify({ address, value }));
    }

    ws.on('close', () => {
      clients.delete(ws);
    });

    ws.on('message', (message: Buffer) => {
      try {
        const data = JSON.parse(message.toString());
        if (data?.type === 'wled:config') {
          const payload = JSON.stringify(data.payload ?? {});
          sendWledCommand(payload);
        }
      } catch (err) {
        console.error('[bridge] WS message parse error:', err);
      }
    });
  });

  // Start OSC and WLED bridges
  startOsc(stateCache, broadcast);
  startWled(stateCache, broadcast);

  server.listen(WS_PORT, '127.0.0.1', () => {
    // ready
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[bridge] Port ${WS_PORT} is already in use. Is another instance running?`);
    } else {
      console.error('[bridge] Server error:', err);
    }
  });
}

export function stopBridge(): void {
  stopOsc();
  stopWled();

  for (const client of clients) {
    try { client.close(); } catch { /* ignore */ }
  }
  clients.clear();
  stateCache.clear();

  if (wss) {
    try { wss.close(); } catch { /* ignore */ }
    wss = null;
  }
  if (server) {
    try { server.close(); } catch { /* ignore */ }
    server = null;
  }
}
