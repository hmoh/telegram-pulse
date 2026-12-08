import type { EncodingType } from './telegram.ts';

export type ProtocolType = 'TCP' | 'HTTP';
export type SyncMode = 'SYNC' | 'ASYNC';
export type TcpFramingType = 'NONE' | 'LEN_4' | 'LEN_6';
export type DynamicRuleMode = 'OFFSET' | 'TOKEN';

export interface DynamicFieldRule {
  id: string;
  name: string;
  enabled: boolean;
  mode: DynamicRuleMode;
  byteOffset: number;
  byteLength: number;
  tokenName: string;
  pattern: string;
  padChar: string;
}

export interface TotLenConfig {
  enabled: boolean;
  byteOffset: number;
  byteLength: number;
  includeFramingHeader: boolean;
  targetBodyBytes: number;
}

export interface CorrelationConfig {
  requestKeySource: 'RULE' | 'OFFSET';
  ruleId: string;
  requestByteOffset: number;
  requestByteLength: number;
  responseKeyMode: 'OFFSET' | 'JSON_PATH';
  responseByteOffset: number;
  responseByteLength: number;
  responseJsonPath: string;
}

export interface HttpHeaderPair {
  key: string;
  value: string;
}

export interface TransmissionPreset {
  id: string;
  name: string;
  description: string;
  protocol: ProtocolType;
  syncMode: SyncMode;
  tcpHost: string;
  tcpPort: number;
  tcpFraming: TcpFramingType;
  includeFramingInLength: boolean;
  httpUrl: string;
  httpMethod: 'POST' | 'GET' | 'PUT';
  httpHeaders: HttpHeaderPair[];
  encoding: EncodingType;
  timeoutMs: number;
  payloadTemplate: string;
  dynamicRules: DynamicFieldRule[];
  totLenConfig: TotLenConfig;
  correlationConfig: CorrelationConfig;
  linkedResponseModelId?: string;
  updatedAt: string;
}

export type TransmissionStatus =
  | 'SUCCESS'
  | 'PENDING'
  | 'MATCHED'
  | 'TIMEOUT'
  | 'ERROR';

export interface TransmissionLogEntry {
  id: string;
  timestamp: string;
  presetName: string;
  protocol: ProtocolType;
  syncMode: SyncMode;
  encoding: EncodingType;
  target: string;
  correlationKey?: string;
  requestRaw: string;
  requestBytes: number;
  responseRaw?: string;
  responseBytes?: number;
  httpStatus?: number;
  rttMs?: number;
  status: TransmissionStatus;
  errorMessage?: string;
  matchedAt?: string;
  linkedResponseModelId?: string;
}

export interface AsyncReceivedEvent {
  id: string;
  receivedAt: string;
  channel: 'TCP' | 'HTTP';
  extractedKey: string;
  matchedLogId?: string;
  matched: boolean;
  rttMs?: number;
  byteLength: number;
  rawPayload: string;
  linkedResponseModelId?: string;
}

export interface AsyncListenerState {
  tcpRunning: boolean;
  tcpPort: number;
  tcpFraming: TcpFramingType;
  encoding: EncodingType;
  responseKeyMode: 'OFFSET' | 'JSON_PATH';
  responseByteOffset: number;
  responseByteLength: number;
  responseJsonPath: string;
  pendingCount: number;
  matchedCount: number;
  receivedEvents: AsyncReceivedEvent[];
}

export type MockBehavior = 'ECHO' | 'DELAY' | 'ERROR_CODE' | 'ASYNC_CALLBACK';

export interface MockHitLog {
  id: string;
  timestamp: string;
  protocol: 'TCP' | 'HTTP';
  byteLength: number;
  behavior: MockBehavior;
  preview: string;
}

export interface MockServerState {
  tcpRunning: boolean;
  tcpPort: number;
  tcpFraming: TcpFramingType;
  encoding: EncodingType;
  behavior: MockBehavior;
  delayMs: number;
  errorCodeValue: string;
  errorOffset: number;
  asyncCallbackProtocol: 'TCP' | 'HTTP';
  asyncCallbackHost: string;
  asyncCallbackPort: number;
  asyncCallbackFraming: TcpFramingType;
  asyncCallbackHttpUrl: string;
  handledCount: number;
  logs: MockHitLog[];
}

export interface BulkTestConfig {
  totalCount: number;
  concurrency: number;
  targetTps: number;
  delayMs: number;
}

export interface BulkTimelinePoint {
  second: number;
  completed: number;
  errors: number;
}

export interface BulkTestProgress {
  jobId: string;
  status: 'IDLE' | 'RUNNING' | 'COMPLETED' | 'ABORTED';
  totalCount: number;
  sentCount: number;
  completedCount: number;
  successCount: number;
  pendingAsyncCount: number;
  matchedAsyncCount: number;
  errorCount: number;
  timeoutCount: number;
  currentTps: number;
  elapsedMs: number;
  minMs: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  latenciesMs: number[];
  timeline: BulkTimelinePoint[];
  recentErrors: { seq: number; key?: string; message: string }[];
}
