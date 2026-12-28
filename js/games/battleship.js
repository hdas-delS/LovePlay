/* ==========================================================
LOVEPLAY v0.2-beta
games/battleship.js — Hundir la Flota (8x8, 5 barcos)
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
        gameOver: false,
        winner: null,
        players: {
            novio: null,
            novia: null
        }
    };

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

    function resetState() {
        state.phase = "setup";
        state.currentPlayer = "novio";
        state.orientation = "H";
        state.selectedShipId = FLEET[0].id;
        state.awaitingTurnPass = false;
        state.showOwnBoard = false;
        state.handoffTarget = null;
        state.lastMessage = "Coloca tus 5 barcos en el tablero o usa Aleatorio.";
        state.gameOver = false;
        state.winner = null;
        state.players = {
            novio: createPlayerData(),
            novia: createPlayerData()
        };
    }

    function init() {
        resetState();
        render();
        updateGlobalStatus();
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

    function getNextUnplacedShipId(player) {
        const placed = state.players[player].ships;
        const next = FLEET.find(ship => !placed[ship.id]);
        return next ? next.id : null;
    }

    function isFleetComplete(player) {
        return Object.keys(state.players[player].ships).length === FLEET.length;
    }

    function getRemainingShipsCount(player) {
        const ships = state.players[player].ships;
        return FLEET.filter(def => ships[def.id] && !ships[def.id].sunk).length;
    }

    function canPlaceShip(player, row, col, size, orientation) {
        const board = state.players[player].board;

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

    function removeShip(player, shipId) {
        const playerData = state.players[player];
        const existing = playerData.ships[shipId];
        if (!existing) return;

        existing.cells.forEach(({ row, col }) => {
            playerData.board[row][col].shipId = null;
        });
        delete playerData.ships[shipId];
    }

    function placeShip(player, shipId, row, col, orientation) {
        const def = getShipDef(shipId);
        if (!def) return false;

        removeShip(player, shipId);

        if (!canPlaceShip(player, row, col, def.size, orientation)) {
            return false;
        }

        const playerData = state.players[player];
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

    function clearPlayerFleet(player) {
        state.players[player] = createPlayerData();
        state.selectedShipId = FLEET[0].id;
        state.lastMessage = "Tablero limpio. Coloca tus 5 barcos.";
        render();
    }

    function randomizePlayerFleet(player) {
        state.players[player] = createPlayerData();

        for (const def of FLEET) {
            let placed = false;
            for (let attempt = 0; attempt < 200; attempt++) {
                const orientation = Math.random() < 0.5 ? "H" : "V";
                const maxRow = orientation === "H" ? GRID_SIZE : GRID_SIZE - def.size + 1;
                const maxCol = orientation === "H" ? GRID_SIZE - def.size + 1 : GRID_SIZE;
                const row = Math.floor(Math.random() * maxRow);
                const col = Math.floor(Math.random() * maxCol);

                if (placeShip(player, def.id, row, col, orientation)) {
                    placed = true;
                    break;
                }
            }
            if (!placed) {
                return randomizePlayerFleet(player);
            }
        }

        state.selectedShipId = null;
        state.lastMessage = "¡Flota colocada al azar! Pulsa Confirmar Flota cuando estés listo.";
        render();
    }

    function handleSetupCellClick(row, col) {
        const player = state.currentPlayer;
        const cell = state.players[player].board[row][col];

        if (cell.shipId && !state.selectedShipId) {
            const picked = cell.shipId;
            removeShip(player, picked);
            state.selectedShipId = picked;
            const def = getShipDef(picked);
            state.lastMessage = `Reposicionando ${def.icon} ${def.name} (${def.size} casillas).`;
            render();
            return;
        }

        const targetShipId = state.selectedShipId || getNextUnplacedShipId(player);
        if (!targetShipId) {
            UI.showNotification("Ya colocaste los 5 barcos. Confirma o toca un barco para moverlo.");
            return;
        }

        const def = getShipDef(targetShipId);
        const ok = placeShip(player, targetShipId, row, col, state.orientation);

        if (!ok) {
            UI.showNotification(`No cabe ${def.name} aquí (${state.orientation === "H" ? "Horizontal" : "Vertical"})`);
            return;
        }

        state.selectedShipId = getNextUnplacedShipId(player);
        if (state.selectedShipId) {
            const nextDef = getShipDef(state.selectedShipId);
            state.lastMessage = `Coloca ${nextDef.icon} ${nextDef.name} (${nextDef.size} casillas).`;
        } else {
            state.lastMessage = "¡Todos los barcos listos! Pulsa Confirmar Flota.";
        }
        render();
    }

    function confirmFleet() {
        if (!isFleetComplete(state.currentPlayer)) {
            UI.showNotification("Coloca los 5 barcos antes de confirmar");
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
            state.lastMessage = `Radar listo. Toca una casilla enemiga para disparar.`;
        }

        render();
        updateGlobalStatus();
    }

    function handleFire(row, col) {
        if (state.phase !== "battle" || state.gameOver || state.awaitingTurnPass) return;

        const attacker = state.currentPlayer;
        const defender = getOpponent(attacker);
        const defenderData = state.players[defender];
        const cell = defenderData.board[row][col];

        if (cell.hit) return;

        cell.hit = true;
        const coord = `${COL_LABELS[col]}${row + 1}`;

        if (cell.shipId) {
            const ship = defenderData.ships[cell.shipId];
            const def = getShipDef(cell.shipId);
            ship.hits++;

            if (ship.hits >= def.size) {
                ship.sunk = true;
                state.lastMessage = `☠️ ¡${coord}: Hundiste el ${def.name}! Disparas de nuevo.`;
                UI.addActivity(`☠️ ${capitalize(attacker)} hundió el ${def.name} (${coord})`);
                UI.showNotification(`☠️ ¡${def.name} hundido!`);
            } else {
                state.lastMessage = `💥 ¡Impacto en ${coord}! Disparas de nuevo.`;
                UI.addActivity(`💥 ${capitalize(attacker)} impactó en ${coord}`);
            }

            if (getRemainingShipsCount(defender) === 0) {
                state.gameOver = true;
                state.phase = "finished";
                state.winner = attacker;
                state.lastMessage = `🏆 ¡${playerLabel(attacker)} hundió toda la flota enemiga!`;
                GameManager.declareWinner(attacker);
                render();
                return;
            }
        } else {
            state.awaitingTurnPass = true;
            state.lastMessage = `🌊 Agua en ${coord}. Pulsa "Pasar turno" para continuar.`;
            UI.addActivity(`🌊 ${capitalize(attacker)} disparó al agua en ${coord}`);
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
        if (state.gameOver) return;

        if (state.phase === "setup") {
            GameManager.setCustomStatus(`⚓ Preparación: ${playerLabel(state.currentPlayer)}`);
            return;
        }

        if (state.phase === "handoff" && state.handoffTarget) {
            GameManager.setCustomStatus(`🔒 ${state.handoffTarget.title}`);
            return;
        }

        if (state.awaitingTurnPass) {
            GameManager.setCustomStatus(`🌊 Agua — Pasa el turno a ${playerLabel(getOpponent(state.currentPlayer))}`);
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
            renderSetupPhase(wrapper);
        } else if (state.phase === "handoff") {
            renderHandoffPhase(wrapper);
        } else if (state.phase === "battle") {
            renderBattlePhase(wrapper);
        } else if (state.phase === "finished") {
            renderFinishedPhase(wrapper);
        }

        container.appendChild(wrapper);
    }

    function createBanner(text) {
        const banner = document.createElement("div");
        banner.className = "bs-banner";
        banner.textContent = text;
        return banner;
    }

    function createGridElement(boardData, options) {
        const { showShips, interactive, onCellClick, labelPrefix, playerShips } = options;

        const grid = document.createElement("div");
        grid.className = "bs-grid";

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

    function renderSetupPhase(wrapper) {
        const player = state.currentPlayer;
        const playerData = state.players[player];

        wrapper.appendChild(createBanner(state.lastMessage));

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
                    removeShip(player, def.id);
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
        randomBtn.addEventListener("click", () => randomizePlayerFleet(player));

        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "button secondary-button";
        clearBtn.textContent = "🗑️ Limpiar";
        clearBtn.addEventListener("click", () => clearPlayerFleet(player));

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
                playerShips: playerData.ships
            })
        );

        const footer = document.createElement("div");
        footer.className = "bs-controls";

        const confirmBtn = document.createElement("button");
        confirmBtn.type = "button";
        confirmBtn.className = "button primary-button";
        confirmBtn.textContent = `✅ Confirmar Flota de ${capitalize(player)}`;
        confirmBtn.disabled = !isFleetComplete(player);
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
        const attacker = state.currentPlayer;
        const defender = getOpponent(attacker);

        wrapper.appendChild(renderFleetStatusBar());
        wrapper.appendChild(createBanner(state.lastMessage));

        const sectionTitle = document.createElement("div");
        sectionTitle.className = "bs-board-title";
        sectionTitle.textContent = state.showOwnBoard
            ? `🛡️ Tu flota (${playerLabel(attacker)})`
            : `🎯 Radar enemigo (${playerLabel(defender)})`;
        wrapper.appendChild(sectionTitle);

        if (state.showOwnBoard) {
            const ownData = state.players[attacker];
            wrapper.appendChild(
                createGridElement(ownData.board, {
                    showShips: true,
                    interactive: false,
                    disableHit: true,
                    onCellClick: null,
                    labelPrefix: "Tu flota",
                    playerShips: ownData.ships
                })
            );
        } else {
            const enemyData = state.players[defender];
            wrapper.appendChild(
                createGridElement(enemyData.board, {
                    showShips: false,
                    interactive: !state.awaitingTurnPass,
                    disableHit: true,
                    onCellClick: handleFire,
                    labelPrefix: "Disparar a",
                    playerShips: enemyData.ships
                })
            );
        }

        const controls = document.createElement("div");
        controls.className = "bs-controls";

        if (state.awaitingTurnPass) {
            const nextBtn = document.createElement("button");
            nextBtn.type = "button";
            nextBtn.className = "button primary-button";
            nextBtn.textContent = `➡️ Pasar turno a ${playerLabel(defender)}`;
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
        wrapper.appendChild(createBanner(state.lastMessage));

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
                    playerShips: data.ships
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
        init();
        UI.addActivity("🚢 Nueva partida de Hundir la Flota");
    }

    function destroy() {
        const container = GameManager.getContainer();
        if (container) container.replaceChildren();
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            phase: state.phase,
            currentPlayer: state.currentPlayer,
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
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("battleship", BattleshipGame);
