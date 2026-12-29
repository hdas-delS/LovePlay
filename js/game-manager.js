/* ==========================================================
LOVEPLAY v1.0
game-manager.js — Orquestador de juegos y marcador en vivo
========================================================== */

window.GameManager = (() => {

    const state = {
        currentGame: null,
        score: {
            novio: 0,
            novia: 0,
            empates: 0
        },
        listening: false
    };

    const games = {};

    let scoreRef = null;
    let scoreHandler = null;
    let currentGameRef = null;
    let currentGameHandler = null;

    function registerGame(name, game) {
        games[name] = game;
    }

    function getGame(name) {
        return games[name];
    }

    function getCurrentGame() {
        return state.currentGame;
    }

    function isOnlineMultiplayer() {
        return Boolean(
            window.isFirebaseOnline() &&
            window.Room &&
            Room.isInRoom() &&
            Room.getCurrentUser()
        );
    }

    function isMyTurn(currentPlayer) {
        if (!isOnlineMultiplayer()) return true;
        return Room.getCurrentUser() === currentPlayer;
    }

    /* ======================================================
       ESCUCHA EN TIEMPO REAL (MARCADOR Y JUEGO ACTIVO)
    ====================================================== */

    function startListening() {
        if (!window.isFirebaseOnline() || state.listening) return;

        scoreRef = window.FirebaseRef("scoreboard");
        scoreHandler = snapshot => {
            const val = snapshot.val();
            state.score = {
                novio: (val && typeof val.novio === "number") ? val.novio : 0,
                novia: (val && typeof val.novia === "number") ? val.novia : 0,
                empates: (val && typeof val.empates === "number") ? val.empates : 0
            };
            updateScoreboard();
        };
        scoreRef.on("value", scoreHandler);

        currentGameRef = window.FirebaseRef("game/current");
        currentGameHandler = snapshot => {
            const remoteGame = snapshot.val();
            if (!remoteGame) {
                const target = state.currentGame || AppConfig.DEFAULT_GAME;
                currentGameRef.set(target).catch(() => {});
                if (state.currentGame !== target) {
                    startGame(target, { broadcast: false });
                } else {
                    const active = getGame(target);
                    if (active && typeof active.connectRealtime === "function") {
                        active.connectRealtime();
                    }
                }
                return;
            }

            if (!games[remoteGame]) return;

            if (typeof UI.setGameSelectorValue === "function") {
                UI.setGameSelectorValue(remoteGame);
            }

            if (remoteGame !== state.currentGame) {
                startGame(remoteGame, { broadcast: false });
            } else {
                const active = getGame(remoteGame);
                if (active && typeof active.connectRealtime === "function") {
                    active.connectRealtime();
                }
            }
        };
        currentGameRef.on("value", currentGameHandler);

        state.listening = true;
    }

    function stopListening() {
        if (scoreRef && scoreHandler) {
            scoreRef.off("value", scoreHandler);
        }
        if (currentGameRef && currentGameHandler) {
            currentGameRef.off("value", currentGameHandler);
        }
        scoreRef = null;
        scoreHandler = null;
        currentGameRef = null;
        currentGameHandler = null;
        state.listening = false;

        if (state.currentGame && games[state.currentGame] && typeof games[state.currentGame].destroy === "function") {
            games[state.currentGame].destroy();
        }
        state.currentGame = null;
    }

    /* ======================================================
       CAMBIO DE JUEGO Y MARCADOR
    ====================================================== */

    function startGame(name, options = {}) {
        const game = getGame(name);

        if (!game) {
            UI.showNotification("Juego no encontrado");
            return false;
        }

        const shouldBroadcast = options.broadcast === true;

        if (state.currentGame && games[state.currentGame] && typeof games[state.currentGame].destroy === "function") {
            games[state.currentGame].destroy();
        }

        state.currentGame = name;

        if (typeof UI.setGameSelectorValue === "function") {
            UI.setGameSelectorValue(name);
        }

        clearContainer();

        if (shouldBroadcast && isOnlineMultiplayer()) {
            window.FirebaseRef("game/current").set(name).catch(() => {});
            Presence.logActivity(`🎮 Juego cambiado a ${game.displayName || name}`);
        } else if (!isOnlineMultiplayer()) {
            UI.addActivity(`🎮 Juego iniciado: ${game.displayName || name}`);
        }

        if (typeof game.init === "function") {
            game.init();
        }

        return true;
    }

    function addPoint(player) {
        if (!(player in state.score)) return;

        if (isOnlineMultiplayer()) {
            window.FirebaseRef(`scoreboard/${player}`).transaction(current => (current || 0) + 1).catch(() => {});
            return;
        }

        state.score[player]++;
        updateScoreboard();
    }

    function addDraw() {
        if (isOnlineMultiplayer()) {
            window.FirebaseRef("scoreboard/empates").transaction(current => (current || 0) + 1).catch(() => {});
            return;
        }

        state.score.empates++;
        updateScoreboard();
    }

    function resetScoreboard() {
        if (isOnlineMultiplayer()) {
            window.FirebaseRef("scoreboard").set({ novio: 0, novia: 0, empates: 0 }).catch(() => {});
            Presence.logActivity("🧹 Marcador restablecido a 0");
            UI.showNotification("✅ Marcador restablecido a 0");
            return;
        }

        state.score = { novio: 0, novia: 0, empates: 0 };
        updateScoreboard();
        UI.addActivity("🧹 Marcador restablecido a 0");
        UI.showNotification("✅ Marcador restablecido a 0");
    }

    function getScore() {
        return JSON.parse(JSON.stringify(state.score));
    }

    function updateScoreboard() {
        UI.updateScoreboard(state.score);
    }

    function declareWinner(player) {
        addPoint(player);

        UI.setGameStatus(`🏆 Ganó ${capitalize(player)}`, "win");
        if (isOnlineMultiplayer()) {
            Presence.logActivity(`🏆 ${capitalize(player)} ganó la partida`);
        } else {
            UI.addActivity(`🏆 ${capitalize(player)} ganó la partida`);
        }
        UI.showNotification(`🏆 ${capitalize(player)} ganó`);
    }

    function declareDraw() {
        addDraw();

        UI.setGameStatus("🤝 Empate", "neutral");
        if (isOnlineMultiplayer()) {
            Presence.logActivity("🤝 La partida terminó en empate");
        } else {
            UI.addActivity("🤝 La partida terminó en empate");
        }
        UI.showNotification("🤝 Empate");
    }

    function clearContainer() {
        const container = document.getElementById("game-container");
        if (!container) return;
        container.replaceChildren();
    }

    function getContainer() {
        return document.getElementById("game-container");
    }

    function setTurn(player) {
        const tone = (player === "novio" || player === "novia") ? player : null;
        if (isOnlineMultiplayer()) {
            const me = Room.getCurrentUser();
            if (me === player) {
                UI.setGameStatus(`🎯 Tu turno (${capitalize(player)})`, tone);
            } else {
                UI.setGameStatus(`⏳ Turno de ${capitalize(player)}`, tone);
            }
            return;
        }
        UI.setGameStatus(`🎯 Turno de ${capitalize(player)}`, tone);
    }

    function setCustomStatus(text, tone) {
        UI.setGameStatus(text, tone);
    }

    function notifyActionNeeded(message) {
        if (!isOnlineMultiplayer()) return;
        UI.showNotification(message);
        if (typeof UI.getActiveTab === "function" && UI.getActiveTab() !== "games") {
            if (typeof UI.setGamesTurnBadge === "function") {
                UI.setGamesTurnBadge(true);
            }
        }
        if (navigator && typeof navigator.vibrate === "function") {
            try { navigator.vibrate(50); } catch { /* ignorar */ }
        }
    }

    function notifyTurnChange(prevPlayer, nextPlayer, gameLabel) {
        if (!isOnlineMultiplayer()) return;
        const me = Room.getCurrentUser();
        if (!me || nextPlayer !== me) return;
        if (!prevPlayer || prevPlayer === nextPlayer) return;

        const opponentName = capitalize(prevPlayer);
        const suffix = gameLabel ? ` en ${gameLabel}` : "";
        notifyActionNeeded(`🎯 ¡Tu turno! ${opponentName} ya tiró${suffix}`);
    }

    function capitalize(value) {
        if (!value) return "";
        return value.charAt(0).toUpperCase() + value.slice(1);
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            currentGame: state.currentGame,
            score: state.score,
            listening: state.listening,
            registeredGames: Object.keys(games)
        }));
    }

    function initialize() {
        updateScoreboard();
        startGame(AppConfig.DEFAULT_GAME, { broadcast: false });
    }

    return {
        registerGame,
        getGame,
        getCurrentGame,
        isOnlineMultiplayer,
        isMyTurn,
        startListening,
        stopListening,
        startGame,
        addPoint,
        addDraw,
        declareWinner,
        declareDraw,
        resetScoreboard,
        getScore,
        setTurn,
        setCustomStatus,
        notifyActionNeeded,
        notifyTurnChange,
        getContainer,
        initialize,
        getState
    };

})();
