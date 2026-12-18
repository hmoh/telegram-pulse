import { Play, Square } from 'lucide-react';
import { useState } from 'react';
import type {
  BulkTestConfig,
  BulkTestProgress,
  TransmissionPreset,
} from '../types/sender.ts';

interface BulkLoadViewProps {
  preset: TransmissionPreset;
  progress: BulkTestProgress;
  onStartBulk: (config: BulkTestConfig) => Promise<void>;
  onAbortBulk: () => Promise<void>;
}

export function BulkLoadView({
  preset,
  progress,
  onStartBulk,
  onAbortBulk,
}: BulkLoadViewProps) {
  const [totalCount, setTotalCount] = useState(500);
  const [concurrency, setConcurrency] = useState(10);
  const [targetTps, setTargetTps] = useState(0);
  const [delayMs, setDelayMs] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isRunning = progress.status === 'RUNNING';
  const pct =
    progress.totalCount > 0
      ? Math.min(100, Math.round((progress.completedCount / progress.totalCount) * 100))
      : 0;

  const handleStart = async () => {
    setErrorMsg(null);
    try {
      await onStartBulk({
        totalCount,
        concurrency,
        targetTps,
        delayMs,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '부하 테스트 시작 오류');
    }
  };

  // Build SVG timeline coordinates
  const maxCompleted = Math.max(
    1,
    ...progress.timeline.map((p) => p.completed + p.errors)
  );
  const chartW = 720;
  const chartH = 160;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
      {/* Configuration Header */}
      <section className="bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              대량 부하 · 다건 연속 송신 테스트
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5 font-mono">
              대상 프리셋: {preset.name} · {preset.protocol} ·{' '}
              {preset.syncMode === 'ASYNC' ? '비동기' : '동기'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isRunning ? (
              <button
                type="button"
                onClick={onAbortBulk}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded text-xs font-semibold bg-[#F87171]/20 text-[#F87171] border border-[#F87171]/50 hover:bg-[#F87171]/30"
              >
                <Square className="w-3.5 h-3.5" />
                <span>실행 중단</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded text-xs font-semibold bg-[#38BDF8] text-[#0B1120] hover:bg-[#7DD3FC]"
              >
                <Play className="w-3.5 h-3.5" />
                <span>부하 테스트 시작</span>
              </button>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="text-xs text-[#FCA5A5] bg-[#F87171]/10 border border-[#F87171]/40 rounded px-3 py-2">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">
              총 전송 건수 (최대 50,000)
            </label>
            <input
              type="number"
              min={1}
              max={50000}
              disabled={isRunning}
              value={totalCount}
              onChange={(e) => setTotalCount(Number(e.target.value) || 100)}
              className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">
              동시 워커 수 (1~100)
            </label>
            <input
              type="number"
              min={1}
              max={100}
              disabled={isRunning}
              value={concurrency}
              onChange={(e) => setConcurrency(Number(e.target.value) || 1)}
              className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">
              목표 TPS 제한 (0=무제한)
            </label>
            <input
              type="number"
              min={0}
              max={5000}
              disabled={isRunning}
              value={targetTps}
              onChange={(e) => setTargetTps(Number(e.target.value) || 0)}
              className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">
              건별 대기 시간 (ms)
            </label>
            <input
              type="number"
              min={0}
              max={10000}
              disabled={isRunning}
              value={delayMs}
              onChange={(e) => setDelayMs(Number(e.target.value) || 0)}
              className="w-full bg-[#162032] border border-[#293548] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-white disabled:opacity-60"
            />
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#94A3B8]">
            <span>
              진행 상태: {progress.status} · {progress.completedCount} /{' '}
              {progress.totalCount}건
            </span>
            <span className="text-[#38BDF8] font-semibold">{pct}%</span>
          </div>
          <div className="h-2 bg-[#162032] rounded overflow-hidden border border-[#293548]">
            <div
              className="h-full bg-[#38BDF8] transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </section>

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#0F172A] border border-[#293548] rounded-md p-4">
          <div className="text-[11px] text-[#94A3B8]">현재 처리량 (TPS)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#38BDF8]">
            {progress.currentTps.toFixed(1)}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[#64748B]">
            경과 {(progress.elapsedMs / 1000).toFixed(1)}s
          </div>
        </div>

        <div className="bg-[#0F172A] border border-[#293548] rounded-md p-4">
          <div className="text-[11px] text-[#94A3B8]">성공 · 오류 건수</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#4ADE80]">
            {progress.successCount}
            <span className="text-sm text-[#64748B] font-normal">
              {' '}
              / 오류 {progress.errorCount}
            </span>
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[#64748B]">
            비동기 매칭 {progress.matchedAsyncCount} · 대기{' '}
            {progress.pendingAsyncCount}
          </div>
        </div>

        <div className="bg-[#0F172A] border border-[#293548] rounded-md p-4">
          <div className="text-[11px] text-[#94A3B8]">평균 응답 지연</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-white">
            {progress.avgMs} ms
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[#64748B]">
            최소 {progress.minMs}ms · 최대 {progress.maxMs}ms
          </div>
        </div>

        <div className="bg-[#0F172A] border border-[#293548] rounded-md p-4">
          <div className="text-[11px] text-[#94A3B8]">P95 꼬리 지연</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-[#FBBF24]">
            {progress.p95Ms} ms
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[#64748B]">
            타임아웃 {progress.timeoutCount}건
          </div>
        </div>
      </div>

      {/* Throughput Timeline Chart & Errors */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 bg-[#0F172A] border border-[#293548] rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-white">
              초당 완료 건수 추이 (TPS Timeline)
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-[#94A3B8]">
              <span className="text-[#38BDF8]">완료 건수</span>
              <span className="text-[#F87171]">오류 건수</span>
            </div>
          </div>

          {progress.timeline.length === 0 ? (
            <div className="h-44 border border-dashed border-[#293548] rounded flex items-center justify-center text-xs text-[#64748B]">
              부하 테스트를 실행하면 초당 TPS 막대 차트가 실시간으로 표시됩니다.
            </div>
          ) : (
            <div className="bg-[#162032] border border-[#293548] rounded p-3">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-44 overflow-visible"
              >
                {progress.timeline.map((pt, idx) => {
                  const barSlot = chartW / Math.max(progress.timeline.length, 1);
                  const barW = Math.max(4, Math.min(28, barSlot - 4));
                  const x = idx * barSlot + (barSlot - barW) / 2;
                  const okH = (pt.completed / maxCompleted) * (chartH - 24);
                  const errH = (pt.errors / maxCompleted) * (chartH - 24);
                  return (
                    <g key={pt.second}>
                      <rect
                        x={x}
                        y={chartH - 18 - okH}
                        width={barW}
                        height={Math.max(0, okH)}
                        fill="#38BDF8"
                        rx={2}
                      />
                      {errH > 0 && (
                        <rect
                          x={x}
                          y={chartH - 18 - okH - errH}
                          width={barW}
                          height={errH}
                          fill="#F87171"
                          rx={2}
                        />
                      )}
                      <text
                        x={x + barW / 2}
                        y={chartH - 4}
                        textAnchor="middle"
                        fill="#64748B"
                        fontSize="10"
                      >
                        {pt.second}s
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </section>

        <section className="xl:col-span-5 bg-[#0F172A] border border-[#293548] rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#293548] text-xs font-semibold text-white">
            최근 오류 로그 ({progress.recentErrors.length})
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-[#1E293B]">
            {progress.recentErrors.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#64748B]">
                발생한 오류가 없습니다.
              </div>
            ) : (
              progress.recentErrors.map((err, i) => (
                <div key={`${err.seq}-${i}`} className="px-4 py-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between font-mono text-[#F87171]">
                    <span>#{err.seq}</span>
                    <span>{err.key || '-'}</span>
                  </div>
                  <div className="text-[#CBD5E1] break-all">{err.message}</div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
