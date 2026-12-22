// ============================================================
// RAPTOR DASHBOARD
// Replay + Rolling Five-Step Forecast
// ============================================================

let replayData = [];
let currentIndex = 0;

let replayTimer = null;
let replaySpeed = 1;

// Forecast request state
let forecastInFlight = false;
let pendingForecastIndex = null;
let forecastAvailable = true;
let latestForecast = [];

// Tuned alert threshold
const RAPTOR_THRESHOLD = 0.05;


// ============================================================
// LOAD REPLAY DATA
// ============================================================

async function loadReplay() {

    console.log("RAPTOR: Loading replay data...");

    try {

        const response = await fetch("/api/replay");

        if (!response.ok) {
            throw new Error(
                `Replay API returned ${response.status}`
            );
        }

        const data = await response.json();

        replayData = data.predictions || [];

        console.log(
            "RAPTOR: Replay states loaded:",
            replayData.length
        );


        if (replayData.length === 0) {

            console.warn(
                "RAPTOR: No replay data available."
            );

            return;
        }


        // Setup slider & evaluation
        setupTimeline();
        computeEvaluation(replayData);
        setupReplayChart();

        // Start from first state
        currentIndex = 0;


        // Display first state
        updateDashboard(
            replayData[currentIndex]
        );


    } catch (error) {

        console.error(
            "RAPTOR replay error:",
            error
        );

        const position =
            document.getElementById(
                "replay-position"
            );

        if (position) {
            position.textContent =
                "Replay unavailable";
        }
    }
}


// ============================================================
// UPDATE CURRENT DASHBOARD
// ============================================================

function updateDashboard(prediction) {

    if (!prediction) {
        return;
    }


    // --------------------------------------------------------
    // Attack probability
    // --------------------------------------------------------

    const attackProbability =
        Number(
            prediction.attack_probability || 0
        );


    // --------------------------------------------------------
    // Attack ratio
    // --------------------------------------------------------

    const attackRatio =
        Number(
            prediction.attack_ratio || 0
        );


    // --------------------------------------------------------
    // Stage confidence
    // --------------------------------------------------------

    const confidence =
        Number(
            prediction.stage_confidence || 0
        );


    // --------------------------------------------------------
    // Attack probability card
    // --------------------------------------------------------

    const probabilityElement =
        document.getElementById(
            "attack-probability"
        );


    if (probabilityElement) {

        probabilityElement.textContent =
            (attackProbability * 100).toFixed(2) + "%";
    }


    // --------------------------------------------------------
    // Attack ratio card
    // --------------------------------------------------------

    const ratioElement =
        document.getElementById(
            "attack-ratio"
        );


    if (ratioElement) {

        ratioElement.textContent =
            (attackRatio * 100).toFixed(2) + "%";
    }


    // --------------------------------------------------------
    // Attack stage card
    // --------------------------------------------------------

    const stageElement =
        document.getElementById(
            "attack-stage"
        );


    if (stageElement) {

        stageElement.textContent =
            prediction.attack_stage || "Unknown";
    }


    // --------------------------------------------------------
    // Stage confidence card
    // --------------------------------------------------------

    const confidenceElement =
        document.getElementById(
            "stage-confidence"
        );


    if (confidenceElement) {

        confidenceElement.textContent =
            (confidence * 100).toFixed(2) + "%";
    }


    // --------------------------------------------------------
    // Network time
    // --------------------------------------------------------

    const forecastTimeElement =
        document.getElementById(
            "forecast-time"
        );


    if (forecastTimeElement) {

        forecastTimeElement.textContent =
            formatTime(
                prediction.time_window
            );
    }

    const evolutionTimeEl = document.getElementById("evolution-time");
    if (evolutionTimeEl) {
        evolutionTimeEl.textContent = formatTime(prediction.time_window);
    }


    // --------------------------------------------------------
    // Threat status
    // --------------------------------------------------------

    updateThreatStatus(
        attackProbability
    );


    // --------------------------------------------------------
    // Ground truth (Actual)
    // --------------------------------------------------------

    const actualElement = document.getElementById("actual-status");
    if (actualElement) {
        const isActualAttack = Number(prediction.actual_is_attack || 0) === 1;
        const actualStage = prediction.actual_attack_stage || (isActualAttack ? "Attack" : "Benign");
        actualElement.textContent = isActualAttack ? `ATTACK (${actualStage})` : "BENIGN";
        actualElement.style.color = isActualAttack ? "#dc2626" : "#15803d";
    }

    // --------------------------------------------------------
    // Replay position & chart playhead
    // --------------------------------------------------------

    updateReplayPosition();
    drawReplayChart();
    drawPredictionGraph();


    // --------------------------------------------------------
    // Five-step forecast
    // --------------------------------------------------------

    loadForecast(currentIndex);
}


