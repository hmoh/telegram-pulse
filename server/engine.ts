import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import net from 'node:net';
import type {
  AsyncListenerState,
  AsyncReceivedEvent,
  BulkTestConfig,
  BulkTestProgress,
  MockServerState,
  TcpFramingType,
  TransmissionLogEntry,
  TransmissionPreset,
} from '../src/types/sender.ts';
import type { EncodingType } from '../src/types/telegram.ts';
import {
  buildWirePayload,
  decodeBufferToText,
  encodeTextToBuffer,
  nextSequenceNumber,
} from './codec.ts';
import { extractTcpFrames, wrapTcpFrame } from './framing.ts';
import {
  validateHttpTarget,
  validateListenPort,
  validateTcpTarget,
} from './security.ts';

interface PendingAsyncEntry {
  logId: string;
  key: string;
  startedAt: number;
  timer: ReturnType<typeof setTimeout>;
  linkedResponseModelId?: string;
  onBulkResolve?: (latencyMs: number, timedOut: boolean) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getJsonPathValue(obj: unknown, dotPath: string): string {
  if (!obj || typeof obj !== 'object' || !dotPath.trim()) return '';
  const parts = dotPath.trim().split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (
      cur !== null &&
      typeof cur === 'object' &&
      part in (cur as Record<string, unknown>)
    ) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return '';
    }
  }
  return cur === undefined || cur === null ? '' : String(cur);
}

class TelegramPulseEngine extends EventEmitter {
  private pendingMap = new Map<string, PendingAsyncEntry>();
  private asyncTcpServer: net.Server | null = null;
  private asyncTcpSockets = new Set<net.Socket>();
  private mockTcpServer: net.Server | null = null;
  private mockTcpSockets = new Set<net.Socket>();

  private listenerState: AsyncListenerState = {
    tcpRunning: false,
    tcpPort: 9100,
    tcpFraming: 'LEN_6',
    encoding: 'euc-kr',
    responseKeyMode: 'OFFSET',
    responseByteOffset: 20,
    responseByteLength: 24,
    responseJsonPath: 'header.guid',
    pendingCount: 0,
    matchedCount: 0,
    receivedEvents: [],
  };

  private mockState: MockServerState = {
    tcpRunning: false,
    tcpPort: 9200,
    tcpFraming: 'LEN_4',
    encoding: 'euc-kr',
    behavior: 'ECHO',
    delayMs: 300,
    errorCodeValue: 'E999',
    errorOffset: 52,
    asyncCallbackProtocol: 'TCP',
    asyncCallbackHost: '127.0.0.1',
    asyncCallbackPort: 9100,
    asyncCallbackFraming: 'LEN_6',
    asyncCallbackHttpUrl: 'http://127.0.0.1:3000/api/webhook',
    handledCount: 0,
    logs: [],
  };

  private bulkAbortRequested = false;
  private bulkProgress: BulkTestProgress = {
    jobId: '',
    status: 'IDLE',
    totalCount: 0,
    sentCount: 0,
    completedCount: 0,
    successCount: 0,
    pendingAsyncCount: 0,
    matchedAsyncCount: 0,
    errorCount: 0,
    timeoutCount: 0,
    currentTps: 0,
    elapsedMs: 0,
    minMs: 0,
    avgMs: 0,
    p95Ms: 0,
    maxMs: 0,
    latenciesMs: [],
    timeline: [],
    recentErrors: [],
  };

  async initDefaults(): Promise<void> {
    try {
      await this.startMockTcpServer(9200, 'LEN_4', 'euc-kr');
    } catch {
      // ignore if port busy
    }
    try {
      await this.startTcpListener(9100, 'LEN_6', 'euc-kr');
    } catch {
      // ignore if port busy
    }
  }

  getListenerState(): AsyncListenerState {
    return {
      ...this.listenerState,
      pendingCount: this.pendingMap.size,
    };
  }

  updateListenerConfig(
    patch: Partial<
      Pick<
        AsyncListenerState,
        | 'responseKeyMode'
        | 'responseByteOffset'
        | 'responseByteLength'
        | 'responseJsonPath'
        | 'encoding'
        | 'tcpFraming'
      >
    >
  ): AsyncListenerState {
    this.listenerState = { ...this.listenerState, ...patch };
    const snap = this.getListenerState();
    this.emit('listener:state', snap);
    return snap;
  }

