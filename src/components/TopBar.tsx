import { Plus } from 'lucide-react';

export type ActiveTab = 'analyze' | 'edit' | 'excel';

interface TopBarProps {
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  onCreateNewModel: () => void;
}

export function TopBar({
  activeTab,
  onChangeTab,
  onCreateNewModel,
}: TopBarProps) {
  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'analyze', label: '전문 분석' },
    { id: 'edit', label: '모델 편집' },
    { id: 'excel', label: '엑셀 가져오기' },
  ];

  return (
    <header className="h-14 border-b border-[#293548] bg-[#0F172A] px-6 flex items-center justify-between gap-8 shrink-0">
      <button
        type="button"
        onClick={() => onChangeTab('analyze')}
        className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#38BDF8] rounded"
      >
        TelegramLens
      </button>

      <nav className="flex items-center gap-6" aria-label="주요 작업 전환">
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
          onClick={onCreateNewModel}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>새 모델 만들기</span>
        </button>
      </div>
    </header>
  );
}