// ============================================================
// THREAT STATUS
// ============================================================

function updateThreatStatus(probability) {

    const status =
        document.getElementById(
            "threat-status"
        );


    if (!status) {
        return;
    }


    if (probability >= 0.70) {

        status.textContent =
            "HIGH RISK";

        status.style.color =
            "#ff7585";

    }

    else if (probability >= 0.30) {

        status.textContent =
            "ELEVATED";

        status.style.color =
            "#e8c257";

    }

    else if (probability >= RAPTOR_THRESHOLD) {

        status.textContent =
            "EARLY WARNING";

        status.style.color =
            "#e8c257";

    }

    else {

        status.textContent =
            "LOW RISK";

        status.style.color =
            "#b2f447";
    }
}


// ============================================================
// LOAD FIVE-STEP FORECAST
// ============================================================

async function loadForecast(index) {

    if (
        !forecastAvailable ||
        replayData.length === 0 ||
        index < 0
    ) {
        return;
    }


    // Always keep the newest requested index
    pendingForecastIndex = index;


    /*
     * If another forecast is already running,
     * don't start another request.
     *
     * The newest index will be processed after
     * the current request finishes.
     */

    if (forecastInFlight) {
        return;
    }


    forecastInFlight = true;


    while (
        pendingForecastIndex !== null
    ) {

        const forecastIndex =
            pendingForecastIndex;


        pendingForecastIndex = null;


        console.log(
            "RAPTOR: Requesting forecast:",
            forecastIndex
        );


        try {

            const response =
                await fetch(
                    `/api/forecast/${forecastIndex}`
                );


            if (!response.ok) {

                throw new Error(
                    `Forecast API returned ${response.status}`
                );
            }


            const data =
                await response.json();


            /*
             * Only render a forecast if it is still
             * relevant enough.
             *
             * If replay has moved several states ahead,
             * the loop below will immediately request
             * the newest position.
             */

            renderForecast(
                data.forecast || []
            );


            console.log(
                "RAPTOR: Forecast rendered:",
                forecastIndex
            );


        } catch (error) {

            console.error(
                "RAPTOR forecast error:",
                error
            );


            const container =
                document.getElementById(
                    "forecast-container"
                );


            if (container) {

                container.innerHTML = `
                    <div class="forecast-error">
                        Unable to load forecast
                    </div>
                `;
            }
        }


        /*
         * If replay moved while the request was
         * executing, pendingForecastIndex now contains
         * the latest replay position.
         *
         * The while loop will process it.
         */
    }


    forecastInFlight = false;
}


// ============================================================
// RENDER FIVE-STEP FORECAST
// ============================================================

