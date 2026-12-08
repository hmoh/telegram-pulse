import { X } from 'lucide-react';
import { useState } from 'react';
import type {
  ProtocolType,
  SyncMode,
  TcpFramingType,
  TransmissionPreset,
} from '../types/sender.ts';
import type { EncodingType } from '../types/telegram.ts';

interface NewPresetModalProps {
  onClose: () => void;
  onCreate: (preset: TransmissionPreset) => void;
}

export function NewPresetModal({ onClose, onCreate }: NewPresetModalProps) {
  const [name, setName] = useState('');
  const [protocol, setProtocol] = useState<ProtocolType>('TCP');
  const [syncMode, setSyncMode] = useState<SyncMode>('SYNC');
  const [host, setHost] = useState('127.0.0.1');
  const [port, setPort] = useState(9200);
  const [httpUrl, setHttpUrl] = useState('http://127.0.0.1:3000/api/mock-target');
  const [framing, setFraming] = useState<TcpFramingType>('LEN_4');
  const [encoding, setEncoding] = useState<EncodingType>('euc-kr');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const created: TransmissionPreset = {
      id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || '신규 전송 프리셋',
      description: `${protocol} ${syncMode === 'SYNC' ? '동기' : '비동기'} 테스트 프리셋`,
      protocol,
      syncMode,
      tcpHost: host.trim() || '127.0.0.1',
      tcpPort: port || 9200,
      tcpFraming: framing,
      includeFramingInLength: false,
      httpUrl: httpUrl.trim() || 'http://127.0.0.1:3000/api/mock-target',
      httpMethod: 'POST',
      httpHeaders: [],
      encoding,
      timeoutMs: 5000,
      payloadTemplate: '',
      dynamicRules: [],
      totLenConfig: {
        enabled: false,
        byteOffset: 0,
        byteLength: 4,
        includeFramingHeader: false,
        targetBodyBytes: 0,
      },
      correlationConfig: {
        requestKeySource: 'OFFSET',
        ruleId: '',
        requestByteOffset: 0,
        requestByteLength: 24,
        responseKeyMode: 'OFFSET',
        responseByteOffset: 0,
        responseByteLength: 24,
        responseJsonPath: 'guid',
      },
      updatedAt: new Date().toISOString(),
    };
    onCreate(created);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-preset-title"
    >
      <div className="w-full max-w-md rounded-lg border border-[#293548] bg-[#0F172A] shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#293548]">
          <h2
            id="new-preset-title"
            className="text-base font-semibold text-white"
          >
            새 전송 프리셋 만들기
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1 text-[#94A3B8] hover:text-white rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div>
            <label className="block text-[#94A3B8] mb-1.5">프리셋 이름</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예: FEP 타행이체 비동기 테스트"
              className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[#94A3B8] mb-1.5">프로토콜</label>
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as ProtocolType)}
                className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 text-white"
              >
                <option value="TCP">TCP 소켓</option>
                <option value="HTTP">HTTP / HTTPS</option>
              </select>
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1.5">전송 방식</label>
              <select
                value={syncMode}
                onChange={(e) => setSyncMode(e.target.value as SyncMode)}
                className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 text-white"
              >
                <option value="SYNC">동기 (Sync)</option>
                <option value="ASYNC">비동기 (Async)</option>
              </select>
            </div>
          </div>

          {protocol === 'TCP' ? (
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-[#94A3B8] mb-1.5">호스트 IP</label>
                <input
                  type="text"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1.5">포트</label>
                <input
                  type="number"
                  value={port}
                  onChange={(e) =>
                    setPort(parseInt(e.target.value, 10) || 9200)
                  }
                  className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 font-mono text-white"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-[#94A3B8] mb-1.5">HTTP URL</label>
              <input
                type="text"
                value={httpUrl}
                onChange={(e) => setHttpUrl(e.target.value)}
                className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 font-mono text-white"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[#94A3B8] mb-1.5">인코딩</label>
              <select
                value={encoding}
                onChange={(e) => setEncoding(e.target.value as EncodingType)}
                className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 text-white"
              >
                <option value="euc-kr">EUC-KR (2B)</option>
                <option value="utf-8">UTF-8</option>
              </select>
            </div>
            {protocol === 'TCP' && (
              <div>
                <label className="block text-[#94A3B8] mb-1.5">
                  TCP 길이 헤더
                </label>
                <select
                  value={framing}
                  onChange={(e) =>
                    setFraming(e.target.value as TcpFramingType)
                  }
                  className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 text-white"
                >
                  <option value="LEN_4">4바이트 헤더</option>
                  <option value="LEN_6">6바이트 헤더</option>
                  <option value="NONE">없음</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#293548]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#CBD5E1] bg-[#162032] border border-[#293548] rounded-md"
            >
              취소
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md"
            >
              프리셋 생성
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
