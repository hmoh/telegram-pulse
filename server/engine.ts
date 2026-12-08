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

interface PendingRecord {
  logId: string;
  key: string;
  sentAtMs: number;
  timeoutAtMs: number;
  linkedResponseModelId?: string;
  bulkJobId?: string;
}

class TelegramEngine extends EventEmitter {
  private pendingMap = new Map<string, PendingRecord>();

  // Async Listener State
  private tcpListenerServer: net.Server | null = null;
  private listenerState: AsyncListenerState = {
    tcpRunning: false,
    tcpPort: 9100,
    tcpFraming: 'LEN_4',
    encoding: 'euc-kr',
    responseKeyMode: 'OFFSET',
    responseByteOffset: 20,
    responseByteLength: 24,
    responseJsonPath: 'guid',
    pendingCount: 0,
    matchedCount: 0,
    receivedEvents: [],
  };

  // Built-in Mock Server State
  private mockTcpServer: net.Server | null = null;
  private mockState: MockServerState = {
    tcpRunning: false,
    tcpPort: 9200,
    tcpFraming: 'LEN_4',
    encoding: 'euc-kr',
    behavior: 'ECHO',
    delayMs: 120,
    errorCodeValue: '9999',
    errorOffset: 52,
    asyncCallbackProtocol: 'TCP',
    asyncCallbackHost: '127.0.0.1',
    asyncCallbackPort: 9100,
    asyncCallbackFraming: 'LEN_4',
    asyncCallbackHttpUrl: 'http://127.0.0.1:3000/api/webhook',
    handledCount: 0,
    logs: [],
  };

  // Bulk Test Runner State
  private activeBulkAbort: AbortController | null = null;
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

  constructor() {
    super();
    this.setMaxListeners(50);
    setInterval(() => this.sweepExpiredPending(), 500);
  }

  private sweepExpiredPending(): void {
    const now = Date.now();
    let changed = false;
    for (const [key, rec] of this.pendingMap.entries()) {
      if (now >= rec.timeoutAtMs) {
        this.pendingMap.delete(key);
        changed = true;
        if (rec.bulkJobId && rec.bulkJobId === this.bulkProgress.jobId) {
          this.bulkProgress.pendingAsyncCount = Math.max(
            0,
            this.bulkProgress.pendingAsyncCount - 1
          );
          this.bulkProgress.timeoutCount++;
          this.emit('bulk:progress', this.getBulkProgress());
        }
        this.emit('async:timeout', {
          logId: rec.logId,
          key: rec.key,
          timedOutAt: new Date(now).toISOString(),
        });
      }
    }
    if (changed) {
      this.listenerState.pendingCount = this.pendingMap.size;
      this.emit('listener:state', this.getListenerState());
    }
  }

  public getListenerState(): AsyncListenerState {
    return {
      ...this.listenerState,
      pendingCount: this.pendingMap.size,
    };
  }

  public getMockState(): MockServerState {
    return { ...this.mockState };
  }

  public getBulkProgress(): BulkTestProgress {
    return { ...this.bulkProgress };
  }

  public updateListenerConfig(
    patch: Partial<
      Pick<
        AsyncListenerState,
        | 'tcpPort'
        | 'tcpFraming'
        | 'encoding'
        | 'responseKeyMode'
        | 'responseByteOffset'
        | 'responseByteLength'
        | 'responseJsonPath'
      >
    >
  ): AsyncListenerState {
    this.listenerState = { ...this.listenerState, ...patch };
    this.emit('listener:state', this.getListenerState());
    return this.getListenerState();
  }

