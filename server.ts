import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { engine } from './server/engine.ts';
import type {
  BulkTestConfig,
  TcpFramingType,
  TransmissionPreset,
} from './src/types/sender.ts';
import type { EncodingType } from './src/types/telegram.ts';

const PORT = 3000;
const app = express();

app.use(express.json({ limit: '5mb' }));
app.use(
  express.raw({
    type: ['text/plain', 'application/octet-stream', 'application/xml'],
    limit: '5mb',
  })
);

// SSE Real-time Stream for Async Responses, Mock Hits, and Bulk Progress
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('listener:state', engine.getListenerState());
  sendEvent('mock:state', engine.getMockState());
  sendEvent('bulk:progress', engine.getBulkProgress());

  const onListenerState = (s: unknown) => sendEvent('listener:state', s);
  const onAsyncMatched = (e: unknown) => sendEvent('async:matched', e);
  const onAsyncUnmatched = (e: unknown) => sendEvent('async:unmatched', e);
  const onAsyncTimeout = (t: unknown) => sendEvent('async:timeout', t);
  const onMockState = (m: unknown) => sendEvent('mock:state', m);
  const onBulkProgress = (b: unknown) => sendEvent('bulk:progress', b);

  engine.on('listener:state', onListenerState);
  engine.on('async:matched', onAsyncMatched);
  engine.on('async:unmatched', onAsyncUnmatched);
  engine.on('async:timeout', onAsyncTimeout);
  engine.on('mock:state', onMockState);
  engine.on('bulk:progress', onBulkProgress);

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    engine.off('listener:state', onListenerState);
    engine.off('async:matched', onAsyncMatched);
    engine.off('async:unmatched', onAsyncUnmatched);
    engine.off('async:timeout', onAsyncTimeout);
    engine.off('mock:state', onMockState);
    engine.off('bulk:progress', onBulkProgress);
  });
});

// Single Sync / Async Send
app.post('/api/send', async (req, res) => {
  try {
    const preset = req.body?.preset as TransmissionPreset | undefined;
    if (!preset || typeof preset.payloadTemplate !== 'string') {
      res.status(400).json({ error: '유효한 전송 프리셋 데이터가 필요합니다.' });
      return;
    }
    const result = await engine.executeSingleSend(preset);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '전송 처리 중 오류 발생',
    });
  }
});

// Async Listener Controls
app.get('/api/listener/state', (_req, res) => {
  res.json(engine.getListenerState());
});

app.post('/api/listener/config', (req, res) => {
  const updated = engine.updateListenerConfig(req.body || {});
  res.json(updated);
});

app.post('/api/listener/start', async (req, res) => {
  try {
    const port = Number(req.body?.port ?? 9100);
    const framing = (req.body?.framing ?? 'LEN_4') as TcpFramingType;
    const encoding = (req.body?.encoding ?? 'euc-kr') as EncodingType;
    const state = await engine.startTcpListener(port, framing, encoding);
    res.json(state);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'TCP 리스너 시작 실패',
    });
  }
});

app.post('/api/listener/stop', async (_req, res) => {
  const state = await engine.stopTcpListener();
  res.json(state);
});

app.post('/api/listener/clear', (_req, res) => {
  res.json(engine.clearListenerEvents());
});

// HTTP Async Callback Webhook Endpoint
function extractRawBodyBuffer(req: express.Request): Buffer {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
  if (req.body && typeof req.body === 'object') {
    return Buffer.from(JSON.stringify(req.body), 'utf8');
  }
  return Buffer.alloc(0);
}

app.post('/api/webhook', (req, res) => {
  const buf = extractRawBodyBuffer(req);
  const evt = engine.handleIncomingAsyncPayload('HTTP', buf);
  res.json({ ok: true, matched: evt.matched, key: evt.extractedKey });
});

app.post('/api/webhook/:channelId', (req, res) => {
  const buf = extractRawBodyBuffer(req);
  const evt = engine.handleIncomingAsyncPayload('HTTP', buf);
  res.json({ ok: true, matched: evt.matched, key: evt.extractedKey });
});

// Built-in Mock Server Controls & HTTP Mock Target
app.get('/api/mock/state', (_req, res) => {
  res.json(engine.getMockState());
});

app.post('/api/mock/config', (req, res) => {
  res.json(engine.updateMockConfig(req.body || {}));
});

app.post('/api/mock/start', async (req, res) => {
  try {
    const port = Number(req.body?.port ?? 9200);
    const framing = (req.body?.framing ?? 'LEN_4') as TcpFramingType;
    const encoding = (req.body?.encoding ?? 'euc-kr') as EncodingType;
    const state = await engine.startMockTcpServer(port, framing, encoding);
    res.json(state);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Mock TCP 서버 시작 실패',
    });
  }
});

app.post('/api/mock/stop', async (_req, res) => {
  res.json(await engine.stopMockTcpServer());
});

app.post('/api/mock/clear', (_req, res) => {
  res.json(engine.clearMockLogs());
});

app.all('/api/mock-target', async (req, res) => {
  const buf = extractRawBodyBuffer(req);
  const replyBuf = await engine.processMockRequest('HTTP', buf);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(replyBuf);
});

// Bulk Load Runner Controls
app.post('/api/bulk/start', (req, res) => {
  try {
    const preset = req.body?.preset as TransmissionPreset | undefined;
    const config = req.body?.config as BulkTestConfig | undefined;
    if (!preset || !config) {
      res.status(400).json({ error: '전송 프리셋과 대량 실행 설정이 필요합니다.' });
      return;
    }
    const progress = engine.startBulkTest(preset, config);
    res.json(progress);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : '대량 전송 시작 실패',
    });
  }
});

app.post('/api/bulk/abort', (_req, res) => {
  res.json(engine.abortBulkTest());
});

app.get('/api/bulk/state', (_req, res) => {
  res.json(engine.getBulkProgress());
});

async function bootstrap() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TelegramPulse full-stack server listening on port ${PORT}`);
  });
}

void bootstrap();
