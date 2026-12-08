import {
  CheckCircle2,
  Clock,
  Play,
  Plus,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type {
  AsyncListenerState,
  DynamicFieldRule,
  MockServerState,
  TcpFramingType,
  TransmissionLogEntry,
  TransmissionPreset,
} from '../types/sender.ts';
import type { EncodingType, MessageModel } from '../types/telegram.ts';
import { getByteLength } from '../utils/byteCodec.ts';
import { ResponseModelParserPanel } from './ResponseModelParserPanel.tsx';

interface SingleSendWorkbenchProps {
  preset: TransmissionPreset;
  onUpdatePreset: (updated: TransmissionPreset) => void;
  logs: TransmissionLogEntry[];
  onSendOnce: (preset: TransmissionPreset) => Promise<TransmissionLogEntry | null>;
  onClearLogs: () => void;
  responseModels: MessageModel[];
  mockState: MockServerState;
  listenerState: AsyncListenerState;
  onQuickStartMock: () => void;
  onQuickStartListener: () => void;
}

type ConfigSubTab = 'rules' | 'totlen' | 'headers';
type ResponseViewTab = 'raw' | 'parsed';

export function SingleSendWorkbench({
  preset,
  onUpdatePreset,
  logs,
  onSendOnce,
  onClearLogs,
  responseModels,
  mockState,
  listenerState,
  onQuickStartMock,
  onQuickStartListener,
}: SingleSendWorkbenchProps) {
  const [sending, setSending] = useState(false);
  const [configSubTab, setConfigSubTab] = useState<ConfigSubTab>('rules');
  const [responseTab, setResponseTab] = useState<ResponseViewTab>('raw');
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const payloadBytes = useMemo(
    () => getByteLength(preset.payloadTemplate, preset.encoding),
    [preset.payloadTemplate, preset.encoding]
  );

  const selectedLog = useMemo(() => {
    if (selectedLogId) {
      const found = logs.find((l) => l.id === selectedLogId);
      if (found) return found;
    }
    return logs[0] ?? null;
  }, [logs, selectedLogId]);

  const handleSend = async () => {
    setSending(true);
    try {
      const entry = await onSendOnce(preset);
      if (entry) setSelectedLogId(entry.id);
    } finally {
      setSending(false);
    }
  };

  const insertTokenAtCursor = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      onUpdatePreset({
        ...preset,
        payloadTemplate: preset.payloadTemplate + token,
      });
      return;
    }
    const start = el.selectionStart ?? preset.payloadTemplate.length;
    const end = el.selectionEnd ?? preset.payloadTemplate.length;
    const nextText =
      preset.payloadTemplate.slice(0, start) +
      token +
      preset.payloadTemplate.slice(end);
    onUpdatePreset({ ...preset, payloadTemplate: nextText });
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  };

  const addDynamicRule = () => {
    const newRule: DynamicFieldRule = {
      id: `rule_${Date.now()}`,
      name: '새 동적 키 규칙',
      enabled: true,
      mode: 'OFFSET',
      byteOffset: 0,
      byteLength: 16,
      tokenName: 'CUSTOM_KEY',
      pattern: '{{DATE:YYYYMMDD}}{{SEQ:6}}',
      padChar: '0',
    };
    onUpdatePreset({
      ...preset,
      dynamicRules: [...preset.dynamicRules, newRule],
    });
  };

  const updateRule = (idx: number, patch: Partial<DynamicFieldRule>) => {
    const next = [...preset.dynamicRules];
    next[idx] = { ...next[idx], ...patch };
    onUpdatePreset({ ...preset, dynamicRules: next });
  };

  const removeRule = (idx: number) => {
    onUpdatePreset({
      ...preset,
      dynamicRules: preset.dynamicRules.filter((_, i) => i !== idx),
    });
  };

  const needsLocalMockStart =
    preset.protocol === 'TCP' &&
    (preset.tcpHost === '127.0.0.1' || preset.tcpHost === 'localhost') &&
    preset.tcpPort === mockState.tcpPort &&
    !mockState.tcpRunning;

  const needsListenerStart =
    preset.syncMode === 'ASYNC' &&
    preset.protocol === 'TCP' &&
    !listenerState.tcpRunning;

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#0B1120]">
      {/* Target & Protocol Control Header */}
      <div className="px-6 py-4 border-b border-[#293548] bg-[#0F172A]/70 space-y-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <input
              type="text"
              value={preset.name}
              onChange={(e) =>
                onUpdatePreset({ ...preset, name: e.target.value })
              }
              className="bg-transparent border-b border-transparent hover:border-[#293548] focus:border-[#38BDF8] text-base font-semibold text-white focus:outline-none min-w-[220px] max-w-md"
            />
            <span className="text-xs text-[#64748B] truncate hidden xl:inline">
              {preset.description}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {needsLocalMockStart && (
              <button
                type="button"
                onClick={onQuickStartMock}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#38BDF8] bg-[#162032] hover:bg-[#1E293B] border border-[#38BDF8]/40 rounded-md transition-colors whitespace-nowrap"
              >
                <Play className="w-3 h-3" />
                <span>Mock 서버({mockState.tcpPort}) 켜기</span>
              </button>
            )}
            {needsListenerStart && (
              <button
                type="button"
                onClick={onQuickStartListener}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#FBBF24] bg-[#162032] hover:bg-[#1E293B] border border-[#FBBF24]/40 rounded-md transition-colors whitespace-nowrap"
              >
                <Play className="w-3 h-3" />
                <span>비동기 리스너({listenerState.tcpPort}) 켜기</span>
              </button>
            )}
            <button
              type="button"
              disabled={sending}
              onClick={handleSend}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{sending ? '전송 중...' : '전문 전송'}</span>
            </button>
          </div>
        </div>

        {/* Protocol / Target / Framing / Encoding Controls */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {/* Protocol Toggle */}
          <div className="inline-flex p-0.5 bg-[#162032] border border-[#293548] rounded-md">
            {(['TCP', 'HTTP'] as const).map((proto) => (
              <button
                key={proto}
                type="button"
                onClick={() => onUpdatePreset({ ...preset, protocol: proto })}
                className={`px-3 py-1 font-mono font-medium rounded transition-colors ${
                  preset.protocol === proto
                    ? 'bg-[#1E293B] text-[#38BDF8]'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {proto}
              </button>
            ))}
          </div>

          {/* Sync / Async Toggle */}
          <div className="inline-flex p-0.5 bg-[#162032] border border-[#293548] rounded-md">
            {(
              [
                { id: 'SYNC', label: '동기(Sync)' },
                { id: 'ASYNC', label: '비동기(Async)' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdatePreset({ ...preset, syncMode: m.id })}
                className={`px-3 py-1 font-medium rounded transition-colors ${
                  preset.syncMode === m.id
                    ? 'bg-[#1E293B] text-white'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Target Input */}
          {preset.protocol === 'TCP' ? (
            <>
              <input
                type="text"
                value={preset.tcpHost}
                onChange={(e) =>
                  onUpdatePreset({ ...preset, tcpHost: e.target.value })
                }
                placeholder="Host IP"
                className="w-36 bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 font-mono text-white focus:outline-none focus:border-[#38BDF8]"
              />
              <input
                type="number"
                value={preset.tcpPort}
                onChange={(e) =>
                  onUpdatePreset({
                    ...preset,
                    tcpPort: parseInt(e.target.value, 10) || 0,
                  })
                }
                placeholder="Port"
                className="w-20 bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 font-mono tabular-nums text-white focus:outline-none focus:border-[#38BDF8]"
              />
              <select
                value={preset.tcpFraming}
                onChange={(e) =>
                  onUpdatePreset({
                    ...preset,
                    tcpFraming: e.target.value as TcpFramingType,
                  })
                }
                className="bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-white focus:outline-none focus:border-[#38BDF8]"
              >
                <option value="LEN_4">TCP 4바이트 길이헤더</option>
                <option value="LEN_6">TCP 6바이트 길이헤더</option>
                <option value="NONE">길이헤더 없음 (Raw)</option>
              </select>
            </>
          ) : (
            <>
              <select
                value={preset.httpMethod}
                onChange={(e) =>
                  onUpdatePreset({
                    ...preset,
                    httpMethod: e.target.value as 'POST' | 'GET' | 'PUT',
                  })
                }
                className="bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 font-mono text-white focus:outline-none focus:border-[#38BDF8]"
              >
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="GET">GET</option>
              </select>
              <input
                type="text"
                value={preset.httpUrl}
                onChange={(e) =>
                  onUpdatePreset({ ...preset, httpUrl: e.target.value })
                }
                placeholder="http://..."
                className="flex-1 min-w-[240px] bg-[#162032] border border-[#293548] rounded px-3 py-1.5 font-mono text-white focus:outline-none focus:border-[#38BDF8]"
              />
            </>
          )}

          {/* Encoding & Timeout */}
          <select
            value={preset.encoding}
            onChange={(e) =>
              onUpdatePreset({
                ...preset,
                encoding: e.target.value as EncodingType,
              })
            }
            className="bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-white focus:outline-none focus:border-[#38BDF8]"
          >
            <option value="euc-kr">EUC-KR (2B)</option>
            <option value="utf-8">UTF-8</option>
          </select>

          <div className="inline-flex items-center gap-1.5 bg-[#162032] border border-[#293548] rounded px-2.5 py-1">
            <span className="text-[#94A3B8]">타임아웃</span>
            <input
              type="number"
              min={500}
              step={500}
              value={preset.timeoutMs}
              onChange={(e) =>
                onUpdatePreset({
                  ...preset,
                  timeoutMs: Math.max(500, parseInt(e.target.value, 10) || 5000),
                })
              }
              className="w-16 bg-transparent font-mono tabular-nums text-right text-white focus:outline-none"
            />
            <span className="text-[#64748B]">ms</span>
          </div>
        </div>
      </div>

      {/* Main Split Body */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Request Payload Template + Dynamic Pattern / TOT_LEN */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          {/* Left: Raw Request Template */}
          <section className="xl:col-span-7 flex flex-col border border-[#293548] bg-[#0F172A] rounded-md overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#293548] bg-[#162032]/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <span>송신 전문 템플릿</span>
                <span className="font-mono tabular-nums text-[#38BDF8] font-normal">
                  {payloadBytes}B ({preset.encoding.toUpperCase()})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {[
                  '{{GUID}}',
                  '{{SEQ:6}}',
                  '{{DATE:YYYYMMDD}}',
                  '{{TIME:HHmmss}}',
                  '{{RAND_NUM:4}}',
                ].map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => insertTokenAtCursor(tok)}
                    className="px-2 py-0.5 text-[11px] font-mono text-[#CBD5E1] bg-[#0F172A] hover:bg-[#1E293B] border border-[#293548] rounded transition-colors"
                  >
                    {tok}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              ref={textareaRef}
              value={preset.payloadTemplate}
              onChange={(e) =>
                onUpdatePreset({ ...preset, payloadTemplate: e.target.value })
              }
              rows={6}
              spellCheck={false}
              placeholder="전송할 Flat 전문 또는 JSON/XML 본문을 입력하세요..."
              className="flex-1 w-full bg-transparent p-4 text-xs font-mono leading-relaxed text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none resize-y"
            />
          </section>

          {/* Right: Dynamic Key Rules / TOT_LEN / HTTP Headers */}
          <section className="xl:col-span-5 flex flex-col border border-[#293548] bg-[#0F172A] rounded-md overflow-hidden">
            <div className="px-3 pt-2 border-b border-[#293548] bg-[#162032]/60 flex items-center justify-between">
              <div className="flex items-center gap-4">
                {(
                  [
                    {
                      id: 'rules',
                      label: `동적 키/GUID (${preset.dynamicRules.length})`,
                    },
                    { id: 'totlen', label: 'TOT_LEN · 키 매칭' },
                    ...(preset.protocol === 'HTTP'
                      ? [{ id: 'headers' as const, label: 'HTTP 헤더' }]
                      : []),
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setConfigSubTab(tab.id)}
                    className={`pb-2 text-xs font-medium border-b-2 transition-colors ${
                      configSubTab === tab.id
                        ? 'border-[#38BDF8] text-[#38BDF8]'
                        : 'border-transparent text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {configSubTab === 'rules' && (
                <button
                  type="button"
                  onClick={addDynamicRule}
                  className="mb-1.5 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#38BDF8] hover:bg-[#1E293B] rounded"
                >
                  <Plus className="w-3 h-3" />
                  <span>규칙 추가</span>
                </button>
              )}
            </div>

            <div className="p-3.5 flex-1 overflow-y-auto max-h-64 space-y-2.5">
              {configSubTab === 'rules' && (
                <>
                  {preset.dynamicRules.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#64748B]">
                      전송마다 자동으로 채울 GUID·순번 규칙이 없습니다.
                    </p>
                  ) : (
                    preset.dynamicRules.map((rule, idx) => (
                      <div
                        key={rule.id}
                        className="p-2.5 border border-[#293548] bg-[#162032]/50 rounded space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={rule.enabled}
                              onChange={(e) =>
                                updateRule(idx, { enabled: e.target.checked })
                              }
                              className="rounded border-[#293548] bg-[#0F172A] text-[#38BDF8]"
                            />
                            <input
                              type="text"
                              value={rule.name}
                              onChange={(e) =>
                                updateRule(idx, { name: e.target.value })
                              }
                              className="bg-transparent font-medium text-white focus:outline-none truncate flex-1"
                            />
                          </label>
                          <select
                            value={rule.mode}
                            onChange={(e) =>
                              updateRule(idx, {
                                mode: e.target.value as 'OFFSET' | 'TOKEN',
                              })
                            }
                            className="bg-[#0F172A] border border-[#293548] rounded px-1.5 py-0.5 text-[11px] text-[#38BDF8]"
                          >
                            <option value="OFFSET">바이트 오프셋</option>
                            <option value="TOKEN">토큰 치환</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => removeRule(idx)}
                            aria-label="규칙 삭제"
                            className="p-1 text-[#94A3B8] hover:text-[#F87171]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-12 gap-2 items-center">
                          {rule.mode === 'OFFSET' ? (
                            <>
                              <div className="col-span-3">
                                <span className="block text-[10px] text-[#64748B]">
                                  오프셋(B)
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  value={rule.byteOffset}
                                  onChange={(e) =>
                                    updateRule(idx, {
                                      byteOffset:
                                        parseInt(e.target.value, 10) || 0,
                                    })
                                  }
                                  className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 font-mono tabular-nums text-white"
                                />
                              </div>
                              <div className="col-span-3">
                                <span className="block text-[10px] text-[#64748B]">
                                  길이(B)
                                </span>
                                <input
                                  type="number"
                                  min={1}
                                  value={rule.byteLength}
                                  onChange={(e) =>
                                    updateRule(idx, {
                                      byteLength:
                                        parseInt(e.target.value, 10) || 1,
                                    })
                                  }
                                  className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 font-mono tabular-nums text-white"
                                />
                              </div>
                            </>
                          ) : (
                            <div className="col-span-6">
                              <span className="block text-[10px] text-[#64748B]">
                                치환 토큰명
                              </span>
                              <input
                                type="text"
                                value={rule.tokenName}
                                onChange={(e) =>
                                  updateRule(idx, { tokenName: e.target.value })
                                }
                                placeholder="GUID"
                                className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 font-mono text-white"
                              />
                            </div>
                          )}

                          <div className="col-span-6">
                            <span className="block text-[10px] text-[#64748B]">
                              생성 패턴
                            </span>
                            <input
                              type="text"
                              value={rule.pattern}
                              onChange={(e) =>
                                updateRule(idx, { pattern: e.target.value })
                              }
                              className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 font-mono text-[#38BDF8]"
                            />
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </>
              )}

              {configSubTab === 'totlen' && (
                <div className="space-y-3 text-xs">
                  <div className="p-2.5 border border-[#293548] bg-[#162032]/50 rounded space-y-2">
                    <label className="inline-flex items-center gap-2 font-medium text-white">
                      <input
                        type="checkbox"
                        checked={preset.totLenConfig.enabled}
                        onChange={(e) =>
                          onUpdatePreset({
                            ...preset,
                            totLenConfig: {
                              ...preset.totLenConfig,
                              enabled: e.target.checked,
                            },
                          })
                        }
                        className="rounded border-[#293548] bg-[#0F172A] text-[#38BDF8]"
                      />
                      <span>전송 직전 TOT_LEN 자동 계산 및 패딩 보정</span>
                    </label>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <span className="block text-[10px] text-[#94A3B8]">
                          TOT_LEN 오프셋
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={preset.totLenConfig.byteOffset}
                          onChange={(e) =>
                            onUpdatePreset({
                              ...preset,
                              totLenConfig: {
                                ...preset.totLenConfig,
                                byteOffset: parseInt(e.target.value, 10) || 0,
                              },
                            })
                          }
                          className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 font-mono tabular-nums text-white"
                        />
                      </div>
                      <div>
                        <span className="block text-[10px] text-[#94A3B8]">
                          TOT_LEN 길이(B)
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={preset.totLenConfig.byteLength}
                          onChange={(e) =>
                            onUpdatePreset({
                              ...preset,
                              totLenConfig: {
                                ...preset.totLenConfig,
                                byteLength: parseInt(e.target.value, 10) || 0,
                              },
                            })
                          }
                          className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 font-mono tabular-nums text-white"
                        />
                      </div>
                      <div>
                        <span className="block text-[10px] text-[#94A3B8]">
                          최소 패딩 길이(B)
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={preset.totLenConfig.targetBodyBytes}
                          onChange={(e) =>
                            onUpdatePreset({
                              ...preset,
                              totLenConfig: {
                                ...preset.totLenConfig,
                                targetBodyBytes:
                                  parseInt(e.target.value, 10) || 0,
                              },
                            })
                          }
                          className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 font-mono tabular-nums text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="p-2.5 border border-[#293548] bg-[#162032]/50 rounded space-y-2">
                    <div className="font-medium text-white">
                      비동기 키 매칭 및 응답 파싱 모델
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="block text-[10px] text-[#94A3B8]">
                          요청 Correlation 키 출처
                        </span>
                        <select
                          value={preset.correlationConfig.ruleId}
                          onChange={(e) =>
                            onUpdatePreset({
                              ...preset,
                              correlationConfig: {
                                ...preset.correlationConfig,
                                requestKeySource: e.target.value
                                  ? 'RULE'
                                  : 'OFFSET',
                                ruleId: e.target.value,
                              },
                            })
                          }
                          className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-white"
                        >
                          <option value="">직접 오프셋 지정</option>
                          {preset.dynamicRules.map((r) => (
                            <option key={r.id} value={r.id}>
                              규칙: {r.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span className="block text-[10px] text-[#94A3B8]">
                          응답 자동 파싱 모델
                        </span>
                        <select
                          value={preset.linkedResponseModelId || ''}
                          onChange={(e) =>
                            onUpdatePreset({
                              ...preset,
                              linkedResponseModelId:
                                e.target.value || undefined,
                            })
                          }
                          className="w-full bg-[#0F172A] border border-[#293548] rounded px-2 py-1 text-white"
                        >
                          <option value="">사용 안 함</option>
                          {responseModels.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {configSubTab === 'headers' && preset.protocol === 'HTTP' && (
                <div className="space-y-2 text-xs">
                  {preset.httpHeaders.map((h, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={h.key}
                        onChange={(e) => {
                          const next = [...preset.httpHeaders];
                          next[idx] = { ...next[idx], key: e.target.value };
                          onUpdatePreset({ ...preset, httpHeaders: next });
                        }}
                        placeholder="Header Name"
                        className="w-1/3 bg-[#162032] border border-[#293548] rounded px-2 py-1 font-mono text-white"
                      />
                      <input
                        type="text"
                        value={h.value}
                        onChange={(e) => {
                          const next = [...preset.httpHeaders];
                          next[idx] = { ...next[idx], value: e.target.value };
                          onUpdatePreset({ ...preset, httpHeaders: next });
                        }}
                        placeholder="Value"
                        className="flex-1 bg-[#162032] border border-[#293548] rounded px-2 py-1 font-mono text-[#CBD5E1]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePreset({
                            ...preset,
                            httpHeaders: preset.httpHeaders.filter(
                              (_, i) => i !== idx
                            ),
                          })
                        }
                        className="p-1 text-[#94A3B8] hover:text-[#F87171]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePreset({
                        ...preset,
                        httpHeaders: [
                          ...preset.httpHeaders,
                          { key: '', value: '' },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                  >
                    <Plus className="w-3 h-3" />
                    <span>헤더 추가</span>
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Bottom Section: Execution History + Response Inspector */}
        <section className="border border-[#293548] bg-[#0F172A] rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#293548] bg-[#162032]/60 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <h2 className="text-xs font-semibold text-white">
                전송 이력 및 응답 인스펙터
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#64748B]">
                총 {logs.length}건
              </span>
            </div>
            {logs.length > 0 && (
              <button
                type="button"
                onClick={onClearLogs}
                className="text-xs text-[#94A3B8] hover:text-white"
              >
                이력 비우기
              </button>
            )}
          </div>

          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              아직 전송 이력이 없습니다. 상단의 '전문 전송' 버튼을 눌러 요청을
              실행하세요.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#293548]">
              {/* History List */}
              <div className="lg:col-span-5 max-h-96 overflow-y-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-[#0F172A] border-b border-[#293548] text-[11px] text-[#94A3B8]">
                    <tr>
                      <th className="py-2 px-3">시각</th>
                      <th className="py-2 px-2">방식</th>
                      <th className="py-2 px-2">추적 키</th>
                      <th className="py-2 px-2 text-right">RTT</th>
                      <th className="py-2 px-3">상태</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]">
                    {logs.map((item) => {
                      const isSel = selectedLog?.id === item.id;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => setSelectedLogId(item.id)}
                          className={`h-9 cursor-pointer transition-colors ${
                            isSel ? 'bg-[#38BDF8]/15' : 'hover:bg-[#162032]'
                          }`}
                        >
                          <td className="px-3 font-mono tabular-nums text-[#94A3B8]">
                            {item.timestamp.slice(11, 19)}
                          </td>
                          <td className="px-2 font-mono text-[#CBD5E1] whitespace-nowrap">
                            {item.protocol}/{item.syncMode === 'SYNC' ? '동기' : '비동기'}
                          </td>
                          <td className="px-2 font-mono text-white truncate max-w-[120px]">
                            {item.correlationKey || '-'}
                          </td>
                          <td className="px-2 text-right font-mono tabular-nums text-[#CBD5E1]">
                            {item.rttMs !== undefined ? `${item.rttMs}ms` : '-'}
                          </td>
                          <td className="px-3 whitespace-nowrap">
                            {item.status === 'SUCCESS' ||
                            item.status === 'MATCHED' ? (
                              <span className="inline-flex items-center gap-1 text-[#4ADE80]">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {item.status === 'MATCHED'
                                    ? '매칭완료'
                                    : '성공'}
                                </span>
                              </span>
                            ) : item.status === 'PENDING' ? (
                              <span className="inline-flex items-center gap-1 text-[#FBBF24]">
                                <Clock className="w-3.5 h-3.5" />
                                <span>응답대기</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[#F87171]">
                                <XCircle className="w-3.5 h-3.5" />
                                <span>
                                  {item.status === 'TIMEOUT'
                                    ? '타임아웃'
                                    : '오류'}
                                </span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Detail & Response Model Parser */}
              <div className="lg:col-span-7 p-4 space-y-3 max-h-96 overflow-y-auto">
                {selectedLog && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#293548]">
                      <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                        <span className="text-white font-semibold">
                          {selectedLog.target}
                        </span>
                        <span className="text-[#475569]">·</span>
                        <span className="text-[#94A3B8]">
                          송신 {selectedLog.requestBytes}B
                        </span>
                        {selectedLog.responseBytes !== undefined && (
                          <>
                            <span className="text-[#475569]">·</span>
                            <span className="text-[#38BDF8]">
                              수신 {selectedLog.responseBytes}B
                            </span>
                          </>
                        )}
                      </div>

                      <div className="inline-flex p-0.5 bg-[#162032] border border-[#293548] rounded">
                        <button
                          type="button"
                          onClick={() => setResponseTab('raw')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                            responseTab === 'raw'
                              ? 'bg-[#1E293B] text-white'
                              : 'text-[#94A3B8]'
                          }`}
                        >
                          송·수신 원문
                        </button>
                        <button
                          type="button"
                          onClick={() => setResponseTab('parsed')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded ${
                            responseTab === 'parsed'
                              ? 'bg-[#1E293B] text-[#38BDF8]'
                              : 'text-[#94A3B8]'
                          }`}
                        >
                          응답 모델 파싱
                        </button>
                      </div>
                    </div>

                    {selectedLog.errorMessage && (
                      <div className="px-3 py-2 rounded border border-[#DC2626]/40 bg-[#DC2626]/10 text-xs text-[#FCA5A5]">
                        {selectedLog.errorMessage}
                      </div>
                    )}

                    {responseTab === 'raw' ? (
                      <div className="space-y-3">
                        <div>
                          <div className="text-[11px] font-medium text-[#94A3B8] mb-1">
                            실제 전송된 전문 (동적 키 · TOT_LEN 반영됨)
                          </div>
                          <pre className="p-3 bg-[#162032] border border-[#293548] rounded font-mono text-xs text-[#E2E8F0] whitespace-pre-wrap break-all">
                            {selectedLog.requestRaw}
                          </pre>
                        </div>

                        <div>
                          <div className="text-[11px] font-medium text-[#94A3B8] mb-1">
                            수신된 응답 전문
                          </div>
                          <pre className="p-3 bg-[#162032] border border-[#293548] rounded font-mono text-xs text-[#38BDF8] whitespace-pre-wrap break-all">
                            {selectedLog.responseRaw ||
                              (selectedLog.status === 'PENDING'
                                ? '(비동기 응답 리스너에서 키 매칭 대기 중...)'
                                : '(수신 데이터 없음)')}
                          </pre>
                        </div>
                      </div>
                    ) : (
                      <ResponseModelParserPanel
                        rawResponse={selectedLog.responseRaw || ''}
                        encoding={selectedLog.encoding}
                        modelId={
                          selectedLog.linkedResponseModelId ??
                          preset.linkedResponseModelId
                        }
                        allModels={responseModels}
                        onChangeModelId={(id) =>
                          onUpdatePreset({
                            ...preset,
                            linkedResponseModelId: id || undefined,
                          })
                        }
                      />
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
