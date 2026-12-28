/* ==========================================================
LOVEPLAY v0.2-beta
games/memory.js — Memorama (16 pares / 32 cartas)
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
        score: { novio: 0, novia: 0 }
    };

    let pendingTimeout = null;

    function clearPendingTimeout() {
        if (pendingTimeout !== null) {
            clearTimeout(pendingTimeout);
            pendingTimeout = null;
        }
    }

    function init() {
        resetState();
        createBoard();
        renderBoard();
        updateStatus();
    }

    function resetState() {
        clearPendingTimeout();
        state.cards = shuffle([...SYMBOLS]);
        state.flippedCards = [];
        state.matchedPairs = 0;
        state.currentPlayer = "novio";
        state.gameOver = false;
        state.score = { novio: 0, novia: 0 };
    }

    function createBoard() {
        state.cards = state.cards.map(symbol => ({
            symbol,
            flipped: false,
            matched: false
        }));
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

            element.textContent = isRevealed ? card.symbol : "?";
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
        if (pendingTimeout !== null) return;

        const card = state.cards[index];
        if (!card || card.flipped || card.matched) return;
        if (state.flippedCards.length >= 2) return;

        card.flipped = true;
        state.flippedCards.push(index);

        renderBoard();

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
            return;
        }

        if (first.symbol === second.symbol) {
            first.matched = true;
            second.matched = true;
            state.score[state.currentPlayer]++;
            state.matchedPairs++;

            UI.addActivity(`🧠 ${capitalize(state.currentPlayer)} encontró una pareja (${state.matchedPairs}/${TOTAL_PAIRS})`);
        } else {
            first.flipped = false;
            second.flipped = false;
            switchPlayer();
        }

        state.flippedCards = [];

        renderBoard();
        if (!checkGameEnd()) {
            updateStatus();
        }
    }

    function checkGameEnd() {
        if (state.matchedPairs < TOTAL_PAIRS) return false;

        state.gameOver = true;

        if (state.score.novio > state.score.novia) {
            GameManager.declareWinner("novio");
            return true;
        }

        if (state.score.novia > state.score.novio) {
            GameManager.declareWinner("novia");
            return true;
        }

        GameManager.declareDraw();
        return true;
    }

    function switchPlayer() {
        state.currentPlayer = state.currentPlayer === "novio" ? "novia" : "novio";
    }

    function updateStatus() {
        GameManager.setCustomStatus(`🧠 Turno de ${capitalize(state.currentPlayer)} (${state.matchedPairs}/${TOTAL_PAIRS})`);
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
        init();
        UI.addActivity("🧠 Nueva partida de Memorama (16 pares)");
    }

    function destroy() {
        clearPendingTimeout();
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
            score: state.score
        }));
    }

    return {
        displayName: "Memorama (16 pares)",
        init,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("memory", MemoryGame);
