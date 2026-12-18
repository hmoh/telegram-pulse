import { Copy, Play, Square, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AsyncListenerState,
  AsyncReceivedEvent,
  TcpFramingType,
} from '../types/sender.ts';
import type { EncodingType, MessageModel } from '../types/telegram.ts';
import { ResponseModelParserPanel } from './ResponseModelParserPanel.tsx';

interface AsyncListenerViewProps {
  listenerState: AsyncListenerState;
  onStartTcp: (port: number, framing: TcpFramingType, encoding: EncodingType) => Promise<void>;
  onStopTcp: () => Promise<void>;
  onUpdateConfig: (patch: Partial<AsyncListenerState>) => Promise<void>;
  onClearEvents: () => Promise<void>;
  models: MessageModel[];
}

export function AsyncListenerView({
  listenerState,
  onStartTcp,
  onStopTcp,
  onUpdateConfig,
  onClearEvents,
  models,
}: AsyncListenerViewProps) {
  const [port, setPort] = useState(listenerState.tcpPort);
  const [framing, setFraming] = useState<TcpFramingType>(listenerState.tcpFraming);
  const [encoding, setEncoding] = useState<EncodingType>(listenerState.encoding);
  const [responseKeyMode, setResponseKeyMode] = useState<'OFFSET' | 'JSON_PATH'>(
    listenerState.responseKeyMode
  );
  const [offset, setOffset] = useState(listenerState.responseByteOffset);
  const [length, setLength] = useState(listenerState.responseByteLength);
  const [jsonPath, setJsonPath] = useState(listenerState.responseJsonPath);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [inspectModelId, setInspectModelId] = useState<string>('hdr_mca_std');
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setPort(listenerState.tcpPort);
    setFraming(listenerState.tcpFraming);
    setEncoding(listenerState.encoding);
    setResponseKeyMode(listenerState.responseKeyMode);
    setOffset(listenerState.responseByteOffset);
    setLength(listenerState.responseByteLength);
    setJsonPath(listenerState.responseJsonPath);
  }, [listenerState]);

  const webhookUrl = `${window.location.origin}/api/webhook`;

  const selectedEvent: AsyncReceivedEvent | null =
    listenerState.receivedEvents.find((e) => e.id === selectedEventId) ??
    listenerState.receivedEvents[0] ??
    null;

  const handleToggleTcp = async () => {
    setErrorMsg(null);
    try {
      if (listenerState.tcpRunning) {
        await onStopTcp();
      } else {
        await onStartTcp(port, framing, encoding);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '리스너 제어 오류');
    }
  };

  const handleSaveCorrelation = async () => {
    await onUpdateConfig({
      encoding,
      responseKeyMode,
      responseByteOffset: offset,
      responseByteLength: length,
      responseJsonPath: jsonPath,
    });
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#0F172A] border border-[#293548] rounded-md p-3.5">
          <div className="text-[11px] text-[#94A3B8]">TCP 비동기 리스너</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-white">
            {listenerState.tcpRunning ? `:${listenerState.tcpPort} 수신 중` : '중지됨'}
          </div>
        </div>
        <div className="bg-[#0F172A] border border-[#293548] rounded-md p-3.5">
          <div className="text-[11px] text-[#94A3B8]">매칭 대기 요청</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-[#FBBF24]">
            {listenerState.pendingCount}건
          </div>
        </div>
        <div className="bg-[#0F172A] border border-[#293548] rounded-md p-3.5">
          <div className="text-[11px] text-[#94A3B8]">상관 매칭 완료</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-[#4ADE80]">
            {listenerState.matchedCount}건
          </div>
        </div>
        <div className="bg-[#0F172A] border border-[#293548] rounded-md p-3.5">
          <div className="text-[11px] text-[#94A3B8]">수신 콜백 누적</div>
          <div className="mt-1 text-base font-bold font-mono tabular-nums text-[#38BDF8]">
            {listenerState.receivedEvents.length}건
          </div>
        </div>
      </div>

      {/* Listener & Webhook Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section className="bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-white">
              TCP 비동기 콜백 서버 제어
            </h2>
            <button
              type="button"
              onClick={handleToggleTcp}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                listenerState.tcpRunning
                  ? 'bg-[#F87171]/15 text-[#F87171] border border-[#F87171]/40 hover:bg-[#F87171]/25'
                  : 'bg-[#38BDF8] text-[#0B1120] hover:bg-[#7DD3FC]'
              }`}
            >
              {listenerState.tcpRunning ? (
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
          </div>

          {errorMsg && (
            <div className="text-xs text-[#FCA5A5] bg-[#F87171]/10 border border-[#F87171]/40 rounded px-3 py-2">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">
                수신 포트 (4000~65000)
              </label>
              <input
                type="number"
                value={port}
                onChange={(e) => setPort(Number(e.target.value) || 9100)}
                className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">
                길이 헤더 프레이밍
              </label>
              <select
                value={framing}
                onChange={(e) => setFraming(e.target.value as TcpFramingType)}
                className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white"
              >
                <option value="NONE">없음 (Raw)</option>
                <option value="LEN_4">4B ASCII 길이</option>
                <option value="LEN_6">6B ASCII 길이</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">
                디코딩 인코딩
              </label>
              <select
                value={encoding}
                onChange={(e) => setEncoding(e.target.value as EncodingType)}
                className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white"
              >
                <option value="euc-kr">EUC-KR (CP949)</option>
                <option value="utf-8">UTF-8</option>
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-[#293548] space-y-1.5">
            <div className="text-[11px] text-[#94A3B8]">
              내장 HTTP Webhook 비동기 콜백 URL
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono text-[#38BDF8] truncate">
                {webhookUrl}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(webhookUrl);
                  setCopiedWebhook(true);
                  setTimeout(() => setCopiedWebhook(false), 1200);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#162032] border border-[#293548] text-xs text-[#CBD5E1] hover:text-white"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedWebhook ? '복사됨' : 'URL 복사'}</span>
              </button>
            </div>
          </div>
        </section>

        <section className="bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-white">
              응답 전문 Correlation Key 추출 규칙
            </h2>
            <button
              type="button"
              onClick={handleSaveCorrelation}
              className="px-3 py-1 rounded text-xs font-medium bg-[#162032] border border-[#293548] text-[#38BDF8] hover:border-[#38BDF8]"
            >
              추출 규칙 적용
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">
                추출 방식
              </label>
              <select
                value={responseKeyMode}
                onChange={(e) =>
                  setResponseKeyMode(e.target.value as 'OFFSET' | 'JSON_PATH')
                }
                className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white"
              >
                <option value="OFFSET">바이트 오프셋</option>
                <option value="JSON_PATH">JSON Path</option>
              </select>
            </div>

            {responseKeyMode === 'OFFSET' ? (
              <>
                <div>
                  <label className="block text-[11px] text-[#94A3B8] mb-1">
                    시작 오프셋(B)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={offset}
                    onChange={(e) => setOffset(Number(e.target.value) || 0)}
                    className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#94A3B8] mb-1">
                    추출 길이(B)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={length}
                    onChange={(e) =>
                      setLength(Math.max(1, Number(e.target.value) || 24))
                    }
                    className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white"
                  />
                </div>
              </>
            ) : (
              <div className="col-span-2">
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  JSON Path (예: header.guid)
                </label>
                <input
                  type="text"
                  value={jsonPath}
                  onChange={(e) => setJsonPath(e.target.value)}
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono text-white"
                />
              </div>
            )}
          </div>

          <p className="text-xs text-[#94A3B8] leading-relaxed">
            비동기 전송 실행 시 등록된 요청 상관키와 수신 콜백 전문에서 추출한
            상관키가 일치하면 즉시 <span className="text-[#4ADE80]">매칭완료</span>
            로 전환되고 왕복 지연(ms)이 기록됩니다.
          </p>
        </section>
      </div>

      {/* Live Received Async Events & Parser */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-5 bg-[#0F172A] border border-[#293548] rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#293548] flex items-center justify-between">
            <span className="text-xs font-semibold text-white">
              실시간 수신 콜백 ({listenerState.receivedEvents.length})
            </span>
            <button
              type="button"
              onClick={onClearEvents}
              className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F87171]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>비우기</span>
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#162032] border-b border-[#293548] text-[11px] text-[#94A3B8] sticky top-0">
                <tr>
                  <th className="py-2 px-3">수신시각</th>
                  <th className="py-2 px-3">채널</th>
                  <th className="py-2 px-3">추출 상관키</th>
                  <th className="py-2 px-3 text-right">RTT</th>
                  <th className="py-2 px-3">결과</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {listenerState.receivedEvents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center text-xs text-[#64748B]"
                    >
                      아직 수신된 비동기 콜백이 없습니다.
                    </td>
                  </tr>
                ) : (
                  listenerState.receivedEvents.map((evt) => {
                    const active = selectedEvent?.id === evt.id;
                    return (
                      <tr
                        key={evt.id}
                        onClick={() => setSelectedEventId(evt.id)}
                        className={`h-9 cursor-pointer ${
                          active ? 'bg-[#162032]' : 'hover:bg-[#162032]/60'
                        }`}
                      >
                        <td className="px-3 font-mono tabular-nums text-[#94A3B8]">
                          {new Date(evt.receivedAt).toLocaleTimeString('ko-KR', {
                            hour12: false,
                          })}
                        </td>
                        <td className="px-3 font-mono text-[#CBD5E1]">
                          {evt.channel}
                        </td>
                        <td className="px-3 font-mono text-[#38BDF8] truncate max-w-[140px]">
                          {evt.extractedKey || '-'}
                        </td>
                        <td className="px-3 text-right font-mono tabular-nums text-[#94A3B8]">
                          {evt.rttMs !== undefined ? `${evt.rttMs}ms` : '-'}
                        </td>
                        <td className="px-3">
                          <span
                            className={
                              evt.matched ? 'text-[#4ADE80]' : 'text-[#94A3B8]'
                            }
                          >
                            {evt.matched ? '매칭성공' : '미매칭'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-7 bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-3">
          <div className="text-xs font-semibold text-white">
            선택된 콜백 전문 상세 파싱
          </div>
          {!selectedEvent ? (
            <div className="border border-[#293548] bg-[#162032]/40 rounded p-6 text-center text-xs text-[#94A3B8]">
              좌측 테이블에서 수신 이벤트를 선택하면 전문 원문과 필드 파싱 결과를
              확인할 수 있습니다.
            </div>
          ) : (
            <div className="space-y-3">
              <pre className="bg-[#162032] border border-[#293548] rounded p-3 text-xs font-mono text-[#E2E8F0] overflow-x-auto whitespace-pre-wrap break-all max-h-32">
                {selectedEvent.rawPayload}
              </pre>
              <ResponseModelParserPanel
                rawResponse={selectedEvent.rawPayload}
                encoding={listenerState.encoding}
                modelId={selectedEvent.linkedResponseModelId || inspectModelId}
                allModels={models}
                onChangeModelId={setInspectModelId}
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
