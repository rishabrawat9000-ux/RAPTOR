import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Check,
  Clock3,
  Crosshair,
  Gauge,
  Layers3,
  Network,
  Pause,
  Play,
  Radio,
  Radar,
  Shield,
  ShieldAlert,
  SkipBack,
  SkipForward,
  Target,
  Workflow,
} from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { ForecastStep, ReplayRecord, SystemStatus } from "@/lib/raptor-api";
import ActivityRibbon from "@/components/ui/ActivityRibbon";

const ALERT_THRESHOLD = 0.05;
const compactRibbonScale = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
type ForecastPlotPoint = Pick<ForecastStep, "step" | "time_window" | "attack_probability">;

export interface EvaluationMetrics {
  total: number;
  truePositive: number;
  falsePositive: number;
  falseNegative: number;
  trueNegative: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  ratioMae: number;
}

export interface RaptorBentoProps {
  current: ReplayRecord | null;
  history: ReplayRecord[];
  forecast: ForecastStep[];
  forecastLoading: boolean;
  forecastError: string | null;
  forecastAvailable: boolean;
  systemStatus: SystemStatus | null;
  evaluation: EvaluationMetrics;
  index: number;
  isPlaying: boolean;
  speed: number;
  playbackError: string | null;
  onPlayPause: () => void;
  onStep: (amount: number) => void;
  onSeek: (index: number) => void;
  onSpeedChange: (speed: number) => void;
  onNextAlert: () => void;
}

function formatPercent(value: number, digits = 2) {
  return `${(value * 100).toFixed(digits)}%`;
}

function formatTime(value: string | null | undefined) {
  if (!value || value === "nan" || value === "NaT") return "--:--:--";
  const parts = value.split(" ");
  return parts.length > 1 ? parts[1] : value;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
}

function chartCeiling(value: number) {
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(value, 0.0001)));
  const normalized = value / magnitude;
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate >= normalized) ?? 10;
  return Math.min(1, step * magnitude);
}

function formatAxisPercent(value: number) {
  return `${(value * 100).toFixed(value < 0.1 ? 2 : 0)}%`;
}

