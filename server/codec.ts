import crypto from 'node:crypto';
import iconv from 'iconv-lite';
import type { EncodingType } from '../src/types/telegram.ts';
import type {
  CorrelationConfig,
  DynamicFieldRule,
  ProtocolType,
  TcpFramingType,
  TotLenConfig,
} from '../src/types/sender.ts';

let globalSeqCounter = 1;

export function nextSequenceNumber(): number {
  const val = globalSeqCounter;
  globalSeqCounter = (globalSeqCounter % 999999999) + 1;
  return val;
}

export function encodeTextToBuffer(text: string, encoding: EncodingType): Buffer {
  if (encoding === 'euc-kr') {
    return iconv.encode(text, 'cp949');
  }
  return Buffer.from(text, 'utf8');
}

export function decodeBufferToText(buf: Buffer, encoding: EncodingType): string {
  if (encoding === 'euc-kr') {
    return iconv.decode(buf, 'cp949');
  }
  return buf.toString('utf8');
}

function padTwo(n: number): string {
  return String(n).padStart(2, '0');
}

export function expandPattern(pattern: string, seqNum: number): string {
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mm = padTwo(now.getMonth() + 1);
  const dd = padTwo(now.getDate());
  const hh = padTwo(now.getHours());
  const mi = padTwo(now.getMinutes());
  const ss = padTwo(now.getSeconds());
  const ms = String(now.getMilliseconds()).padStart(3, '0');

  return pattern.replace(/\{\{([^}]+)\}\}/g, (_match, rawExpr: string) => {
    const expr = rawExpr.trim();
    const [rawKey, rawArg] = expr.split(':');
    const key = rawKey.trim().toUpperCase();
    const arg = rawArg?.trim();

    switch (key) {
      case 'DATE': {
        if (arg === 'YYMMDD') return `${yyyy.slice(2)}${mm}${dd}`;
        return `${yyyy}${mm}${dd}`;
      }
      case 'TIME': {
        if (arg === 'HHmmssSSS') return `${hh}${mi}${ss}${ms}`;
        return `${hh}${mi}${ss}`;
      }
      case 'DATETIME':
        return `${yyyy}${mm}${dd}${hh}${mi}${ss}`;
      case 'TIMESTAMP':
        return String(Date.now());
      case 'SEQ': {
        const width = Math.max(1, Math.min(18, parseInt(arg || '6', 10) || 6));
        const mod = Math.pow(10, Math.min(width, 9));
        return String(seqNum % mod).padStart(width, '0').slice(-width);
      }
      case 'RAND_NUM': {
        const width = Math.max(1, Math.min(18, parseInt(arg || '4', 10) || 4));
        let out = '';
        while (out.length < width) {
          out += String(crypto.randomInt(0, 10));
        }
        return out.slice(0, width);
      }
      case 'RAND_HEX': {
        const width = Math.max(1, Math.min(32, parseInt(arg || '8', 10) || 8));
        return crypto
          .randomBytes(Math.ceil(width / 2))
          .toString('hex')
          .toUpperCase()
          .slice(0, width);
      }
      case 'UUID':
        return crypto.randomUUID().toUpperCase();
      case 'GUID': {
        const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
        const seqPart = String(seqNum % 10000).padStart(4, '0');
        return `${yyyy}${mm}${dd}${hh}${mi}${ss}${ms}${rand}${seqPart}`;
      }
      default:
        return `{{${expr}}}`;
    }
  });
}

export interface BuiltWirePayload {
  wireBuffer: Buffer;
  bodyBuffer: Buffer;
  bodyText: string;
  correlationKey: string;
  generatedRuleValues: Record<string, string>;
}

