/* ==========================================================
LOVEPLAY v1.4
games/dotsboxes.js — Timbiriche 6x6 (36 cuadros) en tiempo real
========================================================== */

window.DotsBoxesGame = (() => {

    const BOX_SIZE = 6;
    const DOT_SIZE = BOX_SIZE + 1; /* 7x7 puntos = 6x6 cuadros */
    const H_COUNT = DOT_SIZE * BOX_SIZE; /* 42 líneas horizontales */
    const V_COUNT = BOX_SIZE * DOT_SIZE; /* 42 líneas verticales */
    const TOTAL_BOXES = BOX_SIZE * BOX_SIZE; /* 36 cuadros */

    const state = {
        hEdges: Array(H_COUNT).fill(""),
        vEdges: Array(V_COUNT).fill(""),
        boxes: Array(TOTAL_BOXES).fill(""),
        score: { novio: 0, novia: 0 },
        currentPlayer: "novio",
        gameOver: false,
        winner: null,
        draw: false,
        lastEdgeKey: ""
    };

    let gameRef = null;
    let valueHandler = null;
    let hasInitialRemote = false;

    function buildInitialPayload() {
        return {
            size: BOX_SIZE,
            hEdges: Array(H_COUNT).fill(""),
            vEdges: Array(V_COUNT).fill(""),
            boxes: Array(TOTAL_BOXES).fill(""),
            score: { novio: 0, novia: 0 },
            currentPlayer: "novio",
            gameOver: false,
            winner: null,
            draw: false,
            lastEdgeKey: ""
        };
    }

    function normalizeArray(raw, len) {
        return Array.from({ length: len }, (_, i) => {
            const v = raw && raw[i];
            return (v === "novio" || v === "novia") ? v : "";
        });
    }

    function applyState(raw) {
        const src = raw || buildInitialPayload();
        state.hEdges = normalizeArray(src.hEdges, H_COUNT);
        state.vEdges = normalizeArray(src.vEdges, V_COUNT);
        state.boxes = normalizeArray(src.boxes, TOTAL_BOXES);
        state.score = {
            novio: (src.score && typeof src.score.novio === "number") ? src.score.novio : 0,
            novia: (src.score && typeof src.score.novia === "number") ? src.score.novia : 0
        };
        state.currentPlayer = src.currentPlayer === "novia" ? "novia" : "novio";
        state.gameOver = Boolean(src.gameOver);
        state.winner = src.winner || null;
        state.draw = Boolean(src.draw);
        state.lastEdgeKey = typeof src.lastEdgeKey === "string" ? src.lastEdgeKey : "";
    }

    function hIndex(r, c) { return r * BOX_SIZE + c; }
    function vIndex(r, c) { return r * DOT_SIZE + c; }
    function bIndex(r, c) { return r * BOX_SIZE + c; }

    function capitalize(text) {
        if (!text) return "";
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function updateStatus() {
        if (state.winner) {
            GameManager.setCustomStatus(`🏆 Ganó ${capitalize(state.winner)} (${state.score.novio}–${state.score.novia})`, "win");
            return;
        }
        if (state.draw) {
            GameManager.setCustomStatus(`🤝 Empate (${state.score.novio}–${state.score.novia})`, "neutral");
            return;
        }
        GameManager.setTurn(state.currentPlayer);
    }

    function syncToFirebase() {
        if (!GameManager.isOnlineMultiplayer()) return;
        const ref = window.FirebaseRef("game/dotsboxes");
        if (!ref) return;
        ref.set({
            size: BOX_SIZE,
            hEdges: state.hEdges,
            vEdges: state.vEdges,
            boxes: state.boxes,
            score: state.score,
            currentPlayer: state.currentPlayer,
            gameOver: state.gameOver,
            winner: state.winner,
            draw: state.draw,
            lastEdgeKey: state.lastEdgeKey
        }).catch(() => {});
        Presence.markActivity();
    }

    function connectRealtime() {
        detachRealtime();
        if (!GameManager.isOnlineMultiplayer()) return;

        hasInitialRemote = false;
        gameRef = window.FirebaseRef("game/dotsboxes");
        if (!gameRef) return;

        valueHandler = snapshot => {
            const val = snapshot.val();
            if (!val || val.size !== BOX_SIZE) {
                applyState(buildInitialPayload());
                hasInitialRemote = true;
                syncToFirebase();
                render();
                updateStatus();
                return;
            }
            const prevPlayer = state.currentPlayer;
            applyState(val);
            if (!hasInitialRemote) {
                hasInitialRemote = true;
            } else if (!state.gameOver) {
                GameManager.notifyTurnChange(prevPlayer, state.currentPlayer, "Timbiriche");
            }
            render();
            updateStatus();
        };

        gameRef.on("value", valueHandler);
    }

    function detachRealtime() {
        if (gameRef && valueHandler) {
            gameRef.off("value", valueHandler);
        }
        gameRef = null;
        valueHandler = null;
        hasInitialRemote = false;
    }

    function init() {
        applyState(buildInitialPayload());
        render();
        updateStatus();
        connectRealtime();
    }

    function isBoxComplete(r, c) {
        return Boolean(
            state.hEdges[hIndex(r, c)] &&
            state.hEdges[hIndex(r + 1, c)] &&
            state.vEdges[vIndex(r, c)] &&
            state.vEdges[vIndex(r, c + 1)]
        );
    }

    function handleEdgeClick(type, r, c) {
        if (state.gameOver) return;

        if (!GameManager.isMyTurn(state.currentPlayer)) {
            UI.showNotification(`⏳ Espera el turno de ${capitalize(state.currentPlayer)}`);
            return;
        }

        const player = state.currentPlayer;
        const boxesToCheck = [];

        if (type === "h") {
            const idx = hIndex(r, c);
            if (state.hEdges[idx]) return;
            state.hEdges[idx] = player;
            state.lastEdgeKey = `h-${r}-${c}`;
            if (r > 0) boxesToCheck.push([r - 1, c]);
            if (r < BOX_SIZE) boxesToCheck.push([r, c]);
        } else {
            const idx = vIndex(r, c);
            if (state.vEdges[idx]) return;
            state.vEdges[idx] = player;
            state.lastEdgeKey = `v-${r}-${c}`;
            if (c > 0) boxesToCheck.push([r, c - 1]);
            if (c < BOX_SIZE) boxesToCheck.push([r, c]);
        }

        let closedCount = 0;
        boxesToCheck.forEach(([br, bc]) => {
            const bi = bIndex(br, bc);
            if (!state.boxes[bi] && isBoxComplete(br, bc)) {
                state.boxes[bi] = player;
                state.score[player]++;
                closedCount++;
            }
        });

        const totalClaimed = state.score.novio + state.score.novia;
        if (totalClaimed >= TOTAL_BOXES) {
            state.gameOver = true;
            if (state.score.novio > state.score.novia) {
                state.winner = "novio";
            } else if (state.score.novia > state.score.novio) {
                state.winner = "novia";
            } else {
                state.draw = true;
            }
            render();
            syncToFirebase();
            if (state.winner) {
                GameManager.declareWinner(state.winner);
            } else {
                GameManager.declareDraw();
            }
            return;
        }

        /* Si cerró cuadro(s) repite turno; si no, cambia */
        if (closedCount === 0) {
            state.currentPlayer = player === "novio" ? "novia" : "novio";
        }

        render();
        updateStatus();
        syncToFirebase();
    }

    function render() {
        const container = GameManager.getContainer();
        if (!container) return;

        container.replaceChildren();

        const wrapper = document.createElement("div");
        wrapper.className = "db-wrapper";

        const scoreBar = document.createElement("div");
        scoreBar.className = "bs-fleet-status";

        const novioScore = document.createElement("div");
        novioScore.textContent = `❤️ Novio: ${state.score.novio}`;

        const remEl = document.createElement("div");
        remEl.textContent = `🟦 ${state.score.novio + state.score.novia}/${TOTAL_BOXES}`;

        const noviaScore = document.createElement("div");
        noviaScore.textContent = `💜 Novia: ${state.score.novia}`;

        scoreBar.appendChild(novioScore);
        scoreBar.appendChild(remEl);
        scoreBar.appendChild(noviaScore);
        wrapper.appendChild(scoreBar);

        /* Cuadrícula 17x17 (9 puntos + 8 cuadros por eje) */
        const grid = document.createElement("div");
        grid.className = "db-grid";

        for (let gr = 0; gr < DOT_SIZE + BOX_SIZE; gr++) {
            const isDotRow = gr % 2 === 0;
            const r = Math.floor(gr / 2);

            for (let gc = 0; gc < DOT_SIZE + BOX_SIZE; gc++) {
                const isDotCol = gc % 2 === 0;
                const c = Math.floor(gc / 2);

                if (isDotRow && isDotCol) {
                    const dot = document.createElement("span");
                    dot.className = "db-dot";
                    dot.setAttribute("aria-hidden", "true");
                    grid.appendChild(dot);
                } else if (isDotRow && !isDotCol) {
                    const owner = state.hEdges[hIndex(r, c)];
                    const edge = document.createElement("button");
                    edge.type = "button";
                    edge.className = "db-edge db-edge--h";
                    if (owner) edge.classList.add(`db-edge--${owner}`);
                    if (state.lastEdgeKey === `h-${r}-${c}`) edge.classList.add("db-edge--last");
                    edge.disabled = Boolean(owner) || state.gameOver;
                    edge.setAttribute("aria-label", `Línea horizontal fila ${r + 1}, columna ${c + 1}`);
                    edge.addEventListener("click", () => handleEdgeClick("h", r, c));
                    grid.appendChild(edge);
                } else if (!isDotRow && isDotCol) {
                    const owner = state.vEdges[vIndex(r, c)];
                    const edge = document.createElement("button");
                    edge.type = "button";
                    edge.className = "db-edge db-edge--v";
                    if (owner) edge.classList.add(`db-edge--${owner}`);
                    if (state.lastEdgeKey === `v-${r}-${c}`) edge.classList.add("db-edge--last");
                    edge.disabled = Boolean(owner) || state.gameOver;
                    edge.setAttribute("aria-label", `Línea vertical fila ${r + 1}, columna ${c + 1}`);
                    edge.addEventListener("click", () => handleEdgeClick("v", r, c));
                    grid.appendChild(edge);
                } else {
                    const boxOwner = state.boxes[bIndex(r, c)];
                    const box = document.createElement("div");
                    box.className = "db-box";
                    if (boxOwner) {
                        box.classList.add(`db-box--${boxOwner}`);
                        box.textContent = boxOwner === "novio" ? "♥" : "✦";
                    }
                    grid.appendChild(box);
                }
            }
        }

        wrapper.appendChild(grid);

        const controls = document.createElement("div");
        controls.className = "bs-controls";

        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "button primary-button";
        resetBtn.textContent = "🔄 Nueva Partida";
        resetBtn.addEventListener("click", resetGame);

        controls.appendChild(resetBtn);
        wrapper.appendChild(controls);

        container.appendChild(wrapper);
    }

    function resetGame() {
        applyState(buildInitialPayload());
        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity("🟦 Nueva partida de Timbiriche 6×6");
    }

    function destroy() {
        detachRealtime();
        const container = GameManager.getContainer();
        if (container) container.replaceChildren();
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            size: BOX_SIZE,
            score: state.score,
            currentPlayer: state.currentPlayer,
            gameOver: state.gameOver,
            winner: state.winner,
            draw: state.draw
        }));
    }

    return {
        displayName: "Timbiriche 6×6",
        init,
        connectRealtime,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("dotsboxes", DotsBoxesGame);