function renderForecast(forecast) {

    latestForecast = Array.isArray(forecast) ? forecast : [];
    drawPredictionGraph();

    const container =
        document.getElementById(
            "forecast-container"
        );


    if (!container) {

        console.error(
            "RAPTOR: forecast-container not found."
        );

        return;
    }


    if (
        !forecast ||
        forecast.length === 0
    ) {

        container.innerHTML = `
            <div class="forecast-error">
                No forecast available
            </div>
        `;

        return;
    }


    container.innerHTML =
        forecast
            .map(item => {

                const probability =
                    Number(
                        item.attack_probability || 0
                    ) * 100;


                const ratio =
                    Number(
                        item.attack_ratio || 0
                    ) * 100;


                const confidence =
                    Number(
                        item.stage_confidence || 0
                    ) * 100;


                const stage =
                    item.attack_stage ||
                    "Unknown";


                const step =
                    item.step ||
                    0;


                return `

                    <div class="forecast-card">

                        <div class="forecast-step">
                            T+${step}
                        </div>


                        <div class="forecast-time">
                            ${formatTime(item.time_window)}
                        </div>


                        <div class="forecast-row">

                            <span>
                                ATTACK PROBABILITY
                            </span>

                            <strong>
                                ${probability.toFixed(2)}%
                            </strong>

                        </div>


                        <div class="forecast-row">

                            <span>
                                STAGE
                            </span>

                            <strong>
                                ${stage}
                            </strong>

                        </div>


                        <div class="forecast-row">

                            <span>
                                ATTACK RATIO
                            </span>

                            <strong>
                                ${ratio.toFixed(2)}%
                            </strong>

                        </div>


                        <div class="forecast-row">

                            <span>
                                CONFIDENCE
                            </span>

                            <strong>
                                ${confidence.toFixed(2)}%
                            </strong>

                        </div>

                    </div>

                `;

            })
            .join("");
}


// ============================================================
// START REPLAY
// ============================================================

function startReplay() {

    stopReplay();


    if (replayData.length === 0) {

        console.warn(
            "RAPTOR: Cannot start replay. No data."
        );

        return;
    }


    replayTimer =
        setInterval(() => {


            // End of replay

            if (
                currentIndex >=
                replayData.length - 1
            ) {

                stopReplay();

                setPlayButton(
                    "▶ PLAY"
                );

                return;
            }


            // Move one temporal state forward

            currentIndex++;


            console.log(
                "RAPTOR replay:",
                currentIndex,
                replayData[
                    currentIndex
                ]?.time_window
            );


            // Update dashboard immediately

            updateDashboard(
                replayData[
                    currentIndex
                ]
            );


        }, 1000 / replaySpeed);
}


// ============================================================
// STOP REPLAY
// ============================================================

function stopReplay() {

    if (replayTimer) {

        clearInterval(
            replayTimer
        );

        replayTimer = null;
    }
}


// ============================================================
// PLAY / PAUSE
// ============================================================

function toggleReplay() {

    if (replayTimer) {

        stopReplay();

        setPlayButton(
            "▶ PLAY"
        );

    }

    else {

        startReplay();

        setPlayButton(
            "⏸ PAUSE"
        );
    }
}


// ============================================================
// PLAY BUTTON
// ============================================================

function setPlayButton(text) {

    const button =
        document.getElementById(
            "play-button"
        );


    if (button) {

        button.textContent =
            text;
    }
}


// ============================================================
// REPLAY SPEED
// ============================================================

function setReplaySpeed(speed) {

    replaySpeed =
        Number(speed);


    console.log(
        "RAPTOR: Replay speed:",
        replaySpeed + "x"
    );


    /*
     * Restart timer using the new speed.
     */

    if (replayTimer) {

        startReplay();
    }


    /*
     * Update active button.
     */

    document
        .querySelectorAll(
            ".speed-button"
        )
        .forEach(button => {

            button.classList.remove(
                "active"
            );


            if (
                Number(
                    button.dataset.speed
                ) === replaySpeed
            ) {

                button.classList.add(
                    "active"
                );
            }

        });
}


// ============================================================
// SETUP REPLAY SLIDER
// ============================================================

