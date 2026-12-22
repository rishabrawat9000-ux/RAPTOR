export interface SystemStatus {
  system: string;
  status: string;
  mode: string;
  model: string;
  forecast_available: boolean;
}

export interface ReplayRecord {
  time_window: string;
  attack_probability: number;
  attack_ratio: number;
  attack_stage: string;
  stage_confidence: number;
  actual_is_attack: number;
  actual_attack_ratio: number;
  actual_attack_stage: string;
}

export interface ForecastStep {
  step: number;
  time_window: string | null;
  attack_probability: number;
  attack_ratio: number;
  attack_stage: string;
  stage_confidence: number;
}

interface ReplayResponse {
  predictions: ReplayRecord[];
}

interface ForecastResponse {
  index: number;
  forecast: ForecastStep[];
}

async function requestJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body: { error?: string } = await response.json();
      if (body.error) detail = body.error;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw error;
    }
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}

export function getStatus(signal?: AbortSignal) {
  return requestJson<SystemStatus>("/api/status", signal);
}

export async function getReplay(signal?: AbortSignal) {
  const response = await requestJson<ReplayResponse>("/api/replay", signal);
  return response.predictions;
}

export async function getForecast(index: number, signal?: AbortSignal) {
  const response = await requestJson<ForecastResponse>(`/api/forecast/${index}`, signal);
  return response.forecast;
}
