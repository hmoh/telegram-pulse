import { Plus } from 'lucide-react';

export type WorkspaceTab = 'send' | 'listener' | 'bulk' | 'mock';

interface SenderTopBarProps {
  activeTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
  onCreatePreset: () => void;
  listenerRunning: boolean;
  pendingCount: number;
}

export function SenderTopBar({
  activeTab,
  onChangeTab,
  onCreatePreset,
  listenerRunning,
  pendingCount,
}: SenderTopBarProps) {
  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'send', label: '전송 워크벤치' },
    {
      id: 'listener',
      label: listenerRunning
        ? `비동기 리스너 (${pendingCount})`
        : '비동기 리스너',
    },
    { id: 'bulk', label: '대량 부하 테스트' },
    { id: 'mock', label: 'Mock · 응답모델' },
  ];

  return (
    <header className="h-14 border-b border-[#293548] bg-[#0F172A] px-6 flex items-center justify-between gap-8 shrink-0">
      <button
        type="button"
        onClick={() => onChangeTab('send')}
        className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#38BDF8] rounded"
      >
        TelegramPulse
      </button>

      <nav className="flex items-center gap-6" aria-label="전송 테스터 메뉴">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTab(item.id)}
              className={`relative py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#38BDF8] ${
                isActive
                  ? 'text-[#38BDF8]'
                  : 'text-[#94A3B8] hover:text-[#E2E8F0]'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-[#38BDF8]"
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onCreatePreset}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>새 프리셋</span>
        </button>
      </div>
    </header>
  );
}
