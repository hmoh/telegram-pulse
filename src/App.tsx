import { useCallback, useEffect, useMemo, useState } from 'react';
import { AsyncListenerView } from './components/AsyncListenerView.tsx';
import { BulkLoadView } from './components/BulkLoadView.tsx';
import { MockAndModelsView } from './components/MockAndModelsView.tsx';
import { PresetSidebar } from './components/PresetSidebar.tsx';
import { SenderTopBar, type PulseTab } from './components/SenderTopBar.tsx';
import { SingleSendWorkbench } from './components/SingleSendWorkbench.tsx';
import { SAMPLE_MODELS } from './data/sampleModels.ts';
import { SAMPLE_PRESETS } from './data/samplePresets.ts';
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
  downloadJson,
  loadStoredHistory,
  loadStoredModels,
  loadStoredPresets,
  saveStoredHistory,
  saveStoredModels,
  saveStoredPresets,
} from './utils/senderStorage.ts';

const INITIAL_LISTENER_STATE: AsyncListenerState = {
  tcpRunning: false,
  tcpPort: 9100,
  tcpFraming: 'LEN_6',
  encoding: 'euc-kr',
  responseKeyMode: 'OFFSET',
  responseByteOffset: 20,
  responseByteLength: 24,
  responseJsonPath: 'header.guid',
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
  delayMs: 300,
  errorCodeValue: 'E999',
  errorOffset: 30,
  asyncCallbackProtocol: 'TCP',
  asyncCallbackHost: '127.0.0.1',
  asyncCallbackPort: 9100,
  asyncCallbackFraming: 'LEN_6',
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

export function App() {
  const [activeTab, setActiveTab] = useState<PulseTab>('single');
  const [presets, setPresets] = useState<TransmissionPreset[]>(() =>
    loadStoredPresets()
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    () => loadStoredPresets()[0]?.id ?? SAMPLE_PRESETS[0].id
  );
  const [history, setHistory] = useState<TransmissionLogEntry[]>(() =>
    loadStoredHistory()
  );
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [models, setModels] = useState<MessageModel[]>(() => loadStoredModels());
  const [sending, setSending] = useState(false);

  const [listenerState, setListenerState] =
    useState<AsyncListenerState>(INITIAL_LISTENER_STATE);
  const [mockState, setMockState] =
    useState<MockServerState>(INITIAL_MOCK_STATE);
  const [bulkProgress, setBulkProgress] =
    useState<BulkTestProgress>(INITIAL_BULK_PROGRESS);

  const selectedPreset = useMemo(
    () => presets.find((p) => p.id === selectedPresetId) ?? presets[0],
    [presets, selectedPresetId]
  );

  // Sync localStorage
  useEffect(() => {
    saveStoredPresets(presets);
  }, [presets]);

  useEffect(() => {
    saveStoredHistory(history);
  }, [history]);

  useEffect(() => {
    saveStoredModels(models);
  }, [models]);

  // Connect SSE for live listener, async correlation, mock logs, and bulk metrics
  useEffect(() => {
    const es = new EventSource('/api/events');

    es.addEventListener('listener:state', (e) => {
      try {
        setListenerState(JSON.parse((e as MessageEvent).data));
      } catch {
        // ignore parse error
      }
    });

    es.addEventListener('mock:state', (e) => {
      try {
        setMockState(JSON.parse((e as MessageEvent).data));
      } catch {
        // ignore
      }
    });

    es.addEventListener('bulk:progress', (e) => {
      try {
        setBulkProgress(JSON.parse((e as MessageEvent).data));
      } catch {
        // ignore
      }
    });

    es.addEventListener('async:matched', (e) => {
      try {
        const evt = JSON.parse((e as MessageEvent).data) as AsyncReceivedEvent;
        if (evt.matchedLogId) {
          setHistory((prev) =>
            prev.map((entry) =>
              entry.id === evt.matchedLogId
                ? {
                    ...entry,
                    status: 'MATCHED',
                    responseRaw: evt.rawPayload,
                    responseBytes: evt.byteLength,
                    rttMs: evt.rttMs,
                    matchedAt: evt.receivedAt,
                  }
                : entry
            )
          );
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('async:timeout', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as { logId: string };
        if (data.logId) {
          setHistory((prev) =>
            prev.map((entry) =>
              entry.id === data.logId && entry.status === 'PENDING'
                ? {
                    ...entry,
                    status: 'TIMEOUT',
                    errorMessage: '비동기 응답 대기 시간 초과',
                  }
                : entry
            )
          );
        }
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
    };
  }, []);

  const handleCreatePreset = () => {
    const newPreset: TransmissionPreset = {
      ...structuredClone(SAMPLE_PRESETS[0]),
      id: `preset_${Date.now()}`,
      name: `새 전송 프리셋 ${presets.length + 1}`,
      description: '사용자 정의 송수신 프리셋',
      updatedAt: new Date().toISOString(),
    };
    setPresets((prev) => [newPreset, ...prev]);
    setSelectedPresetId(newPreset.id);
    setActiveTab('single');
  };

  const handleUpdatePreset = useCallback((updated: TransmissionPreset) => {
    setPresets((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p))
    );
  }, []);

  const handleDeletePreset = (id: string) => {
    setPresets((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (selectedPresetId === id && next[0]) {
        setSelectedPresetId(next[0].id);
      }
      return next;
    });
  };

  const handleImportPresets = (incoming: TransmissionPreset[]) => {
    setPresets((prev) => {
      const map = new Map(prev.map((p) => [p.id, p]));
      for (const item of incoming) {
        map.set(item.id, item);
      }
      return Array.from(map.values());
    });
    if (incoming[0]) {
      setSelectedPresetId(incoming[0].id);
    }
  };

  const handleResetPresets = () => {
    const cloned = structuredClone(SAMPLE_PRESETS);
    setPresets(cloned);
    setSelectedPresetId(cloned[0].id);
  };

  const handleSendSingle = async () => {
    if (!selectedPreset || sending) return;
    setSending(true);
    try {
      const res = await fetch('/api/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preset: selectedPreset }),
      });
      const entry = (await res.json()) as TransmissionLogEntry & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(entry.error || '전송 요청 실패');
      }
      setHistory((prev) => [entry, ...prev.slice(0, 119)]);
      setSelectedLogId(entry.id);
    } catch (err) {
      const fallback: TransmissionLogEntry = {
        id: `tx_err_${Date.now()}`,
        timestamp: new Date().toISOString(),
        presetName: selectedPreset.name,
        protocol: selectedPreset.protocol,
        syncMode: selectedPreset.syncMode,
        encoding: selectedPreset.encoding,
        target:
          selectedPreset.protocol === 'TCP'
            ? `${selectedPreset.tcpHost}:${selectedPreset.tcpPort}`
            : selectedPreset.httpUrl,
        requestRaw: selectedPreset.payloadTemplate,
        requestBytes: 0,
        status: 'ERROR',
        errorMessage:
          err instanceof Error ? err.message : '서버 통신 중 오류 발생',
      };
      setHistory((prev) => [fallback, ...prev.slice(0, 119)]);
      setSelectedLogId(fallback.id);
    } finally {
      setSending(false);
    }
  };

  const postJson = async <T,>(url: string, body?: unknown): Promise<T> => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || '요청 처리 실패');
    }
    return data as T;
  };

  const handleImportModels = (incoming: MessageModel[]) => {
    setModels((prev) => {
      const map = new Map(prev.map((m) => [m.id, m]));
      for (const item of incoming) {
        map.set(item.id, item);
      }
      return Array.from(map.values());
    });
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B1120] text-[#E2E8F0]">
      <SenderTopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onCreatePreset={handleCreatePreset}
      />

      <div className="flex-1 min-h-0 flex">
        <PresetSidebar
          presets={presets}
          selectedId={selectedPreset?.id ?? ''}
          onSelect={setSelectedPresetId}
          onDelete={handleDeletePreset}
          onExportAll={() =>
            downloadJson('telegram-pulse-presets.json', presets)
          }
          onImportPresets={handleImportPresets}
          onResetDefaults={handleResetPresets}
        />

        {activeTab === 'single' && selectedPreset && (
          <SingleSendWorkbench
            preset={selectedPreset}
            onChangePreset={handleUpdatePreset}
            onSendSingle={handleSendSingle}
            sending={sending}
            history={history}
            selectedLogId={selectedLogId}
            onSelectLog={setSelectedLogId}
            onClearHistory={() => {
              setHistory([]);
              setSelectedLogId(null);
            }}
            onExportHistory={() =>
              downloadJson('telegram-pulse-history.json', history)
            }
            models={models}
          />
        )}

        {activeTab === 'async' && (
          <AsyncListenerView
            listenerState={listenerState}
            onStartTcp={async (
              port: number,
              framing: TcpFramingType,
              encoding: EncodingType
            ) => {
              setListenerState(
                await postJson('/api/listener/start', { port, framing, encoding })
              );
            }}
            onStopTcp={async () => {
              setListenerState(await postJson('/api/listener/stop'));
            }}
            onUpdateConfig={async (patch) => {
              setListenerState(await postJson('/api/listener/config', patch));
            }}
            onClearEvents={async () => {
              setListenerState(await postJson('/api/listener/clear'));
            }}
            models={models}
          />
        )}

        {activeTab === 'bulk' && selectedPreset && (
          <BulkLoadView
            preset={selectedPreset}
            progress={bulkProgress}
            onStartBulk={async (config: BulkTestConfig) => {
              setBulkProgress(
                await postJson('/api/bulk/start', {
                  preset: selectedPreset,
                  config,
                })
              );
            }}
            onAbortBulk={async () => {
              setBulkProgress(await postJson('/api/bulk/abort'));
            }}
          />
        )}

        {activeTab === 'mock' && (
          <MockAndModelsView
            mockState={mockState}
            onStartMockTcp={async (
              port: number,
              framing: TcpFramingType,
              encoding: EncodingType
            ) => {
              setMockState(
                await postJson('/api/mock/start', { port, framing, encoding })
              );
            }}
            onStopMockTcp={async () => {
              setMockState(await postJson('/api/mock/stop'));
            }}
            onUpdateMockConfig={async (patch) => {
              setMockState(await postJson('/api/mock/config', patch));
            }}
            onClearMockLogs={async () => {
              setMockState(await postJson('/api/mock/clear'));
            }}
            models={models}
            onImportModels={handleImportModels}
            onExportModels={() =>
              downloadJson('telegram-pulse-models.json', models)
            }
            onResetModels={() => setModels(structuredClone(SAMPLE_MODELS))}
          />
        )}
      </div>
    </div>
  );
}

export default App;