  public async startTcpListener(
    port: number,
    framing: TcpFramingType,
    encoding: EncodingType
  ): Promise<AsyncListenerState> {
    const portCheck = validateListenPort(port);
    if (!portCheck.ok) throw new Error(portCheck.error);

    await this.stopTcpListener();

    this.listenerState.tcpPort = port;
    this.listenerState.tcpFraming = framing;
    this.listenerState.encoding = encoding;

    await new Promise<void>((resolve, reject) => {
      const server = net.createServer((socket) => {
        let acc: Buffer = Buffer.alloc(0);
        socket.on('data', (chunk) => {
          acc = Buffer.concat([acc, chunk]);
          if (this.listenerState.tcpFraming === 'NONE') {
            return;
          }
          const { frames, remainder } = extractTcpFrames(
            acc,
            this.listenerState.tcpFraming,
            false
          );
          acc = remainder;
          for (const frameBody of frames) {
            this.handleIncomingAsyncPayload('TCP', frameBody);
          }
        });

        socket.on('end', () => {
          if (this.listenerState.tcpFraming === 'NONE' && acc.length > 0) {
            this.handleIncomingAsyncPayload('TCP', acc);
            acc = Buffer.alloc(0);
          }
        });

        socket.on('error', () => {
          // Ignore client reset errors
        });
      });

      server.once('error', (err) => {
        reject(new Error(`TCP 리스너 시작 실패: ${err.message}`));
      });

      server.listen(port, '0.0.0.0', () => {
        this.tcpListenerServer = server;
        this.listenerState.tcpRunning = true;
        this.emit('listener:state', this.getListenerState());
        resolve();
      });
    });

    return this.getListenerState();
  }

  public async stopTcpListener(): Promise<AsyncListenerState> {
    if (this.tcpListenerServer) {
      await new Promise<void>((resolve) => {
        this.tcpListenerServer?.close(() => resolve());
      });
      this.tcpListenerServer = null;
    }
    this.listenerState.tcpRunning = false;
    this.emit('listener:state', this.getListenerState());
    return this.getListenerState();
  }

  public clearListenerEvents(): AsyncListenerState {
    this.listenerState.receivedEvents = [];
    this.listenerState.matchedCount = 0;
    this.pendingMap.clear();
    this.listenerState.pendingCount = 0;
    this.emit('listener:state', this.getListenerState());
    return this.getListenerState();
  }

  private extractResponseKey(bodyBuf: Buffer, bodyText: string): string {
    if (this.listenerState.responseKeyMode === 'JSON_PATH') {
      try {
        const parsed = JSON.parse(bodyText) as Record<string, unknown>;
        const parts = this.listenerState.responseJsonPath
          .split('.')
          .map((s) => s.trim())
          .filter(Boolean);
        let cur: unknown = parsed;
        for (const p of parts) {
          if (cur && typeof cur === 'object' && p in cur) {
            cur = (cur as Record<string, unknown>)[p];
          } else {
            return '';
          }
        }
        return cur === undefined || cur === null ? '' : String(cur).trim();
      } catch {
        return '';
      }
    }

    const start = Math.max(0, this.listenerState.responseByteOffset);
    const len = Math.max(0, this.listenerState.responseByteLength);
    if (len === 0 || start >= bodyBuf.length) return '';
    const end = Math.min(bodyBuf.length, start + len);
    return decodeBufferToText(
      bodyBuf.subarray(start, end),
      this.listenerState.encoding
    ).trim();
  }

  public handleIncomingAsyncPayload(
    channel: 'TCP' | 'HTTP',
    bodyBuf: Buffer
  ): AsyncReceivedEvent {
    const rawPayload = decodeBufferToText(bodyBuf, this.listenerState.encoding);
    const extractedKey = this.extractResponseKey(bodyBuf, rawPayload);
    const now = Date.now();
    const pending = extractedKey ? this.pendingMap.get(extractedKey) : undefined;

    let rttMs: number | undefined;
    let matchedLogId: string | undefined;
    let matched = false;
    let linkedResponseModelId: string | undefined;

    if (pending) {
      this.pendingMap.delete(extractedKey);
      matched = true;
      rttMs = Math.max(0, now - pending.sentAtMs);
      matchedLogId = pending.logId;
      linkedResponseModelId = pending.linkedResponseModelId;
      this.listenerState.matchedCount++;
      this.listenerState.pendingCount = this.pendingMap.size;

      if (pending.bulkJobId && pending.bulkJobId === this.bulkProgress.jobId) {
        this.bulkProgress.pendingAsyncCount = Math.max(
          0,
          this.bulkProgress.pendingAsyncCount - 1
        );
        this.bulkProgress.matchedAsyncCount++;
        this.bulkProgress.latenciesMs.push(rttMs);
        this.recomputeBulkLatencies();
        this.emit('bulk:progress', this.getBulkProgress());
      }
    }

    const evt: AsyncReceivedEvent = {
      id: `evt_${crypto.randomUUID().slice(0, 8)}`,
      receivedAt: new Date(now).toISOString(),
      channel,
      extractedKey,
      matchedLogId,
      matched,
      rttMs,
      byteLength: bodyBuf.length,
      rawPayload,
      linkedResponseModelId,
    };

    this.listenerState.receivedEvents = [
      evt,
      ...this.listenerState.receivedEvents,
    ].slice(0, 100);

    this.emit(matched ? 'async:matched' : 'async:unmatched', evt);
    this.emit('listener:state', this.getListenerState());
    return evt;
  }

