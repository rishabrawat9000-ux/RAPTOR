import { useMemo, useState, type CSSProperties, type PointerEvent } from "react";
import "./ActivityRibbon.css";

export interface ActivityPoint {
  label: string;
  value: number;
}

interface ActivityRibbonProps {
  data: ActivityPoint[];
  label?: string;
  unit?: string;
  index?: number;
  defaultIndex?: number;
  onIndexChange?: (index: number, point: ActivityPoint) => void;
  formatValue?: (value: number) => string;
  formatScaleValue?: (value: number) => string;
  color?: string;
  width?: number;
  height?: number;
  strokeWidth?: number;
  rounded?: boolean;
  showGrid?: boolean;
  showDelta?: boolean;
  showRange?: boolean;
  className?: string;
  attackIndices?: number[];
  threshold?: number;
}

const numberFormat = new Intl.NumberFormat("en-US");
const compactFormat = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const clamp = (value: number, count: number) => Math.max(0, Math.min(count - 1, Math.round(value)));

function createTrace(data: ActivityPoint[], rounded: boolean) {
  const values = data.map((point) => Math.max(0, Number.isFinite(point.value) ? point.value : 0));
  const peak = Math.max(...values, 0) || 1;
  const order = 10 ** Math.floor(Math.log10(peak));
  const top = Math.ceil(peak / order) * order;
  const last = values.length - 1;
  const y = values.map((value) => 100 - (value / top) * 100);
  const tangent = y.map((value, i) => {
    const left = value - y[i - 1];
    const right = y[i + 1] - value;
    if (i === 0) return right ?? 0;
    if (i === last) return left;
    return left * right > 0 ? (2 * left * right) / (left + right) : 0;
  });
  const step = 1000 / Math.max(1, last);
  const path = y.map((value, i) => {
    if (i === 0) return `M0 ${value}`;
    if (!rounded) return `L${i * step} ${value}`;
    return `C${(i - 2 / 3) * step} ${y[i - 1] + tangent[i - 1] / 3} ${(i - 1 / 3) * step} ${value - tangent[i] / 3} ${i * step} ${value}`;
  }).join("");
  const sampleY = (fraction: number) => {
    if (last < 1) return y[0] ?? 100;
    const segment = Math.min(Math.floor(fraction * last), last - 1);
    const offset = fraction * last - segment;
    if (!rounded) return y[segment] + (y[segment + 1] - y[segment]) * offset;
    return y[segment]
      + (y[segment + 1] - y[segment]) * offset * offset * (3 - 2 * offset)
      + offset * (1 - offset) * ((1 - offset) * tangent[segment] - offset * tangent[segment + 1]);
  };
  return { path: last === 0 ? `M0 ${y[0]}H1000` : path, sampleY, top };
}

