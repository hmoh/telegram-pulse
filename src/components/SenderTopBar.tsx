import { Activity, Plus } from 'lucide-react';

export type PulseTab = 'single' | 'async' | 'bulk' | 'mock';

interface SenderTopBarProps {
  activeTab: PulseTab;
  onSelectTab: (tab: PulseTab) => void;
  onCreatePreset: () => void;
}

const NAV_ITEMS: { id: PulseTab; label: string }[] = [
  { id: 'single', label: '단건 송수신' },
  { id: 'async', label: '비동기 리스너' },
  { id: 'bulk', label: '대량 부하테스트' },
  { id: 'mock', label: 'Mock · 응답모델' },
];

export function SenderTopBar({
  activeTab,
  onSelectTab,
  onCreatePreset,
}: SenderTopBarProps) {
  return (
    <header className="h-14 shrink-0 border-b border-[#293548] bg-[#0F172A] px-5 flex items-center justify-between gap-4">
      {/* Left: Brand Identity */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="w-7 h-7 rounded bg-[#162032] border border-[#293548] flex items-center justify-center text-[#38BDF8]">
          <Activity className="w-4 h-4" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-bold tracking-tight text-white">
            TelegramPulse
          </span>
          <span className="hidden sm:inline text-xs text-[#64748B]">
            MCA · FEP 전문 송수신 테스터
          </span>
        </div>
      </div>

      {/* Center: Navigation Links */}
      <nav className="flex items-center gap-1" aria-label="주요 작업 뷰">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#162032] text-[#38BDF8] border border-[#293548]'
                  : 'text-[#94A3B8] hover:text-white border border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Right: Single Primary CTA */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onCreatePreset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-[#38BDF8] text-[#0B1120] hover:bg-[#7DD3FC] transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>새 프리셋</span>
        </button>
      </div>
    </header>
  );
}
