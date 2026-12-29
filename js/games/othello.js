/* ==========================================================
LOVEPLAY v1.2
games/othello.js — Othello / Reversi (8x8) en tiempo real
========================================================== */

window.OthelloGame = (() => {

    const SIZE = 8;
    const TOTAL = SIZE * SIZE;
    const DIRS = [
        [-1, -1], [-1, 0], [-1, 1],
        [0, -1],           [0, 1],
        [1, -1],  [1, 0],  [1, 1]
    ];

    const state = {
        board: Array(TOTAL).fill(""),
        currentPlayer: "novio",
        gameOver: false,
        winner: null,
        draw: false,
        lastFlipped: [],
        lastMove: -1,
        passNotice: ""
    };

    let gameRef = null;
    let valueHandler = null;
    let hasInitialRemote = false;

    function idx(r, c) { return r * SIZE + c; }

    function buildInitialBoard() {
        const b = Array(TOTAL).fill("");
        b[idx(3, 3)] = "novia";
        b[idx(3, 4)] = "novio";
        b[idx(4, 3)] = "novio";
        b[idx(4, 4)] = "novia";
        return b;
    }

    function buildInitialPayload() {
        return {
            board: buildInitialBoard(),
            currentPlayer: "novio",
            gameOver: false,
            winner: null,
            draw: false,
            lastFlipped: [],
            lastMove: -1,
            passNotice: ""
        };
    }

    function applyState(raw) {
        const src = raw || buildInitialPayload();
        state.board = Array.from({ length: TOTAL }, (_, i) => {
            const v = src.board && src.board[i];
            return (v === "novio" || v === "novia") ? v : "";
        });
        state.currentPlayer = src.currentPlayer === "novia" ? "novia" : "novio";
        state.gameOver = Boolean(src.gameOver);
        state.winner = src.winner || null;
        state.draw = Boolean(src.draw);
        state.lastFlipped = Array.isArray(src.lastFlipped) ? src.lastFlipped : [];
        state.lastMove = typeof src.lastMove === "number" ? src.lastMove : -1;
        state.passNotice = typeof src.passNotice === "string" ? src.passNotice : "";
    }

    function getOpponent(player) {
        return player === "novio" ? "novia" : "novio";
    }

    function capitalize(text) {
        if (!text) return "";
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function getCounts(board) {
        let novio = 0;
        let novia = 0;
        board.forEach(cell => {
            if (cell === "novio") novio++;
            else if (cell === "novia") novia++;
        });
        return { novio, novia };
    }

    function getFlipsForMove(board, row, col, player) {
        if (board[idx(row, col)] !== "") return [];
        const enemy = getOpponent(player);
        const allFlips = [];

        for (const [dr, dc] of DIRS) {
            const line = [];
            let r = row + dr;
            let c = col + dc;

            while (r >= 0 && r < SIZE && c >= 0 && c < SIZE && board[idx(r, c)] === enemy) {
                line.push(idx(r, c));
                r += dr;
                c += dc;
            }

            if (line.length > 0 && r >= 0 && r < SIZE && c >= 0 && c < SIZE && board[idx(r, c)] === player) {
                allFlips.push(...line);
            }
        }

        return allFlips;
    }

    function getValidMoves(board, player) {
        const moves = new Map();
        for (let r = 0; r < SIZE; r++) {
            for (let c = 0; c < SIZE; c++) {
                const flips = getFlipsForMove(board, r, c, player);
                if (flips.length > 0) {
                    moves.set(idx(r, c), flips);
                }
            }
        }
        return moves;
    }

    function updateStatus() {
        const counts = getCounts(state.board);
        if (state.winner) {
            GameManager.setCustomStatus(`🏆 Ganó ${capitalize(state.winner)} (${counts.novio}–${counts.novia})`, "win");
            return;
        }
        if (state.draw) {
            GameManager.setCustomStatus(`🤝 Empate (${counts.novio}–${counts.novia})`, "neutral");
            return;
        }
        GameManager.setTurn(state.currentPlayer);
    }

    function syncToFirebase() {
        if (!GameManager.isOnlineMultiplayer()) return;
        const ref = window.FirebaseRef("game/othello");
        if (!ref) return;
        ref.set({
            board: state.board,
            currentPlayer: state.currentPlayer,
            gameOver: state.gameOver,
            winner: state.winner,
            draw: state.draw,
            lastFlipped: state.lastFlipped,
            lastMove: state.lastMove,
            passNotice: state.passNotice
        }).catch(() => {});
        Presence.markActivity();
    }

    function connectRealtime() {
        detachRealtime();
        if (!GameManager.isOnlineMultiplayer()) return;

        hasInitialRemote = false;
        gameRef = window.FirebaseRef("game/othello");
        if (!gameRef) return;

        valueHandler = snapshot => {
            const val = snapshot.val();
            if (!val) {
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
                GameManager.notifyTurnChange(prevPlayer, state.currentPlayer, "Othello");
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

    function handleMove(row, col) {
        if (state.gameOver) return;

        if (!GameManager.isMyTurn(state.currentPlayer)) {
            UI.showNotification(`⏳ Espera el turno de ${capitalize(state.currentPlayer)}`);
            return;
        }

        const player = state.currentPlayer;
        const flips = getFlipsForMove(state.board, row, col, player);
        if (flips.length === 0) return;

        const moveIndex = idx(row, col);
        state.board[moveIndex] = player;
        flips.forEach(fi => {
            state.board[fi] = player;
        });

        state.lastMove = moveIndex;
        state.lastFlipped = flips;
        state.passNotice = "";

        const opponent = getOpponent(player);
        const opponentMoves = getValidMoves(state.board, opponent);

        if (opponentMoves.size > 0) {
            state.currentPlayer = opponent;
        } else {
            const myNextMoves = getValidMoves(state.board, player);
            if (myNextMoves.size > 0) {
                state.currentPlayer = player;
                state.passNotice = `⏭️ ${capitalize(opponent)} no tiene jugadas válidas. Repite ${capitalize(player)}.`;
            } else {
                state.gameOver = true;
                const counts = getCounts(state.board);
                if (counts.novio > counts.novia) {
                    state.winner = "novio";
                } else if (counts.novia > counts.novio) {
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
        wrapper.className = "oth-wrapper";

        const counts = getCounts(state.board);
        const scoreBar = document.createElement("div");
        scoreBar.className = "c4-legend";

        const novioItem = document.createElement("div");
        novioItem.className = "c4-legend-item";
        const nDot = document.createElement("span");
        nDot.className = "c4-dot c4-dot--novio";
        novioItem.appendChild(nDot);
        novioItem.appendChild(document.createTextNode(`Novio: ${counts.novio}`));

        const noviaItem = document.createElement("div");
        noviaItem.className = "c4-legend-item";
        const gDot = document.createElement("span");
        gDot.className = "c4-dot c4-dot--novia";
        noviaItem.appendChild(gDot);
        noviaItem.appendChild(document.createTextNode(`Novia: ${counts.novia}`));

        scoreBar.appendChild(novioItem);
        scoreBar.appendChild(noviaItem);
        wrapper.appendChild(scoreBar);

        if (state.passNotice) {
            const notice = document.createElement("div");
            notice.className = "bs-banner";
            notice.textContent = state.passNotice;
            wrapper.appendChild(notice);
        }

        const showHints = !state.gameOver && GameManager.isMyTurn(state.currentPlayer);
        const validMoves = showHints ? getValidMoves(state.board, state.currentPlayer) : new Map();

        const board = document.createElement("div");
        board.className = "oth-board";

        for (let r = 0; r < SIZE; r++) {
            for (let c = 0; c < SIZE; c++) {
                const cellIdx = idx(r, c);
                const val = state.board[cellIdx];
                const isValid = validMoves.has(cellIdx);

                const cellBtn = document.createElement("button");
                cellBtn.type = "button";
                cellBtn.className = "oth-cell";
                if (isValid) cellBtn.classList.add("oth-cell--valid");
                if (cellIdx === state.lastMove) cellBtn.classList.add("oth-cell--last");
                cellBtn.setAttribute(
                    "aria-label",
                    `Fila ${r + 1}, columna ${c + 1}${val ? ": " + val : (isValid ? " (jugada válida)" : "")}`
                );

                if (val) {
                    const disc = document.createElement("span");
                    disc.className = `oth-disc oth-disc--${val}`;
                    if (state.lastFlipped.includes(cellIdx)) {
                        disc.classList.add("oth-disc--flip");
                    }
                    cellBtn.appendChild(disc);
                } else if (isValid) {
                    const hint = document.createElement("span");
                    hint.className = "oth-hint";
                    hint.setAttribute("aria-hidden", "true");
                    cellBtn.appendChild(hint);
                }

                cellBtn.disabled = !isValid;
                if (isValid) {
                    cellBtn.addEventListener("click", () => handleMove(r, c));
                }
                board.appendChild(cellBtn);
            }
        }

        wrapper.appendChild(board);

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
        Presence.logActivity("🟣 Nueva partida de Othello");
    }

    function destroy() {
        detachRealtime();
        const container = GameManager.getContainer();
        if (container) container.replaceChildren();
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            counts: getCounts(state.board),
            currentPlayer: state.currentPlayer,
            gameOver: state.gameOver,
            winner: state.winner,
            draw: state.draw
        }));
    }

    return {
        displayName: "Othello / Reversi",
        init,
        connectRealtime,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("othello", OthelloGame);
