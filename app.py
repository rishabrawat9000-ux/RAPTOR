import os
import numpy as np
import pandas as pd

from flask import Flask, jsonify, send_from_directory

from inference.predictor import forecast_future_states


# =====================================================
# FLASK
# =====================================================

app = Flask(__name__)


# =====================================================
# PATHS
# =====================================================

BASE_DIR = os.path.dirname(
    os.path.abspath(__file__)
)

TEMPORAL_PATH = os.path.join(
    BASE_DIR,
    "data",
    "processed",
    "02-14-2018_temporal_states.csv"
)

REPLAY_PATH = os.path.join(
    BASE_DIR,
    "outputs",
    "raptor_replay.csv"
)

FRONTEND_BUILD_PATH = os.path.join(
    BASE_DIR,
    "static",
    "react"
)


# =====================================================
# EXACT 27 MODEL FEATURES
# =====================================================

FEATURES = [

    "Tot Fwd Pkts",

    "Tot Bwd Pkts",

    "TotLen Fwd Pkts",

    "TotLen Bwd Pkts",

    "Flow Byts/s",

    "Flow Pkts/s",

    "Flow Duration",

    "Fwd Pkt Len Mean",

    "Bwd Pkt Len Mean",

    "Fwd Pkt Len Std",

    "Bwd Pkt Len Std",

    "Flow IAT Mean",

    "Flow IAT Std",

    "Flow IAT Max",

    "Flow IAT Min",

    "SYN Flag Cnt",

    "ACK Flag Cnt",

    "RST Flag Cnt",

    "FIN Flag Cnt",

    "PSH Flag Cnt",

    "Pkt Len Min",

    "Pkt Len Max",

    "Pkt Len Mean",

    "Pkt Len Std",

    "Pkt Size Avg",

    "Dst Port",

    "Protocol"

]


# =====================================================
# DASHBOARD
# =====================================================

@app.route("/")
def dashboard():

    return send_from_directory(
        FRONTEND_BUILD_PATH,
        "index.html"
    )


# =====================================================
# STATUS
# =====================================================

@app.route("/api/status")
def status():

    return jsonify({

        "system": "RAPTOR",

        "status": "online",

        "mode": "replay",

        "model": "LSTM",

        "forecast_available": TEMPORAL_DF is not None

    })


# =====================================================
# DATA CACHE (LOADED ONCE AT STARTUP)
# =====================================================

def _load_replay_data():
    if not os.path.exists(REPLAY_PATH):
        print(f"Replay file not found: {REPLAY_PATH}")
        return None

    df = pd.read_csv(REPLAY_PATH)
    df = df.replace([np.inf, -np.inf], np.nan).fillna(0)
    if "time_window" in df.columns:
        df["time_window"] = df["time_window"].astype(str)
    print(f"Cached replay states: {len(df)}")
    return df.to_dict(orient="records")


def _load_temporal_data():
    if not os.path.exists(TEMPORAL_PATH):
        print(f"Temporal state file not found (forecasting disabled): {TEMPORAL_PATH}")
        return None

    df = pd.read_csv(TEMPORAL_PATH, engine="python", on_bad_lines="warn")
    missing_features = [f for f in FEATURES if f not in df.columns]
    if missing_features:
        raise ValueError("Missing model features: " + str(missing_features))

    df[FEATURES] = (
        df[FEATURES]
        .apply(pd.to_numeric, errors="coerce")
        .replace([np.inf, -np.inf], np.nan)
        .fillna(0)
    )
    print(f"Cached temporal states: {len(df)}")
    return df


REPLAY_RECORDS = _load_replay_data()
TEMPORAL_DF = _load_temporal_data()


# =====================================================
# REPLAY DATA
# =====================================================

@app.route("/api/replay")
def replay():

    try:

        if REPLAY_RECORDS is None:

            return jsonify({

                "error": "Replay file not found"

            }), 404

        return jsonify({

            "predictions": REPLAY_RECORDS

        })

    except Exception:

        import traceback

        traceback.print_exc()

        return jsonify({

            "error": "Internal server error"

        }), 500


# =====================================================
# FIVE-STEP FORECAST
# =====================================================