function setupTimeline() {

    const slider =
        document.getElementById(
            "replay-slider"
        );


    if (!slider) {

        console.warn(
            "RAPTOR: replay-slider not found."
        );

        return;
    }


    slider.min = 0;


    slider.max =
        Math.max(
            0,
            replayData.length - 1
        );


    slider.value =
        currentIndex;


    /*
     * Use oninput instead of addEventListener
     * so duplicate handlers are impossible.
     */

    slider.oninput =
        function () {

            currentIndex =
                Number(
                    this.value
                );


            console.log(
                "RAPTOR: Slider moved:",
                currentIndex
            );


            if (
                replayData[
                    currentIndex
                ]
            ) {

                updateDashboard(
                    replayData[
                        currentIndex
                    ]
                );
            }
        };
}


// ============================================================
// UPDATE REPLAY POSITION
// ============================================================

function updateReplayPosition() {

    const slider =
        document.getElementById(
            "replay-slider"
        );


    const position =
        document.getElementById(
            "replay-position"
        );


    if (slider) {

        slider.value =
            currentIndex;
    }


    if (position) {

        position.textContent =
            `${currentIndex + 1} / ${replayData.length}`;
    }
}


// ============================================================
// STEP REPLAY
// ============================================================

function stepReplay(amount) {

    if (
        replayData.length === 0
    ) {

        return;
    }


    currentIndex +=
        Number(amount);


    /*
     * Keep index inside valid range.
     */

    currentIndex =
        Math.max(
            0,
            Math.min(
                currentIndex,
                replayData.length - 1
            )
        );


    console.log(
        "RAPTOR: Manual step:",
        currentIndex
    );


    updateDashboard(
        replayData[
            currentIndex
        ]
    );
}


// ============================================================
// JUMP TO NEXT RAPTOR ALERT
// ============================================================

function jumpToNextAlert() {

    if (
        replayData.length === 0
    ) {

        return;
    }


    console.log(
        "RAPTOR: Searching for next alert..."
    );


    for (
        let i = currentIndex + 1;
        i < replayData.length;
        i++
    ) {

        const probability =
            Number(
                replayData[i]
                    .attack_probability || 0
            );


        if (
            probability >=
            RAPTOR_THRESHOLD
        ) {

            currentIndex = i;


            console.log(
                "RAPTOR: Next alert found:",
                currentIndex,
                replayData[i].time_window,
                probability
            );


            updateDashboard(
                replayData[
                    currentIndex
                ]
            );


            return;
        }
    }


    console.log(
        "RAPTOR: No further alerts found."
    );
}


// ============================================================
// FORMAT TIMESTAMP
// ============================================================

function formatTime(timestamp) {

    if (
        !timestamp ||
        timestamp === "nan" ||
        timestamp === "NaT" ||
        timestamp === "null" ||
        timestamp === "undefined"
    ) {

        return "--:--:--";
    }


    const value =
        String(timestamp);


    /*
     * Example:
     *
     * 2018-02-14 01:01:40
     *
     * becomes:
     *
     * 01:01:40
     */

    const parts =
        value.split(" ");


    if (
        parts.length >= 2
    ) {

        return parts[1];
    }


    return value;
}


// ============================================================
// KEYBOARD CONTROLS
// ============================================================

document.addEventListener(
    "keydown",
    function (event) {


        // Space = Play / Pause

        if (
            event.code ===
            "Space"
        ) {

            /*
             * Don't interfere with text inputs.
             */

            if (
                event.target.tagName ===
                    "INPUT" ||
                event.target.tagName ===
                    "TEXTAREA"
            ) {

                return;
            }


            event.preventDefault();


            toggleReplay();
        }


        // Arrow Right = next state

        if (
            event.code ===
            "ArrowRight"
        ) {

            stepReplay(1);
        }


        // Arrow Left = previous state

        if (
            event.code ===
            "ArrowLeft"
        ) {

            stepReplay(-1);
        }

    }
);


// ============================================================
// INITIALIZE DASHBOARD
// ============================================================

