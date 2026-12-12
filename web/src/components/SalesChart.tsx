"use client";

import { useState } from "react";

export type SalesDay = { day: string; label: string; tickets: number; revenueKobo: number };

const W = 640;
const H = 200;
const PAD = { top: 14, right: 8, bottom: 26, left: 34 };
const BAR = "#9c0ef7"; // brand purple; passes contrast against the card surface
const naira = (k: number) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(k / 100);

/** Clean axis steps: 1, 2, 5 × 10^n. */
function niceMax(v: number) {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s * 4 >= v) ?? 10 * pow;
  return step * 4;
}

/**
 * Tickets sold per day, as columns. One series, so no legend: the heading says what's plotted.
 * Hover (or tap) a day for its tickets and revenue; the table underneath has every value.
 */
export default function SalesChart({ days }: { days: SalesDay[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...days.map((d) => d.tickets), 0));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = innerW / Math.max(days.length, 1);
  const barW = Math.max(2, Math.min(24, slot - 2)); // 2px of air between neighbours
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  // A few date labels along the bottom, never crowded.
  const every = Math.ceil(days.length / 6);
  const a = active !== null ? days[active] : null;

  return (
    <div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Tickets sold per day" onMouseLeave={() => setActive(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#e6dccd" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t) + 3.5} textAnchor="end" fontSize={10.5} fill="#6e6558">
                {t.toLocaleString()}
              </text>
            </g>
          ))}
          {days.map((d, i) => {
            const cx = PAD.left + slot * i + slot / 2;
            const h = y(0) - y(d.tickets);
            const r = Math.min(4, barW / 2, h);
            const x0 = cx - barW / 2;
            const top = y(d.tickets);
            return (
              <g key={d.day}>
                {d.tickets > 0 && (
                  // Rounded data end, square at the baseline.
                  <path
                    d={`M${x0},${y(0)} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${y(0)} Z`}
                    fill={BAR}
                    opacity={active === null || active === i ? 1 : 0.45}
                  />
                )}
                {i % every === 0 && (
                  <text x={cx} y={H - 8} textAnchor="middle" fontSize={10.5} fill="#6e6558">
                    {d.label}
                  </text>
                )}
                {/* Hit target: the whole column, bigger than the bar. */}
                <rect
                  x={PAD.left + slot * i}
                  y={PAD.top}
                  width={slot}
                  height={innerH}
                  fill="transparent"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => setActive(i)}
                >
                  <title>{`${d.label}: ${d.tickets} ticket${d.tickets === 1 ? "" : "s"}, ${naira(d.revenueKobo)}`}</title>
                </rect>
              </g>
            );
          })}
        </svg>
        {a && (
          <div
            className="pointer-events-none absolute top-0 rounded-lg border border-line bg-paper px-3 py-2 text-xs shadow-[var(--shadow-lift)]"
            style={{
              left: `${((PAD.left + slot * active! + slot / 2) / W) * 100}%`,
              transform: `translateX(${active! > days.length / 2 ? "-100%" : "0"})`,
            }}
          >
            <p className="font-semibold text-ink">{a.label}</p>
            <p className="text-muted">
              {a.tickets.toLocaleString()} ticket{a.tickets === 1 ? "" : "s"} · {naira(a.revenueKobo)}
            </p>
          </div>
        )}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-ink">Show as a table</summary>
        <table className="mt-2 w-full text-left text-xs">
          <thead className="text-muted">
            <tr>
              <th className="py-1 font-medium">Day</th>
              <th className="py-1 text-right font-medium">Tickets</th>
              <th className="py-1 text-right font-medium">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {days.filter((d) => d.tickets > 0).map((d) => (
              <tr key={d.day} className="border-t border-line">
                <td className="py-1">{d.label}</td>
                <td className="py-1 text-right tabular-nums">{d.tickets.toLocaleString()}</td>
                <td className="py-1 text-right tabular-nums">{naira(d.revenueKobo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
