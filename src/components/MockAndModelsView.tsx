import {
  Check,
  ClipboardCopy,
  Eraser,
  Play,
  Square,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  MockBehavior,
  MockServerState,
  TcpFramingType,
} from '../types/sender.ts';
import type { EncodingType, MessageModel } from '../types/telegram.ts';

interface MockAndModelsViewProps {
  mockState: MockServerState;
  responseModels: MessageModel[];
  onStartMockTcp: (
    port: number,
    framing: TcpFramingType,
    encoding: EncodingType
  ) => Promise<void>;
  onStopMockTcp: () => Promise<void>;
  onUpdateMockConfig: (
    patch: Partial<Omit<MockServerState, 'tcpRunning' | 'handledCount' | 'logs'>>
  ) => Promise<void>;
  onClearMockLogs: () => Promise<void>;
  onImportResponseModels: (file: File) => void;
}

export function MockAndModelsView({
  mockState,
  responseModels,
  onStartMockTcp,
  onStopMockTcp,
  onUpdateMockConfig,
  onClearMockLogs,
  onImportResponseModels,
}: MockAndModelsViewProps) {
  const [port, setPort] = useState(mockState.tcpPort);
  const [framing, setFraming] = useState<TcpFramingType>(mockState.tcpFraming);
  const [encoding, setEncoding] = useState<EncodingType>(mockState.encoding);
  const [behavior, setBehavior] = useState<MockBehavior>(mockState.behavior);
  const [delayMs, setDelayMs] = useState(mockState.delayMs);
  const [errorCodeValue, setErrorCodeValue] = useState(
    mockState.errorCodeValue
  );
  const [errorOffset, setErrorOffset] = useState(mockState.errorOffset);
  const [cbProtocol, setCbProtocol] = useState<'TCP' | 'HTTP'>(
    mockState.asyncCallbackProtocol
  );
  const [cbHost, setCbHost] = useState(mockState.asyncCallbackHost);
  const [cbPort, setCbPort] = useState(mockState.asyncCallbackPort);
  const [cbHttpUrl, setCbHttpUrl] = useState(mockState.asyncCallbackHttpUrl);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPort(mockState.tcpPort);
    setFraming(mockState.tcpFraming);
    setEncoding(mockState.encoding);
    setBehavior(mockState.behavior);
    setDelayMs(mockState.delayMs);
    setErrorCodeValue(mockState.errorCodeValue);
    setErrorOffset(mockState.errorOffset);
    setCbProtocol(mockState.asyncCallbackProtocol);
    setCbHost(mockState.asyncCallbackHost);
    setCbPort(mockState.asyncCallbackPort);
    setCbHttpUrl(mockState.asyncCallbackHttpUrl);
  }, [mockState]);

  const httpMockUrl = `${window.location.origin}/api/mock-target`;

  const handleSaveBehavior = async () => {
    await onUpdateMockConfig({
      behavior,
      delayMs,
      errorCodeValue,
      errorOffset,
      asyncCallbackProtocol: cbProtocol,
      asyncCallbackHost: cbHost,
      asyncCallbackPort: cbPort,
      asyncCallbackHttpUrl: cbHttpUrl,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#0B1120]">
      <div className="px-6 py-4 border-b border-[#293548] bg-[#0F172A]/70 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-lg font-semibold text-white">
            내장 Mock 서버 및 응답 파싱 모델
          </h1>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            외부 대외계 서버 없이도 Echo·지연·오류코드·비동기 콜백 시나리오를
            즉시 테스트하고, TelegramLens 모델 JSON을 불러와 응답을 자동
            파싱합니다.
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Mock Server Settings */}
          <section className="lg:col-span-7 border border-[#293548] bg-[#0F172A] rounded-md p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                내장 Mock 타겟 서버 (TCP & HTTP)
              </h2>
              <span
                className={`text-xs font-mono ${
                  mockState.tcpRunning ? 'text-[#4ADE80]' : 'text-[#94A3B8]'
                }`}
              >
                {mockState.tcpRunning
                  ? `TCP Mock 가동 중 (:${mockState.tcpPort})`
                  : 'TCP Mock 중지됨'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  TCP Mock 포트
                </label>
                <input
                  type="number"
                  disabled={mockState.tcpRunning}
                  value={port}
                  onChange={(e) => setPort(parseInt(e.target.value, 10) || 9200)}
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 font-mono tabular-nums text-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  TCP 프레이밍
                </label>
                <select
                  disabled={mockState.tcpRunning}
                  value={framing}
                  onChange={(e) => setFraming(e.target.value as TcpFramingType)}
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1.5 text-white disabled:opacity-50"
                >
                  <option value="LEN_4">4바이트 헤더</option>
                  <option value="LEN_6">6바이트 헤더</option>
                  <option value="NONE">헤더 없음</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  인코딩
                </label>
                <select
                  disabled={mockState.tcpRunning}
                  value={encoding}
                  onChange={(e) => setEncoding(e.target.value as EncodingType)}
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1.5 text-white disabled:opacity-50"
                >
                  <option value="euc-kr">EUC-KR (2B)</option>
                  <option value="utf-8">UTF-8</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 pb-3 border-b border-[#293548]">
              <button
                type="button"
                onClick={() =>
                  mockState.tcpRunning
                    ? onStopMockTcp()
                    : onStartMockTcp(port, framing, encoding)
                }
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
                  mockState.tcpRunning
                    ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
                    : 'bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#0B1120]'
                }`}
              >
                {mockState.tcpRunning ? (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    <span>Mock TCP 중지</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>Mock TCP 시작</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#94A3B8] font-mono">
                  HTTP: /api/mock-target
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(httpMockUrl);
                    setCopiedUrl(true);
                    window.setTimeout(() => setCopiedUrl(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#CBD5E1] bg-[#162032] border border-[#293548] rounded"
                >
                  {copiedUrl ? (
                    <Check className="w-3 h-3 text-[#4ADE80]" />
                  ) : (
                    <ClipboardCopy className="w-3 h-3" />
                  )}
                  <span>{copiedUrl ? '복사됨' : 'URL 복사'}</span>
                </button>
              </div>
            </div>

            {/* Mock Behavior */}
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">응답 동작 모드</span>
                <button
                  type="button"
                  onClick={handleSaveBehavior}
                  className="px-3 py-1.5 text-xs font-medium text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded"
                >
                  {savedNotice ? '적용 완료' : '동작 모드 적용'}
                </button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'ECHO', label: '즉시 Echo' },
                    { id: 'DELAY', label: '지연 응답' },
                    { id: 'ERROR_CODE', label: '오류코드 삽입' },
                    { id: 'ASYNC_CALLBACK', label: '비동기 콜백' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBehavior(b.id)}
                    className={`py-2 px-2.5 rounded border text-xs font-medium transition-colors ${
                      behavior === b.id
                        ? 'bg-[#1E293B] border-[#38BDF8] text-[#38BDF8]'
                        : 'bg-[#162032] border-[#293548] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              {(behavior === 'DELAY' ||
                behavior === 'ERROR_CODE' ||
                behavior === 'ASYNC_CALLBACK') && (
                <div className="grid grid-cols-3 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] text-[#94A3B8] mb-1">
                      지연 시간 (ms)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={delayMs}
                      onChange={(e) =>
                        setDelayMs(parseInt(e.target.value, 10) || 0)
                      }
                      className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 font-mono tabular-nums text-white"
                    />
                  </div>

                  {behavior === 'ERROR_CODE' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          오류코드 오프셋(B)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={errorOffset}
                          onChange={(e) =>
                            setErrorOffset(parseInt(e.target.value, 10) || 0)
                          }
                          className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 font-mono tabular-nums text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          삽입할 오류코드
                        </label>
                        <input
                          type="text"
                          value={errorCodeValue}
                          onChange={(e) => setErrorCodeValue(e.target.value)}
                          className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 font-mono text-[#F87171]"
                        />
                      </div>
                    </>
                  )}

                  {behavior === 'ASYNC_CALLBACK' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          콜백 프로토콜
                        </label>
                        <select
                          value={cbProtocol}
                          onChange={(e) =>
                            setCbProtocol(e.target.value as 'TCP' | 'HTTP')
                          }
                          className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1.5 text-white"
                        >
                          <option value="TCP">TCP 리스너</option>
                          <option value="HTTP">HTTP Webhook</option>
                        </select>
                      </div>
                      {cbProtocol === 'TCP' ? (
                        <div>
                          <label className="block text-[11px] text-[#94A3B8] mb-1">
                            콜백 대상 포트
                          </label>
                          <input
                            type="number"
                            value={cbPort}
                            onChange={(e) =>
                              setCbPort(parseInt(e.target.value, 10) || 9100)
                            }
                            className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 font-mono tabular-nums text-white"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block text-[11px] text-[#94A3B8] mb-1">
                            콜백 HTTP URL
                          </label>
                          <input
                            type="text"
                            value={cbHttpUrl}
                            onChange={(e) => setCbHttpUrl(e.target.value)}
                            className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 font-mono text-white"
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Imported Response Models */}
          <section className="lg:col-span-5 border border-[#293548] bg-[#0F172A] rounded-md p-4 flex flex-col space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                응답 파싱용 메시지 모델 ({responseModels.length})
              </h2>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>TelegramLens JSON 가져오기</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onImportResponseModels(f);
                    e.target.value = '';
                  }
                }}
              />
            </div>

            <div className="flex-1 overflow-y-auto max-h-72 divide-y divide-[#1E293B] border border-[#293548] rounded">
              {responseModels.map((m) => (
                <div key={m.id} className="px-3 py-2.5 text-xs">
                  <div className="font-medium text-white">{m.name}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#94A3B8]">
                    {m.category} · {m.code} · {m.fields.length}개 정의 행
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Mock Hit Logs */}
        <section className="border border-[#293548] bg-[#0F172A] rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#293548] bg-[#162032]/60 flex items-center justify-between">
            <span className="text-xs font-semibold text-white">
              Mock 서버 수신 로그 (누적 {mockState.handledCount}건)
            </span>
            {mockState.logs.length > 0 && (
              <button
                type="button"
                onClick={onClearMockLogs}
                className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-white"
              >
                <Eraser className="w-3 h-3" />
                <span>로그 비우기</span>
              </button>
            )}
          </div>

          {mockState.logs.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#64748B]">
              Mock 서버로 유입된 요청이 아직 없습니다.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-[#0F172A] border-b border-[#293548] text-[11px] text-[#94A3B8]">
                <tr>
                  <th className="py-2 px-3 w-24">시각</th>
                  <th className="py-2 px-2 w-16">프로토콜</th>
                  <th className="py-2 px-2 w-28">동작모드</th>
                  <th className="py-2 px-2 w-20 text-right">바이트</th>
                  <th className="py-2 px-3">수신 미리보기</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {mockState.logs.map((l) => (
                  <tr key={l.id} className="h-9">
                    <td className="px-3 font-mono tabular-nums text-[#94A3B8]">
                      {l.timestamp.slice(11, 19)}
                    </td>
                    <td className="px-2 font-mono text-[#38BDF8]">
                      {l.protocol}
                    </td>
                    <td className="px-2 font-mono text-[#CBD5E1]">
                      {l.behavior}
                    </td>
                    <td className="px-2 text-right font-mono tabular-nums text-[#CBD5E1]">
                      {l.byteLength}B
                    </td>
                    <td className="px-3 font-mono text-[#E2E8F0] truncate max-w-md">
                      {l.preview}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