document.addEventListener(
    "DOMContentLoaded",
    function () {

        console.log(
            "===================================="
        );

        console.log(
            "RAPTOR Dashboard Loaded"
        );

        console.log(
            "Replay + Five-Step Forecast"
        );

        console.log(
            "Alert Threshold:",
            RAPTOR_THRESHOLD
        );

        console.log(
            "===================================="
        );


        loadSystemStatus();
        loadReplay();
    }
);

// ============================================================
// SYSTEM STATUS
// ============================================================

async function loadSystemStatus() {
    const badge = document.getElementById("forecast-mode-badge");
    try {
        const res = await fetch("/api/status");
        if (!res.ok) return;
        const data = await res.json();
        forecastAvailable = data.forecast_available !== false;

        if (badge) {
            if (forecastAvailable) {
                badge.textContent = "FORECAST READY";
                badge.className = "mode-badge ready";
            } else {
                badge.textContent = "REPLAY ONLY";
                badge.className = "mode-badge replay-only";
            }
        }

        if (!forecastAvailable) {
            const container = document.getElementById("forecast-container");
            if (container) {
                container.innerHTML = `
                    <div class="forecast-error">
                        Live 5-step forecasting requires the CSE-CIC-IDS2018 temporal dataset locally (see README.md). Replay Mode and Model Evaluation are active.
                    </div>
                `;
            }
        }
    } catch (err) {
        console.warn("RAPTOR status check failed:", err);
    }
}

// ============================================================
// MODEL EVALUATION & CONFUSION MATRIX
// ============================================================

function computeEvaluation(data) {
    if (!data || data.length === 0) return;

    let tp = 0, fp = 0, fn = 0, tn = 0;
    let absRatioErr = 0;

    for (const row of data) {
        const actual = Number(row.actual_is_attack || 0) === 1 ? 1 : 0;
        const pred = Number(row.attack_probability || 0) >= RAPTOR_THRESHOLD ? 1 : 0;

        if (actual === 1 && pred === 1) tp++;
        else if (actual === 0 && pred === 1) fp++;
        else if (actual === 1 && pred === 0) fn++;
        else tn++;

        const actRatio = Number(row.actual_attack_ratio || 0);
        const predRatio = Number(row.attack_ratio || 0);
        absRatioErr += Math.abs(actRatio - predRatio);
    }

    const total = data.length;
    const accuracy = (tp + tn) / total;
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    const mae = absRatioErr / total;

    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    set("eval-sample-count", `${total.toLocaleString()} WINDOWS`);
    set("cm-tn", tn.toLocaleString());
    set("cm-fp", fp.toLocaleString());
    set("cm-fn", fn.toLocaleString());
    set("cm-tp", tp.toLocaleString());
    set("eval-accuracy", (accuracy * 100).toFixed(2) + "%");
    set("eval-precision", (precision * 100).toFixed(2) + "%");
    set("eval-recall", (recall * 100).toFixed(2) + "%");
    set("eval-f1", (f1 * 100).toFixed(2) + "%");
    set("eval-mae", mae.toFixed(4));
}

// ============================================================
// REPLAY TIMELINE CHART
// ============================================================

function setupReplayChart() {
    const canvas = document.getElementById("replay-chart");
    if (!canvas) return;

    canvas.onclick = function (e) {
        if (!replayData || replayData.length === 0) return;
        const rect = canvas.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        currentIndex = Math.round(ratio * (replayData.length - 1));
        updateDashboard(replayData[currentIndex]);
    };

    window.addEventListener("resize", drawReplayChart);
    window.addEventListener("resize", drawPredictionGraph);
    drawReplayChart();
    drawPredictionGraph();
}

