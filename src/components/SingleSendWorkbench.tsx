import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Plus,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  DynamicFieldRule,
  TransmissionLogEntry,
  TransmissionPreset,
} from '../types/sender.ts';
import type { MessageModel } from '../types/telegram.ts';
import {
  encodePayloadWithSpans,
  formatHexPreview,
  getByteLength,
} from '../utils/byteCodec.ts';
import { ResponseModelParserPanel } from './ResponseModelParserPanel.tsx';

interface SingleSendWorkbenchProps {
  preset: TransmissionPreset;
  onChangePreset: (updated: TransmissionPreset) => void;
  onSendSingle: () => Promise<void>;
  sending: boolean;
  history: TransmissionLogEntry[];
  selectedLogId: string | null;
  onSelectLog: (id: string) => void;
  onClearHistory: () => void;
  onExportHistory: () => void;
  models: MessageModel[];
}

type ResponseTab = 'parsed' | 'raw' | 'hex' | 'request';

export function SingleSendWorkbench({
  preset,
  onChangePreset,
  onSendSingle,
  sending,
  history,
  selectedLogId,
  onSelectLog,
  onClearHistory,
  onExportHistory,
  models,
}: SingleSendWorkbenchProps) {
  const [responseTab, setResponseTab] = useState<ResponseTab>('parsed');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedLog = useMemo(
    () => history.find((item) => item.id === selectedLogId) ?? history[0] ?? null,
    [history, selectedLogId]
  );

  const templateBytes = useMemo(
    () => getByteLength(preset.payloadTemplate, preset.encoding),
    [preset.payloadTemplate, preset.encoding]
  );

  const effectiveHex = useMemo(() => {
    const raw =
      responseTab === 'request'
        ? selectedLog?.requestRaw ?? ''
        : selectedLog?.responseRaw ?? '';
    if (!raw) return '';
    const enc = selectedLog?.encoding ?? preset.encoding;
    const bytes = encodePayloadWithSpans(raw, enc).bytes;
    return formatHexPreview(bytes, 0, Math.min(bytes.length, 512));
  }, [selectedLog, responseTab, preset.encoding]);

  const updateField = <K extends keyof TransmissionPreset>(
    key: K,
    value: TransmissionPreset[K]
  ) => {
    onChangePreset({
      ...preset,
      [key]: value,
      updatedAt: new Date().toISOString(),
    });
  };

  const addDynamicRule = () => {
    const newRule: DynamicFieldRule = {
      id: `rule_${Date.now()}`,
      name: `동적 필드 ${preset.dynamicRules.length + 1}`,
      enabled: true,
      mode: preset.protocol === 'HTTP' ? 'TOKEN' : 'OFFSET',
      byteOffset: 0,
      byteLength: 16,
      tokenName: 'GUID',
      pattern: '{{DATE}}{{SEQ:6}}',
      padChar: ' ',
    };
    updateField('dynamicRules', [...preset.dynamicRules, newRule]);
  };

  const updateRule = (id: string, patch: Partial<DynamicFieldRule>) => {
    updateField(
      'dynamicRules',
      preset.dynamicRules.map((r) => (r.id === id ? { ...r, ...patch } : r))
    );
  };

  const removeRule = (id: string) => {
    updateField(
      'dynamicRules',
      preset.dynamicRules.filter((r) => r.id !== id)
    );
  };

  const addHttpHeader = () => {
    updateField('httpHeaders', [
      ...preset.httpHeaders,
      { key: 'X-Custom-Header', value: '' },
    ]);
  };

  const updateHttpHeader = (idx: number, key: string, value: string) => {
    updateField(
      'httpHeaders',
      preset.httpHeaders.map((h, i) => (i === idx ? { key, value } : h))
    );
  };

  const removeHttpHeader = (idx: number) => {
    updateField(
      'httpHeaders',
      preset.httpHeaders.filter((_, i) => i !== idx)
    );
  };

  const copyText = (text: string, tag: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(tag);
    setTimeout(() => setCopiedId(null), 1200);
  };

  const renderStatus = (entry: TransmissionLogEntry) => {
    if (entry.status === 'SUCCESS' || entry.status === 'MATCHED') {
      return (
        <span className="inline-flex items-center gap-1 text-[#4ADE80]">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{entry.status === 'MATCHED' ? '매칭완료' : '응답성공'}</span>
        </span>
      );
    }
    if (entry.status === 'PENDING') {
      return (
        <span className="inline-flex items-center gap-1 text-[#FBBF24]">
          <Clock className="w-3.5 h-3.5" />
          <span>콜백대기</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[#F87171]">
        <XCircle className="w-3.5 h-3.5" />
        <span>{entry.status === 'TIMEOUT' ? '타임아웃' : '전송오류'}</span>
      </span>
    );
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
      {/* Top Action Header */}
      <div className="bg-[#0F172A] border border-[#293548] rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex-1 min-w-[260px] space-y-1.5">
          <input
            type="text"
            value={preset.name}
            onChange={(e) => updateField('name', e.target.value)}
            className="w-full bg-transparent text-base font-semibold text-white border-b border-transparent focus:border-[#38BDF8] focus:outline-none pb-0.5"
            placeholder="프리셋 이름"
          />
          <input
            type="text"
            value={preset.description}
            onChange={(e) => updateField('description', e.target.value)}
            className="w-full bg-transparent text-xs text-[#94A3B8] border-b border-transparent focus:border-[#293548] focus:outline-none"
            placeholder="전송 대상 또는 테스트 목적 설명"
          />
        </div>

        <button
          type="button"
          disabled={sending}
          onClick={onSendSingle}
          className="inline-flex items-center gap-2 px-4 py-2 rounded text-xs font-semibold bg-[#38BDF8] text-[#0B1120] hover:bg-[#7DD3FC] disabled:opacity-50 transition-colors shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{sending ? '전송 중...' : '전송 실행'}</span>
        </button>
      </div>

      {/* Main 2-column Config & Payload Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Transport & Dynamic Rules */}
        <div className="xl:col-span-5 space-y-4">
          {/* Transport Settings */}
          <section className="bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-3">
            <h2 className="text-xs font-semibold text-white">전송 프로토콜 · 대상</h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  프로토콜
                </label>
                <select
                  value={preset.protocol}
                  onChange={(e) =>
                    updateField('protocol', e.target.value as 'TCP' | 'HTTP')
                  }
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                >
                  <option value="TCP">TCP Socket</option>
                  <option value="HTTP">HTTP</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  송수신 방식
                </label>
                <select
                  value={preset.syncMode}
                  onChange={(e) =>
                    updateField('syncMode', e.target.value as 'SYNC' | 'ASYNC')
                  }
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                >
                  <option value="SYNC">동기 (SYNC)</option>
                  <option value="ASYNC">비동기 (ASYNC)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  인코딩
                </label>
                <select
                  value={preset.encoding}
                  onChange={(e) =>
                    updateField('encoding', e.target.value as 'euc-kr' | 'utf-8')
                  }
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                >
                  <option value="euc-kr">EUC-KR (CP949)</option>
                  <option value="utf-8">UTF-8</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  타임아웃 (ms)
                </label>
                <input
                  type="number"
                  min={200}
                  max={60000}
                  value={preset.timeoutMs}
                  onChange={(e) =>
                    updateField('timeoutMs', Number(e.target.value) || 5000)
                  }
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#38BDF8]"
                />
              </div>
            </div>

            {preset.protocol === 'TCP' ? (
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-12 gap-2.5">
                  <div className="col-span-5">
                    <label className="block text-[11px] text-[#94A3B8] mb-1">
                      TCP 호스트
                    </label>
                    <input
                      type="text"
                      value={preset.tcpHost}
                      onChange={(e) => updateField('tcpHost', e.target.value)}
                      className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-[#38BDF8]"
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="block text-[11px] text-[#94A3B8] mb-1">
                      포트
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={preset.tcpPort}
                      onChange={(e) =>
                        updateField('tcpPort', Number(e.target.value) || 9200)
                      }
                      className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#38BDF8]"
                    />
                  </div>
                  <div className="col-span-4">
                    <label className="block text-[11px] text-[#94A3B8] mb-1">
                      길이 헤더 프레이밍
                    </label>
                    <select
                      value={preset.tcpFraming}
                      onChange={(e) =>
                        updateField(
                          'tcpFraming',
                          e.target.value as 'NONE' | 'LEN_4' | 'LEN_6'
                        )
                      }
                      className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                    >
                      <option value="NONE">없음 (Raw)</option>
                      <option value="LEN_4">4B ASCII 길이</option>
                      <option value="LEN_6">6B ASCII 길이</option>
                    </select>
                  </div>
                </div>

                {preset.tcpFraming !== 'NONE' && (
                  <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preset.includeFramingInLength}
                      onChange={(e) =>
                        updateField('includeFramingInLength', e.target.checked)
                      }
                      className="accent-[#38BDF8]"
                    />
                    <span>길이 헤더 값에 헤더 바이트 수 포함</span>
                  </label>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-12 gap-2.5">
                  <div className="col-span-3">
                    <label className="block text-[11px] text-[#94A3B8] mb-1">
                      메서드
                    </label>
                    <select
                      value={preset.httpMethod}
                      onChange={(e) =>
                        updateField(
                          'httpMethod',
                          e.target.value as 'POST' | 'GET' | 'PUT'
                        )
                      }
                      className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-[#38BDF8]"
                    >
                      <option value="POST">POST</option>
                      <option value="GET">GET</option>
                      <option value="PUT">PUT</option>
                    </select>
                  </div>
                  <div className="col-span-9">
                    <label className="block text-[11px] text-[#94A3B8] mb-1">
                      요청 URL
                    </label>
                    <input
                      type="text"
                      value={preset.httpUrl}
                      onChange={(e) => updateField('httpUrl', e.target.value)}
                      className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-[#38BDF8]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#94A3B8]">
                      HTTP 헤더 ({preset.httpHeaders.length})
                    </span>
                    <button
                      type="button"
                      onClick={addHttpHeader}
                      className="inline-flex items-center gap-1 text-[11px] text-[#38BDF8] hover:underline"
                    >
                      <Plus className="w-3 h-3" />
                      <span>헤더 추가</span>
                    </button>
                  </div>
                  {preset.httpHeaders.map((h, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={h.key}
                        onChange={(e) =>
                          updateHttpHeader(idx, e.target.value, h.value)
                        }
                        placeholder="Header Key"
                        className="w-2/5 bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-white focus:outline-none focus:border-[#38BDF8]"
                      />
                      <input
                        type="text"
                        value={h.value}
                        onChange={(e) =>
                          updateHttpHeader(idx, h.key, e.target.value)
                        }
                        placeholder="Value"
                        className="flex-1 bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-white focus:outline-none focus:border-[#38BDF8]"
                      />
                      <button
                        type="button"
                        onClick={() => removeHttpHeader(idx)}
                        className="p-1 text-[#64748B] hover:text-[#F87171]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Dynamic Field Rules */}
          <section className="bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xs font-semibold text-white">
                  전송 시 동적 필드 자동 치환
                </h2>
                <p className="text-[11px] text-[#64748B] font-mono mt-0.5">
                  {'{{GUID}} {{SEQ:6}} {{DATE}} {{TIME}} {{DATETIME}} {{RAND_HEX:6}}'}
                </p>
              </div>
              <button
                type="button"
                onClick={addDynamicRule}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs bg-[#162032] border border-[#293548] text-[#38BDF8] hover:border-[#38BDF8]"
              >
                <Plus className="w-3 h-3" />
                <span>규칙 추가</span>
              </button>
            </div>

            {preset.dynamicRules.length === 0 ? (
              <div className="text-xs text-[#64748B] py-3 text-center border border-dashed border-[#293548] rounded">
                등록된 동적 치환 규칙이 없습니다.
              </div>
            ) : (
              <div className="space-y-2.5">
                {preset.dynamicRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="bg-[#162032] border border-[#293548] rounded p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-white font-medium cursor-pointer flex-1">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) =>
                            updateRule(rule.id, { enabled: e.target.checked })
                          }
                          className="accent-[#38BDF8]"
                        />
                        <input
                          type="text"
                          value={rule.name}
                          onChange={(e) =>
                            updateRule(rule.id, { name: e.target.value })
                          }
                          className="bg-transparent text-xs text-white focus:outline-none border-b border-transparent focus:border-[#38BDF8] w-full"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => removeRule(rule.id)}
                        className="text-[#64748B] hover:text-[#F87171]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-4">
                        <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                          방식
                        </label>
                        <select
                          value={rule.mode}
                          onChange={(e) =>
                            updateRule(rule.id, {
                              mode: e.target.value as 'OFFSET' | 'TOKEN',
                            })
                          }
                          className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs text-white"
                        >
                          <option value="OFFSET">바이트 오프셋</option>
                          <option value="TOKEN">{'{{토큰}} 치환'}</option>
                        </select>
                      </div>

                      {rule.mode === 'OFFSET' ? (
                        <>
                          <div className="col-span-4">
                            <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                              시작 오프셋(B)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={rule.byteOffset}
                              onChange={(e) =>
                                updateRule(rule.id, {
                                  byteOffset: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs font-mono tabular-nums text-white"
                            />
                          </div>
                          <div className="col-span-4">
                            <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                              바이트 길이(B)
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={rule.byteLength}
                              onChange={(e) =>
                                updateRule(rule.id, {
                                  byteLength: Math.max(
                                    1,
                                    Number(e.target.value) || 1
                                  ),
                                })
                              }
                              className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs font-mono tabular-nums text-white"
                            />
                          </div>
                        </>
                      ) : (
                        <div className="col-span-8">
                          <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                            토큰명 (예: GUID → {'{{GUID}}'})
                          </label>
                          <input
                            type="text"
                            value={rule.tokenName}
                            onChange={(e) =>
                              updateRule(rule.id, { tokenName: e.target.value })
                            }
                            className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-white"
                          />
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                        생성 패턴
                      </label>
                      <input
                        type="text"
                        value={rule.pattern}
                        onChange={(e) =>
                          updateRule(rule.id, { pattern: e.target.value })
                        }
                        className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-[#38BDF8]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* TOT_LEN & Async Correlation */}
          <section className="bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={preset.totLenConfig.enabled}
                  onChange={(e) =>
                    updateField('totLenConfig', {
                      ...preset.totLenConfig,
                      enabled: e.target.checked,
                    })
                  }
                  className="accent-[#38BDF8]"
                />
                <span>TOT_LEN 자동 패딩 · 길이 계산</span>
              </label>
            </div>

            {preset.totLenConfig.enabled && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                    길이 오프셋(B)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={preset.totLenConfig.byteOffset}
                    onChange={(e) =>
                      updateField('totLenConfig', {
                        ...preset.totLenConfig,
                        byteOffset: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs font-mono tabular-nums text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                    길이 자릿수(B)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={preset.totLenConfig.byteLength}
                    onChange={(e) =>
                      updateField('totLenConfig', {
                        ...preset.totLenConfig,
                        byteLength: Math.max(1, Number(e.target.value) || 6),
                      })
                    }
                    className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs font-mono tabular-nums text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                    목표 바이트(0=자동)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={preset.totLenConfig.targetBodyBytes}
                    onChange={(e) =>
                      updateField('totLenConfig', {
                        ...preset.totLenConfig,
                        targetBodyBytes: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs font-mono tabular-nums text-white"
                  />
                </div>
              </div>
            )}

            {preset.syncMode === 'ASYNC' && (
              <div className="pt-2 border-t border-[#293548] space-y-2">
                <div className="text-xs font-semibold text-[#FBBF24]">
                  비동기 Correlation Key 설정
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                      요청 키 추출 방식
                    </label>
                    <select
                      value={preset.correlationConfig.requestKeySource}
                      onChange={(e) =>
                        updateField('correlationConfig', {
                          ...preset.correlationConfig,
                          requestKeySource: e.target.value as 'RULE' | 'OFFSET',
                        })
                      }
                      className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs text-white"
                    >
                      <option value="RULE">동적 규칙 값 사용</option>
                      <option value="OFFSET">요청 바이트 오프셋</option>
                    </select>
                  </div>

                  {preset.correlationConfig.requestKeySource === 'RULE' ? (
                    <div>
                      <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                        대상 동적 규칙
                      </label>
                      <select
                        value={preset.correlationConfig.ruleId}
                        onChange={(e) =>
                          updateField('correlationConfig', {
                            ...preset.correlationConfig,
                            ruleId: e.target.value,
                          })
                        }
                        className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs text-white"
                      >
                        {preset.dynamicRules.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                          시작(B)
                        </label>
                        <input
                          type="number"
                          value={preset.correlationConfig.requestByteOffset}
                          onChange={(e) =>
                            updateField('correlationConfig', {
                              ...preset.correlationConfig,
                              requestByteOffset: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#94A3B8] mb-0.5">
                          길이(B)
                        </label>
                        <input
                          type="number"
                          value={preset.correlationConfig.requestByteLength}
                          onChange={(e) =>
                            updateField('correlationConfig', {
                              ...preset.correlationConfig,
                              requestByteLength: Number(e.target.value) || 24,
                            })
                          }
                          className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right: Payload Editor & Response Inspector */}
        <div className="xl:col-span-7 space-y-4">
          {/* Payload Template Editor */}
          <section className="bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-white">
                송신 전문 템플릿 ({preset.encoding.toUpperCase()})
              </h2>
              <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#94A3B8]">
                <span>현재 {templateBytes}B</span>
                {preset.totLenConfig.enabled &&
                  preset.totLenConfig.targetBodyBytes > 0 && (
                    <>
                      <span className="text-[#475569]">·</span>
                      <span className="text-[#38BDF8]">
                        목표 {preset.totLenConfig.targetBodyBytes}B
                      </span>
                    </>
                  )}
              </div>
            </div>

            <textarea
              value={preset.payloadTemplate}
              onChange={(e) => updateField('payloadTemplate', e.target.value)}
              rows={6}
              spellCheck={false}
              className="w-full bg-[#162032] border border-[#293548] rounded p-3 text-xs font-mono leading-relaxed text-[#E2E8F0] focus:outline-none focus:border-[#38BDF8]"
              placeholder="고정길이 Flat 전문 또는 JSON 페이로드를 입력하세요."
            />
          </section>

          {/* Response & History Inspector */}
          <section className="bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    ['parsed', '응답 모델 파싱'],
                    ['raw', '응답 원문'],
                    ['hex', 'HEX 덤프'],
                    ['request', '실제 송신 원문'],
                  ] as [ResponseTab, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setResponseTab(id)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      responseTab === id
                        ? 'bg-[#162032] text-[#38BDF8] border border-[#293548]'
                        : 'text-[#94A3B8] hover:text-white border border-transparent'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {selectedLog && (
                <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#94A3B8]">
                  {renderStatus(selectedLog)}
                  {selectedLog.rttMs !== undefined && (
                    <>
                      <span className="text-[#475569]">·</span>
                      <span>{selectedLog.rttMs} ms</span>
                    </>
                  )}
                  {selectedLog.correlationKey && (
                    <>
                      <span className="text-[#475569]">·</span>
                      <span className="text-[#38BDF8]">
                        {selectedLog.correlationKey}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {!selectedLog ? (
              <div className="border border-[#293548] bg-[#162032]/40 rounded p-6 text-center text-xs text-[#94A3B8]">
                상단의 <strong className="text-white">전송 실행</strong> 버튼을
                눌러 첫 전문을 송신하면 응답과 바이트 파싱 결과가 여기에
                표시됩니다.
              </div>
            ) : selectedLog.errorMessage && !selectedLog.responseRaw ? (
              <div className="border border-[#F87171]/40 bg-[#F87171]/10 rounded p-3 text-xs text-[#FCA5A5] font-mono">
                {selectedLog.errorMessage}
              </div>
            ) : responseTab === 'parsed' ? (
              <ResponseModelParserPanel
                rawResponse={selectedLog.responseRaw ?? ''}
                encoding={selectedLog.encoding}
                modelId={preset.linkedResponseModelId}
                allModels={models}
                onChangeModelId={(id) =>
                  updateField('linkedResponseModelId', id || undefined)
                }
              />
            ) : responseTab === 'hex' ? (
              <pre className="bg-[#162032] border border-[#293548] rounded p-3 text-xs font-mono text-[#CBD5E1] overflow-x-auto whitespace-pre-wrap break-all">
                {effectiveHex || '응답 바이너리 데이터가 없습니다.'}
              </pre>
            ) : (
              <div className="space-y-1.5">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        responseTab === 'request'
                          ? selectedLog.requestRaw
                          : selectedLog.responseRaw ?? '',
                        'payload'
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8] hover:text-white"
                  >
                    <Copy className="w-3 h-3" />
                    <span>
                      {copiedId === 'payload' ? '복사됨' : '원문 복사'}
                    </span>
                  </button>
                </div>
                <pre className="bg-[#162032] border border-[#293548] rounded p-3 text-xs font-mono text-[#E2E8F0] overflow-x-auto whitespace-pre-wrap break-all max-h-60">
                  {responseTab === 'request'
                    ? selectedLog.requestRaw
                    : selectedLog.responseRaw || '대기 중이거나 응답 본문이 없습니다.'}
                </pre>
              </div>
            )}
          </section>

          {/* Execution History Table */}
          <section className="bg-[#0F172A] border border-[#293548] rounded-md overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#293548] flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                최근 실행 이력 ({history.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onExportHistory}
                  disabled={history.length === 0}
                  className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-white disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>이력 JSON</span>
                </button>
                <button
                  type="button"
                  onClick={onClearHistory}
                  disabled={history.length === 0}
                  className="text-xs text-[#94A3B8] hover:text-[#F87171] disabled:opacity-40"
                >
                  비우기
                </button>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#162032] border-b border-[#293548] text-[11px] text-[#94A3B8] sticky top-0">
                  <tr>
                    <th className="py-2 px-3">시각</th>
                    <th className="py-2 px-3">프리셋</th>
                    <th className="py-2 px-3">상관키</th>
                    <th className="py-2 px-3 text-right">크기</th>
                    <th className="py-2 px-3 text-right">지연</th>
                    <th className="py-2 px-3">상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]">
                  {history.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-6 text-center text-xs text-[#64748B]"
                      >
                        실행된 단건 전송 이력이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    history.map((item) => {
                      const active = selectedLog?.id === item.id;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => onSelectLog(item.id)}
                          className={`h-9 cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#162032]'
                              : 'hover:bg-[#162032]/60'
                          }`}
                        >
                          <td className="px-3 font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                            {new Date(item.timestamp).toLocaleTimeString('ko-KR', {
                              hour12: false,
                            })}
                          </td>
                          <td className="px-3 text-[#CBD5E1] truncate max-w-[160px]">
                            {item.presetName}
                          </td>
                          <td className="px-3 font-mono text-[#38BDF8] truncate max-w-[160px]">
                            {item.correlationKey || '-'}
                          </td>
                          <td className="px-3 text-right font-mono tabular-nums text-[#CBD5E1]">
                            {item.requestBytes}B
                            {item.responseBytes !== undefined
                              ? ` / ${item.responseBytes}B`
                              : ''}
                          </td>
                          <td className="px-3 text-right font-mono tabular-nums text-[#94A3B8]">
                            {item.rttMs !== undefined ? `${item.rttMs}ms` : '-'}
                          </td>
                          <td className="px-3 whitespace-nowrap">
                            {renderStatus(item)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
