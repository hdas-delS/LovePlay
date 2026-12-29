/* ==========================================================
LOVEPLAY v1.0
games/memory.js — Memorama (16 pares / 32 cartas) en tiempo real
========================================================== */

window.MemoryGame = (() => {

    const PAIR_SYMBOLS = [
        "❤️", "💜", "🌙", "⭐",
        "🎵", "🎮", "🧸", "🌸",
        "🦋", "🍓", "🍕", "🎁",
        "🔥", "💎", "🌈", "🍀"
    ];

    const TOTAL_PAIRS = PAIR_SYMBOLS.length;
    const SYMBOLS = [...PAIR_SYMBOLS, ...PAIR_SYMBOLS];

    const state = {
        cards: [],
        flippedCards: [],
        matchedPairs: 0,
        currentPlayer: "novio",
        gameOver: false,
        winner: null,
        draw: false,
        locked: false,
        score: { novio: 0, novia: 0 }
    };

    let pendingTimeout = null;
    let gameRef = null;
    let valueHandler = null;
    let hasInitialRemote = false;

    function clearPendingTimeout() {
        if (pendingTimeout !== null) {
            clearTimeout(pendingTimeout);
            pendingTimeout = null;
        }
    }

    function buildFreshDeck() {
        return shuffle([...SYMBOLS]).map(symbol => ({
            symbol,
            flipped: false,
            matched: false
        }));
    }

    function buildInitialPayload() {
        return {
            cards: buildFreshDeck(),
            flippedCards: [],
            matchedPairs: 0,
            currentPlayer: "novio",
            gameOver: false,
            winner: null,
            draw: false,
            locked: false,
            score: { novio: 0, novia: 0 }
        };
    }

    function applyState(raw) {
        const src = raw || buildInitialPayload();
        const rawCards = Array.isArray(src.cards) ? src.cards : buildFreshDeck();
        state.cards = rawCards.map(c => ({
            symbol: c && c.symbol ? c.symbol : "❤️",
            flipped: Boolean(c && c.flipped),
            matched: Boolean(c && c.matched)
        }));
        state.flippedCards = Array.isArray(src.flippedCards) ? src.flippedCards : [];
        state.matchedPairs = typeof src.matchedPairs === "number" ? src.matchedPairs : 0;
        state.currentPlayer = src.currentPlayer === "novia" ? "novia" : "novio";
        state.gameOver = Boolean(src.gameOver);
        state.winner = src.winner || null;
        state.draw = Boolean(src.draw);
        state.locked = Boolean(src.locked);
        state.score = {
            novio: (src.score && typeof src.score.novio === "number") ? src.score.novio : 0,
            novia: (src.score && typeof src.score.novia === "number") ? src.score.novia : 0
        };
    }

    function syncToFirebase() {
        if (!GameManager.isOnlineMultiplayer()) return;
        const ref = window.FirebaseRef("game/memory");
        if (!ref) return;
        ref.set({
            cards: state.cards,
            flippedCards: state.flippedCards,
            matchedPairs: state.matchedPairs,
            currentPlayer: state.currentPlayer,
            gameOver: state.gameOver,
            winner: state.winner,
            draw: state.draw,
            locked: state.locked,
            score: state.score
        }).catch(() => {});
        Presence.markActivity();
    }

    function connectRealtime() {
        detachRealtime();
        if (!GameManager.isOnlineMultiplayer()) return;

        hasInitialRemote = false;
        gameRef = window.FirebaseRef("game/memory");
        if (!gameRef) return;

        valueHandler = snapshot => {
            const val = snapshot.val();
            if (!val || !Array.isArray(val.cards) || val.cards.length !== SYMBOLS.length) {
                applyState(buildInitialPayload());
                hasInitialRemote = true;
                syncToFirebase();
                renderBoard();
                updateStatus();
                return;
            }
            const prevPlayer = state.currentPlayer;
            applyState(val);
            if (!hasInitialRemote) {
                hasInitialRemote = true;
            } else if (!state.gameOver) {
                GameManager.notifyTurnChange(prevPlayer, state.currentPlayer, "Memorama");
            }
            renderBoard();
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
        resetState();
        renderBoard();
        updateStatus();
        connectRealtime();
    }

    function resetState() {
        clearPendingTimeout();
        applyState(buildInitialPayload());
    }

    function renderBoard() {
        const container = GameManager.getContainer();
        if (!container) return;

        container.replaceChildren();

        const meta = document.createElement("div");
        meta.className = "memory-meta";
        meta.textContent = `Parejas encontradas: ${state.matchedPairs} / ${TOTAL_PAIRS}`;
        container.appendChild(meta);

        const board = document.createElement("div");
        board.className = "memory-board";

        state.cards.forEach((card, index) => {
            const element = document.createElement("button");
            element.type = "button";
            element.className = "memory-card";

            const isRevealed = card.flipped || card.matched;
            if (card.matched) {
                element.classList.add("memory-card--matched");
                element.disabled = true;
            } else if (card.flipped) {
                element.classList.add("memory-card--flipped");
            }

            element.textContent = isRevealed ? card.symbol : "✦";
            element.setAttribute(
                "aria-label",
                isRevealed ? `Carta ${index + 1}: ${card.symbol}` : `Carta ${index + 1} oculta`
            );
            element.addEventListener("click", () => flipCard(index));
            board.appendChild(element);
        });

        container.appendChild(board);
        renderScoreboard(container);
        renderControls(container);
    }

    function renderScoreboard(container) {
        const score = document.createElement("div");
        score.className = "memory-score";

        const novioDiv = document.createElement("div");
        novioDiv.textContent = `❤️ Novio: ${state.score.novio}`;

        const noviaDiv = document.createElement("div");
        noviaDiv.textContent = `💜 Novia: ${state.score.novia}`;

        score.appendChild(novioDiv);
        score.appendChild(noviaDiv);

        container.appendChild(score);
    }

    function renderControls(container) {
        const controls = document.createElement("div");
        controls.className = "memory-controls";

        const resetButton = document.createElement("button");
        resetButton.type = "button";
        resetButton.className = "button primary-button";
        resetButton.textContent = "🔄 Nueva Partida";
        resetButton.addEventListener("click", resetGame);

        controls.appendChild(resetButton);
        container.appendChild(controls);
    }

    function flipCard(index) {
        if (state.gameOver) return;
        if (state.locked || pendingTimeout !== null) return;

        if (!GameManager.isMyTurn(state.currentPlayer)) {
            UI.showNotification(`⏳ Espera el turno de ${capitalize(state.currentPlayer)}`);
            return;
        }

        const card = state.cards[index];
        if (!card || card.flipped || card.matched) return;
        if (state.flippedCards.length >= 2) return;

        card.flipped = true;
        state.flippedCards.push(index);

        if (state.flippedCards.length === 2) {
            state.locked = true;
        }

        renderBoard();
        syncToFirebase();

        if (state.flippedCards.length === 2) {
            pendingTimeout = setTimeout(() => {
                pendingTimeout = null;
                validateMove();
            }, 650);
        }
    }

    function validateMove() {
        const [firstIndex, secondIndex] = state.flippedCards;
        const first = state.cards[firstIndex];
        const second = state.cards[secondIndex];

        if (!first || !second) {
            state.flippedCards = [];
            state.locked = false;
            syncToFirebase();
            return;
        }

        if (first.symbol === second.symbol) {
            first.matched = true;
            second.matched = true;
            state.score[state.currentPlayer]++;
            state.matchedPairs++;

            Presence.logActivity(
                `🧠 ${capitalize(state.currentPlayer)} encontró una pareja (${state.matchedPairs}/${TOTAL_PAIRS})`
            );
        } else {
            first.flipped = false;
            second.flipped = false;
            switchPlayer();
        }

        state.flippedCards = [];
        state.locked = false;

        const ended = checkGameEnd();
        renderBoard();
        syncToFirebase();

        if (ended) {
            if (state.winner) {
                GameManager.declareWinner(state.winner);
            } else if (state.draw) {
                GameManager.declareDraw();
            }
        } else {
            updateStatus();
        }
    }

    function checkGameEnd() {
        if (state.matchedPairs < TOTAL_PAIRS) return false;

        state.gameOver = true;

        if (state.score.novio > state.score.novia) {
            state.winner = "novio";
            return true;
        }

        if (state.score.novia > state.score.novio) {
            state.winner = "novia";
            return true;
        }

        state.draw = true;
        return true;
    }

    function switchPlayer() {
        state.currentPlayer = state.currentPlayer === "novio" ? "novia" : "novio";
    }

    function updateStatus() {
        if (state.winner) {
            GameManager.setCustomStatus(`🏆 Ganó ${capitalize(state.winner)}`, "win");
            return;
        }
        if (state.draw) {
            GameManager.setCustomStatus("🤝 Empate", "neutral");
            return;
        }

        if (GameManager.isOnlineMultiplayer()) {
            const me = Room.getCurrentUser();
            if (me === state.currentPlayer) {
                GameManager.setCustomStatus(`🧠 Tu turno (${state.matchedPairs}/${TOTAL_PAIRS})`, state.currentPlayer);
            } else {
                GameManager.setCustomStatus(`⏳ Turno de ${capitalize(state.currentPlayer)} (${state.matchedPairs}/${TOTAL_PAIRS})`, state.currentPlayer);
            }
            return;
        }

        GameManager.setCustomStatus(`🧠 Turno de ${capitalize(state.currentPlayer)} (${state.matchedPairs}/${TOTAL_PAIRS})`, state.currentPlayer);
    }

    function shuffle(array) {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [array[i], array[j]] = [array[j], array[i]];
        }
        return array;
    }

    function capitalize(text) {
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function resetGame() {
        resetState();
        renderBoard();
        updateStatus();
        syncToFirebase();
        Presence.logActivity("🧠 Nueva partida de Memorama (16 pares)");
    }

    function destroy() {
        clearPendingTimeout();
        detachRealtime();
        const container = GameManager.getContainer();
        if (container) container.replaceChildren();
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            totalPairs: TOTAL_PAIRS,
            cards: state.cards,
            matchedPairs: state.matchedPairs,
            currentPlayer: state.currentPlayer,
            gameOver: state.gameOver,
            winner: state.winner,
            draw: state.draw,
            score: state.score
        }));
    }

    return {
        displayName: "Memorama (16 pares)",
        init,
        connectRealtime,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("memory", MemoryGame);