@app.route("/api/forecast/<int:index>")
def forecast(index):

    try:

        print()
        print(
            "=========================================="
        )

        print(
            f"RAPTOR FORECAST REQUEST: {index}"
        )

        print(
            "=========================================="
        )


        # -------------------------------------------------
        # CHECK INDEX
        # -------------------------------------------------

        if index < 0:

            return jsonify({

                "error":
                    "Index cannot be negative"

            }), 400


        # -------------------------------------------------
        # CHECK TEMPORAL DATASET
        # -------------------------------------------------

        if TEMPORAL_DF is None:

            return jsonify({

                "error":
                    "Temporal dataset not available. "
                    "Download the CSE-CIC-IDS2018 dataset (see README.md) to enable live forecasting."

            }), 404

        df = TEMPORAL_DF


        # -------------------------------------------------
        # 20-STATE INPUT WINDOW
        # -------------------------------------------------

        start_index = index

        end_index = index + 20


        if end_index > len(df):

            return jsonify({

                "error":
                    "Not enough temporal states "

                    f"for index {index}",

                "available_states":
                    len(df),

                "required_end":
                    end_index

            }), 400


        # -------------------------------------------------
        # EXTRACT 20 × 27
        # -------------------------------------------------

        sequence = (
            df[FEATURES]
            .iloc[start_index:end_index]
            .to_numpy(dtype=np.float32)
        )

        print(
            "Model sequence shape:",
            sequence.shape
        )


        # -------------------------------------------------
        # SAFETY CHECK
        # -------------------------------------------------

        if sequence.shape != (
            20,
            27
        ):

            raise ValueError(

                "Invalid model input shape: "

                + str(sequence.shape)

            )


        # -------------------------------------------------
        # FIVE-STEP RECURSIVE FORECAST
        # -------------------------------------------------

        forecasts = forecast_future_states(

            sequence,

            steps=5

        )


        # -------------------------------------------------
        # ADD FUTURE TIMESTAMPS
        # -------------------------------------------------

        for prediction in forecasts:

            step = int(
                prediction["step"]
            )


            # The observed sequence occupies:
            #
            # index ... index + 19
            #
            # Therefore:
            #
            # t+1 = index + 20
            # t+2 = index + 21
            # ...
            # t+5 = index + 24

            future_index = (
                index + 19 + step
            )


            if future_index < len(df):

                timestamp = (

                    df.iloc[
                        future_index
                    ]["time_window"]

                )

                prediction[
                    "time_window"
                ] = str(
                    timestamp
                )

            else:

                prediction[
                    "time_window"
                ] = None


        # -------------------------------------------------
        # PRINT FORECAST
        # -------------------------------------------------

        print()

        print(
            "FIVE-STEP FORECAST"
        )

        print(
            "-------------------"
        )


        for prediction in forecasts:

            print(

                f"t+{prediction['step']} | "

                f"Probability: "
                f"{prediction['attack_probability']:.6f} | "

                f"Ratio: "
                f"{prediction['attack_ratio']:.6f} | "

                f"Stage: "
                f"{prediction['attack_stage']} | "

                f"Confidence: "
                f"{prediction['stage_confidence']:.6f}"

            )


        print()

        print(
            "Forecast successful."
        )


        return jsonify({

            "index":
                index,

            "forecast":
                forecasts

        })


    except Exception:

        import traceback

        print()
        print("==========================================")
        print("RAPTOR FORECAST ERROR")
        print("==========================================")
        traceback.print_exc()
        print("==========================================")
        print()

        return jsonify({

            "error": "Internal server error"

        }), 500


# =====================================================
# RUN
# =====================================================

if __name__ == "__main__":

    port = int(os.environ.get("PORT", 5000))
    host = os.environ.get(
        "HOST",
        "0.0.0.0" if "PORT" in os.environ else "127.0.0.1"
    )
    debug = os.environ.get("FLASK_DEBUG", "false").lower() == "true"

    print()
    print("==========================================")
    print("        RAPTOR PREDICTIVE CYBER DEFENCE")
    print("==========================================")
    print("Temporal data:", TEMPORAL_PATH)
    print("Replay data:", REPLAY_PATH)
    print(f"Listening on: http://{host}:{port}")
    print("==========================================")

    app.run(
        host=host,
        port=port,
        debug=debug
    )