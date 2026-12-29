/* ==========================================================
LOVEPLAY v1.1
games/connect4.js — Conecta 4 (7x6) en tiempo real
========================================================== */

window.Connect4 = (() => {

    const ROWS = 6;
    const COLS = 7;
    const TOTAL_CELLS = ROWS * COLS;

    const state = {
        board: Array(TOTAL_CELLS).fill(""),
        currentPlayer: "novio",
        gameOver: false,
        winningCells: [],
        winner: null,
        draw: false,
        lastMoveIndex: -1
    };

    let gameRef = null;
    let valueHandler = null;
    let hasInitialRemote = false;

    function buildInitialPayload() {
        return {
            board: Array(TOTAL_CELLS).fill(""),
            currentPlayer: "novio",
            gameOver: false,
            winningCells: [],
            winner: null,
            draw: false,
            lastMoveIndex: -1
        };
    }

    function applyState(raw) {
        const src = raw || buildInitialPayload();
        state.board = Array.from({ length: TOTAL_CELLS }, (_, i) => {
            const v = src.board && src.board[i];
            return (v === "novio" || v === "novia") ? v : "";
        });
        state.currentPlayer = src.currentPlayer === "novia" ? "novia" : "novio";
        state.gameOver = Boolean(src.gameOver);
        state.winningCells = Array.isArray(src.winningCells) ? src.winningCells : [];
        state.winner = src.winner || null;
        state.draw = Boolean(src.draw);
        state.lastMoveIndex = typeof src.lastMoveIndex === "number" ? src.lastMoveIndex : -1;
    }

    function toIndex(row, col) {
        return row * COLS + col;
    }

    function capitalize(text) {
        if (!text) return "";
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function updateStatusFromState() {
        if (state.winner) {
            GameManager.setCustomStatus(`🏆 Ganó ${capitalize(state.winner)}`, "win");
            return;
        }
        if (state.draw) {
            GameManager.setCustomStatus("🤝 Empate", "neutral");
            return;
        }
        GameManager.setTurn(state.currentPlayer);
    }

    function syncToFirebase() {
        if (!GameManager.isOnlineMultiplayer()) return;
        const ref = window.FirebaseRef("game/connect4");
        if (!ref) return;
        ref.set({
            board: state.board,
            currentPlayer: state.currentPlayer,
            gameOver: state.gameOver,
            winningCells: state.winningCells,
            winner: state.winner,
            draw: state.draw,
            lastMoveIndex: state.lastMoveIndex
        }).catch(() => {});
        Presence.markActivity();
    }

    function connectRealtime() {
        detachRealtime();
        if (!GameManager.isOnlineMultiplayer()) return;

        hasInitialRemote = false;
        gameRef = window.FirebaseRef("game/connect4");
        if (!gameRef) return;

        valueHandler = snapshot => {
            const val = snapshot.val();
            if (!val) {
                applyState(buildInitialPayload());
                hasInitialRemote = true;
                syncToFirebase();
                renderBoard();
                updateStatusFromState();
                return;
            }
            const prevPlayer = state.currentPlayer;
            applyState(val);
            if (!hasInitialRemote) {
                hasInitialRemote = true;
            } else if (!state.gameOver) {
                GameManager.notifyTurnChange(prevPlayer, state.currentPlayer, "Conecta 4");
            }
            renderBoard();
            updateStatusFromState();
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
        resetState();
        renderBoard();
        updateStatusFromState();
        connectRealtime();
    }

    function resetState() {
        applyState(buildInitialPayload());
    }

    function findAvailableRow(col) {
        for (let r = ROWS - 1; r >= 0; r--) {
            if (state.board[toIndex(r, col)] === "") {
                return r;
            }
        }
        return -1;
    }

    function findWinningCells(row, col, player) {
        const directions = [
            [0, 1],   /* horizontal */
            [1, 0],   /* vertical */
            [1, 1],   /* diagonal abajo-derecha */
            [1, -1]   /* diagonal abajo-izquierda */
        ];

        for (const [dr, dc] of directions) {
            const line = [toIndex(row, col)];

            for (const step of [-1, 1]) {
                let r = row + dr * step;
                let c = col + dc * step;
                while (
                    r >= 0 && r < ROWS &&
                    c >= 0 && c < COLS &&
                    state.board[toIndex(r, c)] === player
                ) {
                    line.push(toIndex(r, c));
                    r += dr * step;
                    c += dc * step;
                }
            }

            if (line.length >= 4) {
                return line;
            }
        }

        return null;
    }

    function checkDraw() {
        return state.board.every(cell => cell !== "");
    }

    function handleDrop(col) {
        if (state.gameOver) return;

        if (!GameManager.isMyTurn(state.currentPlayer)) {
            UI.showNotification(`⏳ Espera el turno de ${capitalize(state.currentPlayer)}`);
            return;
        }

        const row = findAvailableRow(col);
        if (row === -1) {
            UI.showNotification("Esa columna ya está llena");
            return;
        }

        const movingPlayer = state.currentPlayer;
        const idx = toIndex(row, col);
        state.board[idx] = movingPlayer;
        state.lastMoveIndex = idx;

        const winCells = findWinningCells(row, col, movingPlayer);
        if (winCells) {
            state.gameOver = true;
            state.winningCells = winCells;
            state.winner = movingPlayer;
            renderBoard();
            syncToFirebase();
            GameManager.declareWinner(movingPlayer);
            return;
        }

        if (checkDraw()) {
            state.gameOver = true;
            state.draw = true;
            renderBoard();
            syncToFirebase();
            GameManager.declareDraw();
            return;
        }

        state.currentPlayer = movingPlayer === "novio" ? "novia" : "novio";
        renderBoard();
        updateStatusFromState();
        syncToFirebase();
    }

    function renderBoard() {
        const container = GameManager.getContainer();
        if (!container) return;

        container.replaceChildren();

        const wrapper = document.createElement("div");
        wrapper.className = "c4-wrapper";

        const legend = document.createElement("div");
        legend.className = "c4-legend";

        const novioTag = document.createElement("div");
        novioTag.className = "c4-legend-item";
        const novioDot = document.createElement("span");
        novioDot.className = "c4-dot c4-dot--novio";
        novioDot.setAttribute("aria-hidden", "true");
        novioTag.appendChild(novioDot);
        novioTag.appendChild(document.createTextNode("Novio"));

        const noviaTag = document.createElement("div");
        noviaTag.className = "c4-legend-item";
        const noviaDot = document.createElement("span");
        noviaDot.className = "c4-dot c4-dot--novia";
        noviaDot.setAttribute("aria-hidden", "true");
        noviaTag.appendChild(noviaDot);
        noviaTag.appendChild(document.createTextNode("Novia"));

        legend.appendChild(novioTag);
        legend.appendChild(noviaTag);
        wrapper.appendChild(legend);

        /* Indicadores de columna arriba del tablero */
        const headers = document.createElement("div");
        headers.className = "c4-col-headers";
        for (let c = 0; c < COLS; c++) {
            const colBtn = document.createElement("button");
            colBtn.type = "button";
            colBtn.className = "c4-col-btn";
            const colFull = findAvailableRow(c) === -1;
            colBtn.textContent = colFull ? "•" : "↓";
            colBtn.disabled = state.gameOver || colFull;
            colBtn.setAttribute("aria-label", `Soltar ficha en columna ${c + 1}`);
            colBtn.addEventListener("click", () => handleDrop(c));
            headers.appendChild(colBtn);
        }
        wrapper.appendChild(headers);

        /* Tablero 7x6 */
        const board = document.createElement("div");
        board.className = "c4-board";

        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                const idx = toIndex(r, c);
                const val = state.board[idx];

                const slot = document.createElement("button");
                slot.type = "button";
                slot.className = "c4-cell";
                slot.setAttribute(
                    "aria-label",
                    `Columna ${c + 1}, fila ${r + 1}${val ? ": " + val : ""}`
                );

                const disc = document.createElement("span");
                disc.className = "c4-disc";
                if (val === "novio") {
                    disc.classList.add("c4-disc--novio");
                } else if (val === "novia") {
                    disc.classList.add("c4-disc--novia");
                }
                if (idx === state.lastMoveIndex && val) {
                    disc.classList.add("c4-disc--drop");
                }
                if (state.winningCells.includes(idx)) {
                    disc.classList.add("c4-disc--win");
                }

                slot.appendChild(disc);
                slot.addEventListener("click", () => handleDrop(c));
                board.appendChild(slot);
            }
        }

        wrapper.appendChild(board);

        const controls = document.createElement("div");
        controls.className = "c4-controls";

        const resetButton = document.createElement("button");
        resetButton.type = "button";
        resetButton.className = "button primary-button";
        resetButton.textContent = "🔄 Nueva Partida";
        resetButton.addEventListener("click", resetGame);

        controls.appendChild(resetButton);
        wrapper.appendChild(controls);

        container.appendChild(wrapper);
    }

    function resetGame() {
        resetState();
        renderBoard();
        updateStatusFromState();
        syncToFirebase();
        Presence.logActivity("🔴 Nueva partida de Conecta 4");
    }

    function destroy() {
        detachRealtime();
        const container = GameManager.getContainer();
        if (container) container.replaceChildren();
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            board: state.board,
            currentPlayer: state.currentPlayer,
            gameOver: state.gameOver,
            winningCells: state.winningCells,
            winner: state.winner,
            draw: state.draw
        }));
    }

    return {
        displayName: "Conecta 4",
        init,
        connectRealtime,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("connect4", Connect4);