function Tile({
  className,
  children,
  label,
  action,
  id,
}: {
  className?: string;
  children: ReactNode;
  label?: string;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className={cn("bento-tile", className)}>
      {(label || action) && (
        <header className="tile-heading">
          {label && <h2>{label}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

function Severity({ probability }: { probability: number }) {
  if (probability >= 0.7) return <span className="severity critical">High risk</span>;
  if (probability >= 0.3) return <span className="severity elevated">Elevated</span>;
  if (probability >= ALERT_THRESHOLD) return <span className="severity elevated">Early warning</span>;
  return <span className="severity benign">Low risk</span>;
}

function SummaryTile({
  current,
  history,
}: Pick<RaptorBentoProps, "current" | "history">) {
  const recent = history.slice(-30);
  const peak = Math.max(ALERT_THRESHOLD, ...recent.map((row) => row.attack_probability));

  return (
    <Tile className="summary-tile">
      <div className="summary-top">
        <div>
          <p className="eyebrow"><span className="eyebrow-dot" /> PREDICTIVE NETWORK DEFENCE</p>
          <h1>Threat outlook</h1>
          <p className="summary-copy">
            Temporal network signals, model forecasts, and replay context in one view.
          </p>
        </div>
        <div className="summary-value">
          <span>Attack probability</span>
          <strong>{current ? formatPercent(current.attack_probability) : "--"}</strong>
          <small><span className="threshold-dot" /> Alert threshold&nbsp; 5%</small>
        </div>
      </div>

      <div className="window-activity">
        <div className="window-bars" aria-label="Attack probability across the last 30 replay windows">
          {recent.map((row, i) => {
            const height = 14 + (row.attack_probability / peak) * 86;
            const attack = row.actual_is_attack === 1;
            const alert = row.attack_probability >= ALERT_THRESHOLD;
            return (
              <span
                key={`${row.time_window}-${i}`}
                title={`${formatTime(row.time_window)} · predicted ${formatPercent(row.attack_probability)} · actual ${attack ? "attack" : "benign"}`}
                className={cn("window-bar", attack && "actual-attack", !attack && alert && "predicted-alert")}
                style={{ height: `${height}%` }}
              />
            );
          })}
        </div>
        <div className="window-axis">
          <span>{recent[0] ? formatTime(recent[0].time_window) : "Replay start"}</span>
          <span className="window-legend"><i /> Last {recent.length} windows · 5-second intervals</span>
          <span>{current ? formatTime(current.time_window) : "Current"}</span>
        </div>
      </div>
    </Tile>
  );
}

function SignalTile({
  current,
  forecastAvailable,
  systemStatus,
}: Pick<RaptorBentoProps, "current" | "forecastAvailable" | "systemStatus">) {
  return (
    <Tile className="signal-tile">
      <div className="signal-heading">
        <div className="signal-icon"><ShieldAlert size={18} /></div>
        <span className="live-tag"><span className="live-dot" /> REPLAY MODE</span>
      </div>
      <div>
        <p className="eyebrow">CURRENT WINDOW · NEXT-STATE OUTLOOK</p>
        <h2 className={cn("risk-title", current && current.attack_probability >= ALERT_THRESHOLD && "risk-alert")}>
          <Severity probability={current?.attack_probability ?? 0} />
        </h2>
        <p className="signal-stage">{current?.attack_stage ?? "Waiting for replay data"}</p>
      </div>
      <div className="signal-bottom">
        <div>
          <span className="meta-label">GROUND TRUTH</span>
          <strong className={current?.actual_is_attack === 1 ? "text-danger" : ""}>
            {current ? current.actual_is_attack === 1 ? "ATTACK" : "BENIGN" : "--"}
          </strong>
        </div>
        <div className="signal-time">
          <span className="meta-label">NETWORK TIME</span>
          <strong>{formatTime(current?.time_window)}</strong>
        </div>
      </div>
      <div className="signal-footnote">
        <Radio size={13} />
        {forecastAvailable && systemStatus?.status === "online" ? "LSTM forecast ready" : "Replay active · forecast unavailable"}
      </div>
    </Tile>
  );
}

function OverviewTile() {
  return (
    <Tile id="overview" className="overview-tile" label="About RAPTOR">
      <p className="overview-intro">
        RAPTOR (Predictive Cyber Defence) is an experimental research prototype exploring the use of
        temporal world modelling for proactive network threat assessment. It investigates how learning
        patterns in network behaviour over time can help anticipate potential security threats rather
        than relying exclusively on the detection of already observed malicious activity.
      </p>
      <div className="overview-topics">
        <article className="overview-topic">
          <span className="overview-topic-number">01 / THE PROBLEM</span>
          <h3>The Problem</h3>
          <p>
            Conventional intrusion detection systems primarily focus on analysing network traffic to
            identify suspicious or malicious activity. While effective for detecting known patterns,
            identifying threats from current observations alone offers limited insight into how network
            behaviour may evolve. This creates an opportunity to explore predictive approaches that can
            anticipate potentially malicious changes before they fully develop.
          </p>
        </article>
        <article className="overview-topic">
          <span className="overview-topic-number">02 / OUR APPROACH</span>
          <h3>Our Approach</h3>
          <p>
            RAPTOR explores this problem through temporal modelling. Using an LSTM-based model, it learns
            sequential patterns in network traffic, predicts subsequent network states, and estimates
            potential threat progression. These predictions are presented through attack probability
            estimates, MITRE ATT&amp;CK-aligned stage assessment, and recursive future-state forecasting.
          </p>
        </article>
        <article className="overview-topic">
          <span className="overview-topic-number">03 / SCOPE &amp; LIMITATIONS</span>
          <h3>Scope &amp; Limitations</h3>
          <p>
            RAPTOR is currently a research prototype and proof of concept, not a production-ready
            security solution. Its implementation demonstrates an experimental predictive architecture
            using network flow data from CSE-CIC-IDS2018. Predictions are model-generated estimates, not
            confirmed future events. Generalisation to unseen environments, prediction calibration,
            real-time deployment, and operational reliability require further investigation and validation.
          </p>
        </article>
      </div>
    </Tile>
  );
}

function MetricTile({
  label,
  value,
  description,
  icon,
  accent,
  className,
}: {
  label: string;
  value: string;
  description: string;
  icon: ReactNode;
  accent: "lime" | "violet" | "amber" | "blue";
  className?: string;
}) {
  return (
    <article className={cn("metric-tile", `metric-${accent}`, className)}>
      <div className="metric-top">
        <span className="metric-label">{label}</span>
        <span className="metric-icon">{icon}</span>
      </div>
      <strong className="metric-number">{value}</strong>
      <span className="metric-description">{description}</span>
    </article>
  );
}

function ThreatChart({
  history,
  index,
  current,
  forecast,
}: {
  history: ReplayRecord[];
  index: number;
  current: ReplayRecord | null;
  forecast: ForecastPlotPoint[];
}) {
  const rows = history.slice(Math.max(0, index - 10), index);
  const chartForecast = forecast.length
    ? forecast.slice(0, 5)
    : current
      ? [{
          step: 1,
          time_window: current.time_window,
          attack_probability: current.attack_probability,
        }]
      : [];
  const width = 720;
  const height = 240;
  const pad = { left: 48, right: 18, top: 16, bottom: 34 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const x = (slot: number) => pad.left + (slot / 14) * plotWidth;
  const values = [
    ...rows.map((row) => row.attack_probability),
    ...chartForecast.map((step) => step.attack_probability),
  ];
  const scaleMax = chartCeiling(Math.max(...values, 0.0005) * 1.15);
  const y = (value: number) =>
    pad.top + (1 - Math.max(0, Math.min(scaleMax, value)) / scaleMax) * plotHeight;
  const historyOffset = 10 - rows.length;
  const historyPoints = rows.map((row, i) => ({
    slot: historyOffset + i,
    value: row.attack_probability,
  }));
  const forecastPoints = chartForecast.map((step) => ({
    slot: 9 + step.step,
    value: step.attack_probability,
    step: step.step,
    time: step.time_window,
  }));
  const makePath = (points: Array<{ slot: number; value: number }>) =>
    points
      .map(({ slot, value }, i) => `${i === 0 ? "M" : "L"} ${x(slot).toFixed(1)} ${y(value).toFixed(1)}`)
      .join(" ");
  const probabilityPath = makePath(historyPoints);
  const futurePath = makePath([
    ...(historyPoints.length ? [historyPoints[historyPoints.length - 1]] : []),
    ...forecastPoints,
  ]);
  const dividerX = (x(9) + x(10)) / 2;
  const thresholdVisible = ALERT_THRESHOLD <= scaleMax;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => fraction * scaleMax);
  const historicalActuals = rows.map((row, i) => ({
    slot: historyOffset + i,
    isAttack: row.actual_is_attack === 1,
  }));
  const futureActuals = chartForecast.map((step) => ({
    slot: 9 + step.step,
    isAttack: history[index + step.step - 1]?.actual_is_attack === 1,
  }));

  return (
    <svg
      className="threat-chart"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Attack probability on a zero to ${formatAxisPercent(scaleMax)} scale. Forecast predictions follow historical one-step predictions. Red marks show actual attack windows.`}
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} className="chart-gridline" />
          <text x={pad.left - 8} y={y(tick) + 3} textAnchor="end" className="chart-axis-label">{formatAxisPercent(tick)}</text>
        </g>
      ))}
      <line x1={dividerX} x2={dividerX} y1={pad.top} y2={height - pad.bottom} className="chart-now-line" />
      {thresholdVisible && (
        <line x1={pad.left} x2={width - pad.right} y1={y(ALERT_THRESHOLD)} y2={y(ALERT_THRESHOLD)} className="chart-threshold" />
      )}
      {rows.length > 0 && <path d={probabilityPath} className="chart-prediction-line" />}
      {futurePath && <path d={futurePath} className="chart-forecast-line" />}
      {[...historicalActuals, ...futureActuals].map(({ slot, isAttack }, i) => (
        isAttack && (
          <line
            key={`actual-${slot}-${i}`}
            x1={x(slot)}
            x2={x(slot)}
            y1={height - pad.bottom - 9}
            y2={height - pad.bottom}
            className="chart-actual-marker"
          />
        )
      ))}
      {forecastPoints.map((point) => (
        <g key={point.step}>
          <circle cx={x(point.slot)} cy={y(point.value)} r="3.5" className="chart-forecast-point" />
          {point.step === 5 && (
            <text x={x(point.slot)} y={Math.max(pad.top + 10, y(point.value) - 10)} textAnchor="middle" className="chart-value-label">
              {formatPercent(point.value, 2)}
            </text>
          )}
        </g>
      ))}
      <text x={pad.left} y={height - 8} className="chart-axis-label">{formatTime(rows[0]?.time_window ?? current?.time_window)}</text>
      <text x={x(10)} y={height - 8} textAnchor="middle" className="chart-now-label">
        T+1 {formatTime(forecastPoints[0]?.time ?? current?.time_window)}
      </text>
      <text x={width - pad.right} y={height - 8} textAnchor="end" className="chart-axis-label">
        {forecastPoints.length > 1 ? `T+5 ${formatTime(forecastPoints[forecastPoints.length - 1].time)}` : "FORECAST"}
      </text>
    </svg>
  );
}

function TrendTile({
  history,
  index,
  forecast,
  current,
  isPlaying,
}: Pick<RaptorBentoProps, "history" | "index" | "forecast" | "current" | "isPlaying">) {
  const graphForecast: ForecastPlotPoint[] = isPlaying
    ? history.slice(index, index + 5).map((row, i) => ({
        step: i + 1,
        time_window: row.time_window,
        attack_probability: row.attack_probability,
      }))
    : forecast;
  const scaleValues = [
    ...history.slice(Math.max(0, index - 10), index).map((row) => row.attack_probability),
    ...graphForecast.map((step) => step.attack_probability),
    ...(!graphForecast.length && current ? [current.attack_probability] : []),
  ];
  const scaleMax = chartCeiling(Math.max(...scaleValues, 0.0005) * 1.15);
  const thresholdText = ALERT_THRESHOLD <= scaleMax
    ? "Alert threshold · 5%"
    : "5% threshold · above scale";
  return (
    <Tile
      id="forecast"
      className="trend-tile"
      label="Threat trajectory"
      action={<span className="trend-time"><Clock3 size={13} /> {formatTime(current?.time_window)}</span>}
    >
      <div className="chart-legend">
        <span><i className="legend-prediction" /> Prior predictions</span>
        <span>
          <i className="legend-forecast" />
          {isPlaying ? "Rolling replay predictions" : forecast.length ? "Recursive forecast" : "Selected replay prediction"}
        </span>
        <span><i className="legend-attack" /> Actual attack window</span>
        <span><i className="legend-threshold" /> {thresholdText}</span>
      </div>
      <ThreatChart history={history} index={index} current={current} forecast={graphForecast} />
      <div className="chart-summary">
        <span><strong>0–{formatAxisPercent(scaleMax)}</strong> probability scale</span>
        <span><ArrowRight size={14} /> Each window = 5 seconds</span>
      </div>
    </Tile>
  );
}

function ForecastTile({
  forecast,
  forecastLoading,
  forecastError,
  forecastAvailable,
  isPlaying,
}: Pick<RaptorBentoProps, "forecast" | "forecastLoading" | "forecastError" | "forecastAvailable" | "isPlaying">) {
  return (
    <Tile
      className="forecast-tile"
      label="5-step forecast"
      action={<span className="subtle-tag">T+1 — T+5</span>}
    >
      {!forecastAvailable ? (
        <div className="forecast-message"><AlertTriangle size={17} /> Live forecast dataset is unavailable.</div>
      ) : isPlaying ? (
        <div className="forecast-message"><Pause size={17} /> Recursive forecast pauses during replay playback.</div>
      ) : forecastLoading && forecast.length === 0 ? (
        <div className="forecast-message"><span className="loading-pulse" /> Calculating forecast…</div>
      ) : forecastError ? (
        <div className="forecast-message forecast-error"><AlertTriangle size={17} /> {forecastError}</div>
      ) : forecast.length === 0 ? (
        <div className="forecast-message">No forecast returned for this window.</div>
      ) : (
        <div className="forecast-steps">
          {forecast.slice(0, 5).map((step) => {
            const alert = step.attack_probability >= ALERT_THRESHOLD;
            return (
              <div className={cn("forecast-step-card", alert && "forecast-step-alert")} key={step.step}>
                <div className="forecast-step-heading">
                  <span>T+{step.step}</span>
                  <small>{formatTime(step.time_window)}</small>
                </div>
                <div className="forecast-step-data">
                  <span>Attack probability</span>
                  <strong className={alert ? "text-danger" : ""}>{formatPercent(step.attack_probability)}</strong>
                </div>
                <div className="forecast-step-data">
                  <span>Threat stage</span>
                  <strong>{step.attack_stage}</strong>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="forecast-note"><Radar size={13} /> Recursive LSTM prediction · 5-second states</div>
    </Tile>
  );
}

function ReplayTile({
  current,
  history,
  index,
  isPlaying,
  speed,
  playbackError,
  onPlayPause,
  onStep,
  onSeek,
  onSpeedChange,
  onNextAlert,
}: Pick<
  RaptorBentoProps,
  "current" | "history" | "index" | "isPlaying" | "speed" | "playbackError" |
  "onPlayPause" | "onStep" | "onSeek" | "onSpeedChange" | "onNextAlert"
>) {
  const replayActivity = useMemo(
    () => history.map((row) => ({
      label: formatTime(row.time_window),
      value: Math.max(0, row.attack_probability * 100),
    })),
    [history],
  );
  const attackIndices = useMemo(
    () => history.flatMap((row, i) => row.actual_is_attack === 1 ? [i] : []),
    [history],
  );
  const replayMaximum = useMemo(
    () => history.reduce((maximum, row) => Math.max(maximum, row.attack_probability * 100), 0),
    [history],
  );
  const thresholdAboveScale = replayActivity.length > 0 && replayMaximum < 5;

  return (
    <Tile
      id="replay"
      className="replay-tile"
      label="Replay control"
      action={<span className="dataset-tag"><span className="live-dot" /> CSE-CIC-IDS2018 · 02-14-2018</span>}
    >
      <div className="replay-toolbar">
        <div className="replay-buttons">
          <button type="button" className="control-primary" onClick={onPlayPause} aria-label={isPlaying ? "Pause replay" : "Play replay"}>
            {isPlaying ? <Pause size={15} /> : <Play size={15} fill="currentColor" />} {isPlaying ? "Pause" : "Play"}
          </button>
          <button type="button" className="control-button" onClick={() => onStep(-10)} aria-label="Step backward ten windows">
            <SkipBack size={14} /> −10
          </button>
          <button type="button" className="control-button" onClick={() => onStep(10)} aria-label="Step forward ten windows">
            +10 <SkipForward size={14} />
          </button>
          <button type="button" className="control-alert" onClick={onNextAlert}>
            <Crosshair size={14} /> Next alert
          </button>
        </div>
        <div className="speed-control" aria-label="Replay speed">
          <span>Speed</span>
          {[1, 10, 20].map((value) => (
            <button
              type="button"
              key={value}
              onClick={() => onSpeedChange(value)}
              className={speed === value ? "speed-active" : ""}
              aria-pressed={speed === value}
            >
              {value}×
            </button>
          ))}
        </div>
      </div>
      {playbackError && <p className="inline-error" role="alert">{playbackError}</p>}
      <div className="replay-chart-wrap">
        <div className="replay-chart-legend">
          <span><i className="legend-prediction" /> Attack probability</span>
          <span><i className="legend-threshold" /> 5% threshold{thresholdAboveScale ? " · above scale" : ""}</span>
          <span><i className="legend-attack" /> Actual attack</span>
        </div>
        {replayActivity.length ? (
          <ActivityRibbon
            data={replayActivity}
            label="Replay attack probability"
            unit=""
            index={index}
            onIndexChange={onSeek}
            formatValue={(value) => `${value.toFixed(2)}%`}
            formatScaleValue={(value) => `${compactRibbonScale.format(value)}%`}
            color="#171816"
            width={1200}
            height={92}
            attackIndices={attackIndices}
            threshold={5}
          />
        ) : (
          <div className="empty-chart">Replay data is not available.</div>
        )}
        <div className="replay-position">
          <span>EARLY REPLAY</span>
          <span>{current ? formatTime(current.time_window) : "--:--:--"} · {index + 1} / {formatNumber(history.length)}</span>
          <span>LATE REPLAY</span>
        </div>
      </div>
    </Tile>
  );
}

function EvaluationTile({ evaluation }: { evaluation: EvaluationMetrics }) {
  return (
    <Tile
      id="evaluation"
      className="evaluation-tile"
      label="Model evaluation"
      action={<span className="subtle-tag">{formatNumber(evaluation.total)} WINDOWS</span>}
    >
      <div className="evaluation-layout">
        <div className="confusion-wrap">
          <table className="confusion-table">
            <thead>
              <tr><th>ACTUAL / PREDICTED</th><th>BENIGN</th><th>ATTACK</th></tr>
            </thead>
            <tbody>
              <tr><th>BENIGN</th><td className="matrix-tn"><strong>{formatNumber(evaluation.trueNegative)}</strong><small>True negative</small></td><td className="matrix-fp"><strong>{formatNumber(evaluation.falsePositive)}</strong><small>False positive</small></td></tr>
              <tr><th>ATTACK</th><td className="matrix-fn"><strong>{formatNumber(evaluation.falseNegative)}</strong><small>False negative</small></td><td className="matrix-tp"><strong>{formatNumber(evaluation.truePositive)}</strong><small>True positive</small></td></tr>
            </tbody>
          </table>
        </div>
        <div className="evaluation-metrics">
          {[
            ["Accuracy", evaluation.accuracy],
            ["Precision", evaluation.precision],
            ["Recall", evaluation.recall],
            ["F1 score", evaluation.f1],
          ].map(([label, value]) => (
            <div className={cn("evaluation-stat", label === "Accuracy" && "evaluation-stat-featured")} key={label}>
              <span>{label}</span><strong>{formatPercent(Number(value), 2)}</strong>
            </div>
          ))}
          <div className="evaluation-stat">
            <span>Attack ratio MAE</span><strong>{Number.isFinite(evaluation.ratioMae) ? evaluation.ratioMae.toFixed(4) : "--"}</strong>
          </div>
        </div>
      </div>
      <p className="evaluation-footnote"><Target size={13} /> Next-state threshold: 5% · Replay evaluation, not a production guarantee.</p>
    </Tile>
  );
}

function AlertTile({ history, index }: { history: ReplayRecord[]; index: number }) {
  const recentAlerts = history
    .slice(Math.max(0, index - 59), index + 1)
    .filter((row) => row.attack_probability >= ALERT_THRESHOLD)
    .slice(-5)
    .reverse();

  return (
    <Tile
      className="alert-tile"
      label="Recent threshold alerts"
      action={<span className="subtle-tag">{recentAlerts.length} IN VIEW</span>}
    >
      {recentAlerts.length ? (
        <ul className="alert-list">
          {recentAlerts.map((row, i) => (
            <li key={`${row.time_window}-${i}`}>
              <span className="alert-icon"><AlertTriangle size={15} /></span>
              <span className="alert-detail">
                <strong>{row.attack_stage || "Predicted attack"}</strong>
                <small>{formatTime(row.time_window)} · {row.actual_is_attack === 1 ? "Actual attack" : "No actual attack label"}</small>
              </span>
              <span className="alert-probability">{formatPercent(row.attack_probability)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty-alerts">
          <Shield size={22} />
          <p>No threshold alerts in the current replay window.</p>
          <small>Alerts appear when predicted probability reaches 5%.</small>
        </div>
      )}
      <div className="alert-footnote"><Activity size={13} /> Last 60 windows · Decision support only</div>
    </Tile>
  );
}

function ArchitectureTile() {
  const layers = [
    { number: "01", component: "Data Ingestion", purpose: "Collect network flow observations", icon: <Network size={17} /> },
    { number: "02", component: "Preprocessing", purpose: "Clean and prepare network features", icon: <Gauge size={17} /> },
    { number: "03", component: "Temporal Representation", purpose: "Construct sequential network windows", icon: <Layers3 size={17} /> },
    { number: "04", component: "World Model", purpose: "Learn temporal dependencies using LSTM", icon: <Workflow size={17} /> },
    { number: "05", component: "Future State & Threat Assessment", purpose: "Forecast states and assess potential threats", icon: <ShieldAlert size={17} /> },
    { number: "06", component: "Visualisation", purpose: "Present forecasts, trajectories and evaluation", icon: <Activity size={17} /> },
  ];
  return (
    <Tile className="architecture-tile" label="Architecture" action={<Workflow size={16} className="tile-action-icon" />}>
      <div className="architecture-grid">
        {layers.map((layer) => (
          <article className="architecture-card" key={layer.number}>
            <div className="architecture-card-top">
              <span className="architecture-layer">Layer {layer.number}</span>
              <span className="architecture-icon">{layer.icon}</span>
            </div>
            <h3>{layer.component}</h3>
            <p>{layer.purpose}</p>
          </article>
        ))}
      </div>
      <p className="architecture-note"><AlertTriangle size={13} /> Early-warning signal only · no automated prevention</p>
    </Tile>
  );
}

export function RaptorBento(props: RaptorBentoProps) {
  const current = props.current;
  return (
    <div className="dashboard">
      <header className="app-header">
        <a className="brand" href="#top" aria-label="RAPTOR dashboard home">
          <span className="brand-mark"><Shield size={19} strokeWidth={2.2} /></span>
          <span className="brand-copy"><strong>RAPTOR</strong><small>Predictive Cyber Defence</small></span>
        </a>
        <nav className="main-nav" aria-label="Dashboard">
          <a href="#overview">Overview</a>
          <a href="#forecast">Forecast</a>
          <a href="#replay">Replay</a>
          <a href="#evaluation">Evaluation</a>
        </nav>
        <div className="header-status">
          <span className="connection-indicator"><i /> {props.systemStatus?.status === "online" ? "SYSTEM ONLINE" : "CONNECTING"}</span>
          <span className="network-chip"><span className="network-dot" /> CIC-IDS2018</span>
        </div>
      </header>

      <main id="top" className="dashboard-main">
        <div className="bento-grid">
          <SummaryTile current={current} history={props.history.slice(0, props.index + 1)} />
          <SignalTile current={current} forecastAvailable={props.forecastAvailable} systemStatus={props.systemStatus} />
          <section className="metric-grid" aria-label="Current forecast metrics">
            <MetricTile label="ATTACK PROBABILITY" value={current ? formatPercent(current.attack_probability) : "--"} description="Predicted next-state likelihood" icon={<Activity size={17} />} accent="lime" />
            <MetricTile label="ATTACK RATIO" value={current ? formatPercent(current.attack_ratio) : "--"} description="Estimated malicious traffic share" icon={<ArrowDown size={17} />} accent="violet" />
            <MetricTile label="PREDICTED STAGE" value={current?.attack_stage ?? "--"} description="Model-inferred attack stage" icon={<Target size={17} />} accent="amber" className="stage-metric" />
            <MetricTile label="STAGE CONFIDENCE" value={current ? formatPercent(current.stage_confidence) : "--"} description="Confidence for predicted stage" icon={<Check size={17} />} accent="blue" />
          </section>

          <TrendTile history={props.history} index={props.index} forecast={props.forecast} current={current} isPlaying={props.isPlaying} />
          <ForecastTile forecast={props.forecast} forecastLoading={props.forecastLoading} forecastError={props.forecastError} forecastAvailable={props.forecastAvailable} isPlaying={props.isPlaying} />

          <ReplayTile
            current={current}
            history={props.history}
            index={props.index}
            isPlaying={props.isPlaying}
            speed={props.speed}
            playbackError={props.playbackError}
            onPlayPause={props.onPlayPause}
            onStep={props.onStep}
            onSeek={props.onSeek}
            onSpeedChange={props.onSpeedChange}
            onNextAlert={props.onNextAlert}
          />

          <EvaluationTile evaluation={props.evaluation} />
          <AlertTile history={props.history} index={props.index} />
          <OverviewTile />
          <ArchitectureTile />
        </div>
      </main>
      <footer className="dashboard-footer">
        <span>RAPTOR · Predictive Cyber Defence</span>
        <span><Shield size={13} /> Decision support · Not autonomous prevention</span>
      </footer>
    </div>
  );
}

export default RaptorBento;
