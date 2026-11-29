import { useState } from "react";
import type { Measures } from "../../shared/measures";

type Week = Measures["vocabulary"]["weeks"][number];

const HEIGHT = 120;

function weekLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/**
 * Words recalled at least once, by the end of each week: one series, bars
 * from the baseline with a gap between them, a hover tooltip, and the same
 * numbers as a table. Same marks as the practice chart.
 */
export function VocabularyChart({ weeks }: { weeks: readonly Week[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...weeks.map((w) => w.recalled), 0);
  const top = max <= 0 ? 10 : Math.ceil(max / 10) * 10;
  const shown = hover === null ? null : weeks[hover];
  return (
    <figure>
      <div className="flex gap-2">
        <div aria-hidden="true" className="flex w-10 shrink-0 flex-col justify-between text-right text-xs text-mist tabular-nums" style={{ height: HEIGHT }}>
          <span>{top}</span>
          <span>0</span>
        </div>
        <div className="relative min-w-0 flex-1">
          <div aria-hidden="true" className="flex items-end border-b border-line" style={{ height: HEIGHT, gap: 2 }} onMouseLeave={() => setHover(null)}>
            {weeks.map((w, i) => (
              <div key={w.weekEnd} className="flex h-full min-w-0 flex-1 items-end" onMouseEnter={() => setHover(i)}>
                <div className={`w-full rounded-t ${hover === i ? "bg-cobalt-deep" : "bg-cobalt"}`} style={{ height: w.recalled > 0 ? Math.max(2, (w.recalled / top) * HEIGHT) : 0 }} />
              </div>
            ))}
          </div>
          {shown ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-md border border-line bg-glaze px-2 py-1 text-sm whitespace-nowrap shadow-sm"
              style={{ left: `${(((hover ?? 0) + 0.5) / weeks.length) * 100}%` }}
            >
              <span className="font-medium">Week to {weekLabel(shown.weekEnd)}</span>: {shown.recalled} words
            </div>
          ) : null}
          <div aria-hidden="true" className="mt-1 flex justify-between text-xs text-mist">
            <span>{weeks[0] ? weekLabel(weeks[0].weekEnd) : ""}</span>
            <span>{weeks.at(-1) ? weekLabel(weeks.at(-1)?.weekEnd ?? "") : ""}</span>
          </div>
        </div>
      </div>
      <figcaption className="sr-only">Words recalled at least once, by the end of each week</figcaption>
      <details className="mt-3">
        <summary className="min-h-11 cursor-pointer py-2 font-medium text-cobalt">Show as a table</summary>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left">
              <th className="py-1 font-medium">Week ending</th>
              <th className="py-1 text-right font-medium">Words recalled</th>
            </tr>
          </thead>
          <tbody>
            {[...weeks].reverse().map((w) => (
              <tr key={w.weekEnd} className="border-b border-line">
                <td className="py-1">{w.weekEnd}</td>
                <td className="py-1 text-right tabular-nums">{w.recalled}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
