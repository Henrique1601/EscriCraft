import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { IncomingHookPayload } from '../shared/types.ts';
import { startSimulator } from './simulator.ts';
import { OfficeStore } from './store.ts';
import { startLocalWatchers } from './watchers.ts';

const PORT = Number(process.env.ESCRICRAFT_PORT || 4321);
const store = new OfficeStore();

startLocalWatchers(store);
startSimulator(store);

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readBody<T>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 512_000) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      try {
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, port: PORT });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/snapshot') {
    sendJson(res, 200, store.getSnapshot());
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/events') {
    try {
      const payload = await readBody<IncomingHookPayload>(req);
      const { agent, questionId } = store.applyHookEvent(payload);
      sendJson(res, 200, { ok: true, agent, questionId });
    } catch {
      sendJson(res, 400, { ok: false, error: 'JSON inválido' });
    }
    return;
  }

  const waitMatch = url.pathname.match(/^\/api\/questions\/([^/]+)\/wait$/);
  if (req.method === 'GET' && waitMatch) {
    const timeoutMs = Number(url.searchParams.get('timeoutMs') || 30_000);
    const q = await store.waitForAnswer(waitMatch[1], timeoutMs);
    if (!q) {
      sendJson(res, 404, { ok: false, error: 'Dúvida não encontrada' });
      return;
    }
    sendJson(res, 200, { ok: true, question: q });
    return;
  }

  const getQuestionMatch = url.pathname.match(/^\/api\/questions\/([^/]+)$/);
  if (req.method === 'GET' && getQuestionMatch) {
    const q = store.getQuestion(getQuestionMatch[1]);
    if (!q) {
      sendJson(res, 404, { ok: false, error: 'Dúvida não encontrada' });
      return;
    }
    sendJson(res, 200, { ok: true, question: q });
    return;
  }

  const answerMatch = url.pathname.match(/^\/api\/questions\/([^/]+)\/answer$/);
  if (req.method === 'POST' && answerMatch) {
    try {
      const { answer } = await readBody<{ answer?: string }>(req);
      if (!answer?.trim()) {
        sendJson(res, 400, { ok: false, error: 'Resposta vazia' });
        return;
      }
      const updated = store.answerQuestion(answerMatch[1], answer.trim());
      if (!updated) {
        sendJson(res, 404, { ok: false, error: 'Dúvida não encontrada' });
        return;
      }
      sendJson(res, 200, { ok: true, question: updated });
    } catch {
      sendJson(res, 400, { ok: false, error: 'JSON inválido' });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/simulator/toggle') {
    store.setSimulatorRunning(!store.isSimulatorRunning());
    sendJson(res, 200, { ok: true, simulatorRunning: store.isSimulatorRunning() });
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Rota não encontrada' });
});

const wss = new WebSocketServer({ server, path: '/ws' });

function broadcastSnapshot(): void {
  const payload = JSON.stringify({ type: 'snapshot', data: store.getSnapshot() });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

store.subscribe(broadcastSnapshot);

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'snapshot', data: store.getSnapshot() }));
});

server.listen(PORT, () => {
  console.log(`[EscriCraft Server] HTTP + WS rodando em http://localhost:${PORT}`);
});
