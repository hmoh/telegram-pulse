import { Play, Square } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  BulkTestConfig,
  BulkTestProgress,
  TransmissionPreset,
} from '../types/sender.ts';

interface BulkLoadViewProps {
  preset: TransmissionPreset;
  progress: BulkTestProgress;
  onStartBulk: (
    preset: TransmissionPreset,
    config: BulkTestConfig
  ) => Promise<void>;
  onAbortBulk: () => Promise<void>;
}

export function BulkLoadView({
  preset,
  progress,
  onStartBulk,
  onAbortBulk,
}: BulkLoadViewProps) {
  const [totalCount, setTotalCount] = useState(50);
  const [concurrency, setConcurrency] = useState(5);
  const [targetTps, setTargetTps] = useState(20);
  const [delayMs, setDelayMs] = useState(0);

  const isRunning = progress.status === 'RUNNING';
  const pct =
    progress.totalCount > 0
      ? Math.min(
          100,
          Math.round((progress.completedCount / progress.totalCount) * 100)
        )
      : 0;

  // Build latency histogram buckets for custom SVG chart
  const histogram = useMemo(() => {
    const arr = progress.latenciesMs;
    if (arr.length === 0) return { buckets: [], maxCount: 0, min: 0, max: 0 };
    const min = Math.min(...arr);
    const max = Math.max(...arr);
    const span = Math.max(1, max - min);
    const bucketCount = 12;
    const step = span / bucketCount;
    const counts = new Array<number>(bucketCount).fill(0);

    for (const v of arr) {
      const idx = Math.min(bucketCount - 1, Math.floor((v - min) / step));
      counts[idx]++;
    }
    const maxCount = Math.max(...counts, 1);
    const buckets = counts.map((count, i) => ({
      from: Math.round(min + i * step),
      to: Math.round(min + (i + 1) * step),
      count,
    }));
    return { buckets, maxCount, min, max };
  }, [progress.latenciesMs]);

  const timelineMax = useMemo(() => {
    if (progress.timeline.length === 0) return 10;
    return Math.max(...progress.timeline.map((t) => t.completed), 5);
  }, [progress.timeline]);

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#0B1120]">
      {/* Header */}
      <div className="px-6 py-4 border-b border-[#293548] bg-[#0F172A]/70 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-lg font-semibold text-white">
            대량 전문 전송 및 TPS · P95 부하 테스트
          </h1>
          <p className="mt-0.5 text-xs text-[#94A3B8] font-mono">
            대상 프리셋: {preset.name} · {preset.protocol}/
            {preset.syncMode === 'SYNC' ? '동기' : '비동기'} ·{' '}
            {preset.encoding.toUpperCase()}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isRunning ? (
            <button
              type="button"
              onClick={onAbortBulk}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-md transition-colors"
            >
              <Square className="w-3.5 h-3.5" />
              <span>대량 전송 중단</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                onStartBulk(preset, {
                  totalCount,
                  concurrency,
                  targetTps,
                  delayMs,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B1120] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              <span>대량 전송 시작</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {/* Load Configuration Bar */}
        <section className="border border-[#293548] bg-[#0F172A] rounded-md p-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">
              총 전송 건수 (최대 2,000)
            </label>
            <input
              type="number"
              min={1}
              max={2000}
              disabled={isRunning}
              value={totalCount}
              onChange={(e) =>
                setTotalCount(
                  Math.max(1, Math.min(2000, parseInt(e.target.value, 10) || 1))
                )
              }
              className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 font-mono tabular-nums text-white disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">
              동시 워커 수 (Concurrency)
            </label>
            <input
              type="number"
              min={1}
              max={32}
              disabled={isRunning}
              value={concurrency}
              onChange={(e) =>
                setConcurrency(
                  Math.max(1, Math.min(32, parseInt(e.target.value, 10) || 1))
                )
              }
              className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 font-mono tabular-nums text-white disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">
              목표 TPS 제한 (0 = 무제한)
            </label>
            <input
              type="number"
              min={0}
              max={500}
              disabled={isRunning}
              value={targetTps}
              onChange={(e) =>
                setTargetTps(
                  Math.max(0, Math.min(500, parseInt(e.target.value, 10) || 0))
                )
              }
              className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 font-mono tabular-nums text-white disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">
              요청 간 지연 (ms)
            </label>
            <input
              type="number"
              min={0}
              max={5000}
              disabled={isRunning}
              value={delayMs}
              onChange={(e) =>
                setDelayMs(
                  Math.max(0, Math.min(5000, parseInt(e.target.value, 10) || 0))
                )
              }
              className="w-full bg-[#162032] border border-[#293548] rounded px-3 py-2 font-mono tabular-nums text-white disabled:opacity-50"
            />
          </div>
        </section>

        {/* Progress & KPI Strip */}
        <section className="border border-[#293548] bg-[#0F172A] rounded-md p-4 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">
              진행 상태: {progress.status} ({pct}%)
            </span>
            <span className="font-mono tabular-nums text-[#94A3B8]">
              경과 {(progress.elapsedMs / 1000).toFixed(1)}s
            </span>
          </div>

          <div className="w-full h-2 bg-[#162032] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#38BDF8] transition-all duration-150"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-6 gap-4 pt-1 border-t border-[#293548] font-mono tabular-nums">
            <div>
              <div className="text-[11px] font-sans text-[#94A3B8]">
                완료 / 전체
              </div>
              <div className="mt-1 text-lg font-semibold text-white">
                {progress.completedCount} / {progress.totalCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-sans text-[#94A3B8]">
                실시간 TPS
              </div>
              <div className="mt-1 text-lg font-semibold text-[#38BDF8]">
                {progress.currentTps.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-sans text-[#94A3B8]">
                성공 / 비동기매칭
              </div>
              <div className="mt-1 text-lg font-semibold text-[#4ADE80]">
                {progress.successCount} / {progress.matchedAsyncCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-sans text-[#94A3B8]">
                오류 / 타임아웃
              </div>
              <div className="mt-1 text-lg font-semibold text-[#F87171]">
                {progress.errorCount} / {progress.timeoutCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-sans text-[#94A3B8]">
                평균 / P95 (ms)
              </div>
              <div className="mt-1 text-lg font-semibold text-white">
                {progress.avgMs} /{' '}
                <span className="text-[#38BDF8]">{progress.p95Ms}</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] font-sans text-[#94A3B8]">
                최소 / 최대 (ms)
              </div>
              <div className="mt-1 text-lg font-semibold text-[#CBD5E1]">
                {progress.minMs} / {progress.maxMs}
              </div>
            </div>
          </div>
        </section>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* TPS Timeline SVG */}
          <section className="border border-[#293548] bg-[#0F172A] rounded-md p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <h2 className="font-semibold text-white">
                초당 처리 건수(TPS) 추이
              </h2>
              <span className="text-[#94A3B8] font-mono">
                최대 {timelineMax} req/s
              </span>
            </div>

            {progress.timeline.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-[#64748B]">
                대량 전송 실행 시 초당 처리량 그래프가 표시됩니다.
              </div>
            ) : (
              <svg
                viewBox="0 0 420 160"
                className="w-full h-44"
                role="img"
                aria-label="초당 처리 건수 그래프"
              >
                <line
                  x1="28"
                  y1="135"
                  x2="410"
                  y2="135"
                  stroke="#293548"
                  strokeWidth="1"
                />
                {progress.timeline.map((pt, idx) => {
                  const barW = Math.max(
                    6,
                    Math.floor(370 / Math.max(progress.timeline.length, 1)) - 4
                  );
                  const x =
                    32 +
                    idx * (370 / Math.max(progress.timeline.length, 1));
                  const h = Math.round((pt.completed / timelineMax) * 115);
                  const errH = Math.round((pt.errors / timelineMax) * 115);
                  return (
                    <g key={pt.second}>
                      <rect
                        x={x}
                        y={135 - h}
                        width={barW}
                        height={Math.max(2, h)}
                        fill="#38BDF8"
                        rx="2"
                      />
                      {errH > 0 && (
                        <rect
                          x={x}
                          y={135 - errH}
                          width={barW}
                          height={errH}
                          fill="#DC2626"
                          rx="2"
                        />
                      )}
                      <text
                        x={x + barW / 2}
                        y="150"
                        textAnchor="middle"
                        fill="#64748B"
                        fontSize="9"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {pt.second}s
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </section>

          {/* Latency Distribution Histogram + P95 Marker */}
          <section className="border border-[#293548] bg-[#0F172A] rounded-md p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <h2 className="font-semibold text-white">
                응답시간 분포 및 P95
              </h2>
              <span className="text-[#38BDF8] font-mono tabular-nums">
                P95 = {progress.p95Ms}ms
              </span>
            </div>

            {histogram.buckets.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-[#64748B]">
                수집된 응답시간 샘플이 없습니다.
              </div>
            ) : (
              <svg
                viewBox="0 0 420 160"
                className="w-full h-44"
                role="img"
                aria-label="응답시간 분포 히스토그램"
              >
                <line
                  x1="20"
                  y1="135"
                  x2="410"
                  y2="135"
                  stroke="#293548"
                  strokeWidth="1"
                />
                {histogram.buckets.map((b, idx) => {
                  const slotW = 380 / histogram.buckets.length;
                  const x = 22 + idx * slotW;
                  const h = Math.round((b.count / histogram.maxCount) * 110);
                  const containsP95 =
                    progress.p95Ms >= b.from && progress.p95Ms <= b.to;
                  return (
                    <g key={idx}>
                      <rect
                        x={x + 2}
                        y={135 - h}
                        width={Math.max(8, slotW - 6)}
                        height={Math.max(2, h)}
                        fill={containsP95 ? '#38BDF8' : '#334155'}
                        rx="2"
                      />
                      <text
                        x={x + slotW / 2}
                        y="150"
                        textAnchor="middle"
                        fill="#64748B"
                        fontSize="8"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {b.from}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </section>
        </div>

        {/* Recent Errors */}
        {progress.recentErrors.length > 0 && (
          <section className="border border-[#293548] bg-[#0F172A] rounded-md overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#293548] bg-[#162032]/60 text-xs font-semibold text-[#FCA5A5]">
              최근 오류 · 타임아웃 내역 ({progress.recentErrors.length}건)
            </div>
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-[#0F172A] border-b border-[#293548] text-[11px] text-[#94A3B8]">
                <tr>
                  <th className="py-2 px-3 w-16 text-right">순번</th>
                  <th className="py-2 px-3 w-48">추적 키</th>
                  <th className="py-2 px-3">오류 사유</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]">
                {progress.recentErrors.map((err, i) => (
                  <tr key={i} className="h-9">
                    <td className="px-3 text-right font-mono tabular-nums text-[#94A3B8]">
                      #{err.seq}
                    </td>
                    <td className="px-3 font-mono text-white">
                      {err.key || '-'}
                    </td>
                    <td className="px-3 text-[#FCA5A5]">{err.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </div>
  );
}
