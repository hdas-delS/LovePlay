/* ==========================================================
LOVEPLAY v1.0
games/tictactoe.js — Tres en Raya en tiempo real
========================================================== */

window.TicTacToe = (() => {

    const state = {
        board: ["", "", "", "", "", "", "", "", ""],
        currentPlayer: "novio",
        gameOver: false,
        winningLine: [],
        winner: null,
        draw: false
    };

    const WIN_PATTERNS = [
        [0,1,2], [3,4,5], [6,7,8],
        [0,3,6], [1,4,7], [2,5,8],
        [0,4,8], [2,4,6]
    ];

    let gameRef = null;
    let valueHandler = null;
    let hasInitialRemote = false;

    function buildInitialPayload() {
        return {
            board: ["", "", "", "", "", "", "", "", ""],
            currentPlayer: "novio",
            gameOver: false,
            winningLine: [],
            winner: null,
            draw: false
        };
    }

    function applyState(raw) {
        const src = raw || buildInitialPayload();
        state.board = Array.from({ length: 9 }, (_, i) =>
            (src.board && typeof src.board[i] === "string") ? src.board[i] : ""
        );
        state.currentPlayer = src.currentPlayer === "novia" ? "novia" : "novio";
        state.gameOver = Boolean(src.gameOver);
        state.winningLine = Array.isArray(src.winningLine) ? src.winningLine : [];
        state.winner = src.winner || null;
        state.draw = Boolean(src.draw);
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
        const ref = window.FirebaseRef("game/tictactoe");
        if (!ref) return;
        ref.set({
            board: state.board,
            currentPlayer: state.currentPlayer,
            gameOver: state.gameOver,
            winningLine: state.winningLine,
            winner: state.winner,
            draw: state.draw
        }).catch(() => {});
        Presence.markActivity();
    }

    function connectRealtime() {
        detachRealtime();
        if (!GameManager.isOnlineMultiplayer()) return;

        hasInitialRemote = false;
        gameRef = window.FirebaseRef("game/tictactoe");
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
                GameManager.notifyTurnChange(prevPlayer, state.currentPlayer, "Tres en Raya");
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

    function renderBoard() {
        const container = GameManager.getContainer();
        if (!container) return;

        container.replaceChildren();

        const board = document.createElement("div");
        board.className = "ttt-board";

        state.board.forEach((value, index) => {
            const cell = document.createElement("button");
            cell.type = "button";
            cell.className = "ttt-cell";
            if (value === "X") cell.classList.add("ttt-cell--x");
            if (value === "O") cell.classList.add("ttt-cell--o");
            if (state.winningLine.includes(index)) cell.classList.add("ttt-cell--win");
            cell.textContent = value;
            cell.setAttribute("aria-label", `Casilla ${index + 1}${value ? ": " + value : ""}`);
            cell.addEventListener("click", () => handleMove(index));
            board.appendChild(cell);
        });

        container.appendChild(board);

        renderControls(container);
    }

    function renderControls(container) {
        const controls = document.createElement("div");
        controls.className = "ttt-controls";

        const resetButton = document.createElement("button");
        resetButton.type = "button";
        resetButton.className = "button primary-button";
        resetButton.textContent = "🔄 Nueva Partida";
        resetButton.addEventListener("click", resetGame);

        controls.appendChild(resetButton);
        container.appendChild(controls);
    }

    function handleMove(index) {
        if (state.gameOver) return;
        if (state.board[index] !== "") return;

        if (!GameManager.isMyTurn(state.currentPlayer)) {
            UI.showNotification(`⏳ Espera el turno de ${capitalize(state.currentPlayer)}`);
            return;
        }

        const movingPlayer = state.currentPlayer;
        state.board[index] = getSymbol(movingPlayer);

        const winPattern = findWinningPattern();
        if (winPattern) {
            state.gameOver = true;
            state.winningLine = winPattern;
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

        switchPlayer();
        renderBoard();
        updateStatusFromState();
        syncToFirebase();
    }

    function switchPlayer() {
        state.currentPlayer = state.currentPlayer === "novio" ? "novia" : "novio";
    }

    function getSymbol(player) {
        return player === "novio" ? "X" : "O";
    }

    function findWinningPattern() {
        return WIN_PATTERNS.find(pattern => {
            const [a, b, c] = pattern;
            const first = state.board[a];
            if (first === "") return false;
            return first === state.board[b] && first === state.board[c];
        }) || null;
    }

    function checkDraw() {
        return state.board.every(cell => cell !== "");
    }

    function resetGame() {
        resetState();
        renderBoard();
        updateStatusFromState();
        syncToFirebase();
        Presence.logActivity("🔄 Nueva partida de Tres en Raya");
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
            winningLine: state.winningLine,
            winner: state.winner,
            draw: state.draw
        }));
    }

    return {
        displayName: "Tres en Raya",
        init,
        connectRealtime,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("tictactoe", TicTacToe);
