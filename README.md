# RAPTOR — Predictive Cyber Defence

RAPTOR is an experimental research prototype exploring temporal world modelling for proactive network threat assessment. It uses an LSTM-based model to learn sequential patterns in network flow data, predict subsequent network states, and estimate potential threat progression.

The dashboard combines a chronological replay with attack-probability estimates, threat-stage assessments, recursive forecasts, and model evaluation metrics.

> **Research prototype:** RAPTOR is not a production-ready security solution. Model predictions are estimates, not confirmed future events. Do not use the project as the sole basis for security decisions or automated prevention.

## What RAPTOR shows

- **Temporal replay:** 6,489 precomputed five-second windows, with pointer and keyboard seeking. Replay starts automatically at 10× when the dashboard loads.
- **Threat trajectory:** prior replay predictions, recursive forecasts, actual attack labels, and the 5% alert threshold.
- **Five-step forecast:** recursively predicts the next five states when the temporal dataset is available.
- **Evaluation:** confusion matrix, accuracy, precision, recall, F1, and attack-ratio mean absolute error.
- **Architecture and overview:** documents the RAPTOR layers, research motivation, approach, and limitations.

The replay is generated from CSE-CIC-IDS2018 data, specifically the 14 February 2018 capture. Attack stages are model-generated, MITRE ATT&CK-aligned assessments; they should not be interpreted as verified attack attribution.

## Technology

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Lucide icons
- **API/server:** Python, Flask, Gunicorn
- **Inference:** TensorFlow/Keras LSTM, scikit-learn scaler and stage encoder
- **Hosting:** Static dashboard on Vercel; Python API on Render

## Project layout

```text
RAPTOR/
├── app.py                         # Flask API and local dashboard server
├── frontend/                      # React/TypeScript Vite application
│   ├── src/components/ui/         # Dashboard, replay ribbon, and tiles
│   └── src/lib/                   # Typed API client and utilities
├── inference/
│   ├── predictor.py               # LSTM inference and recursive forecasts
│   ├── replay.py                  # Replay generation
│   └── models/                    # Model, scaler, and stage encoder
├── preprocessing/feature.py       # Network-flow feature preprocessing
├── outputs/raptor_replay.csv      # Precomputed dashboard replay
├── static/react/                  # Production frontend bundle for Flask
├── requirements.txt               # Python dependencies
├── render.yaml                    # Render Blueprint configuration
├── vercel.json                    # Vercel frontend and API routing
└── Procfile                       # Gunicorn start command
```

## Requirements

- Python 3.11 (recommended; Render is configured for Python 3.11.11)
- Node.js and npm compatible with the versions in the Vercel build environment
- The tracked model files under `inference/models/` and replay CSV at `outputs/raptor_replay.csv`

The raw and processed datasets under `data/` are excluded from Git. The repository can run replay mode without them. Live forecasts require the processed temporal-state CSV described below.

## Run locally

From the repository root, create and activate a Python environment, then install dependencies and build the frontend:

```bash
python3.11 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
npm ci --prefix frontend
npm run build --prefix frontend
python app.py
```

Open [http://127.0.0.1:5000](http://127.0.0.1:5000). Flask serves the built dashboard and API from the same origin.

### Frontend development with Vite

Run Flask and Vite in separate terminals:

```bash
# Terminal 1, repository root
python app.py

# Terminal 2, repository root
npm run dev --prefix frontend
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite proxies `/api` requests to Flask at port 5000. After frontend changes, rebuild the Flask-served bundle with:

```bash
npm run build --prefix frontend
```

Useful frontend checks:

```bash
npm run lint --prefix frontend
npm run build --prefix frontend
```

## API

| Endpoint | Description |
|---|---|
| `GET /api/status` | Service status and whether live forecasting is available |
| `GET /api/replay` | Precomputed chronological replay records |
| `GET /api/forecast/<index>` | Five-step recursive forecast from a temporal window index |

Forecasting needs `data/processed/02-14-2018_temporal_states.csv` with the expected 27 model features and a `time_window` column. The API returns an explanatory error if this dataset is missing.

## Data and model notes

RAPTOR uses CSE-CIC-IDS2018 network-flow data. The raw capture is large and is not included in the repository. Obtain it from the [official CSE-CIC-IDS2018 dataset page](https://www.unb.ca/cic/datasets/ids-2018.html), subject to its terms of use.

To enable forecasts, place the processed temporal states at:

```text
data/processed/02-14-2018_temporal_states.csv
```

The model consumes 20 consecutive temporal states, each represented by 27 network-flow features. The predictor uses the tracked model, scaler, and stage encoder in `inference/models/`. Forecast accuracy, calibration, generalisation to unseen environments, real-time performance, and operational reliability require additional validation.

## Deploy

### Vercel frontend + Render API

The recommended setup serves the static React dashboard through Vercel and runs Flask/TensorFlow on Render. The root [vercel.json](./vercel.json) defines the frontend build, static output directory, SPA fallback, and proxy of `/api/*` to:

```text
https://raptor-cyber-defence.onrender.com
```

If the Render service uses a different hostname, update the API rewrite destination in `vercel.json` before deploying.

1. Push the repository to GitHub.
2. Deploy the Python service on Render from this repository. Render detects [render.yaml](./render.yaml), which installs `requirements.txt`, runs Gunicorn, and uses `/api/status` as its health check.
3. Confirm the Render `/api/status` endpoint responds successfully.
4. Import the same repository into Vercel using the **repository root** as the project root. Vercel reads `vercel.json` for the install command, build command, output directory, and rewrites.
5. Deploy the Vercel project and check that the dashboard can load `/api/status` and `/api/replay`.

Vercel hosts the frontend only; it does not host this TensorFlow-backed Flask application. Replay mode requires the tracked replay CSV and model files to be present in the Render checkout. Live five-step forecasts will remain unavailable on Render until the temporal-state CSV is provided there. Keep large raw datasets out of the Git repository.

### Render-only deployment

The Render Blueprint also serves the built dashboard and Flask API together. Deploy the repository as a Blueprint and ensure the production bundle in `static/react/` is present and current.

## Scope and limitations

RAPTOR demonstrates a predictive architecture using a specific dataset and an experimental model. It is not a production security product, does not guarantee detection or prevention, and its estimates are not confirmed future events. Generalisation, calibration, real-time deployment, and operational reliability need further independent investigation and validation.