function drawReplayChart() {
    const canvas = document.getElementById("replay-chart");
    if (!canvas || !replayData || replayData.length === 0) return;

    const width = canvas.clientWidth || 800;
    const height = canvas.clientHeight || 120;
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);

    const n = replayData.length;
    const stepX = width / Math.max(1, n - 1);

    // Shaded actual attack regions
    ctx.fillStyle = "rgba(225, 102, 125, 0.16)";
    for (let i = 0; i < n; i++) {
        if (Number(replayData[i].actual_is_attack || 0) === 1) {
            ctx.fillRect(i * stepX, 0, Math.max(1, stepX + 0.5), height);
        }
    }

    // Threshold line (0.05)
    const threshY = height - RAPTOR_THRESHOLD * height;
    ctx.save();
    ctx.strokeStyle = "#c8aa43";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, threshY);
    ctx.lineTo(width, threshY);
    ctx.stroke();
    ctx.restore();

    // Predicted attack probability curve
    ctx.strokeStyle = "#b2f447";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
        const p = Math.max(0, Math.min(1, Number(replayData[i].attack_probability || 0)));
        const x = i * stepX;
        const y = height - p * (height - 6) - 3;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Playhead cursor
    const playX = currentIndex * stepX;
    ctx.strokeStyle = "#f4f6f0";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(playX, 0);
    ctx.lineTo(playX, height);
    ctx.stroke();
}

// ============================================================
// TEMPORAL STATE EVOLUTION & PREDICTION TRAJECTORY GRAPH
// ============================================================

