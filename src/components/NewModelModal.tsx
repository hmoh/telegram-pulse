import { X } from 'lucide-react';
import { useState } from 'react';
import type { EncodingType, MessageModel } from '../types/telegram';

interface NewModelModalProps {
  commonHeaders: MessageModel[];
  onClose: () => void;
  onCreate: (model: MessageModel, initialMode: 'blank' | 'excel') => void;
}

export function NewModelModal({
  commonHeaders,
  onClose,
  onCreate,
}: NewModelModalProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState<'MCA' | 'FEP' | 'COMMON'>('MCA');
  const [isCommonHeader, setIsCommonHeader] = useState(false);
  const [linkedHeaderId, setLinkedHeaderId] = useState('');
  const [defaultEncoding, setDefaultEncoding] =
    useState<EncodingType>('euc-kr');
  const [startMode, setStartMode] = useState<'blank' | 'excel'>('excel');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim() || '신규 전문 모델';
    const trimmedCode = code.trim() || `TR_${Date.now().toString().slice(-4)}`;
    const newModel: MessageModel = {
      id: `mdl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      code: trimmedCode,
      category: isCommonHeader ? 'COMMON' : category,
      isCommonHeader,
      linkedHeaderId:
        !isCommonHeader && linkedHeaderId ? linkedHeaderId : undefined,
      defaultEncoding,
      fields: [],
      samplePayload: '',
      updatedAt: new Date().toISOString(),
    };
    onCreate(newModel, startMode);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-model-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-[#293548] bg-[#0F172A] shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#293548]">
          <h2
            id="new-model-title"
            className="text-base font-semibold text-white"
          >
            새 전문 모델 만들기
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                모델명
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="예: FEP 가상계좌 입금통지 전문"
                className="w-full bg-[#162032] border border-[#293548] rounded-md px-3 py-2 text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                거래 / 전문 코드
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="예: FEP_VAC_0200"
                className="w-full bg-[#162032] border border-[#293548] rounded-md px-3 py-2 text-sm font-mono text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                업무 구분
              </label>
              <select
                value={isCommonHeader ? 'COMMON' : category}
                onChange={(e) => {
                  const val = e.target.value as 'MCA' | 'FEP' | 'COMMON';
                  setCategory(val);
                  setIsCommonHeader(val === 'COMMON');
                }}
                className="w-full bg-[#162032] border border-[#293548] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#38BDF8]"
              >
                <option value="MCA">MCA (채널계)</option>
                <option value="FEP">FEP (대외계)</option>
                <option value="COMMON">공통부 헤더 템플릿</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                기본 인코딩
              </label>
              <select
                value={defaultEncoding}
                onChange={(e) =>
                  setDefaultEncoding(e.target.value as EncodingType)
                }
                className="w-full bg-[#162032] border border-[#293548] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#38BDF8]"
              >
                <option value="euc-kr">EUC-KR (한글 2바이트)</option>
                <option value="utf-8">UTF-8</option>
              </select>
            </div>

            {!isCommonHeader && (
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  연계 공통헤더
                </label>
                <select
                  value={linkedHeaderId}
                  onChange={(e) => setLinkedHeaderId(e.target.value)}
                  className="w-full bg-[#162032] border border-[#293548] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#38BDF8]"
                >
                  <option value="">사용 안 함 (모델 내 직접 정의)</option>
                  {commonHeaders.map((hdr) => (
                    <option key={hdr.id} value={hdr.id}>
                      {hdr.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="pt-2">
            <label className="block text-xs font-medium text-[#94A3B8] mb-2">
              생성 후 이동 화면
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#162032] border border-[#293548] rounded-md">
              <button
                type="button"
                onClick={() => setStartMode('excel')}
                className={`py-2 px-3 text-xs font-medium rounded transition-colors ${
                  startMode === 'excel'
                    ? 'bg-[#1E293B] text-[#38BDF8]'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                엑셀 붙여넣기로 시작
              </button>
              <button
                type="button"
                onClick={() => setStartMode('blank')}
                className={`py-2 px-3 text-xs font-medium rounded transition-colors ${
                  startMode === 'blank'
                    ? 'bg-[#1E293B] text-[#38BDF8]'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                테이블 직접 편집으로 시작
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#293548]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#CBD5E1] bg-[#162032] hover:bg-[#1E293B] border border-[#293548] rounded-md transition-colors"
            >
              취소
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md transition-colors"
            >
              모델 생성하기
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
