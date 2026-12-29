/* ==========================================================
LOVEPLAY v1.3
games/battleship.js — Hundir la Flota (8x8) con animación de misiles
========================================================== */

window.BattleshipGame = (() => {

    const GRID_SIZE = 8;
    const COL_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H"];

    const FLEET = [
        { id: "carrier", name: "Portaaviones", size: 4, icon: "🚢" },
        { id: "battleship", name: "Acorazado", size: 3, icon: "⛴️" },
        { id: "submarine", name: "Submarino", size: 3, icon: "🚤" },
        { id: "destroyer", name: "Destructor", size: 2, icon: "🛥️" },
        { id: "patrol", name: "Patrullero", size: 2, icon: "⛵" }
    ];

    const state = {
        phase: "setup",
        currentPlayer: "novio",
        orientation: "H",
        selectedShipId: FLEET[0].id,
        awaitingTurnPass: false,
        showOwnBoard: false,
        handoffTarget: null,
        lastMessage: "",
        lastShot: null,
        gameOver: false,
        winner: null,
        ready: { novio: false, novia: false },
        players: {
            novio: null,
            novia: null
        }
    };

    /* Borrador privado local mientras el jugador coloca sus barcos en modo online */
    let localDraft = null;
    let gameRef = null;
    let valueHandler = null;
    let hasReceivedInitialRemote = false;
    let lastAnimatedShotSeq = 0;
    let activeAnimUntil = 0;
    let localShotCounter = 0;

    function isOnlineMode() {
        return GameManager.isOnlineMultiplayer();
    }

    function getMyRole() {
        return (window.Room && Room.getCurrentUser()) || "novio";
    }

    function createEmptyBoard() {
        return Array.from({ length: GRID_SIZE }, () =>
            Array.from({ length: GRID_SIZE }, () => ({
                shipId: null,
                hit: false
            }))
        );
    }

    function createPlayerData() {
        return {
            board: createEmptyBoard(),
            ships: {}
        };
    }

    function normalizePlayerData(raw) {
        const board = Array.from({ length: GRID_SIZE }, (_, r) =>
            Array.from({ length: GRID_SIZE }, (_, c) => {
                const cell = raw && raw.board && raw.board[r] && raw.board[r][c];
                return {
                    shipId: (cell && cell.shipId) ? cell.shipId : null,
                    hit: Boolean(cell && cell.hit)
                };
            })
        );

        const ships = {};
        if (raw && raw.ships) {
            Object.keys(raw.ships).forEach(id => {
                const s = raw.ships[id];
                if (!s) return;
                ships[id] = {
                    id: s.id || id,
                    cells: Array.isArray(s.cells) ? s.cells : [],
                    hits: typeof s.hits === "number" ? s.hits : 0,
                    sunk: Boolean(s.sunk)
                };
            });
        }

        return { board, ships };
    }

    function buildFreshRemoteState() {
        return {
            phase: "setup",
            currentPlayer: "novio",
            winner: null,
            lastMessage: "Coloca tus 5 barcos en el tablero o usa Aleatorio.",
            lastShot: null,
            ready: { novio: false, novia: false },
            players: {
                novio: createPlayerData(),
                novia: createPlayerData()
            }
        };
    }

    function resetState() {
        state.phase = "setup";
        state.currentPlayer = "novio";
        state.orientation = "H";
        state.selectedShipId = FLEET[0].id;
        state.awaitingTurnPass = false;
        state.showOwnBoard = false;
        state.handoffTarget = null;
        state.lastMessage = "Coloca tus 5 barcos en el tablero o usa Aleatorio.";
        state.lastShot = null;
        state.gameOver = false;
        state.winner = null;
        state.ready = { novio: false, novia: false };
        state.players = {
            novio: createPlayerData(),
            novia: createPlayerData()
        };
        localDraft = createPlayerData();
    }

    function applyRemoteState(raw) {
        const prevPhase = state.phase;
        const src = raw || buildFreshRemoteState();

        state.phase = src.phase || "setup";
        state.currentPlayer = src.currentPlayer === "novia" ? "novia" : "novio";
        state.winner = src.winner || null;
        state.gameOver = state.phase === "finished";
        state.lastMessage = src.lastMessage || "";
        state.lastShot = src.lastShot || null;
        state.ready = {
            novio: Boolean(src.ready && src.ready.novio),
            novia: Boolean(src.ready && src.ready.novia)
        };
        state.players = {
            novio: normalizePlayerData(src.players && src.players.novio),
            novia: normalizePlayerData(src.players && src.players.novia)
        };

        const me = getMyRole();
        if (state.phase === "setup" && !state.ready[me]) {
            if (prevPhase !== "setup" || !localDraft) {
                localDraft = createPlayerData();
                state.selectedShipId = FLEET[0].id;
                state.orientation = "H";
            }
        }
    }

    function connectRealtime() {
        detachRealtime();
        if (!isOnlineMode()) return;

        hasReceivedInitialRemote = false;
        gameRef = window.FirebaseRef("game/battleship");
        if (!gameRef) return;

        valueHandler = snapshot => {
            const val = snapshot.val();
            if (!val) {
                const fresh = buildFreshRemoteState();
                applyRemoteState(fresh);
                hasReceivedInitialRemote = true;
                gameRef.set(fresh).catch(() => {});
                render();
                updateGlobalStatus();
                return;
            }

            const prevPhase = state.phase;
            const prevPlayer = state.currentPlayer;
            applyRemoteState(val);

            if (!hasReceivedInitialRemote) {
                hasReceivedInitialRemote = true;
                if (state.lastShot && state.lastShot.seq) {
                    lastAnimatedShotSeq = state.lastShot.seq;
                }
            } else if (state.phase === "battle") {
                if (prevPhase === "setup" && state.currentPlayer === getMyRole()) {
                    GameManager.notifyActionNeeded("🚢 ¡Flotas listas! Te toca el primer disparo");
                } else {
                    GameManager.notifyTurnChange(prevPlayer, state.currentPlayer, "Hundir la Flota");
                }
            }

            render();
            updateGlobalStatus();
        };

        gameRef.on("value", valueHandler);
    }

    function detachRealtime() {
        if (gameRef && valueHandler) {
            gameRef.off("value", valueHandler);
        }
        gameRef = null;
        valueHandler = null;
        hasReceivedInitialRemote = false;
    }

    function init() {
        resetState();
        render();
        updateGlobalStatus();
        connectRealtime();
    }

    function getOpponent(player) {
        return player === "novio" ? "novia" : "novio";
    }

    function playerLabel(player) {
        return player === "novio" ? "❤️ Novio" : "💜 Novia";
    }

    function capitalize(text) {
        if (!text) return "";
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function getShipDef(shipId) {
        return FLEET.find(ship => ship.id === shipId) || null;
    }

    function getSetupTargetData() {
        if (isOnlineMode()) {
            if (!localDraft) localDraft = createPlayerData();
            return localDraft;
        }
        return state.players[state.currentPlayer];
    }

    function getNextUnplacedShipId(playerData) {
        const next = FLEET.find(ship => !playerData.ships[ship.id]);
        return next ? next.id : null;
    }

    function isFleetComplete(playerData) {
        return Boolean(playerData && Object.keys(playerData.ships).length === FLEET.length);
    }

    function getRemainingShipsCount(player) {
        const playerData = state.players[player];
        if (!playerData || !playerData.ships) return 0;
        return FLEET.filter(def => playerData.ships[def.id] && !playerData.ships[def.id].sunk).length;
    }

    function canPlaceShip(playerData, row, col, size, orientation) {
        const board = playerData.board;

        for (let i = 0; i < size; i++) {
            const r = orientation === "H" ? row : row + i;
            const c = orientation === "H" ? col + i : col;

            if (r < 0 || r >= GRID_SIZE || c < 0 || c >= GRID_SIZE) {
                return false;
            }
            if (board[r][c].shipId !== null) {
                return false;
            }
        }
        return true;
    }

    function removeShip(playerData, shipId) {
        const existing = playerData.ships[shipId];
        if (!existing) return;

        existing.cells.forEach(({ row, col }) => {
            playerData.board[row][col].shipId = null;
        });
        delete playerData.ships[shipId];
    }

    function placeShip(playerData, shipId, row, col, orientation) {
        const def = getShipDef(shipId);
        if (!def) return false;

        removeShip(playerData, shipId);

        if (!canPlaceShip(playerData, row, col, def.size, orientation)) {
            return false;
        }

        const cells = [];

        for (let i = 0; i < def.size; i++) {
            const r = orientation === "H" ? row : row + i;
            const c = orientation === "H" ? col + i : col;
            playerData.board[r][c].shipId = shipId;
            cells.push({ row: r, col: c });
        }

        playerData.ships[shipId] = {
            id: shipId,
            cells,
            hits: 0,
            sunk: false
        };

        return true;
    }

    function clearCurrentSetupFleet() {
        if (isOnlineMode()) {
            localDraft = createPlayerData();
        } else {
            state.players[state.currentPlayer] = createPlayerData();
        }
        state.selectedShipId = FLEET[0].id;
        state.lastMessage = "Tablero limpio. Coloca tus 5 barcos.";
        render();
    }

    function randomizeCurrentSetupFleet() {
        const fresh = createPlayerData();

        for (const def of FLEET) {
            let placed = false;
            for (let attempt = 0; attempt < 200; attempt++) {
                const orientation = Math.random() < 0.5 ? "H" : "V";
                const maxRow = orientation === "H" ? GRID_SIZE : GRID_SIZE - def.size + 1;
                const maxCol = orientation === "H" ? GRID_SIZE - def.size + 1 : GRID_SIZE;
                const row = Math.floor(Math.random() * maxRow);
                const col = Math.floor(Math.random() * maxCol);

                if (placeShip(fresh, def.id, row, col, orientation)) {
                    placed = true;
                    break;
                }
            }
            if (!placed) {
                return randomizeCurrentSetupFleet();
            }
        }

        if (isOnlineMode()) {
            localDraft = fresh;
        } else {
            state.players[state.currentPlayer] = fresh;
        }

        state.selectedShipId = null;
        state.lastMessage = "¡Flota colocada al azar! Pulsa Confirmar Flota cuando estés listo.";
        render();
    }

    function handleSetupCellClick(row, col) {
        const playerData = getSetupTargetData();
        const cell = playerData.board[row][col];

        if (cell.shipId && !state.selectedShipId) {
            const picked = cell.shipId;
            removeShip(playerData, picked);
            state.selectedShipId = picked;
            const def = getShipDef(picked);
            state.lastMessage = `Reposicionando ${def.icon} ${def.name} (${def.size} casillas).`;
            render();
            return;
        }

        const targetShipId = state.selectedShipId || getNextUnplacedShipId(playerData);
        if (!targetShipId) {
            UI.showNotification("Ya colocaste los 5 barcos. Confirma o toca un barco para moverlo.");
            return;
        }

        const def = getShipDef(targetShipId);
        const ok = placeShip(playerData, targetShipId, row, col, state.orientation);

        if (!ok) {
            UI.showNotification(`No cabe ${def.name} aquí (${state.orientation === "H" ? "Horizontal" : "Vertical"})`);
            return;
        }

        state.selectedShipId = getNextUnplacedShipId(playerData);
        if (state.selectedShipId) {
            const nextDef = getShipDef(state.selectedShipId);
            state.lastMessage = `Coloca ${nextDef.icon} ${nextDef.name} (${nextDef.size} casillas).`;
        } else {
            state.lastMessage = "¡Todos los barcos listos! Pulsa Confirmar Flota.";
        }
        render();
    }

    async function confirmFleet() {
        const playerData = getSetupTargetData();
        if (!isFleetComplete(playerData)) {
            UI.showNotification("Coloca los 5 barcos antes de confirmar");
            return;
        }

        if (isOnlineMode()) {
            const me = getMyRole();
            const enemy = getOpponent(me);
            const ref = window.FirebaseRef("game/battleship");
            if (!ref) return;

            const updates = {};
            updates[`players/${me}`] = playerData;
            updates[`ready/${me}`] = true;

            try {
                await ref.update(updates);
                Presence.logActivity(`⚓ ${capitalize(me)} confirmó su flota`);

                const readySnap = await ref.child("ready").once("value");
                const readyVal = readySnap.val() || {};
                if (readyVal.novio && readyVal.novia) {
                    await ref.update({
                        phase: "battle",
                        currentPlayer: "novio",
                        lastMessage: "¡Ambas flotas listas! Empieza ❤️ Novio."
                    });
                    Presence.logActivity("🚢 ¡Empieza la batalla de Hundir la Flota!");
                } else {
                    UI.showNotification(`✅ Flota lista. Esperando a ${capitalize(enemy)}...`);
                }
            } catch {
                UI.showNotification("❌ No se pudo guardar tu flota");
            }
            return;
        }

        if (state.currentPlayer === "novio") {
            UI.addActivity("⚓ Novio confirmó su flota");
            state.phase = "handoff";
            state.handoffTarget = {
                nextPhase: "setup",
                nextPlayer: "novia",
                title: "Turno de 💜 Novia para colocar su flota",
                subtitle: "Asegúrate de que Novio no mire la pantalla."
            };
        } else {
            UI.addActivity("⚓ Novia confirmó su flota. ¡Empieza la batalla!");
            state.phase = "handoff";
            state.handoffTarget = {
                nextPhase: "battle",
                nextPlayer: "novio",
                title: "¡Flotas listas! Empieza ❤️ Novio",
                subtitle: "Pasa el dispositivo a Novio para el primer disparo."
            };
        }

        render();
        updateGlobalStatus();
    }

    function completeHandoff() {
        if (!state.handoffTarget) return;

        const { nextPhase, nextPlayer } = state.handoffTarget;
        state.phase = nextPhase;
        state.currentPlayer = nextPlayer;
        state.handoffTarget = null;
        state.showOwnBoard = false;
        state.awaitingTurnPass = false;

        if (nextPhase === "setup") {
            state.orientation = "H";
            state.selectedShipId = FLEET[0].id;
            state.lastMessage = "Coloca tus 5 barcos en el tablero o usa Aleatorio.";
        } else {
            state.lastMessage = "Radar listo. Toca una casilla enemiga para disparar.";
        }

        render();
        updateGlobalStatus();
    }

    function handleFire(row, col) {
        if (state.phase !== "battle" || state.gameOver) return;

        if (isOnlineMode()) {
            const me = getMyRole();
            if (state.currentPlayer !== me) {
                UI.showNotification(`⏳ Espera el turno de ${capitalize(state.currentPlayer)}`);
                return;
            }
        } else if (state.awaitingTurnPass) {
            return;
        }

        const attacker = isOnlineMode() ? getMyRole() : state.currentPlayer;
        const defender = getOpponent(attacker);
        const defenderData = state.players[defender];
        const cell = defenderData.board[row][col];

        if (cell.hit) return;

        cell.hit = true;
        const coord = `${COL_LABELS[col]}${row + 1}`;
        let nextPlayer = attacker;
        let nextPhase = "battle";
        let nextWinner = null;
        let message = "";
        let shotResult = "miss";
        let hitShipId = null;

        if (cell.shipId) {
            const ship = defenderData.ships[cell.shipId];
            const def = getShipDef(cell.shipId);
            ship.hits++;
            hitShipId = cell.shipId;

            if (ship.hits >= def.size) {
                ship.sunk = true;
                shotResult = "sunk";
                message = `🔥☠️ ¡MISIL DIRECTO en ${coord}! ${capitalize(attacker)} hundió el ${def.name}. ¡Dispara de nuevo!`;
                Presence.logActivity(`☠️ ${capitalize(attacker)} hundió el ${def.name} (${coord})`);
                UI.showNotification(`🔥 ¡${def.name} hundido!`);
            } else {
                shotResult = "hit";
                message = `🚀💥 ¡IMPACTO en ${coord}! ${capitalize(attacker)} acertó a un barco. ¡Dispara de nuevo!`;
                Presence.logActivity(`💥 ${capitalize(attacker)} impactó en ${coord}`);
            }

            if (getRemainingShipsCount(defender) === 0) {
                state.gameOver = true;
                nextPhase = "finished";
                nextWinner = attacker;
                message = `🏆 ¡${playerLabel(attacker)} hundió toda la flota enemiga!`;
            }
        } else {
            if (isOnlineMode()) {
                nextPlayer = defender;
                message = `🚀🌊 Misil al agua en ${coord}. Turno de ${playerLabel(defender)}.`;
            } else {
                state.awaitingTurnPass = true;
                message = `🚀🌊 Agua en ${coord}. Pulsa "Pasar turno" para continuar.`;
            }
            Presence.logActivity(`🌊 ${capitalize(attacker)} disparó al agua en ${coord}`);
        }

        localShotCounter++;
        const shotPayload = {
            row,
            col,
            target: defender,
            result: shotResult,
            shipId: hitShipId,
            seq: Date.now() + localShotCounter
        };

        state.lastMessage = message;
        state.lastShot = shotPayload;
        state.phase = nextPhase;
        state.winner = nextWinner;
        state.currentPlayer = nextPlayer;

        if (isOnlineMode()) {
            const ref = window.FirebaseRef("game/battleship");
            if (ref) {
                const updates = {};
                updates[`players/${defender}`] = defenderData;
                updates.currentPlayer = nextPlayer;
                updates.phase = nextPhase;
                updates.winner = nextWinner;
                updates.lastMessage = message;
                updates.lastShot = shotPayload;
                ref.update(updates).catch(() => {});
                Presence.markActivity();
            }
            if (nextWinner) {
                GameManager.declareWinner(nextWinner);
            }
            return;
        }

        if (nextWinner) {
            GameManager.declareWinner(nextWinner);
        }

        render();
        updateGlobalStatus();
    }

    function passBattleTurn() {
        if (!state.awaitingTurnPass || state.gameOver) return;

        state.currentPlayer = getOpponent(state.currentPlayer);
        state.awaitingTurnPass = false;
        state.showOwnBoard = false;
        state.lastMessage = `Turno de ${playerLabel(state.currentPlayer)}. Selecciona una casilla para disparar.`;

        render();
        updateGlobalStatus();
    }

    function updateGlobalStatus() {
        if (state.gameOver && state.winner) {
            GameManager.setCustomStatus(`🏆 Ganó ${capitalize(state.winner)}`, "win");
            return;
        }

        if (state.phase === "setup") {
            if (isOnlineMode()) {
                const me = getMyRole();
                const enemy = getOpponent(me);
                if (state.ready[me]) {
                    GameManager.setCustomStatus(`⏳ Esperando flota de ${playerLabel(enemy)}`, enemy);
                } else {
                    GameManager.setCustomStatus(`⚓ Coloca tu flota (${playerLabel(me)})`, me);
                }
                return;
            }
            GameManager.setCustomStatus(`⚓ Preparación: ${playerLabel(state.currentPlayer)}`, state.currentPlayer);
            return;
        }

        if (state.phase === "handoff" && state.handoffTarget) {
            GameManager.setCustomStatus(`🔒 ${state.handoffTarget.title}`, state.handoffTarget.nextPlayer);
            return;
        }

        if (!isOnlineMode() && state.awaitingTurnPass) {
            const next = getOpponent(state.currentPlayer);
            GameManager.setCustomStatus(`🌊 Agua — Pasa el turno a ${playerLabel(next)}`, next);
            return;
        }

        GameManager.setTurn(state.currentPlayer);
    }

    function render() {
        const container = GameManager.getContainer();
        if (!container) return;

        container.replaceChildren();

        const wrapper = document.createElement("div");
        wrapper.className = "bs-wrapper";

        if (state.phase === "setup") {
            if (isOnlineMode() && state.ready[getMyRole()]) {
                renderWaitingSetupPhase(wrapper);
            } else {
                renderSetupPhase(wrapper);
            }
        } else if (state.phase === "handoff") {
            renderHandoffPhase(wrapper);
        } else if (state.phase === "battle") {
            renderBattlePhase(wrapper);
        } else if (state.phase === "finished") {
            renderFinishedPhase(wrapper);
        }

        container.appendChild(wrapper);
    }

    function createBanner(text, variant) {
        const banner = document.createElement("div");
        banner.className = "bs-banner";
        if (variant === "hit") banner.classList.add("bs-banner--hit");
        if (variant === "sunk") banner.classList.add("bs-banner--sunk");
        banner.textContent = text;
        return banner;
    }

    function createGridElement(boardData, options) {
        const {
            showShips,
            interactive,
            onCellClick,
            labelPrefix,
            playerShips,
            boardOwner,
            animateShot
        } = options;

        const grid = document.createElement("div");
        grid.className = "bs-grid";

        if (animateShot && animateShot.target === boardOwner) {
            if (animateShot.result === "sunk") {
                grid.classList.add("bs-grid--shake-heavy");
            } else if (animateShot.result === "hit") {
                grid.classList.add("bs-grid--shake");
            }
        }

        const corner = document.createElement("div");
        corner.className = "bs-axis";
        grid.appendChild(corner);

        COL_LABELS.forEach(colLabel => {
            const colHead = document.createElement("div");
            colHead.className = "bs-axis";
            colHead.textContent = colLabel;
            grid.appendChild(colHead);
        });

        for (let r = 0; r < GRID_SIZE; r++) {
            const rowHead = document.createElement("div");
            rowHead.className = "bs-axis";
            rowHead.textContent = String(r + 1);
            grid.appendChild(rowHead);

            for (let c = 0; c < GRID_SIZE; c++) {
                const cell = boardData[r][c];
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "bs-cell";

                const shipObj = cell.shipId && playerShips ? playerShips[cell.shipId] : null;
                const isSunk = Boolean(shipObj && shipObj.sunk);
                const coord = `${COL_LABELS[c]}${r + 1}`;

                const isNewShotCell = Boolean(
                    animateShot &&
                    animateShot.target === boardOwner &&
                    animateShot.row === r &&
                    animateShot.col === c
                );
                const isNewSunkShipCell = Boolean(
                    animateShot &&
                    animateShot.target === boardOwner &&
                    animateShot.result === "sunk" &&
                    animateShot.shipId &&
                    cell.shipId === animateShot.shipId
                );

                if (cell.hit && cell.shipId) {
                    btn.classList.add(isSunk ? "bs-cell--sunk" : "bs-cell--hit");
                    btn.textContent = isSunk ? "☠️" : "💥";
                } else if (cell.hit) {
                    btn.classList.add("bs-cell--miss");
                    btn.textContent = "•";
                } else if (showShips && cell.shipId) {
                    btn.classList.add("bs-cell--ship");
                    const def = getShipDef(cell.shipId);
                    btn.textContent = def ? def.icon : "🚢";
                } else {
                    btn.textContent = "";
                }

                if (isNewShotCell) {
                    if (animateShot.result === "sunk") {
                        btn.classList.add("bs-cell--missile-sunk");
                    } else if (animateShot.result === "hit") {
                        btn.classList.add("bs-cell--missile-hit");
                    } else {
                        btn.classList.add("bs-cell--missile-miss");
                    }

                    /* Proyectil visual que cae sobre la casilla */
                    const missile = document.createElement("span");
                    missile.className = "bs-missile-drop";
                    missile.textContent = "🚀";
                    missile.setAttribute("aria-hidden", "true");
                    btn.appendChild(missile);

                    /* Onda expansiva en el punto de impacto */
                    const ring = document.createElement("span");
                    ring.className = `bs-impact-ring bs-impact-ring--${animateShot.result}`;
                    ring.setAttribute("aria-hidden", "true");
                    btn.appendChild(ring);
                } else if (isNewSunkShipCell) {
                    btn.classList.add("bs-cell--missile-sunk");
                }

                btn.setAttribute("aria-label", `${labelPrefix} ${coord}`);

                if (interactive && onCellClick && !(options.disableHit && cell.hit)) {
                    btn.addEventListener("click", () => onCellClick(r, c));
                } else {
                    btn.disabled = true;
                }

                grid.appendChild(btn);
            }
        }

        return grid;
    }

    function renderWaitingSetupPhase(wrapper) {
        const me = getMyRole();
        const enemy = getOpponent(me);
        const myData = state.players[me];

        const waitingBox = document.createElement("div");
        waitingBox.className = "bs-handoff";

        const title = document.createElement("h3");
        title.textContent = "✅ Tu flota está lista";

        const subtitle = document.createElement("p");
        subtitle.textContent = `Esperando a que ${playerLabel(enemy)} confirme sus 5 barcos...`;

        waitingBox.appendChild(title);
        waitingBox.appendChild(subtitle);
        wrapper.appendChild(waitingBox);

        const boardTitle = document.createElement("div");
        boardTitle.className = "bs-board-title";
        boardTitle.textContent = `🛡️ Tu flota (${playerLabel(me)})`;
        wrapper.appendChild(boardTitle);

        wrapper.appendChild(
            createGridElement(myData.board, {
                showShips: true,
                interactive: false,
                disableHit: true,
                onCellClick: null,
                labelPrefix: "Tu flota",
                playerShips: myData.ships,
                boardOwner: me,
                animateShot: null
            })
        );

        const controls = document.createElement("div");
        controls.className = "bs-controls";
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "button secondary-button";
        resetBtn.textContent = "🔄 Reiniciar Partida";
        resetBtn.addEventListener("click", resetGame);
        controls.appendChild(resetBtn);
        wrapper.appendChild(controls);
    }

    function renderSetupPhase(wrapper) {
        const activeRole = isOnlineMode() ? getMyRole() : state.currentPlayer;
        const playerData = getSetupTargetData();

        wrapper.appendChild(createBanner(state.lastMessage || "Coloca tus 5 barcos en el tablero o usa Aleatorio."));

        const shipBar = document.createElement("div");
        shipBar.className = "bs-ship-list";

        FLEET.forEach(def => {
            const placed = Boolean(playerData.ships[def.id]);
            const selected = state.selectedShipId === def.id;

            const pill = document.createElement("button");
            pill.type = "button";
            pill.className = "bs-ship-pill";
            if (placed) pill.classList.add("bs-ship-pill--placed");
            if (selected) pill.classList.add("bs-ship-pill--active");

            pill.textContent = `${def.icon} ${def.name} (${def.size})${placed ? " ✓" : ""}`;
            pill.addEventListener("click", () => {
                if (placed) {
                    removeShip(playerData, def.id);
                }
                state.selectedShipId = def.id;
                state.lastMessage = `Seleccionado: ${def.icon} ${def.name} (${def.size} casillas). Toca el tablero.`;
                render();
            });

            shipBar.appendChild(pill);
        });

        wrapper.appendChild(shipBar);

        const tools = document.createElement("div");
        tools.className = "bs-controls";

        const orientBtn = document.createElement("button");
        orientBtn.type = "button";
        orientBtn.className = "button secondary-button";
        orientBtn.textContent = state.orientation === "H" ? "➡️ Horizontal" : "⬇️ Vertical";
        orientBtn.addEventListener("click", () => {
            state.orientation = state.orientation === "H" ? "V" : "H";
            render();
        });

        const randomBtn = document.createElement("button");
        randomBtn.type = "button";
        randomBtn.className = "button secondary-button";
        randomBtn.textContent = "🎲 Aleatorio";
        randomBtn.addEventListener("click", randomizeCurrentSetupFleet);

        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "button secondary-button";
        clearBtn.textContent = "🗑️ Limpiar";
        clearBtn.addEventListener("click", clearCurrentSetupFleet);

        tools.appendChild(orientBtn);
        tools.appendChild(randomBtn);
        tools.appendChild(clearBtn);
        wrapper.appendChild(tools);

        wrapper.appendChild(
            createGridElement(playerData.board, {
                showShips: true,
                interactive: true,
                disableHit: false,
                onCellClick: handleSetupCellClick,
                labelPrefix: "Tu casilla",
                playerShips: playerData.ships,
                boardOwner: activeRole,
                animateShot: null
            })
        );

        const footer = document.createElement("div");
        footer.className = "bs-controls";

        const confirmBtn = document.createElement("button");
        confirmBtn.type = "button";
        confirmBtn.className = "button primary-button";
        confirmBtn.textContent = `✅ Confirmar Flota de ${capitalize(activeRole)}`;
        confirmBtn.disabled = !isFleetComplete(playerData);
        confirmBtn.addEventListener("click", confirmFleet);

        footer.appendChild(confirmBtn);
        wrapper.appendChild(footer);
    }

    function renderHandoffPhase(wrapper) {
        const card = document.createElement("div");
        card.className = "bs-handoff";

        const title = document.createElement("h3");
        title.textContent = state.handoffTarget.title;

        const subtitle = document.createElement("p");
        subtitle.textContent = state.handoffTarget.subtitle;

        const readyBtn = document.createElement("button");
        readyBtn.type = "button";
        readyBtn.className = "button primary-button";
        readyBtn.textContent = "✅ Estoy listo / Continuar";
        readyBtn.addEventListener("click", completeHandoff);

        card.appendChild(title);
        card.appendChild(subtitle);
        card.appendChild(readyBtn);

        wrapper.appendChild(card);
    }

    function renderFleetStatusBar() {
        const bar = document.createElement("div");
        bar.className = "bs-fleet-status";

        const novioStat = document.createElement("div");
        novioStat.textContent = `❤️ Novio: ${getRemainingShipsCount("novio")}/${FLEET.length} barcos`;

        const noviaStat = document.createElement("div");
        noviaStat.textContent = `💜 Novia: ${getRemainingShipsCount("novia")}/${FLEET.length} barcos`;

        bar.appendChild(novioStat);
        bar.appendChild(noviaStat);

        return bar;
    }

    function renderBattlePhase(wrapper) {
        const viewer = isOnlineMode() ? getMyRole() : state.currentPlayer;
        const opponent = getOpponent(viewer);
        const canShoot = isOnlineMode()
            ? (state.currentPlayer === viewer)
            : !state.awaitingTurnPass;

        let shotToAnimate = null;
        if (state.lastShot && state.lastShot.seq) {
            const now = Date.now();
            if (state.lastShot.seq !== lastAnimatedShotSeq) {
                lastAnimatedShotSeq = state.lastShot.seq;
                activeAnimUntil = now + 900;
                shotToAnimate = state.lastShot;
            } else if (now < activeAnimUntil) {
                shotToAnimate = state.lastShot;
            }
        }

        const bannerVariant = state.lastShot && (state.lastShot.result === "hit" || state.lastShot.result === "sunk")
            ? state.lastShot.result
            : null;

        wrapper.appendChild(renderFleetStatusBar());
        wrapper.appendChild(createBanner(state.lastMessage || "Selecciona una casilla del radar enemigo.", bannerVariant));

        const sectionTitle = document.createElement("div");
        sectionTitle.className = "bs-board-title";
        sectionTitle.textContent = state.showOwnBoard
            ? `🛡️ Tu flota (${playerLabel(viewer)})`
            : `🎯 Radar enemigo (${playerLabel(opponent)})`;
        wrapper.appendChild(sectionTitle);

        if (state.showOwnBoard) {
            const ownData = state.players[viewer];
            wrapper.appendChild(
                createGridElement(ownData.board, {
                    showShips: true,
                    interactive: false,
                    disableHit: true,
                    onCellClick: null,
                    labelPrefix: "Tu flota",
                    playerShips: ownData.ships,
                    boardOwner: viewer,
                    animateShot: shotToAnimate
                })
            );
        } else {
            const enemyData = state.players[opponent];
            wrapper.appendChild(
                createGridElement(enemyData.board, {
                    showShips: false,
                    interactive: canShoot,
                    disableHit: true,
                    onCellClick: handleFire,
                    labelPrefix: "Disparar a",
                    playerShips: enemyData.ships,
                    boardOwner: opponent,
                    animateShot: shotToAnimate
                })
            );
        }

        const controls = document.createElement("div");
        controls.className = "bs-controls";

        if (!isOnlineMode() && state.awaitingTurnPass) {
            const nextBtn = document.createElement("button");
            nextBtn.type = "button";
            nextBtn.className = "button primary-button";
            nextBtn.textContent = `➡️ Pasar turno a ${playerLabel(opponent)}`;
            nextBtn.addEventListener("click", passBattleTurn);
            controls.appendChild(nextBtn);
        }

        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "button secondary-button";
        toggleBtn.textContent = state.showOwnBoard ? "🎯 Volver al radar" : "👁️ Ver mi flota";
        toggleBtn.addEventListener("click", () => {
            state.showOwnBoard = !state.showOwnBoard;
            render();
        });
        controls.appendChild(toggleBtn);

        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "button secondary-button";
        resetBtn.textContent = "🔄 Nueva Partida";
        resetBtn.addEventListener("click", resetGame);
        controls.appendChild(resetBtn);

        wrapper.appendChild(controls);
    }

    function renderFinishedPhase(wrapper) {
        wrapper.appendChild(renderFleetStatusBar());
        wrapper.appendChild(createBanner(state.lastMessage, "sunk"));

        const boardsWrap = document.createElement("div");
        boardsWrap.className = "bs-reveal-boards";

        ["novio", "novia"].forEach(player => {
            const box = document.createElement("div");
            box.className = "bs-reveal-box";

            const title = document.createElement("div");
            title.className = "bs-board-title";
            title.textContent = `Flota de ${playerLabel(player)}`;
            box.appendChild(title);

            const data = state.players[player];
            box.appendChild(
                createGridElement(data.board, {
                    showShips: true,
                    interactive: false,
                    disableHit: true,
                    onCellClick: null,
                    labelPrefix: `Flota de ${player}`,
                    playerShips: data.ships,
                    boardOwner: player,
                    animateShot: null
                })
            );

            boardsWrap.appendChild(box);
        });

        wrapper.appendChild(boardsWrap);

        const controls = document.createElement("div");
        controls.className = "bs-controls";

        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "button primary-button";
        resetBtn.textContent = "🔄 Jugar de nuevo";
        resetBtn.addEventListener("click", resetGame);

        controls.appendChild(resetBtn);
        wrapper.appendChild(controls);
    }

    function resetGame() {
        resetState();
        if (isOnlineMode()) {
            const ref = window.FirebaseRef("game/battleship");
            if (ref) {
                ref.set(buildFreshRemoteState()).catch(() => {});
            }
            Presence.logActivity("🚢 Nueva partida de Hundir la Flota");
            return;
        }
        render();
        updateGlobalStatus();
        UI.addActivity("🚢 Nueva partida de Hundir la Flota");
    }

    function destroy() {
        detachRealtime();
        const container = GameManager.getContainer();
        if (container) container.replaceChildren();
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            phase: state.phase,
            currentPlayer: state.currentPlayer,
            ready: state.ready,
            awaitingTurnPass: state.awaitingTurnPass,
            gameOver: state.gameOver,
            winner: state.winner,
            remaining: {
                novio: getRemainingShipsCount("novio"),
                novia: getRemainingShipsCount("novia")
            }
        }));
    }

    return {
        displayName: "Hundir la Flota",
        init,
        connectRealtime,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("battleship", BattleshipGame);
