import { Download, Play, RotateCcw, Square, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  MockBehavior,
  MockServerState,
  TcpFramingType,
} from '../types/sender.ts';
import type { EncodingType, MessageModel } from '../types/telegram.ts';

interface MockAndModelsViewProps {
  mockState: MockServerState;
  onStartMockTcp: (
    port: number,
    framing: TcpFramingType,
    encoding: EncodingType
  ) => Promise<void>;
  onStopMockTcp: () => Promise<void>;
  onUpdateMockConfig: (patch: Partial<MockServerState>) => Promise<void>;
  onClearMockLogs: () => Promise<void>;
  models: MessageModel[];
  onImportModels: (incoming: MessageModel[]) => void;
  onExportModels: () => void;
  onResetModels: () => void;
}

export function MockAndModelsView({
  mockState,
  onStartMockTcp,
  onStopMockTcp,
  onUpdateMockConfig,
  onClearMockLogs,
  models,
  onImportModels,
  onExportModels,
  onResetModels,
}: MockAndModelsViewProps) {
  const [port, setPort] = useState(mockState.tcpPort);
  const [framing, setFraming] = useState<TcpFramingType>(mockState.tcpFraming);
  const [encoding, setEncoding] = useState<EncodingType>(mockState.encoding);
  const [behavior, setBehavior] = useState<MockBehavior>(mockState.behavior);
  const [delayMs, setDelayMs] = useState(mockState.delayMs);
  const [errorCodeValue, setErrorCodeValue] = useState(mockState.errorCodeValue);
  const [errorOffset, setErrorOffset] = useState(mockState.errorOffset);
  const [cbProtocol, setCbProtocol] = useState<'TCP' | 'HTTP'>(
    mockState.asyncCallbackProtocol
  );
  const [cbHost, setCbHost] = useState(mockState.asyncCallbackHost);
  const [cbPort, setCbPort] = useState(mockState.asyncCallbackPort);
  const [cbFraming, setCbFraming] = useState<TcpFramingType>(
    mockState.asyncCallbackFraming
  );
  const [cbHttpUrl, setCbHttpUrl] = useState(mockState.asyncCallbackHttpUrl);
  const [selectedModelId, setSelectedModelId] = useState<string>(
    models[0]?.id ?? ''
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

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
    setCbFraming(mockState.asyncCallbackFraming);
    setCbHttpUrl(mockState.asyncCallbackHttpUrl);
  }, [mockState]);

  const selectedModel =
    models.find((m) => m.id === selectedModelId) ?? models[0] ?? null;

  const handleToggleMockTcp = async () => {
    setErrorMsg(null);
    try {
      if (mockState.tcpRunning) {
        await onStopMockTcp();
      } else {
        await onStartMockTcp(port, framing, encoding);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Mock TCP 제어 오류');
    }
  };

  const handleSaveBehavior = async () => {
    await onUpdateMockConfig({
      encoding,
      behavior,
      delayMs,
      errorCodeValue,
      errorOffset,
      asyncCallbackProtocol: cbProtocol,
      asyncCallbackHost: cbHost,
      asyncCallbackPort: cbPort,
      asyncCallbackFraming: cbFraming,
      asyncCallbackHttpUrl: cbHttpUrl,
    });
  };

  const handleModelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      const valid = arr.filter(
        (m): m is MessageModel =>
          m && typeof m.id === 'string' && Array.isArray(m.fields)
      );
      if (valid.length > 0) {
        onImportModels(valid);
        setSelectedModelId(valid[0].id);
      }
    } catch {
      // ignore invalid JSON
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
      {/* Built-in Mock Server Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-6 bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-semibold text-white">
                내장 Mock 테스트 수신 서버
              </h2>
              <p className="text-[11px] font-mono text-[#94A3B8] mt-0.5">
                TCP {mockState.tcpRunning ? `:${mockState.tcpPort} 가동 중` : '중지'} ·
                HTTP /api/mock-target · 누적 처리 {mockState.handledCount}건
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleMockTcp}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold ${
                mockState.tcpRunning
                  ? 'bg-[#F87171]/15 text-[#F87171] border border-[#F87171]/40'
                  : 'bg-[#38BDF8] text-[#0B1120]'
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
          </div>

          {errorMsg && (
            <div className="text-xs text-[#FCA5A5] bg-[#F87171]/10 border border-[#F87171]/40 rounded px-3 py-2">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">
                Mock TCP 포트
              </label>
              <input
                type="number"
                value={port}
                onChange={(e) => setPort(Number(e.target.value) || 9200)}
                className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">
                프레이밍 헤더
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
                인코딩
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

          <div className="pt-2 border-t border-[#293548] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                응답 동작 모드
              </span>
              <button
                type="button"
                onClick={handleSaveBehavior}
                className="px-3 py-1 rounded text-xs font-medium bg-[#162032] border border-[#293548] text-[#38BDF8] hover:border-[#38BDF8]"
              >
                동작 설정 저장
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  시뮬레이션 동작
                </label>
                <select
                  value={behavior}
                  onChange={(e) => setBehavior(e.target.value as MockBehavior)}
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="ECHO">즉시 Echo (원문 반송)</option>
                  <option value="DELAY">지연 후 Echo (Delay)</option>
                  <option value="ERROR_CODE">오류 응답코드 치환</option>
                  <option value="ASYNC_CALLBACK">비동기 콜백 재전송</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  지연 시간 (ms)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30000}
                  value={delayMs}
                  onChange={(e) => setDelayMs(Number(e.target.value) || 0)}
                  className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white"
                />
              </div>
            </div>

            {behavior === 'ERROR_CODE' && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#94A3B8] mb-1">
                    치환 오프셋(B)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={errorOffset}
                    onChange={(e) => setErrorOffset(Number(e.target.value) || 0)}
                    className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#94A3B8] mb-1">
                    응답코드 문자열
                  </label>
                  <input
                    type="text"
                    value={errorCodeValue}
                    onChange={(e) => setErrorCodeValue(e.target.value)}
                    className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono text-white"
                  />
                </div>
              </div>
            )}

            {behavior === 'ASYNC_CALLBACK' && (
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-3">
                  <label className="block text-[10px] text-[#94A3B8] mb-1">
                    콜백 채널
                  </label>
                  <select
                    value={cbProtocol}
                    onChange={(e) =>
                      setCbProtocol(e.target.value as 'TCP' | 'HTTP')
                    }
                    className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs text-white"
                  >
                    <option value="TCP">TCP</option>
                    <option value="HTTP">HTTP</option>
                  </select>
                </div>
                {cbProtocol === 'TCP' ? (
                  <>
                    <div className="col-span-4">
                      <label className="block text-[10px] text-[#94A3B8] mb-1">
                        콜백 호스트
                      </label>
                      <input
                        type="text"
                        value={cbHost}
                        onChange={(e) => setCbHost(e.target.value)}
                        className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-white"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[10px] text-[#94A3B8] mb-1">
                        포트
                      </label>
                      <input
                        type="number"
                        value={cbPort}
                        onChange={(e) => setCbPort(Number(e.target.value) || 9100)}
                        className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-white"
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[10px] text-[#94A3B8] mb-1">
                        프레이밍
                      </label>
                      <select
                        value={cbFraming}
                        onChange={(e) =>
                          setCbFraming(e.target.value as TcpFramingType)
                        }
                        className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs text-white"
                      >
                        <option value="NONE">NONE</option>
                        <option value="LEN_4">LEN_4</option>
                        <option value="LEN_6">LEN_6</option>
                      </select>
                    </div>
                  </>
                ) : (
                  <div className="col-span-9">
                    <label className="block text-[10px] text-[#94A3B8] mb-1">
                      HTTP Webhook URL
                    </label>
                    <input
                      type="text"
                      value={cbHttpUrl}
                      onChange={(e) => setCbHttpUrl(e.target.value)}
                      className="w-full bg-[#162032] border border-[#293548] rounded px-2 py-1 text-xs font-mono text-white"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Mock Hit Logs */}
        <section className="xl:col-span-6 bg-[#0F172A] border border-[#293548] rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#293548] flex items-center justify-between">
            <span className="text-xs font-semibold text-white">
              Mock 서버 수신 로그 ({mockState.logs.length})
            </span>
            <button
              type="button"
              onClick={onClearMockLogs}
              className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F87171]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>비우기</span>
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#162032] border-b border-[#293548] text-[11px] text-[#94A3B8] sticky top-0">
                <tr>
                  <th className="py-2 px-3">시각</th>
                  <th className="py-2 px-3">프로토콜</th>
                  <th className="py-2 px-3 text-right">바이트</th>
                  <th className="py-2 px-3">동작</th>
                  <th className="py-2 px-3">요약</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {mockState.logs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center text-xs text-[#64748B]"
                    >
                      아직 Mock 서버에 수신된 테스트 요청이 없습니다.
                    </td>
                  </tr>
                ) : (
                  mockState.logs.map((log) => (
                    <tr key={log.id} className="h-9 hover:bg-[#162032]/60">
                      <td className="px-3 font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleTimeString('ko-KR', {
                          hour12: false,
                        })}
                      </td>
                      <td className="px-3 font-mono text-[#38BDF8]">
                        {log.protocol}
                      </td>
                      <td className="px-3 text-right font-mono tabular-nums text-[#CBD5E1]">
                        {log.byteLength}B
                      </td>
                      <td className="px-3 font-mono text-[#CBD5E1]">
                        {log.behavior}
                      </td>
                      <td className="px-3 font-mono text-[#94A3B8] truncate max-w-[220px]">
                        {log.preview}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Response Parsing Message Models Management */}
      <section className="bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xs font-semibold text-white">
              응답 전문 파싱 모델 ({models.length})
            </h2>
            <p className="text-[11px] text-[#94A3B8] mt-0.5">
              JSON 형식의 전문 모델 정의를 가져와 단건 송신 및 비동기 콜백 응답의
              필드·바이트를 즉시 검증할 수 있습니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs bg-[#162032] border border-[#293548] text-[#38BDF8] hover:border-[#38BDF8]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>모델 JSON 가져오기</span>
            </button>
            <button
              type="button"
              onClick={onExportModels}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs bg-[#162032] border border-[#293548] text-[#CBD5E1] hover:text-white"
            >
              <Download className="w-3.5 h-3.5" />
              <span>전체 내보내기</span>
            </button>
            <button
              type="button"
              onClick={onResetModels}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs bg-[#162032] border border-[#293548] text-[#94A3B8] hover:text-white"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>기본값</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              onChange={handleModelUpload}
              className="hidden"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-1.5 max-h-72 overflow-y-auto">
            {models.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedModelId(m.id)}
                className={`w-full text-left px-3 py-2 rounded border transition-colors ${
                  selectedModel?.id === m.id
                    ? 'bg-[#162032] border-[#38BDF8]/60 text-white'
                    : 'bg-[#162032]/40 border-[#293548] text-[#CBD5E1] hover:bg-[#162032]'
                }`}
              >
                <div className="text-xs font-medium">{m.name}</div>
                <div className="text-[11px] font-mono text-[#94A3B8] mt-0.5">
                  {m.code} · {m.category} · {m.fields.length} 필드
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 border border-[#293548] rounded overflow-x-auto max-h-72">
            {selectedModel && (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#162032] border-b border-[#293548] text-[11px] text-[#94A3B8] sticky top-0">
                  <tr>
                    <th className="py-2 px-3">필드 ID</th>
                    <th className="py-2 px-3">필드명</th>
                    <th className="py-2 px-3">타입</th>
                    <th className="py-2 px-3 text-right">길이(B)</th>
                    <th className="py-2 px-3">반복/설명</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]">
                  {selectedModel.fields.map((f) => (
                    <tr key={f.id} className="h-8">
                      <td className="px-3 font-mono text-white">{f.fieldId}</td>
                      <td className="px-3 text-[#CBD5E1]">{f.label}</td>
                      <td className="px-3 font-mono text-[#38BDF8]">{f.type}</td>
                      <td className="px-3 text-right font-mono tabular-nums text-[#CBD5E1]">
                        {f.length}
                      </td>
                      <td className="px-3 text-[#94A3B8] truncate max-w-[180px]">
                        {f.occursMode !== 'NONE'
                          ? `OCCURS(${f.occursValue || f.occursMode})`
                          : f.description || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
