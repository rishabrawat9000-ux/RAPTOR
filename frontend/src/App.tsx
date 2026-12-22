import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, LoaderCircle } from "lucide-react";
import RaptorBento from "@/components/ui/raptor-bento";
import type { EvaluationMetrics } from "@/components/ui/raptor-bento";
import { getForecast, getReplay, getStatus } from "@/lib/raptor-api";
import type { ForecastStep, ReplayRecord, SystemStatus } from "@/lib/raptor-api";
import "./App.css";

const ALERT_THRESHOLD = 0.05;

function calculateEvaluation(rows: ReplayRecord[]): EvaluationMetrics {
  let truePositive = 0;
  let falsePositive = 0;
  let falseNegative = 0;
  let trueNegative = 0;
  let ratioError = 0;

  for (const row of rows) {
    const actual = row.actual_is_attack === 1;
    const predicted = row.attack_probability >= ALERT_THRESHOLD;
    if (actual && predicted) truePositive += 1;
    else if (!actual && predicted) falsePositive += 1;
    else if (actual) falseNegative += 1;
    else trueNegative += 1;
    ratioError += Math.abs(row.actual_attack_ratio - row.attack_ratio);
  }

  const total = rows.length;
  const precision = truePositive + falsePositive
    ? truePositive / (truePositive + falsePositive)
    : 0;
  const recall = truePositive + falseNegative
    ? truePositive / (truePositive + falseNegative)
    : 0;

  return {
    total,
    truePositive,
    falsePositive,
    falseNegative,
    trueNegative,
    accuracy: total ? (truePositive + trueNegative) / total : 0,
    precision,
    recall,
    f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
    ratioMae: total ? ratioError / total : 0,
  };
}

function App() {
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [history, setHistory] = useState<ReplayRecord[]>([]);
  const [forecast, setForecast] = useState<ForecastStep[]>([]);
  const [forecastIndex, setForecastIndex] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const [speed, setSpeed] = useState(10);
  const [isPlaying, setIsPlaying] = useState(true);
  const [initialLoading, setInitialLoading] = useState(true);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [forecastError, setForecastError] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadDashboard() {
      try {
        const [status, replay] = await Promise.all([
          getStatus(controller.signal),
          getReplay(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setSystemStatus(status);
        setHistory(replay);
        setIndex(0);
        setSpeed(10);
        setIsPlaying(replay.length > 0);
        setLoadError(null);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setLoadError(error instanceof Error ? error.message : "Unable to load RAPTOR data.");
      } finally {
        if (!controller.signal.aborted) setInitialLoading(false);
      }
    }

    void loadDashboard();
    return () => controller.abort();
  }, []);

  const forecastAvailable = systemStatus?.forecast_available ?? false;
  useEffect(() => {
    if (!forecastAvailable || history.length === 0 || isPlaying) return;

    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      setForecastLoading(true);
      setForecastError(null);
      try {
        const steps = await getForecast(index, controller.signal);
        if (!controller.signal.aborted) {
          setForecast(steps);
          setForecastIndex(index);
          setForecastError(null);
        }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setForecast([]);
          setForecastError(error instanceof Error ? error.message : "Unable to load forecast.");
          setForecastIndex(index);
        }
      } finally {
        if (!controller.signal.aborted) setForecastLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [forecastAvailable, history.length, index, isPlaying]);

  useEffect(() => {
    if (!isPlaying || history.length === 0) return;
    const timer = window.setInterval(() => {
      setIndex((current) => {
        if (current >= history.length - 1) {
          setIsPlaying(false);
          return current;
        }
        return current + 1;
      });
    }, 1000 / speed);
    return () => window.clearInterval(timer);
  }, [history.length, isPlaying, speed]);

  const current = history[index] ?? null;
  const selectedForecast = forecastIndex === index ? forecast : [];
  const selectedForecastError = forecastIndex === index ? forecastError : null;
  const selectedForecastLoading = forecastAvailable
    && !isPlaying
    && (forecastLoading || forecastIndex !== index);
  const evaluation = useMemo(() => calculateEvaluation(history), [history]);

  const seek = useCallback((nextIndex: number) => {
    if (history.length === 0) return;
    setIndex(Math.max(0, Math.min(history.length - 1, nextIndex)));
    setPlaybackError(null);
  }, [history.length]);

  const step = useCallback((amount: number) => {
    setIsPlaying(false);
    seek(index + amount);
  }, [index, seek]);

  const playPause = useCallback(() => {
    if (history.length === 0) {
      setPlaybackError("Replay data is not available.");
      return;
    }
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      if (index >= history.length - 1) setIndex(0);
      setPlaybackError(null);
      setIsPlaying(true);
    }
  }, [history.length, index, isPlaying]);

  const nextAlert = useCallback(() => {
    setIsPlaying(false);
    const next = history.findIndex(
      (row, rowIndex) => rowIndex > index && row.attack_probability >= ALERT_THRESHOLD,
    );
    if (next === -1) {
      setPlaybackError("No further alerts in the remaining replay windows.");
      return;
    }
    setPlaybackError(null);
    setIndex(next);
  }, [history, index]);

  useEffect(() => {
    function handleKeyboard(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, button, a, [role='slider']")) return;
      if (event.code === "Space") {
        event.preventDefault();
        playPause();
      } else if (event.code === "ArrowRight") {
        step(1);
      } else if (event.code === "ArrowLeft") {
        step(-1);
      }
    }

    window.addEventListener("keydown", handleKeyboard);
    return () => window.removeEventListener("keydown", handleKeyboard);
  }, [playPause, step]);

  if (initialLoading) {
    return (
      <div className="app-loading">
        <LoaderCircle size={24} className="loading-spin" />
        <span>Loading RAPTOR telemetry…</span>
      </div>
    );
  }

  return (
    <>
      {loadError && (
        <div className="global-error" role="alert">
          <AlertCircle size={17} />
          <span>Unable to load the dashboard: {loadError}</span>
        </div>
      )}
      {!loadError && history.length === 0 && (
        <div className="global-error" role="status">
          <AlertCircle size={17} />
          <span>Replay data is empty. Check the configured RAPTOR replay dataset.</span>
        </div>
      )}
      <RaptorBento
        current={current}
        history={history}
        forecast={selectedForecast}
        forecastLoading={selectedForecastLoading}
        forecastError={selectedForecastError}
        forecastAvailable={forecastAvailable}
        systemStatus={systemStatus}
        evaluation={evaluation}
        index={index}
        isPlaying={isPlaying}
        speed={speed}
        playbackError={playbackError}
        onPlayPause={playPause}
        onStep={step}
        onSeek={seek}
        onSpeedChange={(value) => {
          setSpeed(value);
          setPlaybackError(null);
        }}
        onNextAlert={nextAlert}
      />
    </>
  );
}

export default App;
