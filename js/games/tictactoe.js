/* ==========================================================
LOVEPLAY v0.3-beta
games/tictactoe.js
========================================================== */

window.TicTacToe = (() => {

    const state = {
        board: ["", "", "", "", "", "", "", "", ""],
        currentPlayer: "novio",
        gameOver: false,
        winningLine: []
    };

    const WIN_PATTERNS = [
        [0,1,2], [3,4,5], [6,7,8],
        [0,3,6], [1,4,7], [2,5,8],
        [0,4,8], [2,4,6]
    ];

    function init() {
        resetState();
        renderBoard();
        GameManager.setTurn(state.currentPlayer);
    }

    function resetState() {
        state.board = ["", "", "", "", "", "", "", "", ""];
        state.currentPlayer = "novio";
        state.gameOver = false;
        state.winningLine = [];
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

        state.board[index] = getSymbol(state.currentPlayer);

        const winPattern = findWinningPattern();
        if (winPattern) {
            state.gameOver = true;
            state.winningLine = winPattern;
            renderBoard();
            GameManager.declareWinner(state.currentPlayer);
            return;
        }

        renderBoard();

        if (checkDraw()) {
            state.gameOver = true;
            GameManager.declareDraw();
            return;
        }

        switchPlayer();
        GameManager.setTurn(state.currentPlayer);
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
        GameManager.setTurn(state.currentPlayer);
        UI.addActivity("🔄 Nueva partida de Tres en Raya");
    }

    function destroy() {
        const container = GameManager.getContainer();
        if (container) container.replaceChildren();
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            board: state.board,
            currentPlayer: state.currentPlayer,
            gameOver: state.gameOver,
            winningLine: state.winningLine
        }));
    }

    return {
        displayName: "Tres en Raya",
        init,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("tictactoe", TicTacToe);
