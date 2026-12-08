import { useEffect, useMemo, useState } from 'react';
import { AsyncListenerView } from './components/AsyncListenerView.tsx';
import { BulkLoadView } from './components/BulkLoadView.tsx';
import { MockAndModelsView } from './components/MockAndModelsView.tsx';
import { NewPresetModal } from './components/NewPresetModal.tsx';
import { PresetSidebar } from './components/PresetSidebar.tsx';
import { SenderTopBar, type WorkspaceTab } from './components/SenderTopBar.tsx';
import { SingleSendWorkbench } from './components/SingleSendWorkbench.tsx';
import type {
  AsyncListenerState,
  AsyncReceivedEvent,
  BulkTestConfig,
  BulkTestProgress,
  MockServerState,
  TcpFramingType,
  TransmissionLogEntry,
  TransmissionPreset,
} from './types/sender.ts';
import type { EncodingType, MessageModel } from './types/telegram.ts';
import {
  loadActivePresetId,
  loadLogs,
  loadPresets,
  loadResponseModels,
  resetPresetsToDefault,
  saveActivePresetId,
  saveLogs,
  savePresets,
  saveResponseModels,
} from './utils/senderStorage.ts';

const INITIAL_LISTENER_STATE: AsyncListenerState = {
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

const INITIAL_MOCK_STATE: MockServerState = {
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

const INITIAL_BULK_PROGRESS: BulkTestProgress = {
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

export default function App() {
  const [presets, setPresets] = useState<TransmissionPreset[]>(() =>
    loadPresets()
  );
  const [activePresetId, setActivePresetId] = useState<string>(() =>
    loadActivePresetId(loadPresets())
  );
  const [logs, setLogs] = useState<TransmissionLogEntry[]>(() => loadLogs());
  const [responseModels, setResponseModels] = useState<MessageModel[]>(() =>
    loadResponseModels()
  );

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('send');
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  const [listenerState, setListenerState] = useState<AsyncListenerState>(
    INITIAL_LISTENER_STATE
  );
  const [mockState, setMockState] = useState<MockServerState>(INITIAL_MOCK_STATE);
  const [bulkProgress, setBulkProgress] = useState<BulkTestProgress>(
    INITIAL_BULK_PROGRESS
  );

  const [banner, setBanner] = useState<{
    text: string;
    tone: 'info' | 'error';
  } | null>(null);

  const activePreset = useMemo(
    () => presets.find((p) => p.id === activePresetId) ?? presets[0],
    [presets, activePresetId]
  );

  const showBanner = (text: string, tone: 'info' | 'error' = 'info') => {
    setBanner({ text, tone });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  };

  useEffect(() => {
    savePresets(presets);
  }, [presets]);

  useEffect(() => {
    if (activePreset?.id) saveActivePresetId(activePreset.id);
  }, [activePreset?.id]);

  useEffect(() => {
    saveLogs(logs);
  }, [logs]);

  useEffect(() => {
    saveResponseModels(responseModels);
  }, [responseModels]);

  // Connect to Server-Sent Events stream for real-time Async responses, Mock hits, and Bulk load updates
  useEffect(() => {
    const es = new EventSource('/api/events');

    es.addEventListener('listener:state', (e) => {
      const data = JSON.parse((e as MessageEvent).data) as AsyncListenerState;
      setListenerState(data);
    });

    es.addEventListener('mock:state', (e) => {
      const data = JSON.parse((e as MessageEvent).data) as MockServerState;
      setMockState(data);
    });

    es.addEventListener('bulk:progress', (e) => {
      const data = JSON.parse((e as MessageEvent).data) as BulkTestProgress;
      setBulkProgress(data);
    });

    es.addEventListener('async:matched', (e) => {
      const evt = JSON.parse((e as MessageEvent).data) as AsyncReceivedEvent;
      if (evt.matchedLogId) {
        setLogs((prev) =>
          prev.map((log) =>
            log.id === evt.matchedLogId
              ? {
                  ...log,
                  status: 'MATCHED',
                  responseRaw: evt.rawPayload,
                  responseBytes: evt.byteLength,
                  rttMs: evt.rttMs,
                  matchedAt: evt.receivedAt,
                }
              : log
          )
        );
      }
    });

    es.addEventListener('async:timeout', (e) => {
      const info = JSON.parse((e as MessageEvent).data) as { logId: string };
      setLogs((prev) =>
        prev.map((log) =>
          log.id === info.logId && log.status === 'PENDING'
            ? {
                ...log,
                status: 'TIMEOUT',
                errorMessage: '비동기 응답 대기 시간 초과',
              }
            : log
        )
      );
    });

    return () => {
      es.close();
    };
  }, []);

  const handleUpdatePreset = (updated: TransmissionPreset) => {
    setPresets((prev) =>
      prev.map((p) =>
        p.id === updated.id
          ? { ...updated, updatedAt: new Date().toISOString() }
          : p
      )
    );
  };

  const handleSendOnce = async (
    presetToSend: TransmissionPreset
  ): Promise<TransmissionLogEntry | null> => {
    try {
      const res = await fetch('/api/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preset: presetToSend }),
      });
      const data = (await res.json()) as TransmissionLogEntry & {
        error?: string;
      };
      if (!res.ok) {
        showBanner(data.error || '전송 요청에 실패했습니다.', 'error');
        return null;
      }
      setLogs((prev) => [data, ...prev].slice(0, 100));
      return data;
    } catch (err) {
      showBanner(
        err instanceof Error ? err.message : '서버 통신 오류가 발생했습니다.',
        'error'
      );
      return null;
    }
  };

  const handleStartListener = async (
    port: number,
    framing: TcpFramingType,
    encoding: EncodingType
  ) => {
    const res = await fetch('/api/listener/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ port, framing, encoding }),
    });
    const data = await res.json();
    if (!res.ok) {
      showBanner(data.error || 'TCP 리스너 시작 실패', 'error');
      return;
    }
    setListenerState(data);
    showBanner(`비동기 TCP 리스너가 ${port}번 포트에서 대기 중입니다.`);
  };

  const handleStopListener = async () => {
    const res = await fetch('/api/listener/stop', { method: 'POST' });
    setListenerState(await res.json());
    showBanner('TCP 리스너가 중지되었습니다.');
  };

  const handleSaveListenerConfig = async (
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
  ) => {
    const res = await fetch('/api/listener/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    setListenerState(await res.json());
  };

  const handleClearListenerEvents = async () => {
    const res = await fetch('/api/listener/clear', { method: 'POST' });
    setListenerState(await res.json());
  };

  const handleStartMockTcp = async (
    port: number,
    framing: TcpFramingType,
    encoding: EncodingType
  ) => {
    const res = await fetch('/api/mock/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ port, framing, encoding }),
    });
    const data = await res.json();
    if (!res.ok) {
      showBanner(data.error || 'Mock TCP 서버 시작 실패', 'error');
      return;
    }
    setMockState(data);
    showBanner(`내장 Mock TCP 서버가 ${port}번 포트에서 시작되었습니다.`);
  };

  const handleStopMockTcp = async () => {
    const res = await fetch('/api/mock/stop', { method: 'POST' });
    setMockState(await res.json());
    showBanner('Mock TCP 서버가 중지되었습니다.');
  };

  const handleUpdateMockConfig = async (
    patch: Partial<Omit<MockServerState, 'tcpRunning' | 'handledCount' | 'logs'>>
  ) => {
    const res = await fetch('/api/mock/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    setMockState(await res.json());
  };

  const handleClearMockLogs = async () => {
    const res = await fetch('/api/mock/clear', { method: 'POST' });
    setMockState(await res.json());
  };

  const handleStartBulk = async (
    presetToRun: TransmissionPreset,
    config: BulkTestConfig
  ) => {
    const res = await fetch('/api/bulk/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preset: presetToRun, config }),
    });
    const data = await res.json();
    if (!res.ok) {
      showBanner(data.error || '대량 전송 시작 실패', 'error');
      return;
    }
    setBulkProgress(data);
  };

  const handleAbortBulk = async () => {
    const res = await fetch('/api/bulk/abort', { method: 'POST' });
    setBulkProgress(await res.json());
  };

  const handleDuplicatePreset = (id: string) => {
    const src = presets.find((p) => p.id === id);
    if (!src) return;
    const cloned: TransmissionPreset = {
      ...src,
      id: `preset_${Date.now()}`,
      name: `${src.name} (복사본)`,
      updatedAt: new Date().toISOString(),
    };
    setPresets((prev) => [...prev, cloned]);
    setActivePresetId(cloned.id);
    showBanner(`'${cloned.name}' 프리셋이 복제되었습니다.`);
  };

  const handleDeletePreset = (id: string) => {
    if (presets.length <= 1) return;
    const remaining = presets.filter((p) => p.id !== id);
    setPresets(remaining);
    if (activePresetId === id) {
      setActivePresetId(remaining[0].id);
    }
    showBanner('프리셋이 삭제되었습니다.');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(presets, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `telegram-pulse-presets-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showBanner('전체 전송 프리셋을 JSON 파일로 내보냈습니다.');
  };

  const handleImportJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed) || parsed.length === 0) {
        showBanner('유효한 프리셋 JSON 파일이 아닙니다.', 'error');
        return;
      }
      const valid = parsed.filter(
        (item): item is TransmissionPreset =>
          item && typeof item.id === 'string' && typeof item.name === 'string'
      );
      if (valid.length === 0) {
        showBanner('가져올 수 있는 프리셋이 없습니다.', 'error');
        return;
      }
      setPresets(valid);
      setActivePresetId(valid[0].id);
      showBanner(`${valid.length}개의 프리셋을 복원했습니다.`);
    } catch {
      showBanner('JSON 파일을 읽는 중 오류가 발생했습니다.', 'error');
    }
  };

  const handleImportResponseModels = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed) || parsed.length === 0) {
        showBanner('유효한 TelegramLens 모델 JSON이 아닙니다.', 'error');
        return;
      }
      const valid = parsed.filter(
        (m): m is MessageModel =>
          m &&
          typeof m.id === 'string' &&
          typeof m.name === 'string' &&
          Array.isArray(m.fields)
      );
      if (valid.length === 0) {
        showBanner('가져올 수 있는 메시지 모델이 없습니다.', 'error');
        return;
      }
      setResponseModels((prev) => {
        const map = new Map(prev.map((m) => [m.id, m]));
        for (const m of valid) map.set(m.id, m);
        return Array.from(map.values());
      });
      showBanner(`${valid.length}개의 응답 파싱 모델을 불러왔습니다.`);
    } catch {
      showBanner('모델 JSON 파일을 읽는 중 오류가 발생했습니다.', 'error');
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#0B1120] text-[#E2E8F0]">
      <SenderTopBar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onCreatePreset={() => setIsNewModalOpen(true)}
        listenerRunning={listenerState.tcpRunning}
        pendingCount={listenerState.pendingCount}
      />

      {banner && (
        <div
          role="status"
          className={`px-6 py-2 text-xs font-medium border-b shrink-0 ${
            banner.tone === 'error'
              ? 'bg-[#DC2626]/15 border-[#DC2626]/40 text-[#FCA5A5]'
              : 'bg-[#38BDF8]/10 border-[#38BDF8]/30 text-[#7DD3FC]'
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <PresetSidebar
          presets={presets}
          activePresetId={activePreset?.id ?? ''}
          onSelectPreset={setActivePresetId}
          onDuplicatePreset={handleDuplicatePreset}
          onDeletePreset={handleDeletePreset}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onResetDefaults={() => {
            const def = resetPresetsToDefault();
            setPresets(def);
            setActivePresetId(def[0].id);
            showBanner('기본 전송 프리셋으로 초기화되었습니다.');
          }}
        />

        {activePreset && activeTab === 'send' && (
          <SingleSendWorkbench
            preset={activePreset}
            onUpdatePreset={handleUpdatePreset}
            logs={logs}
            onSendOnce={handleSendOnce}
            onClearLogs={() => setLogs([])}
            responseModels={responseModels}
            mockState={mockState}
            listenerState={listenerState}
            onQuickStartMock={() =>
              void handleStartMockTcp(
                mockState.tcpPort,
                activePreset.tcpFraming,
                activePreset.encoding
              )
            }
            onQuickStartListener={() =>
              void handleStartListener(
                listenerState.tcpPort,
                activePreset.tcpFraming,
                activePreset.encoding
              )
            }
          />
        )}

        {activeTab === 'listener' && (
          <AsyncListenerView
            state={listenerState}
            responseModels={responseModels}
            onStartTcp={handleStartListener}
            onStopTcp={handleStopListener}
            onSaveConfig={handleSaveListenerConfig}
            onClearEvents={handleClearListenerEvents}
          />
        )}

        {activePreset && activeTab === 'bulk' && (
          <BulkLoadView
            preset={activePreset}
            progress={bulkProgress}
            onStartBulk={handleStartBulk}
            onAbortBulk={handleAbortBulk}
          />
        )}

        {activeTab === 'mock' && (
          <MockAndModelsView
            mockState={mockState}
            responseModels={responseModels}
            onStartMockTcp={handleStartMockTcp}
            onStopMockTcp={handleStopMockTcp}
            onUpdateMockConfig={handleUpdateMockConfig}
            onClearMockLogs={handleClearMockLogs}
            onImportResponseModels={handleImportResponseModels}
          />
        )}
      </div>

      {isNewModalOpen && (
        <NewPresetModal
          onClose={() => setIsNewModalOpen(false)}
          onCreate={(created) => {
            setPresets((prev) => [...prev, created]);
            setActivePresetId(created.id);
            setIsNewModalOpen(false);
            setActiveTab('send');
            showBanner(`'${created.name}' 프리셋이 생성되었습니다.`);
          }}
        />
      )}
    </div>
  );
}