  clearListenerEvents(): AsyncListenerState {
    this.listenerState.receivedEvents = [];
    this.listenerState.matchedCount = 0;
    const snap = this.getListenerState();
    this.emit('listener:state', snap);
    return snap;
  }

  async startTcpListener(
    port: number,
    framing: TcpFramingType,
    encoding: EncodingType
  ): Promise<AsyncListenerState> {
    const check = validateListenPort(port);
    if (!check.ok) throw new Error(check.error);

    await this.stopTcpListener();

    this.listenerState.tcpPort = port;
    this.listenerState.tcpFraming = framing;
    this.listenerState.encoding = encoding;

    const server = net.createServer((socket) => {
      this.asyncTcpSockets.add(socket);
      let acc: Buffer = Buffer.alloc(0);

      socket.on('data', (chunk: Buffer) => {
        acc = Buffer.concat([acc, chunk]);
        if (acc.length > 2 * 1024 * 1024) {
          socket.destroy();
          return;
        }
        const extracted = extractTcpFrames(
          acc,
          this.listenerState.tcpFraming,
          this.listenerState.tcpFraming === 'LEN_6'
        );
        acc = extracted.remainder;
        for (const frame of extracted.frames) {
          this.handleIncomingAsyncPayload('TCP', frame);
        }
      });

      socket.on('close', () => {
        this.asyncTcpSockets.delete(socket);
      });
      socket.on('error', () => {
        this.asyncTcpSockets.delete(socket);
      });
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '0.0.0.0', () => resolve());
    });