function drawPredictionGraph() {
    const canvas = document.getElementById("prediction-graph");
    if (!canvas || !replayData || replayData.length === 0) return;

    const width = canvas.clientWidth || 860;
    const height = canvas.clientHeight || 240;
    const compact = width < 650;
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);

    const pad = { left: 60, right: 22, top: 18, bottom: 44 };
    const plotW = Math.max(10, width - pad.left - pad.right);
    const plotH = Math.max(10, height - pad.top - pad.bottom);

    const historyLen = 10;
    const futureSteps = 5;
    const totalSlots = historyLen + futureSteps;
    const startIdx = Math.max(0, currentIndex - historyLen + 1);
    const windowRows = replayData.slice(startIdx, currentIndex + 1);

    const slotToX = (slot) => pad.left + (slot / (totalSlots - 1)) * plotW;
    const valToY = (v) => pad.top + (1 - Math.max(0, Math.min(1, v))) * plotH;

    const nowSlot = historyLen - 1;
    const nowX = slotToX(nowSlot);

    // Future forecast zone shading (T+1 .. T+5)
    ctx.fillStyle = "rgba(178, 244, 71, 0.08)";
    ctx.fillRect(nowX, pad.top, pad.left + plotW - nowX, plotH);

    // Horizontal gridlines + Y-axis percentage ticks
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const pct of [0, 0.25, 0.5, 0.75, 1.0]) {
        const y = valToY(pct);
        ctx.strokeStyle = "rgba(220, 228, 214, 0.11)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(pad.left + plotW, y);
        ctx.stroke();

        ctx.fillStyle = "#939990";
        ctx.fillText(`${Math.round(pct * 100)}%`, pad.left - 8, y);
    }

    // Y-axis title: THREAT LEVEL (%)
    ctx.save();
    ctx.translate(14, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#747a72";
    ctx.font = "600 10px Inter, system-ui, sans-serif";
    ctx.fillText("THREAT LEVEL (%)", 0, 0);
    ctx.restore();

    // Threshold line (0.05)
    const threshY = valToY(RAPTOR_THRESHOLD);
    ctx.save();
    ctx.strokeStyle = "#c8aa43";
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.left, threshY);
    ctx.lineTo(pad.left + plotW, threshY);
    ctx.stroke();
    ctx.restore();

    // Vertical NOW divider
    ctx.save();
    ctx.strokeStyle = "rgba(220, 228, 214, 0.46)";
    ctx.lineWidth = 1.25;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(nowX, pad.top);
    ctx.lineTo(nowX, pad.top + plotH);
    ctx.stroke();
    ctx.restore();

    // Helper to plot a historical series right-aligned to nowSlot
    const offset = nowSlot - (windowRows.length - 1);
    const drawSeries = (getter, color, lineWidth, dashed) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        if (dashed) ctx.setLineDash(dashed);
        ctx.beginPath();
        windowRows.forEach((row, i) => {
            const x = slotToX(offset + i);
            const y = valToY(getter(row));
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
    };

    // Actual Attack Ratio (dashed rose)
    drawSeries((r) => Number(r.actual_attack_ratio || 0), "#e18796", 2, [5, 4]);
    // Predicted Attack Ratio (solid indigo)
    drawSeries((r) => Number(r.attack_ratio || 0), "#b190e9", 2, null);
    // Predicted Attack Probability (solid emerald)
    drawSeries((r) => Number(r.attack_probability || 0), "#b2f447", 2.5, null);

    // Current NOW point marker + 5-step forecast extension
    const currentRow = windowRows[windowRows.length - 1];
    if (currentRow) {
        const curProb = Number(currentRow.attack_probability || 0);
        ctx.fillStyle = "#b2f447";
        ctx.beginPath();
        ctx.arc(nowX, valToY(curProb), 4, 0, Math.PI * 2);
        ctx.fill();

        if (latestForecast && latestForecast.length > 0) {
            ctx.save();
            ctx.strokeStyle = "#b2f447";
            ctx.lineWidth = 2.5;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(nowX, valToY(curProb));
            latestForecast.slice(0, futureSteps).forEach((f, idx) => {
                const fx = slotToX(nowSlot + idx + 1);
                const fy = valToY(Number(f.attack_probability || 0));
                ctx.lineTo(fx, fy);
            });
            ctx.stroke();
            ctx.restore();

            ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
            ctx.textAlign = "center";
            latestForecast.slice(0, futureSteps).forEach((f, idx) => {
                const prob = Number(f.attack_probability || 0);
                const fx = slotToX(nowSlot + idx + 1);
                const fy = valToY(prob);
                ctx.fillStyle = "#b2f447";
                ctx.beginPath();
                ctx.arc(fx, fy, 4, 0, Math.PI * 2);
                ctx.fill();

                if (!compact || idx === futureSteps - 1) {
                    ctx.fillStyle = "#d2e7a4";
                    ctx.textBaseline = fy < pad.top + 18 ? "top" : "bottom";
                    ctx.fillText(`${(prob * 100).toFixed(1)}%`, fx, fy < pad.top + 18 ? fy + 7 : fy - 7);
                }
            });
        }
    }

    // X-axis time ticks
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const tickY = pad.top + plotH + 6;

    const firstRow = windowRows[0];
    if (firstRow) {
        ctx.fillStyle = "#858a82";
        ctx.fillText(formatTime(firstRow.time_window), slotToX(offset), tickY);
    }

    ctx.fillStyle = "#e6e9e3";
    ctx.fillText(
        compact ? "NOW" : `NOW (${currentRow ? formatTime(currentRow.time_window) : ""})`,
        nowX,
        tickY
    );

    ctx.fillStyle = "#b2f447";
    for (let s = 1; s <= futureSteps; s++) {
        if (compact && s !== futureSteps) continue;

        const fItem = latestForecast && latestForecast[s - 1];
        const label = compact
            ? `T+${s}`
            : s === 5 && fItem && fItem.time_window
                ? `T+5 (${formatTime(fItem.time_window)})`
                : `T+${s}`;
        ctx.fillText(label, slotToX(nowSlot + s), tickY);
    }

    // X-axis title: TIME (5-SECOND WINDOWS)
    ctx.fillStyle = "#858a82";
    ctx.font = "600 10px Inter, system-ui, sans-serif";
    ctx.fillText("TIME (5-SECOND WINDOWS)", pad.left + plotW / 2, pad.top + plotH + 24);
}