  public updateMockConfig(
    patch: Partial<
      Omit<MockServerState, 'tcpRunning' | 'handledCount' | 'logs'>
    >
  ): MockServerState {
    this.mockState = { ...this.mockState, ...patch };
    this.emit('mock:state', this.getMockState());
    return this.getMockState();
  }

  public async startMockTcpServer(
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

    await new Promise<void>((resolve, reject) => {
      const server = net.createServer((socket) => {
        let acc: Buffer = Buffer.alloc(0);
        socket.on('data', async (chunk) => {
          acc = Buffer.concat([acc, chunk]);
          if (this.mockState.tcpFraming === 'NONE') {
            const body = acc;
            acc = Buffer.alloc(0);
            const replyBody = await this.processMockRequest('TCP', body);
            if (!socket.destroyed) {
              socket.write(replyBody);
              socket.end();
            }
            return;
          }

          const { frames, remainder } = extractTcpFrames(
            acc,
            this.mockState.tcpFraming,
            false
          );
          acc = remainder;
          for (const frameBody of frames) {
            const replyBody = await this.processMockRequest('TCP', frameBody);
            const framed = wrapTcpFrame(
              replyBody,
              this.mockState.tcpFraming,
              false
            );
            if (!socket.destroyed) {
              socket.write(framed);
            }
          }
        });

        socket.on('error', () => {
          // ignore
        });
      });

      server.once('error', (err) => {
        reject(new Error(`Mock TCP 서버 시작 실패: ${err.message}`));
      });

      server.listen(port, '0.0.0.0', () => {
        this.mockTcpServer = server;
        this.mockState.tcpRunning = true;
        this.emit('mock:state', this.getMockState());
        resolve();
      });
    });

    return this.getMockState();
  }

  public async stopMockTcpServer(): Promise<MockServerState> {
    if (this.mockTcpServer) {
      await new Promise<void>((resolve) => {
        this.mockTcpServer?.close(() => resolve());
      });
      this.mockTcpServer = null;
    }
    this.mockState.tcpRunning = false;
    this.emit('mock:state', this.getMockState());
    return this.getMockState();
  }

  public clearMockLogs(): MockServerState {
    this.mockState.logs = [];
    this.mockState.handledCount = 0;
    this.emit('mock:state', this.getMockState());
    return this.getMockState();
  }

  public async processMockRequest(
    protocol: 'TCP' | 'HTTP',
    bodyBuf: Buffer
  ): Promise<Buffer> {
    const encoding = this.mockState.encoding;
    const behavior = this.mockState.behavior;
    const previewText = decodeBufferToText(bodyBuf, encoding);

    this.mockState.handledCount++;
    this.mockState.logs = [
      {
        id: `mhit_${crypto.randomUUID().slice(0, 6)}`,
        timestamp: new Date().toISOString(),
        protocol,
        byteLength: bodyBuf.length,
        behavior,
        preview: previewText.slice(0, 120),
      },
      ...this.mockState.logs,
    ].slice(0, 40);
    this.emit('mock:state', this.getMockState());

    if (behavior === 'ASYNC_CALLBACK') {
      const copyBuf = Buffer.from(bodyBuf);
      const delay = Math.max(10, this.mockState.delayMs);
      setTimeout(() => {
        void this.dispatchMockAsyncCallback(copyBuf);
      }, delay);
      return encodeTextToBuffer('ACK', encoding);
    }

    if (behavior === 'DELAY' && this.mockState.delayMs > 0) {
      await new Promise((r) => setTimeout(r, this.mockState.delayMs));
    }

    if (behavior === 'ERROR_CODE') {
      if (this.mockState.delayMs > 0) {
        await new Promise((r) => setTimeout(r, this.mockState.delayMs));
      }
      const out = Buffer.from(bodyBuf);
      const errBuf = encodeTextToBuffer(
        this.mockState.errorCodeValue || '9999',
        encoding
      );
      const off = Math.max(0, this.mockState.errorOffset);
      if (out.length > off) {
        errBuf.copy(out, off, 0, Math.min(errBuf.length, out.length - off));
      }
      return out;
    }

    return Buffer.from(bodyBuf);
  }