    this.asyncTcpServer = server;
    this.listenerState.tcpRunning = true;
    const snap = this.getListenerState();
    this.emit('listener:state', snap);
    return snap;
  }

  async stopTcpListener(): Promise<AsyncListenerState> {
    if (this.asyncTcpServer) {
      for (const s of this.asyncTcpSockets) s.destroy();
      this.asyncTcpSockets.clear();
      await new Promise<void>((resolve) => {
        this.asyncTcpServer?.close(() => resolve());
      });
      this.asyncTcpServer = null;
    }
    this.listenerState.tcpRunning = false;
    const snap = this.getListenerState();
    this.emit('listener:state', snap);
    return snap;
  }

  handleIncomingAsyncPayload(
    channel: 'TCP' | 'HTTP',
    buf: Buffer
  ): AsyncReceivedEvent {
    const rawPayload = decodeBufferToText(buf, this.listenerState.encoding);
    let extractedKey = '';

    if (this.listenerState.responseKeyMode === 'JSON_PATH') {
      try {
        const parsed = JSON.parse(rawPayload);
        extractedKey = getJsonPathValue(
          parsed,
          this.listenerState.responseJsonPath
        ).trim();
      } catch {
        extractedKey = '';
      }
    } else if (this.listenerState.responseByteLength > 0) {
      const start = Math.max(0, this.listenerState.responseByteOffset);
      const end = Math.min(
        buf.length,
        start + this.listenerState.responseByteLength
      );
      if (end > start) {
        extractedKey = decodeBufferToText(
          buf.subarray(start, end),
          this.listenerState.encoding
        ).trim();
      }
    }

    const pending = extractedKey ? this.pendingMap.get(extractedKey) : undefined;
    let rttMs: number | undefined;

    if (pending) {
      clearTimeout(pending.timer);
      this.pendingMap.delete(extractedKey);
      rttMs = Date.now() - pending.startedAt;
      this.listenerState.matchedCount += 1;
      pending.onBulkResolve?.(rttMs, false);
    }

    const evt: AsyncReceivedEvent = {
      id: crypto.randomUUID(),
      receivedAt: new Date().toISOString(),
      channel,
      extractedKey,
      matchedLogId: pending?.logId,
      matched: Boolean(pending),
      rttMs,
      byteLength: buf.length,
      rawPayload,
      linkedResponseModelId: pending?.linkedResponseModelId,
    };

    this.listenerState.receivedEvents.unshift(evt);
    if (this.listenerState.receivedEvents.length > 200) {
      this.listenerState.receivedEvents.length = 200;
    }

    this.emit(pending ? 'async:matched' : 'async:unmatched', evt);
    this.emit('listener:state', this.getListenerState());
    return evt;
  }

  getMockState(): MockServerState {
    return this.mockState;
  }

  updateMockConfig(patch: Partial<MockServerState>): MockServerState {
    this.mockState = { ...this.mockState, ...patch };
    this.emit('mock:state', this.mockState);
    return this.mockState;
  }

  clearMockLogs(): MockServerState {
    this.mockState.logs = [];
    this.mockState.handledCount = 0;
    this.emit('mock:state', this.mockState);
    return this.mockState;
  }

  async startMockTcpServer(
    port: number,
    framing: TcpFramingType,
    encoding: EncodingType
  ): Promise<MockServerState> {
    const check = validateListenPort(port);
    if (!check.ok) throw new Error(check.error);

    await this.stopMockTcpServer();
    this.mockState.tcpPort = port;
    this.mockState.tcpFraming = framing;
    this.mockState.encoding = encoding;

    const server = net.createServer((socket) => {
      this.mockTcpSockets.add(socket);
      let acc: Buffer = Buffer.alloc(0);

      socket.on('data', (chunk: Buffer) => {
        acc = Buffer.concat([acc, chunk]);
        if (acc.length > 2 * 1024 * 1024) {
          socket.destroy();
          return;
        }
        const extracted = extractTcpFrames(
          acc,
          this.mockState.tcpFraming,
          this.mockState.tcpFraming === 'LEN_6'
        );
        acc = extracted.remainder;
        for (const frame of extracted.frames) {
          void this.handleMockTcpFrame(socket, frame);
        }
      });

      socket.on('close', () => {
        this.mockTcpSockets.delete(socket);
      });
      socket.on('error', () => {
        this.mockTcpSockets.delete(socket);
      });
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '0.0.0.0', () => resolve());
    });

    this.mockTcpServer = server;
    this.mockState.tcpRunning = true;
    this.emit('mock:state', this.mockState);
    return this.mockState;
  }

  async stopMockTcpServer(): Promise<MockServerState> {
    if (this.mockTcpServer) {
      for (const s of this.mockTcpSockets) s.destroy();
      this.mockTcpSockets.clear();
      await new Promise<void>((resolve) => {
        this.mockTcpServer?.close(() => resolve());
      });
      this.mockTcpServer = null;
    }
    this.mockState.tcpRunning = false;
    this.emit('mock:state', this.mockState);
    return this.mockState;
  }

  private async handleMockTcpFrame(
    socket: net.Socket,
    reqBuf: Buffer
  ): Promise<void> {
    const replyBuf = await this.processMockRequest('TCP', reqBuf);
    const wire = wrapTcpFrame(
      replyBuf,
      this.mockState.tcpFraming,
      this.mockState.tcpFraming === 'LEN_6'
    );
    if (!socket.destroyed) {
      socket.write(wire);
    }
  }

  async processMockRequest(
    protocol: 'TCP' | 'HTTP',
    reqBuf: Buffer
  ): Promise<Buffer> {
    this.mockState.handledCount += 1;
    const preview = decodeBufferToText(reqBuf, this.mockState.encoding);

    this.mockState.logs.unshift({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      protocol,
      byteLength: reqBuf.length,
      behavior: this.mockState.behavior,
      preview: preview.slice(0, 120),
    });
    if (this.mockState.logs.length > 100) {
      this.mockState.logs.length = 100;
    }
    this.emit('mock:state', this.mockState);

    if (this.mockState.behavior === 'DELAY') {
      const waitMs = Math.max(0, Math.min(15000, this.mockState.delayMs || 0));
      await sleep(waitMs);
      return reqBuf;
    }

    if (this.mockState.behavior === 'ERROR_CODE') {
      const out = Buffer.from(reqBuf);
      const errBuf = encodeTextToBuffer(
        this.mockState.errorCodeValue || 'E999',
        this.mockState.encoding
      );
      const off = Math.max(0, this.mockState.errorOffset || 0);
      if (off < out.length) {
        errBuf.copy(out, off, 0, Math.min(errBuf.length, out.length - off));
      }
      return out;
    }

    if (this.mockState.behavior === 'ASYNC_CALLBACK') {
      const ack = encodeTextToBuffer('ACK_ACCEPTED', this.mockState.encoding);
      const delay = Math.max(50, Math.min(10000, this.mockState.delayMs || 250));
      setTimeout(() => {
        void this.dispatchMockAsyncCallback(reqBuf);
      }, delay);
      return ack;
    }

    return reqBuf;
  }

  private async dispatchMockAsyncCallback(payloadBuf: Buffer): Promise<void> {
    if (this.mockState.asyncCallbackProtocol === 'HTTP') {
      const check = validateHttpTarget(this.mockState.asyncCallbackHttpUrl);
      if (!check.ok) return;
      await fetch(check.url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: new Uint8Array(payloadBuf),
      }).catch(() => {});
      return;
    }

    const check = validateTcpTarget(
      this.mockState.asyncCallbackHost,
      this.mockState.asyncCallbackPort
    );
    if (!check.ok) return;

    const sock = net.createConnection({
      host: this.mockState.asyncCallbackHost,
      port: this.mockState.asyncCallbackPort,
    });
    sock.on('connect', () => {
      const wire = wrapTcpFrame(
        payloadBuf,
        this.mockState.asyncCallbackFraming,
        this.mockState.asyncCallbackFraming === 'LEN_6'
      );
      sock.write(wire, () => sock.end());
    });
    sock.on('error', () => {});
  }

  async executeSingleSend(
    preset: TransmissionPreset
  ): Promise<TransmissionLogEntry> {
    const seq = nextSequenceNumber();
    const built = buildWirePayload({
      payloadTemplate: preset.payloadTemplate,
      encoding: preset.encoding,
      protocol: preset.protocol,
      tcpFraming: preset.tcpFraming,
      includeFramingInLength: preset.includeFramingInLength,
      dynamicRules: preset.dynamicRules,
      totLenConfig: preset.totLenConfig,
      correlationConfig: preset.correlationConfig,
      seqNum: seq,
    });

    const logId = crypto.randomUUID();
    const startedAt = Date.now();
    const target =
      preset.protocol === 'TCP'
        ? `${preset.tcpHost}:${preset.tcpPort}`
        : preset.httpUrl;

    // Sync listener response extraction settings with preset when sending ASYNC
    if (preset.syncMode === 'ASYNC') {
      this.updateListenerConfig({
        responseKeyMode: preset.correlationConfig.responseKeyMode,
        responseByteOffset: preset.correlationConfig.responseByteOffset,
        responseByteLength: preset.correlationConfig.responseByteLength,
        responseJsonPath: preset.correlationConfig.responseJsonPath,
      });
    }

    if (preset.syncMode === 'ASYNC' && built.correlationKey) {
      const timeoutMs = Math.max(500, Math.min(30000, preset.timeoutMs || 5000));
      const timer = setTimeout(() => {
        if (this.pendingMap.delete(built.correlationKey)) {
          this.emit('async:timeout', {
            logId,
            key: built.correlationKey,
          });
          this.emit('listener:state', this.getListenerState());
        }
      }, timeoutMs);

      this.pendingMap.set(built.correlationKey, {
        logId,
        key: built.correlationKey,
        startedAt,
        timer,
        linkedResponseModelId: preset.linkedResponseModelId,
      });
      this.emit('listener:state', this.getListenerState());
    }

    try {
      if (preset.protocol === 'HTTP') {
        const check = validateHttpTarget(preset.httpUrl);
        if (!check.ok) throw new Error(check.error);

        const headers: Record<string, string> = {};
        for (const h of preset.httpHeaders) {
          if (h.key.trim()) headers[h.key.trim()] = h.value;
        }

        const controller = new AbortController();
        const timer = setTimeout(
          () => controller.abort(),
          Math.max(300, Math.min(30000, preset.timeoutMs || 5000))
        );
        const res = await fetch(check.url.toString(), {
          method: preset.httpMethod || 'POST',
          headers,
          body:
            preset.httpMethod === 'GET'
              ? undefined
              : new Uint8Array(built.wireBuffer),
          signal: controller.signal,
        });
        clearTimeout(timer);

        const resBuf = Buffer.from(await res.arrayBuffer());
        const resText = decodeBufferToText(resBuf, preset.encoding);
        const rttMs = Date.now() - startedAt;

        return {
          id: logId,
          timestamp: new Date().toISOString(),
          presetName: preset.name,
          protocol: preset.protocol,
          syncMode: preset.syncMode,
          encoding: preset.encoding,
          target,
          correlationKey: built.correlationKey || undefined,
          requestRaw: built.bodyText,
          requestBytes: built.bodyBuffer.length,
          responseRaw: resText,
          responseBytes: resBuf.length,
          httpStatus: res.status,
          rttMs,
          status: preset.syncMode === 'ASYNC' ? 'PENDING' : 'SUCCESS',
          linkedResponseModelId: preset.linkedResponseModelId,
        };
      }

      // TCP Send
      const tcpCheck = validateTcpTarget(preset.tcpHost, preset.tcpPort);
      if (!tcpCheck.ok) throw new Error(tcpCheck.error);

      const resBuf = await this.sendTcpOnce(
        preset.tcpHost,
        preset.tcpPort,
        built.wireBuffer,
        preset.tcpFraming,
        preset.includeFramingInLength,
        preset.timeoutMs || 5000
      );

      const resText = decodeBufferToText(resBuf, preset.encoding);
      const rttMs = Date.now() - startedAt;

      return {
        id: logId,
        timestamp: new Date().toISOString(),
        presetName: preset.name,
        protocol: preset.protocol,
        syncMode: preset.syncMode,
        encoding: preset.encoding,
        target,
        correlationKey: built.correlationKey || undefined,
        requestRaw: built.bodyText,
        requestBytes: built.bodyBuffer.length,
        responseRaw: resText,
        responseBytes: resBuf.length,
        rttMs,
        status: preset.syncMode === 'ASYNC' ? 'PENDING' : 'SUCCESS',
        linkedResponseModelId: preset.linkedResponseModelId,
      };
    } catch (err) {
      if (built.correlationKey) {
        const pending = this.pendingMap.get(built.correlationKey);
        if (pending) {
          clearTimeout(pending.timer);
          this.pendingMap.delete(built.correlationKey);
        }
      }
      return {
        id: logId,
        timestamp: new Date().toISOString(),
        presetName: preset.name,
        protocol: preset.protocol,
        syncMode: preset.syncMode,
        encoding: preset.encoding,
        target,
        correlationKey: built.correlationKey || undefined,
        requestRaw: built.bodyText,
        requestBytes: built.bodyBuffer.length,
        rttMs: Date.now() - startedAt,
        status: 'ERROR',
        errorMessage: err instanceof Error ? err.message : '전송 실패',
        linkedResponseModelId: preset.linkedResponseModelId,
      };
    }
  }

  private sendTcpOnce(
    host: string,
    port: number,
    wire: Buffer,
    framing: TcpFramingType,
    includeHeaderInLength: boolean,
    timeoutMs: number
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let acc: Buffer = Buffer.alloc(0);
      let idleTimer: ReturnType<typeof setTimeout> | null = null;

      const socket = net.createConnection({ host: host.trim(), port });

      const finish = (err?: Error, data?: Buffer) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutTimer);
        if (idleTimer) clearTimeout(idleTimer);
        if (!socket.destroyed) socket.destroy();
        if (err) reject(err);
        else resolve(data ?? Buffer.alloc(0));
      };

      const timeoutTimer = setTimeout(() => {
        finish(new Error(`TCP 응답 시간 초과 (${timeoutMs}ms)`));
      }, Math.max(300, Math.min(30000, timeoutMs)));

      socket.on('connect', () => {
        socket.write(wire);
      });

      socket.on('data', (chunk: Buffer) => {
        acc = Buffer.concat([acc, chunk]);
        if (framing === 'NONE') {
          if (idleTimer) clearTimeout(idleTimer);
          idleTimer = setTimeout(() => finish(undefined, acc), 120);
          return;
        }
        const extracted = extractTcpFrames(acc, framing, includeHeaderInLength);
        if (extracted.frames.length > 0) {
          finish(undefined, extracted.frames[0]);
        }
      });

      socket.on('error', (err) => finish(err));
      socket.on('close', () => {
        if (!settled) finish(undefined, acc);
      });
    });
  }

  getBulkProgress(): BulkTestProgress {
    return this.bulkProgress;
  }

  abortBulkTest(): BulkTestProgress {
    this.bulkAbortRequested = true;
    if (this.bulkProgress.status === 'RUNNING') {
      this.bulkProgress.status = 'ABORTED';
      this.emit('bulk:progress', this.bulkProgress);
    }
    return this.bulkProgress;
  }

  startBulkTest(
    preset: TransmissionPreset,
    config: BulkTestConfig
  ): BulkTestProgress {
    if (this.bulkProgress.status === 'RUNNING') {
      throw new Error('이미 대량 전송 작업이 실행 중입니다.');
    }

    const totalCount = Math.max(1, Math.min(5000, Number(config.totalCount) || 100));
    const concurrency = Math.max(1, Math.min(100, Number(config.concurrency) || 10));
    const targetTps = Math.max(0, Math.min(2000, Number(config.targetTps) || 0));
    const delayMs = Math.max(0, Math.min(5000, Number(config.delayMs) || 0));

    this.bulkAbortRequested = false;
    this.bulkProgress = {
      jobId: crypto.randomUUID(),
      status: 'RUNNING',
      totalCount,
      sentCount: 0,
      completedCount: 0,
      successCount: 0,
      pendingAsyncCount: 0,
      matchedAsyncCount: 0,
      errorCount: 0,
      timeoutCount: 0,
      currentTps: 0,
      elapsedMs: 0,
      minMs: 0,
      avgMs: 0,
      p95Ms: 0,
      maxMs: 0,
      latenciesMs: [],
      timeline: [],
      recentErrors: [],
    };
    this.emit('bulk:progress', this.bulkProgress);

    void this.runBulkWorker(preset, {
      totalCount,
      concurrency,
      targetTps,
      delayMs,
    });

    return this.bulkProgress;
  }

  private async runBulkWorker(
    preset: TransmissionPreset,
    cfg: BulkTestConfig
  ): Promise<void> {
    const startedAt = Date.now();
    let nextIdx = 0;
    const latencies: number[] = [];
    const secondBuckets = new Map<number, { completed: number; errors: number }>();

    const updateStats = () => {
      const elapsedMs = Math.max(1, Date.now() - startedAt);
      this.bulkProgress.elapsedMs = elapsedMs;
      this.bulkProgress.currentTps = Number(
        ((this.bulkProgress.completedCount / elapsedMs) * 1000).toFixed(1)
      );

      if (latencies.length > 0) {
        const sorted = [...latencies].sort((a, b) => a - b);
        const sum = sorted.reduce((a, b) => a + b, 0);
        this.bulkProgress.minMs = sorted[0];
        this.bulkProgress.maxMs = sorted[sorted.length - 1];
        this.bulkProgress.avgMs = Math.round(sum / sorted.length);
        this.bulkProgress.p95Ms =
          sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
        this.bulkProgress.latenciesMs = latencies.slice(-300);
      }

      this.bulkProgress.timeline = Array.from(secondBuckets.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([second, val]) => ({
          second,
          completed: val.completed,
          errors: val.errors,
        }));
    };

    const progressTimer = setInterval(() => {
      updateStats();
      this.emit('bulk:progress', this.bulkProgress);
    }, 250);

    const minIntervalMs =
      cfg.targetTps > 0 ? Math.max(1, Math.floor(1000 / cfg.targetTps)) : 0;
    let lastDispatchAt = 0;

    const worker = async () => {
      while (!this.bulkAbortRequested) {
        const current = nextIdx++;
        if (current >= cfg.totalCount) break;

        if (minIntervalMs > 0) {
          const now = Date.now();
          const wait = lastDispatchAt + minIntervalMs - now;
          lastDispatchAt = Math.max(now, lastDispatchAt + minIntervalMs);
          if (wait > 0) await sleep(wait);
        }

        if (this.bulkAbortRequested) break;

        this.bulkProgress.sentCount += 1;
        const result = await this.executeSingleSend(preset);
        this.bulkProgress.completedCount += 1;

        const sec = Math.floor((Date.now() - startedAt) / 1000);
        const bucket = secondBuckets.get(sec) || { completed: 0, errors: 0 };
        bucket.completed += 1;

        if (result.status === 'ERROR') {
          this.bulkProgress.errorCount += 1;
          bucket.errors += 1;
          this.bulkProgress.recentErrors.unshift({
            seq: current + 1,
            key: result.correlationKey,
            message: result.errorMessage || '오류',
          });
          if (this.bulkProgress.recentErrors.length > 20) {
            this.bulkProgress.recentErrors.length = 20;
          }
        } else {
          this.bulkProgress.successCount += 1;
          if (result.rttMs !== undefined) {
            latencies.push(result.rttMs);
          }
        }
        secondBuckets.set(sec, bucket);

        if (cfg.delayMs > 0) {
          await sleep(cfg.delayMs);
        }
      }
    };

    await Promise.all(
      Array.from({ length: cfg.concurrency }, () => worker())
    );

    clearInterval(progressTimer);
    updateStats();
    this.bulkProgress.status = this.bulkAbortRequested ? 'ABORTED' : 'COMPLETED';
    this.emit('bulk:progress', this.bulkProgress);
  }
}

export const engine = new TelegramPulseEngine();