export default function ActivityRibbon({
  data,
  label = "Token usage",
  unit = "tokens",
  index,
  defaultIndex,
  onIndexChange,
  formatValue = (value) => numberFormat.format(value),
  formatScaleValue = (value) => compactFormat.format(value),
  color = "#171816",
  width = 388,
  height = 115,
  strokeWidth = 2.25,
  rounded = true,
  showGrid = true,
  showDelta = true,
  showRange = true,
  className = "",
  attackIndices = [],
  threshold,
}: ActivityRibbonProps) {
  const count = data.length;
  const [cursor, setCursor] = useState(() => clamp(defaultIndex ?? count - 1, count));
  const selected = clamp(index ?? cursor, count);
  const graphic = useMemo(() => createTrace(data, rounded), [data, rounded]);
  const attackIndexSet = useMemo(() => new Set(attackIndices), [attackIndices]);
  const attackMarkerPath = useMemo(
    () => attackIndices
      .filter((attackIndex) => attackIndex >= 0 && attackIndex < count)
      .map((attackIndex) => {
        const x = count > 1 ? (attackIndex / (count - 1)) * 1000 : 500;
        return `M${x} 94V100`;
      })
      .join(""),
    [attackIndices, count],
  );
  const point = data[selected];

  if (!point) return null;

  const fraction = count > 1 ? selected / (count - 1) : 0.5;
  const value = formatValue(point.value);
  const previous = data[selected - 1]?.value;
  const delta = previous && previous > 0 ? ((point.value - previous) / previous) * 100 : null;
  const scale = [graphic.top, graphic.top / 2, 0];
  const tickIndices = [...new Set([0, Math.floor(count / 2), count - 1])];
  const isAttack = attackIndexSet.has(selected);
  const style = {
    width,
    "--ar-ink": color,
    "--ar-x": `${fraction * 100}%`,
    "--ar-y": `${graphic.sampleY(fraction)}%`,
  } as CSSProperties;

  const choose = (nextIndex: number) => {
    const next = clamp(nextIndex, count);
    if (next === selected) return;
    if (index === undefined) setCursor(next);
    onIndexChange?.(next, data[next]);
  };
  const seekFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width && count > 1) {
      choose(((count - 1) * (event.clientX - bounds.left)) / bounds.width);
    }
  };

  return (
    <div className={`activity-ribbon ${className}`} style={style}>
      <div className="activity-ribbon__header">
        <span className="activity-ribbon__label">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M2 12V9m4 3V4m4 8V7m4 5V2" />
          </svg>
          {label}
        </span>
        {showDelta && delta !== null && (
          <span className="activity-ribbon__delta" data-up={delta >= 0} title={`${delta.toFixed(1)}% from the previous window`}>
            {delta > 0 ? "+" : ""}{delta.toFixed(1)}%
          </span>
        )}
      </div>
      <div className="activity-ribbon__readout" aria-live="polite">
        <strong>{value}</strong>
        {unit && <span>{unit}</span>}
      </div>
      <div className="activity-ribbon__chart">
        <div
          className="activity-ribbon__plot"
          role="slider"
          aria-label={label}
          aria-valuetext={`${point.label}, ${value}${unit ? ` ${unit}` : ""}${isAttack ? ", actual attack" : ", benign"}`}
          aria-valuenow={selected}
          aria-valuemin={0}
          aria-valuemax={count - 1}
          tabIndex={0}
          style={{ height }}
          onKeyDown={(event) => {
            const page = Math.max(1, Math.floor(count / 10));
            const next: Record<string, number> = {
              ArrowLeft: selected - 1,
              ArrowDown: selected - 1,
              ArrowRight: selected + 1,
              ArrowUp: selected + 1,
              Home: 0,
              End: count - 1,
              PageDown: selected - page,
              PageUp: selected + page,
            };
            if (event.key in next) {
              event.preventDefault();
              choose(next[event.key]);
            }
          }}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            event.currentTarget.focus({ preventScroll: true });
            seekFromPointer(event);
          }}
          onPointerMove={(event) => {
            if (event.pointerType === "mouse" || event.currentTarget.hasPointerCapture(event.pointerId)) {
              seekFromPointer(event);
            }
          }}
        >
          {showGrid && scale.map((_, i) => (
            <span className="activity-ribbon__guide" key={i} style={{ top: `${i * 50}%` }} />
          ))}
          <svg className="activity-ribbon__curve" viewBox="0 0 1000 100" preserveAspectRatio="none" fill="none" aria-hidden="true">
            {threshold !== undefined && threshold <= graphic.top && (
              <line x1="0" x2="1000" y1={100 - (threshold / graphic.top) * 100} y2={100 - (threshold / graphic.top) * 100} className="activity-ribbon__threshold" />
            )}
            {attackMarkerPath && <path d={attackMarkerPath} className="activity-ribbon__attack" />}
            <path d={`${graphic.path}L1000 100H0Z`} className="activity-ribbon__area" />
            <path d={graphic.path} className="activity-ribbon__line" strokeWidth={strokeWidth} />
          </svg>
          <span className="activity-ribbon__hairline" aria-hidden="true" />
          <span className="activity-ribbon__point" aria-hidden="true" />
          {showRange && tickIndices.map((tickIndex) => {
            const at = count > 1 ? tickIndex / (count - 1) : 0.5;
            return (
              <span
                key={tickIndex}
                className="activity-ribbon__tick"
                style={{ left: `${at * 100}%`, opacity: Math.abs(at - fraction) < 0.08 ? 0 : 1 }}
                aria-hidden="true"
              >
                {data[tickIndex].label}
              </span>
            );
          })}
          <span className="activity-ribbon__stamp" aria-hidden="true">{point.label}</span>
        </div>
        {showGrid && (
          <div className="activity-ribbon__scale" aria-hidden="true">
            {scale.map((tick, i) => <span key={i}>{formatScaleValue(tick)}</span>)}
          </div>
        )}
      </div>
    </div>
  );
}