  private async dispatchMockAsyncCallback(bodyBuf: Buffer): Promise<void> {
    try {
      if (this.mockState.asyncCallbackProtocol === 'HTTP') {
        const urlCheck = validateHttpTarget(this.mockState.asyncCallbackHttpUrl);
        if (!urlCheck.ok) return;
        await fetch(urlCheck.url.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          body: new Uint8Array(bodyBuf),
          signal: AbortSignal.timeout(5000),
        });
        return;
      }

      const check = validateTcpTarget(
        this.mockState.asyncCallbackHost,
        this.mockState.asyncCallbackPort
      );
      if (!check.ok) return;

      const framed = wrapTcpFrame(
        bodyBuf,
        this.mockState.asyncCallbackFraming,
        false
      );
      const sock = net.createConnection({
        host: this.mockState.asyncCallbackHost,
        port: this.mockState.asyncCallbackPort,
      });
      sock.setTimeout(3000);
      sock.on('connect', () => {
        sock.write(framed, () => {
          sock.end();
        });
      });
      sock.on('error', () => {
        sock.destroy();
      });
    } catch {
      // Ignore callback dispatch failures in mock mode
    }
  }

  public async executeSingleSend(
    preset: TransmissionPreset,
    bulkJobId?: string
  ): Promise<TransmissionLogEntry> {
    const seqNum = nextSequenceNumber();
    const built = buildWirePayload({
      payloadTemplate: preset.payloadTemplate,
      encoding: preset.encoding,
      protocol: preset.protocol,
      tcpFraming: preset.tcpFraming,
      includeFramingInLength: preset.includeFramingInLength,
      dynamicRules: preset.dynamicRules,
      totLenConfig: preset.totLenConfig,
      correlationConfig: preset.correlationConfig,
      seqNum,
    });

    const logId = `log_${crypto.randomUUID().slice(0, 10)}`;
    const sentAt = Date.now();
    const targetLabel =
      preset.protocol === 'TCP'
        ? `${preset.tcpHost}:${preset.tcpPort}`
        : preset.httpUrl;

    if (preset.syncMode === 'ASYNC' && built.correlationKey) {
      this.pendingMap.set(built.correlationKey, {
        logId,
        key: built.correlationKey,
        sentAtMs: sentAt,
        timeoutAtMs: sentAt + Math.max(1000, preset.timeoutMs),
        linkedResponseModelId: preset.linkedResponseModelId,
        bulkJobId,
      });
      this.listenerState.pendingCount = this.pendingMap.size;
      this.emit('listener:state', this.getListenerState());
    }

    try {
      if (preset.protocol === 'TCP') {
        const tcpCheck = validateTcpTarget(preset.tcpHost, preset.tcpPort);
        if (!tcpCheck.ok) {
          throw new Error(tcpCheck.error);
        }

        const res = await this.sendTcpRaw(
          preset.tcpHost,
          preset.tcpPort,
          built.wireBuffer,
          preset.tcpFraming,
          preset.includeFramingInLength,
          preset.syncMode === 'SYNC',
          preset.timeoutMs
        );

        const rttMs = Date.now() - sentAt;
        const responseRaw = res.responseBuffer
          ? decodeBufferToText(res.responseBuffer, preset.encoding)
          : undefined;

        return {
          id: logId,
          timestamp: new Date(sentAt).toISOString(),
          presetName: preset.name,
          protocol: preset.protocol,
          syncMode: preset.syncMode,
          encoding: preset.encoding,
          target: targetLabel,
          correlationKey: built.correlationKey || undefined,
          requestRaw: built.bodyText,
          requestBytes: built.bodyBuffer.length,
          responseRaw,
          responseBytes: res.responseBuffer?.length,
          rttMs: preset.syncMode === 'SYNC' ? rttMs : undefined,
          status: preset.syncMode === 'ASYNC' ? 'PENDING' : 'SUCCESS',
          linkedResponseModelId: preset.linkedResponseModelId,
        };
      }

      // HTTP Transport
      const urlCheck = validateHttpTarget(preset.httpUrl);
      if (!urlCheck.ok) {
        throw new Error(urlCheck.error);
      }

      const headers: Record<string, string> = {};
      for (const h of preset.httpHeaders) {
        if (h.key.trim()) headers[h.key.trim()] = h.value;
      }
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
        headers['Content-Type'] =
          preset.encoding === 'euc-kr'
            ? 'text/plain; charset=euc-kr'
            : 'text/plain; charset=utf-8';
      }

      const method = preset.httpMethod || 'POST';
      const fetchResp = await fetch(urlCheck.url.toString(), {
        method,
        headers,
        body:
          method === 'GET' ? undefined : new Uint8Array(built.wireBuffer),
        signal: AbortSignal.timeout(Math.max(500, preset.timeoutMs)),
      });

      const respArrayBuf = await fetchResp.arrayBuffer();
      const respBuf = Buffer.from(respArrayBuf);
      const rttMs = Date.now() - sentAt;
      const responseRaw = decodeBufferToText(respBuf, preset.encoding);

      return {
        id: logId,
        timestamp: new Date(sentAt).toISOString(),
        presetName: preset.name,
        protocol: preset.protocol,
        syncMode: preset.syncMode,
        encoding: preset.encoding,
        target: targetLabel,
        correlationKey: built.correlationKey || undefined,
        requestRaw: built.bodyText,
        requestBytes: built.bodyBuffer.length,
        responseRaw,
        responseBytes: respBuf.length,
        httpStatus: fetchResp.status,
        rttMs: preset.syncMode === 'SYNC' ? rttMs : undefined,
        status:
          preset.syncMode === 'ASYNC'
            ? 'PENDING'
            : fetchResp.ok
              ? 'SUCCESS'
              : 'ERROR',
        errorMessage:
          !fetchResp.ok ? `HTTP ${fetchResp.status} 응답` : undefined,
        linkedResponseModelId: preset.linkedResponseModelId,
      };
    } catch (err) {
      if (preset.syncMode === 'ASYNC' && built.correlationKey) {
        this.pendingMap.delete(built.correlationKey);
        this.listenerState.pendingCount = this.pendingMap.size;
        this.emit('listener:state', this.getListenerState());
      }
      const message =
        err instanceof Error ? err.message : '전송 중 알 수 없는 오류';
      const isTimeout =
        message.toLowerCase().includes('timeout') ||
        message.toLowerCase().includes('abort');
      return {
        id: logId,
        timestamp: new Date(sentAt).toISOString(),
        presetName: preset.name,
        protocol: preset.protocol,
        syncMode: preset.syncMode,
        encoding: preset.encoding,
        target: targetLabel,
        correlationKey: built.correlationKey || undefined,
        requestRaw: built.bodyText,
        requestBytes: built.bodyBuffer.length,
        rttMs: Date.now() - sentAt,
        status: isTimeout ? 'TIMEOUT' : 'ERROR',
        errorMessage: message,
        linkedResponseModelId: preset.linkedResponseModelId,
      };
    }
  }

  private sendTcpRaw(
    host: string,
    port: number,
    wireBuffer: Buffer,
    framing: TcpFramingType,
    includeFramingInLength: boolean,
    waitForSyncResponse: boolean,
    timeoutMs: number
  ): Promise<{ responseBuffer?: Buffer }> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host, port });
      let settled = false;
      let acc = Buffer.alloc(0);
      let idleTimer: NodeJS.Timeout | null = null;

      const cleanup = () => {
        if (idleTimer) clearTimeout(idleTimer);
        socket.removeAllListeners();
        if (!socket.destroyed) socket.destroy();
      };

      const finishOk = (buf?: Buffer) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ responseBuffer: buf });
      };

      const finishErr = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      socket.setTimeout(Math.max(500, timeoutMs));

      socket.on('connect', () => {
        socket.write(wireBuffer, (writeErr) => {
          if (writeErr) {
            finishErr(writeErr);
            return;
          }
          if (!waitForSyncResponse) {
            // Short grace wait for immediate transport ACK, then close cleanly
            idleTimer = setTimeout(() => finishOk(undefined), 40);
          }
        });
      });

      if (waitForSyncResponse) {
        socket.on('data', (chunk) => {
          acc = Buffer.concat([acc, chunk]);
          if (framing !== 'NONE') {
            const { frames } = extractTcpFrames(
              acc,
              framing,
              includeFramingInLength
            );
            if (frames.length > 0) {
              finishOk(frames[0]);
            }
          } else {
            if (idleTimer) clearTimeout(idleTimer);
            idleTimer = setTimeout(() => finishOk(acc), 80);
          }
        });

        socket.on('end', () => {
          if (acc.length > 0) finishOk(acc);
          else finishErr(new Error('응답 데이터 없이 소켓이 종료되었습니다.'));
        });
      }

      socket.on('timeout', () => {
        finishErr(new Error(`TCP 응답 타임아웃 (${timeoutMs}ms)`));
      });

      socket.on('error', (err) => {
        finishErr(err);
      });
    });
  }

  private recomputeBulkLatencies(): void {
    const arr = this.bulkProgress.latenciesMs;
    if (arr.length === 0) {
      this.bulkProgress.minMs = 0;
      this.bulkProgress.avgMs = 0;
      this.bulkProgress.p95Ms = 0;
      this.bulkProgress.maxMs = 0;
      return;
    }
    const sorted = [...arr].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    const p95Idx = Math.min(
      sorted.length - 1,
      Math.floor(sorted.length * 0.95)
    );
    this.bulkProgress.minMs = sorted[0];
    this.bulkProgress.avgMs = Math.round((sum / sorted.length) * 10) / 10;
    this.bulkProgress.p95Ms = sorted[p95Idx];
    this.bulkProgress.maxMs = sorted[sorted.length - 1];
  }

  public startBulkTest(
    preset: TransmissionPreset,
    rawConfig: BulkTestConfig
  ): BulkTestProgress {
    this.abortBulkTest();

    const totalCount = Math.max(1, Math.min(2000, Math.floor(rawConfig.totalCount || 1)));
    const concurrency = Math.max(1, Math.min(32, Math.floor(rawConfig.concurrency || 1)));
    const targetTps = Math.max(0, Math.min(500, Math.floor(rawConfig.targetTps || 0)));
    const delayMs = Math.max(0, Math.min(5000, Math.floor(rawConfig.delayMs || 0)));

    const abortController = new AbortController();
    this.activeBulkAbort = abortController;

    const jobId = `bulk_${crypto.randomUUID().slice(0, 8)}`;
    const startedAt = Date.now();

    this.bulkProgress = {
      jobId,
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
    this.emit('bulk:progress', this.getBulkProgress());

    void this.runBulkPool(
      preset,
      { totalCount, concurrency, targetTps, delayMs },
      jobId,
      startedAt,
      abortController.signal
    );

    return this.getBulkProgress();
  }

  private async runBulkPool(
    preset: TransmissionPreset,
    config: BulkTestConfig,
    jobId: string,
    startedAt: number,
    signal: AbortSignal
  ): Promise<void> {
    let nextIndex = 0;
    const minIntervalMs =
      config.targetTps > 0 ? 1000 / config.targetTps : 0;
    let nextAllowedTime = startedAt;

    const timelineMap = new Map<number, { completed: number; errors: number }>();

    const progressTimer = setInterval(() => {
      if (this.bulkProgress.jobId !== jobId) return;
      const elapsed = Math.max(1, Date.now() - startedAt);
      this.bulkProgress.elapsedMs = elapsed;
      this.bulkProgress.currentTps =
        Math.round((this.bulkProgress.completedCount / (elapsed / 1000)) * 10) /
        10;
      this.bulkProgress.timeline = Array.from(timelineMap.entries())
        .sort((a, b) => a[0] - b[0])
        .slice(-30)
        .map(([second, val]) => ({
          second,
          completed: val.completed,
          errors: val.errors,
        }));
      this.emit('bulk:progress', this.getBulkProgress());
    }, 200);

    const worker = async () => {
      while (!signal.aborted) {
        const mySeq = nextIndex++;
        if (mySeq >= config.totalCount) break;

        if (minIntervalMs > 0) {
          const scheduled = nextAllowedTime;
          nextAllowedTime += minIntervalMs;
          const wait = scheduled - Date.now();
          if (wait > 0) {
            await new Promise((r) => setTimeout(r, wait));
          }
          if (signal.aborted) break;
        }

        this.bulkProgress.sentCount++;
        const entry = await this.executeSingleSend(preset, jobId);
        const secBucket = Math.floor((Date.now() - startedAt) / 1000);
        const bucket = timelineMap.get(secBucket) ?? {
          completed: 0,
          errors: 0,
        };

        this.bulkProgress.completedCount++;
        bucket.completed++;

        if (entry.status === 'SUCCESS') {
          this.bulkProgress.successCount++;
          if (entry.rttMs !== undefined) {
            this.bulkProgress.latenciesMs.push(entry.rttMs);
            this.recomputeBulkLatencies();
          }
        } else if (entry.status === 'PENDING') {
          this.bulkProgress.pendingAsyncCount++;
        } else if (entry.status === 'TIMEOUT') {
          this.bulkProgress.timeoutCount++;
          bucket.errors++;
          this.bulkProgress.recentErrors = [
            {
              seq: mySeq + 1,
              key: entry.correlationKey,
              message: entry.errorMessage || 'Timeout',
            },
            ...this.bulkProgress.recentErrors,
          ].slice(0, 20);
        } else {
          this.bulkProgress.errorCount++;
          bucket.errors++;
          this.bulkProgress.recentErrors = [
            {
              seq: mySeq + 1,
              key: entry.correlationKey,
              message: entry.errorMessage || 'Error',
            },
            ...this.bulkProgress.recentErrors,
          ].slice(0, 20);
        }

        timelineMap.set(secBucket, bucket);

        if (config.delayMs > 0 && !signal.aborted) {
          await new Promise((r) => setTimeout(r, config.delayMs));
        }
      }
    };

    const workers = Array.from({ length: config.concurrency }, () => worker());
    await Promise.all(workers);
    clearInterval(progressTimer);

    if (this.bulkProgress.jobId === jobId) {
      const elapsed = Math.max(1, Date.now() - startedAt);
      this.bulkProgress.elapsedMs = elapsed;
      this.bulkProgress.currentTps =
        Math.round((this.bulkProgress.completedCount / (elapsed / 1000)) * 10) /
        10;
      this.bulkProgress.timeline = Array.from(timelineMap.entries())
        .sort((a, b) => a[0] - b[0])
        .slice(-30)
        .map(([second, val]) => ({
          second,
          completed: val.completed,
          errors: val.errors,
        }));
      this.bulkProgress.status = signal.aborted ? 'ABORTED' : 'COMPLETED';
      this.emit('bulk:progress', this.getBulkProgress());
    }
  }

  public abortBulkTest(): BulkTestProgress {
    if (this.activeBulkAbort) {
      this.activeBulkAbort.abort();
      this.activeBulkAbort = null;
    }
    if (this.bulkProgress.status === 'RUNNING') {
      this.bulkProgress.status = 'ABORTED';
      this.emit('bulk:progress', this.getBulkProgress());
    }
    return this.getBulkProgress();
  }
}

export const engine = new TelegramEngine();