export function buildWirePayload(params: {
  payloadTemplate: string;
  encoding: EncodingType;
  protocol: ProtocolType;
  tcpFraming: TcpFramingType;
  includeFramingInLength: boolean;
  dynamicRules: DynamicFieldRule[];
  totLenConfig: TotLenConfig;
  correlationConfig: CorrelationConfig;
  seqNum?: number;
}): BuiltWirePayload {
  const seq = params.seqNum ?? nextSequenceNumber();
  const generatedRuleValues: Record<string, string> = {};
  let workingText = params.payloadTemplate;

  // 1. Expand inline tokens & TOKEN-mode rules on text before byte conversion
  for (const rule of params.dynamicRules) {
    if (!rule.enabled) continue;
    const generated = expandPattern(rule.pattern, seq);
    generatedRuleValues[rule.id] = generated;
    if (rule.mode === 'TOKEN' && rule.tokenName.trim()) {
      const escapedToken = rule.tokenName
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\{\\{${escapedToken}\\}\\}`, 'g');
      workingText = workingText.replace(regex, generated);
    }
  }

  // Also expand any direct built-in {{GUID}} / {{SEQ:6}} tokens in the template itself
  workingText = expandPattern(workingText, seq);

  let bodyBuf = encodeTextToBuffer(workingText, params.encoding);

  // 2. Apply OFFSET-mode dynamic rules at exact byte positions
  for (const rule of params.dynamicRules) {
    if (!rule.enabled || rule.mode !== 'OFFSET') continue;
    const offset = Math.max(0, Number(rule.byteOffset) || 0);
    const len = Math.max(0, Number(rule.byteLength) || 0);
    if (len === 0) continue;

    const val = generatedRuleValues[rule.id] ?? expandPattern(rule.pattern, seq);
    generatedRuleValues[rule.id] = val;
    const valBuf = encodeTextToBuffer(val, params.encoding);

    const requiredSize = offset + len;
    if (bodyBuf.length < requiredSize) {
      const padded = Buffer.alloc(requiredSize, 0x20);
      bodyBuf.copy(padded, 0);
      bodyBuf = padded;
    }

    const padByte = (rule.padChar || ' ').charCodeAt(0) || 0x20;
    const sliceTarget = Buffer.alloc(len, padByte);
    valBuf.copy(sliceTarget, 0, 0, Math.min(valBuf.length, len));
    sliceTarget.copy(bodyBuf, offset);
  }

  // 3. Optional target body length padding correction
  if (
    params.totLenConfig.enabled &&
    params.totLenConfig.targetBodyBytes > 0 &&
    bodyBuf.length < params.totLenConfig.targetBodyBytes
  ) {
    const padded = Buffer.alloc(params.totLenConfig.targetBodyBytes, 0x20);
    bodyBuf.copy(padded, 0);
    bodyBuf = padded;
  }

  // 4. Optional TOT_LEN field auto-calculation inside body buffer
  const framingBytes =
    params.protocol === 'TCP'
      ? params.tcpFraming === 'LEN_4'
        ? 4
        : params.tcpFraming === 'LEN_6'
          ? 6
          : 0
      : 0;

  if (
    params.totLenConfig.enabled &&
    params.totLenConfig.byteLength > 0 &&
    bodyBuf.length >= params.totLenConfig.byteOffset + params.totLenConfig.byteLength
  ) {
    const computedLen =
      bodyBuf.length +
      (params.totLenConfig.includeFramingHeader ? framingBytes : 0);
    const lenStr = String(computedLen).padStart(
      params.totLenConfig.byteLength,
      '0'
    );
    const lenBuf = Buffer.from(
      lenStr.slice(-params.totLenConfig.byteLength),
      'ascii'
    );
    lenBuf.copy(bodyBuf, params.totLenConfig.byteOffset);
  }

  // 5. Extract Correlation Key for Async matching
  let correlationKey = '';
  if (
    params.correlationConfig.requestKeySource === 'RULE' &&
    params.correlationConfig.ruleId
  ) {
    correlationKey = (
      generatedRuleValues[params.correlationConfig.ruleId] || ''
    ).trim();
  }
  if (!correlationKey && params.correlationConfig.requestByteLength > 0) {
    const start = Math.max(0, params.correlationConfig.requestByteOffset);
    const end = Math.min(
      bodyBuf.length,
      start + params.correlationConfig.requestByteLength
    );
    if (end > start) {
      correlationKey = decodeBufferToText(
        bodyBuf.subarray(start, end),
        params.encoding
      ).trim();
    }
  }

  // 6. Prepend TCP framing length header if TCP
  let wireBuffer = bodyBuf;
  if (params.protocol === 'TCP' && framingBytes > 0) {
    const frameLengthValue =
      bodyBuf.length + (params.includeFramingInLength ? framingBytes : 0);
    const headerStr = String(frameLengthValue).padStart(framingBytes, '0');
    const headerBuf = Buffer.from(headerStr.slice(-framingBytes), 'ascii');
    wireBuffer = Buffer.concat([headerBuf, bodyBuf]);
  }

  return {
    wireBuffer,
    bodyBuffer: bodyBuf,
    bodyText: decodeBufferToText(bodyBuf, params.encoding),
    correlationKey,
    generatedRuleValues,
  };
}
