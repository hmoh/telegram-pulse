import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Eraser,
  Play,
  Square,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AsyncListenerState,
  AsyncReceivedEvent,
  TcpFramingType,
} from '../types/sender.ts';
import type { EncodingType, MessageModel } from '../types/telegram.ts';
import { ResponseModelParserPanel } from './ResponseModelParserPanel.tsx';

interface AsyncListenerViewProps {
  state: AsyncListenerState;
  responseModels: MessageModel[];
  onStartTcp: (
    port: number,
    framing: TcpFramingType,
    encoding: EncodingType
  ) => Promise<void>;
  onStopTcp: () => Promise<void>;
  onSaveConfig: (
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
  ) => Promise<void>;
  onClearEvents: () => Promise<void>;
}

export function AsyncListenerView({
  state,
  responseModels,
  onStartTcp,
  onStopTcp,
  onSaveConfig,
  onClearEvents,
}: AsyncListenerViewProps) {
  const [port, setPort] = useState(state.tcpPort);
  const [framing, setFraming] = useState<TcpFramingType>(state.tcpFraming);
  const [encoding, setEncoding] = useState<EncodingType>(state.encoding);
  const [keyMode, setKeyMode] = useState<'OFFSET' | 'JSON_PATH'>(
    state.responseKeyMode
  );
  const [offset, setOffset] = useState(state.responseByteOffset);
  const [length, setLength] = useState(state.responseByteLength);
  const [jsonPath, setJsonPath] = useState(state.responseJsonPath);
  const [selectedEvent, setSelectedEvent] = useState<AsyncReceivedEvent | null>(
    null
  );
  const [inspectModelId, setInspectModelId] = useState<string>('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedConfig, setSavedConfig] = useState(false);

  useEffect(() => {
    setPort(state.tcpPort);
    setFraming(state.tcpFraming);
    setEncoding(state.encoding);
    setKeyMode(state.responseKeyMode);
    setOffset(state.responseByteOffset);
    setLength(state.responseByteLength);
    setJsonPath(state.responseJsonPath);
  }, [
    state.tcpPort,
    state.tcpFraming,
    state.encoding,
    state.responseKeyMode,
    state.responseByteOffset,
    state.responseByteLength,
    state.responseJsonPath,
  ]);

  const activeEvent =
    selectedEvent ?? state.receivedEvents[0] ?? null;

  const webhookUrl = `${window.location.origin}/api/webhook`;

  const handleToggleTcp = async () => {
    setBusy(true);
    try {
      if (state.tcpRunning) {
        await onStopTcp();
      } else {
        await onSaveConfig({
          responseKeyMode: keyMode,
          responseByteOffset: offset,
          responseByteLength: length,
          responseJsonPath: jsonPath,
        });
        await onStartTcp(port, framing, encoding);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveKeyConfig = async () => {
    await onSaveConfig({
      tcpPort: port,
      tcpFraming: framing,
      encoding,
      responseKeyMode: keyMode,
      responseByteOffset: offset,
      responseByteLength: length,
      responseJsonPath: jsonPath,
    });
    setSavedConfig(true);
    window.setTimeout(() => setSavedConfig(false), 1800);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#0B1120]">
      <div className="px-6 py-4 border-b border-[#293548] bg-[#0F172A]/70 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-lg font-semibold text-white">
            비동기 응답 수신 리스너 및 키 매칭
          </h1>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            TCP 소켓 서버 또는 HTTP Webhook으로 유입되는 비동기 응답에서
            Correlation 키를 추출해 대기 중인 요청과 즉시 매칭합니다.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
          <span className="text-[#FBBF24]">
            매칭 대기 {state.pendingCount}건
          </span>
          <span className="text-[#475569]">·</span>
          <span className="text-[#4ADE80]">
            매칭 완료 {state.matchedCount}건
          </span>
          <span className="text-[#475569]">·</span>
          <span className="text-[#CBD5E1]">
            누적 수신 {state.receivedEvents.length}건
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {/* Listener & Key Config Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* TCP Listener + HTTP Webhook */}
          <section className="border border-[#293548] bg-[#0F172A] rounded-md p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                수신 채널 설정
              </h2>
              <span
                className={`text-xs font-mono ${
                  state.tcpRunning ? 'text-[#4ADE80]' : 'text-[#94A3B8]'
                }`}
              >
                {state.tcpRunning
                  ? `TCP 수신 중 (:${state.tcpPort})`
                  : 'TCP 리스너 중지됨'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  TCP Listen 포트
                </label>
                <input
                  type="number"
                  min={4000}
                  max={65000}
                  disabled={state.tcpRunning}
                  value={port}
                  onChange={(e) => setPort(parseInt(e.target.value, 10) || 9100)}
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 font-mono tabular-nums text-white disabled:opacity-50 focus:outline-none focus:border-[#38BDF8]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  TCP 프레이밍
                </label>
                <select
                  disabled={state.tcpRunning}
                  value={framing}
                  onChange={(e) =>
                    setFraming(e.target.value as TcpFramingType)
                  }
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1.5 text-white disabled:opacity-50"
                >
                  <option value="LEN_4">4바이트 헤더</option>
                  <option value="LEN_6">6바이트 헤더</option>
                  <option value="NONE">헤더 없음</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  수신 인코딩
                </label>
                <select
                  disabled={state.tcpRunning}
                  value={encoding}
                  onChange={(e) => setEncoding(e.target.value as EncodingType)}
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1.5 text-white disabled:opacity-50"
                >
                  <option value="euc-kr">EUC-KR (2B)</option>
                  <option value="utf-8">UTF-8</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleTcp}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
                  state.tcpRunning
                    ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
                    : 'bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#0B1120]'
                }`}
              >
                {state.tcpRunning ? (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    <span>TCP 리스너 중지</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>TCP 리스너 시작</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#94A3B8] font-mono truncate max-w-[200px]">
                  HTTP: /api/webhook
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(webhookUrl);
                    setCopiedWebhook(true);
                    window.setTimeout(() => setCopiedWebhook(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#CBD5E1] bg-[#162032] border border-[#293548] rounded hover:bg-[#1E293B]"
                >
                  {copiedWebhook ? (
                    <Check className="w-3 h-3 text-[#4ADE80]" />
                  ) : (
                    <ClipboardCopy className="w-3 h-3" />
                  )}
                  <span>{copiedWebhook ? '복사됨' : 'URL 복사'}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Correlation Key Extraction Rule */}
          <section className="border border-[#293548] bg-[#0F172A] rounded-md p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                응답 키(Correlation Key) 추출 기준
              </h2>
              <button
                type="button"
                onClick={handleSaveKeyConfig}
                className="px-3 py-1.5 text-xs font-medium text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded transition-colors"
              >
                {savedConfig ? '적용 완료' : '추출 규칙 적용'}
              </button>
            </div>

            <div className="inline-flex p-0.5 bg-[#162032] border border-[#293548] rounded-md text-xs">
              <button
                type="button"
                onClick={() => setKeyMode('OFFSET')}
                className={`px-3 py-1 rounded ${
                  keyMode === 'OFFSET'
                    ? 'bg-[#1E293B] text-[#38BDF8]'
                    : 'text-[#94A3B8]'
                }`}
              >
                바이트 오프셋 추출
              </button>
              <button
                type="button"
                onClick={() => setKeyMode('JSON_PATH')}
                className={`px-3 py-1 rounded ${
                  keyMode === 'JSON_PATH'
                    ? 'bg-[#1E293B] text-[#38BDF8]'
                    : 'text-[#94A3B8]'
                }`}
              >
                JSON 필드 경로 추출
              </button>
            </div>

            {keyMode === 'OFFSET' ? (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] text-[#94A3B8] mb-1">
                    응답 전문 내 시작 오프셋 (Byte)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={offset}
                    onChange={(e) => setOffset(parseInt(e.target.value, 10) || 0)}
                    className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-1.5 font-mono tabular-nums text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#94A3B8] mb-1">
                    추출 길이 (Byte)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={length}
                    onChange={(e) => setLength(parseInt(e.target.value, 10) || 1)}
                    className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-1.5 font-mono tabular-nums text-white"
                  />
                </div>
              </div>
            ) : (
              <div className="text-xs">
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  JSON 키 경로 (예: guid 또는 header.guid)
                </label>
                <input
                  type="text"
                  value={jsonPath}
                  onChange={(e) => setJsonPath(e.target.value)}
                  className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-1.5 font-mono text-white"
                />
              </div>
            )}
          </section>
        </div>

        {/* Live Async Events Feed */}
        <section className="border border-[#293548] bg-[#0F172A] rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#293548] bg-[#162032]/60 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-white">
              실시간 비동기 응답 수신 내역
            </h2>
            {state.receivedEvents.length > 0 && (
              <button
                type="button"
                onClick={onClearEvents}
                className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-white"
              >
                <Eraser className="w-3 h-3" />
                <span>수신 로그 비우기</span>
              </button>
            )}
          </div>

          {state.receivedEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              수신된 비동기 응답이 없습니다. TCP 리스너를 시작하거나 HTTP
              Webhook(`/api/webhook`)으로 콜백을 수신해 보세요.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#293548]">
              <div className="lg:col-span-5 max-h-80 overflow-y-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-[#0F172A] border-b border-[#293548] text-[11px] text-[#94A3B8]">
                    <tr>
                      <th className="py-2 px-3">수신시각</th>
                      <th className="py-2 px-2">채널</th>
                      <th className="py-2 px-2">추출 키</th>
                      <th className="py-2 px-2 text-right">RTT</th>
                      <th className="py-2 px-3">매칭</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]">
                    {state.receivedEvents.map((ev) => {
                      const isSel = activeEvent?.id === ev.id;
                      return (
                        <tr
                          key={ev.id}
                          onClick={() => {
                            setSelectedEvent(ev);
                            if (ev.linkedResponseModelId) {
                              setInspectModelId(ev.linkedResponseModelId);
                            }
                          }}
                          className={`h-9 cursor-pointer ${
                            isSel ? 'bg-[#38BDF8]/15' : 'hover:bg-[#162032]'
                          }`}
                        >
                          <td className="px-3 font-mono tabular-nums text-[#94A3B8]">
                            {ev.receivedAt.slice(11, 19)}
                          </td>
                          <td className="px-2 font-mono text-[#CBD5E1]">
                            {ev.channel}
                          </td>
                          <td className="px-2 font-mono text-white truncate max-w-[130px]">
                            {ev.extractedKey || '(없음)'}
                          </td>
                          <td className="px-2 text-right font-mono tabular-nums text-[#38BDF8]">
                            {ev.rttMs !== undefined ? `${ev.rttMs}ms` : '-'}
                          </td>
                          <td className="px-3 whitespace-nowrap">
                            {ev.matched ? (
                              <span className="inline-flex items-center gap-1 text-[#4ADE80]">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>매칭됨</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[#FBBF24]">
                                <XCircle className="w-3.5 h-3.5" />
                                <span>미매칭</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="lg:col-span-7 p-4 space-y-4 max-h-80 overflow-y-auto">
                {activeEvent && (
                  <>
                    <div>
                      <div className="text-[11px] text-[#94A3B8] mb-1">
                        수신 원문 ({activeEvent.byteLength}B)
                      </div>
                      <pre className="p-3 bg-[#162032] border border-[#293548] rounded font-mono text-xs text-[#38BDF8] whitespace-pre-wrap break-all">
                        {activeEvent.rawPayload}
                      </pre>
                    </div>
                    <ResponseModelParserPanel
                      rawResponse={activeEvent.rawPayload}
                      encoding={state.encoding}
                      modelId={
                        inspectModelId || activeEvent.linkedResponseModelId
                      }
                      allModels={responseModels}
                      onChangeModelId={setInspectModelId}
                    />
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
