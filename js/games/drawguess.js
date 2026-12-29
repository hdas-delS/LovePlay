/* ==========================================================
LOVEPLAY v1.3
games/drawguess.js — Dibuja y Adivina (cuenta regresiva 40s)
========================================================== */

window.DrawGuessGame = (() => {

    const CANVAS_W = 320;
    const CANVAS_H = 260;
    const ROUND_SECONDS = 40;

    const COLORS = [
        { id: "pink", hex: "#FF4FA3", label: "Rosa" },
        { id: "purple", hex: "#8B5CF6", label: "Morado" },
        { id: "white", hex: "#FFFFFF", label: "Blanco" },
        { id: "yellow", hex: "#FBBF24", label: "Amarillo" },
        { id: "green", hex: "#34D399", label: "Verde" },
        { id: "blue", hex: "#38BDF8", label: "Azul" }
    ];

    const WORD_BANK = [
        "Corazón", "Pizza", "Gato", "Guitarra", "Cohete", "Mariposa",
        "Castillo", "Helado", "Arcoíris", "Bicicleta", "Fantasma", "Sombrero",
        "Montaña", "Dinosaurio", "Luna", "Cactus", "Barco", "Corona",
        "Cámara", "Flor", "Perro", "Estrella", "Avión", "Paraguas",
        "Reloj", "Pastel", "Volcán", "Robot", "Pulpo", "Globo",
        "Nube", "Llave", "Libro", "Café", "Gafas", "Pingüino",
        "Sol", "Árbol", "Anillo", "Taco"
    ];

    const state = {
        phase: "choose",
        drawer: "novio",
        word: "",
        strokes: [],
        guesses: [],
        winner: null,
        gaveUp: false,
        timedOut: false,
        roundDeadline: 0,
        selectedColor: COLORS[0].hex,
        brushSize: 4
    };

    let gameRef = null;
    let valueHandler = null;
    let canvasEl = null;
    let ctx = null;
    let isPointerDown = false;
    let currentStroke = null;
    let lastFlushTime = 0;
    let timerInterval = null;
    let hasReceivedInitialRemote = false;

    function isOnlineMode() {
        return GameManager.isOnlineMultiplayer();
    }

    function getMyRole() {
        return (window.Room && Room.getCurrentUser()) || "novio";
    }

    function getOpponent(role) {
        return role === "novio" ? "novia" : "novio";
    }

    function capitalize(text) {
        if (!text) return "";
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function playerLabel(role) {
        return role === "novio" ? "❤️ Novio" : "💜 Novia";
    }

    function normalizeText(value) {
        return (value || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/\s+/g, " ")
            .trim();
    }

    function pickRandomWord() {
        return WORD_BANK[Math.floor(Math.random() * WORD_BANK.length)];
    }

    function getRemainingSeconds() {
        if (!state.roundDeadline) return ROUND_SECONDS;
        return Math.max(0, Math.ceil((state.roundDeadline - Date.now()) / 1000));
    }

    function clearRoundTimer() {
        if (timerInterval !== null) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
    }

    function ensureTimerRunning() {
        if (timerInterval !== null) return;
        if (state.phase !== "drawing" || !state.roundDeadline) return;

        timerInterval = setInterval(() => {
            if (state.phase !== "drawing" || !state.roundDeadline) {
                clearRoundTimer();
                return;
            }

            const remaining = getRemainingSeconds();
            updateTimerUIOnly();

            if (remaining <= 0) {
                clearRoundTimer();
                handleTimeExpired();
            }
        }, 250);
    }

    function handleTimeExpired() {
        if (state.phase !== "drawing") return;

        if (isOnlineMode() && getMyRole() !== state.drawer) {
            /* Dar 1s al dibujante para cerrar primero; si no, cierra el adivinador */
            setTimeout(() => {
                if (state.phase === "drawing" && getRemainingSeconds() <= 0) {
                    finalizeTimeout();
                }
            }, 1000);
            return;
        }

        finalizeTimeout();
    }

    function finalizeTimeout() {
        if (state.phase !== "drawing") return;
        state.phase = "finished";
        state.timedOut = true;
        state.winner = null;
        clearRoundTimer();
        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity(`⏰ Se acabó el tiempo en Dibuja y Adivina (palabra: ${state.word})`);
    }

    function buildInitialPayload(drawer = "novio") {
        return {
            phase: "choose",
            drawer,
            word: "",
            strokes: [],
            guesses: [],
            winner: null,
            gaveUp: false,
            timedOut: false,
            roundDeadline: 0
        };
    }

    function applyState(raw) {
        const src = raw || buildInitialPayload();
        state.phase = src.phase || "choose";
        state.drawer = src.drawer === "novia" ? "novia" : "novio";
        state.word = typeof src.word === "string" ? src.word : "";
        state.strokes = Array.isArray(src.strokes) ? src.strokes : [];
        state.guesses = Array.isArray(src.guesses) ? src.guesses : [];
        state.winner = src.winner || null;
        state.gaveUp = Boolean(src.gaveUp);
        state.timedOut = Boolean(src.timedOut);
        state.roundDeadline = typeof src.roundDeadline === "number" ? src.roundDeadline : 0;
    }

    function syncToFirebase() {
        if (!isOnlineMode()) return;
        const ref = window.FirebaseRef("game/drawguess");
        if (!ref) return;
        ref.set({
            phase: state.phase,
            drawer: state.drawer,
            word: state.word,
            strokes: state.strokes,
            guesses: state.guesses,
            winner: state.winner,
            gaveUp: state.gaveUp,
            timedOut: state.timedOut,
            roundDeadline: state.roundDeadline
        }).catch(() => {});
        Presence.markActivity();
    }

    function syncStrokesOnly() {
        if (!isOnlineMode()) return;
        const ref = window.FirebaseRef("game/drawguess/strokes");
        if (!ref) return;
        ref.set(state.strokes).catch(() => {});
    }

    function connectRealtime() {
        detachRealtime();
        if (!isOnlineMode()) return;

        hasReceivedInitialRemote = false;
        gameRef = window.FirebaseRef("game/drawguess");
        if (!gameRef) return;

        valueHandler = snapshot => {
            const val = snapshot.val();
            if (!val) {
                const fresh = buildInitialPayload("novio");
                applyState(fresh);
                hasReceivedInitialRemote = true;
                syncToFirebase();
                render();
                updateStatus();
                return;
            }

            const prevPhase = state.phase;
            const prevDrawer = state.drawer;
            applyState(val);

            if (state.phase === "drawing" && state.roundDeadline > 0) {
                ensureTimerRunning();
            } else {
                clearRoundTimer();
            }

            if (!hasReceivedInitialRemote) {
                hasReceivedInitialRemote = true;
            } else {
                const me = getMyRole();
                const guesser = getOpponent(state.drawer);
                if (prevPhase === "choose" && state.phase === "drawing" && me === guesser) {
                    GameManager.notifyActionNeeded(`🎨 ¡${capitalize(state.drawer)} empezó a dibujar! Tienes ${ROUND_SECONDS}s para adivinar`);
                } else if (prevPhase !== "choose" && state.phase === "choose" && me === state.drawer) {
                    GameManager.notifyActionNeeded("🎨 ¡Te toca elegir palabra y dibujar!");
                }
            }

            if (prevPhase === "drawing" && state.phase === "drawing" && prevDrawer === state.drawer && canvasEl) {
                redrawCanvas();
                updateGuessesListOnly();
                updateTimerUIOnly();
                updateStatus();
                return;
            }

            render();
            updateStatus();
        };

        gameRef.on("value", valueHandler);
    }

    function detachRealtime() {
        clearRoundTimer();
        if (gameRef && valueHandler) {
            gameRef.off("value", valueHandler);
        }
        gameRef = null;
        valueHandler = null;
        hasReceivedInitialRemote = false;
    }

    function init() {
        clearRoundTimer();
        applyState(buildInitialPayload("novio"));
        render();
        updateStatus();
        connectRealtime();
    }

    function updateStatus() {
        const guesser = getOpponent(state.drawer);

        if (state.phase === "finished") {
            if (state.winner) {
                GameManager.setCustomStatus(`🏆 ¡${capitalize(state.winner)} adivinó "${state.word}"!`, "win");
            } else if (state.timedOut) {
                GameManager.setCustomStatus(`⏰ Tiempo agotado — Era "${state.word}"`, "neutral");
            } else {
                GameManager.setCustomStatus(`🎨 La palabra era: "${state.word}"`, "neutral");
            }
            return;
        }

        if (state.phase === "choose") {
            if (isOnlineMode() && getMyRole() === state.drawer) {
                GameManager.setCustomStatus("🎨 Elige una palabra para dibujar", state.drawer);
            } else {
                GameManager.setCustomStatus(`⏳ ${playerLabel(state.drawer)} está eligiendo palabra...`, state.drawer);
            }
            return;
        }

        if (isOnlineMode()) {
            if (getMyRole() === state.drawer) {
                GameManager.setCustomStatus(`🎨 Dibuja: "${state.word}"`, state.drawer);
            } else {
                GameManager.setCustomStatus(`🤔 Adivina lo que dibuja ${playerLabel(state.drawer)}`, guesser);
            }
            return;
        }

        GameManager.setCustomStatus(`🎨 Dibuja ${capitalize(state.drawer)} · Adivina ${capitalize(guesser)}`, state.drawer);
    }

    function startRoundWithWord(rawWord) {
        const cleaned = (rawWord || "").trim();
        if (cleaned.length < 2 || cleaned.length > 32) {
            UI.showNotification("Escribe una palabra de 2 a 32 letras");
            return;
        }

        state.word = cleaned;
        state.phase = "drawing";
        state.strokes = [];
        state.guesses = [];
        state.winner = null;
        state.gaveUp = false;
        state.timedOut = false;
        state.roundDeadline = Date.now() + (ROUND_SECONDS * 1000);

        ensureTimerRunning();
        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity(`🎨 ${capitalize(state.drawer)} empezó a dibujar (${ROUND_SECONDS}s)`);
    }

    function handleGuessSubmit(rawGuess) {
        if (state.phase !== "drawing") return;

        const guesser = getOpponent(state.drawer);
        if (isOnlineMode() && getMyRole() !== guesser) {
            UI.showNotification("Solo quien adivina puede enviar intentos");
            return;
        }

        const cleaned = (rawGuess || "").trim();
        if (!cleaned) return;

        const isCorrect = normalizeText(cleaned) === normalizeText(state.word);
        state.guesses.push({
            player: guesser,
            text: cleaned,
            correct: isCorrect
        });

        if (isCorrect) {
            state.phase = "finished";
            state.winner = guesser;
            clearRoundTimer();
            render();
            syncToFirebase();
            GameManager.declareWinner(guesser);
            return;
        }

        updateGuessesListOnly();
        syncToFirebase();
    }

    function handleGiveUp() {
        if (state.phase !== "drawing") return;
        clearRoundTimer();
        state.phase = "finished";
        state.gaveUp = true;
        state.winner = null;
        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity(`🎨 Fin de ronda de Dibuja y Adivina (palabra: ${state.word})`);
    }

    function nextRound() {
        clearRoundTimer();
        const nextDrawer = getOpponent(state.drawer);
        applyState(buildInitialPayload(nextDrawer));
        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity(`🎨 Nueva ronda: dibuja ${capitalize(nextDrawer)}`);
    }

    /* ======================================================
       LIENZO TÁCTIL (CANVAS)
    ====================================================== */

    function getCanvasPoint(event) {
        const rect = canvasEl.getBoundingClientRect();
        const scaleX = CANVAS_W / rect.width;
        const scaleY = CANVAS_H / rect.height;
        const x = Math.round((event.clientX - rect.left) * scaleX);
        const y = Math.round((event.clientY - rect.top) * scaleY);
        return [
            Math.max(0, Math.min(CANVAS_W, x)),
            Math.max(0, Math.min(CANVAS_H, y))
        ];
    }

    function redrawCanvas() {
        if (!ctx || !canvasEl) return;
        ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
        ctx.fillStyle = "#12131F";
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        const drawStrokeObj = stroke => {
            if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;
            ctx.strokeStyle = stroke.color || "#FFFFFF";
            ctx.lineWidth = stroke.width || 4;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";

            if (stroke.points.length === 1) {
                const [px, py] = stroke.points[0];
                ctx.fillStyle = stroke.color || "#FFFFFF";
                ctx.beginPath();
                ctx.arc(px, py, (stroke.width || 4) / 2, 0, Math.PI * 2);
                ctx.fill();
                return;
            }

            ctx.beginPath();
            ctx.moveTo(stroke.points[0][0], stroke.points[0][1]);
            for (let i = 1; i < stroke.points.length; i++) {
                ctx.lineTo(stroke.points[i][0], stroke.points[i][1]);
            }
            ctx.stroke();
        };

        state.strokes.forEach(drawStrokeObj);
        if (currentStroke) {
            drawStrokeObj(currentStroke);
        }
    }

    function attachCanvasHandlers(canDraw) {
        if (!canvasEl || !canDraw) return;

        canvasEl.addEventListener("pointerdown", event => {
            if (state.phase !== "drawing") return;
            event.preventDefault();
            canvasEl.setPointerCapture(event.pointerId);
            isPointerDown = true;
            currentStroke = {
                color: state.selectedColor,
                width: state.brushSize,
                points: [getCanvasPoint(event)]
            };
            redrawCanvas();
        });

        canvasEl.addEventListener("pointermove", event => {
            if (!isPointerDown || !currentStroke) return;
            event.preventDefault();
            const pt = getCanvasPoint(event);
            const last = currentStroke.points[currentStroke.points.length - 1];
            const dist = Math.hypot(pt[0] - last[0], pt[1] - last[1]);
            if (dist < 3) return;
            currentStroke.points.push(pt);
            redrawCanvas();

            const now = Date.now();
            if (now - lastFlushTime > 160) {
                lastFlushTime = now;
                const previewStrokes = [...state.strokes, currentStroke];
                if (isOnlineMode()) {
                    const ref = window.FirebaseRef("game/drawguess/strokes");
                    if (ref) ref.set(previewStrokes).catch(() => {});
                }
            }
        });

        const finishStroke = () => {
            if (!isPointerDown || !currentStroke) return;
            isPointerDown = false;
            state.strokes.push(currentStroke);
            currentStroke = null;
            redrawCanvas();
            syncStrokesOnly();
        };

        canvasEl.addEventListener("pointerup", finishStroke);
        canvasEl.addEventListener("pointercancel", finishStroke);
    }

    /* ======================================================
       ACTUALIZACIÓN DEL TEMPORIZADOR Y DOM (CERO innerHTML)
    ====================================================== */

    function updateTimerUIOnly() {
        const timerText = document.getElementById("dg-timer-text");
        const timerWrap = document.getElementById("dg-timer-wrap");
        const timerFill = document.getElementById("dg-timer-fill");
        if (!timerText || !timerWrap || !timerFill) return;

        const remaining = getRemainingSeconds();

        timerText.textContent = `⏱️ ${remaining}s restantes`;
        timerFill.value = remaining;

        timerWrap.classList.toggle("dg-timer--warn", remaining <= 15 && remaining > 10);
        timerWrap.classList.toggle("dg-timer--urgent", remaining <= 10);
    }

    function updateGuessesListOnly() {
        const list = document.getElementById("dg-guesses-list");
        if (!list) return;
        list.replaceChildren();

        if (state.guesses.length === 0) {
            const empty = document.createElement("div");
            empty.className = "dg-guess-empty";
            empty.textContent = "Aún no hay intentos...";
            list.appendChild(empty);
            return;
        }

        state.guesses.slice(-8).forEach(item => {
            const pill = document.createElement("div");
            pill.className = "dg-guess-item";
            if (item.correct) pill.classList.add("dg-guess-item--correct");
            pill.textContent = `${item.correct ? "✅" : "💬"} ${capitalize(item.player)}: ${item.text}`;
            list.appendChild(pill);
        });
    }

    function render() {
        const container = GameManager.getContainer();
        if (!container) return;

        container.replaceChildren();
        canvasEl = null;
        ctx = null;

        const wrapper = document.createElement("div");
        wrapper.className = "dg-wrapper";

        if (state.phase === "choose") {
            renderChoosePhase(wrapper);
        } else {
            renderDrawingOrFinishedPhase(wrapper);
        }

        container.appendChild(wrapper);

        if (state.phase === "drawing" && state.roundDeadline > 0) {
            updateTimerUIOnly();
            ensureTimerRunning();
        }
    }

    function renderChoosePhase(wrapper) {
        const isDrawer = !isOnlineMode() || getMyRole() === state.drawer;

        if (!isDrawer) {
            const card = document.createElement("div");
            card.className = "bs-handoff";

            const h = document.createElement("h3");
            h.textContent = `🎨 Turno de dibujar: ${playerLabel(state.drawer)}`;

            const p = document.createElement("p");
            p.textContent = `Esperando a que elija la palabra secreta (rondas de ${ROUND_SECONDS}s)...`;

            card.appendChild(h);
            card.appendChild(p);
            wrapper.appendChild(card);
            return;
        }

        const banner = document.createElement("div");
        banner.className = "bs-banner";
        banner.textContent = `🎨 Te toca dibujar (${playerLabel(state.drawer)}). Tienes ${ROUND_SECONDS} segundos una vez que empieces.`;
        wrapper.appendChild(banner);

        const form = document.createElement("form");
        form.className = "dg-word-form";

        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 32;
        input.placeholder = "Escribe tu palabra secreta...";
        input.autocomplete = "off";

        const actions = document.createElement("div");
        actions.className = "bs-controls";

        const randomBtn = document.createElement("button");
        randomBtn.type = "button";
        randomBtn.className = "button secondary-button";
        randomBtn.textContent = "🎲 Palabra al azar";
        randomBtn.addEventListener("click", () => {
            input.value = pickRandomWord();
        });

        const startBtn = document.createElement("button");
        startBtn.type = "submit";
        startBtn.className = "button primary-button";
        startBtn.textContent = `✏️ Empezar (${ROUND_SECONDS}s)`;

        actions.appendChild(randomBtn);
        actions.appendChild(startBtn);

        form.appendChild(input);
        form.appendChild(actions);

        form.addEventListener("submit", event => {
            event.preventDefault();
            startRoundWithWord(input.value);
        });

        wrapper.appendChild(form);
    }

    function renderDrawingOrFinishedPhase(wrapper) {
        const isDrawer = !isOnlineMode() || getMyRole() === state.drawer;
        const canDraw = state.phase === "drawing" && isDrawer;
        const canGuess = state.phase === "drawing" && (!isOnlineMode() || getMyRole() !== state.drawer);

        if (state.phase === "drawing") {
            const timerWrap = document.createElement("div");
            timerWrap.id = "dg-timer-wrap";
            timerWrap.className = "dg-timer";

            const timerText = document.createElement("div");
            timerText.id = "dg-timer-text";
            timerText.className = "dg-timer-text";
            timerText.textContent = `⏱️ ${getRemainingSeconds()}s restantes`;

            const timerFill = document.createElement("progress");
            timerFill.id = "dg-timer-fill";
            timerFill.className = "dg-timer-progress";
            timerFill.max = ROUND_SECONDS;
            timerFill.value = getRemainingSeconds();

            timerWrap.appendChild(timerText);
            timerWrap.appendChild(timerFill);
            wrapper.appendChild(timerWrap);

            const topBanner = document.createElement("div");
            topBanner.className = "bs-banner";
            topBanner.textContent = isDrawer
                ? `🤫 Palabra secreta: ${state.word}`
                : `🤔 Adivina qué está dibujando ${playerLabel(state.drawer)} (${state.word.length} letras)`;
            wrapper.appendChild(topBanner);
        } else {
            const endBanner = document.createElement("div");
            endBanner.className = "bs-banner";
            if (state.winner) {
                endBanner.textContent = `🏆 ¡${playerLabel(state.winner)} adivinó "${state.word}"!`;
            } else if (state.timedOut) {
                endBanner.textContent = `⏰ ¡Se acabaron los ${ROUND_SECONDS}s! La palabra era "${state.word}"`;
            } else {
                endBanner.textContent = `🎨 Fin de ronda — La palabra era "${state.word}"`;
            }
            wrapper.appendChild(endBanner);
        }

        /* Canvas */
        const canvasWrap = document.createElement("div");
        canvasWrap.className = "dg-canvas-wrap";

        canvasEl = document.createElement("canvas");
        canvasEl.className = "dg-canvas";
        canvasEl.width = CANVAS_W;
        canvasEl.height = CANVAS_H;
        ctx = canvasEl.getContext("2d");

        canvasWrap.appendChild(canvasEl);
        wrapper.appendChild(canvasWrap);

        redrawCanvas();
        attachCanvasHandlers(canDraw);

        /* Herramientas de dibujo */
        if (canDraw) {
            const palette = document.createElement("div");
            palette.className = "dg-palette";

            COLORS.forEach(c => {
                const swatch = document.createElement("button");
                swatch.type = "button";
                swatch.className = `dg-color dg-color--${c.id}`;
                if (state.selectedColor === c.hex) {
                    swatch.classList.add("dg-color--active");
                }
                swatch.setAttribute("aria-label", `Color ${c.label}`);
                swatch.addEventListener("click", () => {
                    state.selectedColor = c.hex;
                    palette.querySelectorAll(".dg-color").forEach(b => b.classList.remove("dg-color--active"));
                    swatch.classList.add("dg-color--active");
                });
                palette.appendChild(swatch);
            });

            wrapper.appendChild(palette);

            const drawTools = document.createElement("div");
            drawTools.className = "bs-controls";

            const undoBtn = document.createElement("button");
            undoBtn.type = "button";
            undoBtn.className = "button secondary-button";
            undoBtn.textContent = "↩️ Deshacer";
            undoBtn.addEventListener("click", () => {
                if (state.strokes.length === 0) return;
                state.strokes.pop();
                redrawCanvas();
                syncStrokesOnly();
            });

            const clearBtn = document.createElement("button");
            clearBtn.type = "button";
            clearBtn.className = "button secondary-button";
            clearBtn.textContent = "🧹 Limpiar";
            clearBtn.addEventListener("click", () => {
                state.strokes = [];
                redrawCanvas();
                syncStrokesOnly();
            });

            const revealBtn = document.createElement("button");
            revealBtn.type = "button";
            revealBtn.className = "button secondary-button";
            revealBtn.textContent = "🏳️ Revelar";
            revealBtn.addEventListener("click", handleGiveUp);

            drawTools.appendChild(undoBtn);
            drawTools.appendChild(clearBtn);
            drawTools.appendChild(revealBtn);
            wrapper.appendChild(drawTools);
        }

        /* Caja para adivinar */
        if (canGuess) {
            const guessForm = document.createElement("form");
            guessForm.className = "dg-guess-form";

            const guessInput = document.createElement("input");
            guessInput.type = "text";
            guessInput.maxLength = 40;
            guessInput.placeholder = "Escribe tu respuesta...";
            guessInput.autocomplete = "off";

            const guessBtn = document.createElement("button");
            guessBtn.type = "submit";
            guessBtn.className = "button primary-button";
            guessBtn.textContent = "Adivinar";

            guessForm.appendChild(guessInput);
            guessForm.appendChild(guessBtn);

            guessForm.addEventListener("submit", event => {
                event.preventDefault();
                handleGuessSubmit(guessInput.value);
                guessInput.value = "";
            });

            wrapper.appendChild(guessForm);
        }

        /* Historial de intentos */
        const guessList = document.createElement("div");
        guessList.id = "dg-guesses-list";
        guessList.className = "dg-guesses";
        wrapper.appendChild(guessList);
        updateGuessesListOnly();

        if (state.phase === "finished") {
            const footer = document.createElement("div");
            footer.className = "bs-controls";
            const nextBtn = document.createElement("button");
            nextBtn.type = "button";
            nextBtn.className = "button primary-button";
            nextBtn.textContent = "🔄 Siguiente Ronda (Cambiar turnos)";
            nextBtn.addEventListener("click", nextRound);
            footer.appendChild(nextBtn);
            wrapper.appendChild(footer);
        }
    }

    function resetGame() {
        clearRoundTimer();
        applyState(buildInitialPayload("novio"));
        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity("🎨 Nueva partida de Dibuja y Adivina");
    }

    function destroy() {
        detachRealtime();
        canvasEl = null;
        ctx = null;
        isPointerDown = false;
        currentStroke = null;
        const container = GameManager.getContainer();
        if (container) container.replaceChildren();
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            phase: state.phase,
            drawer: state.drawer,
            strokesCount: state.strokes.length,
            guessesCount: state.guesses.length,
            roundDeadline: state.roundDeadline,
            timedOut: state.timedOut,
            winner: state.winner
        }));
    }

    return {
        displayName: "Dibuja y Adivina",
        init,
        connectRealtime,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("drawguess", DrawGuessGame);
