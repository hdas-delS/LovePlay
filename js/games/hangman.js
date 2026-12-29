/* ==========================================================
LOVEPLAY v1.2
games/hangman.js — Ahorcado personalizado en tiempo real
========================================================== */

window.HangmanGame = (() => {

    const MAX_ERRORS = 6;
    const ALPHABET = [
        "A","B","C","D","E","F","G","H","I",
        "J","K","L","M","N","Ñ","O","P","Q",
        "R","S","T","U","V","W","X","Y","Z"
    ];

    const RANDOM_WORDS = [
        { word: "CHOCOLATE", hint: "Dulce favorito" },
        { word: "MARIPOSA", hint: "Insecto con alas de colores" },
        { word: "ATARDECER", hint: "Momento bonito del día" },
        { word: "GUITARRA", hint: "Instrumento musical" },
        { word: "AVENTURA", hint: "Viaje emocionante" },
        { word: "ESTRELLAS", hint: "Brillan en la noche" },
        { word: "HELADERIA", hint: "Lugar de postres fríos" },
        { word: "CANCION", hint: "Se escucha con audífonos" },
        { word: "PALOMITAS", hint: "Clásico del cine" },
        { word: "VACACIONES", hint: "Días para descansar juntos" },
        { word: "CORAZON", hint: "Símbolo del amor" },
        { word: "FOTOGRAFIA", hint: "Guarda recuerdos" },
        { word: "PELICULA", hint: "Plan de fin de semana" },
        { word: "CUMPLEAÑOS", hint: "Día especial con pastel" },
        { word: "UNIVERSO", hint: "Espacio infinito" },
        { word: "PRIMAVERA", hint: "Estación con flores" },
        { word: "CAFETERIA", hint: "Ideal para platicar" },
        { word: "TELEFONO", hint: "Desde donde jugamos" },
        { word: "PINGUINO", hint: "Ave que ama el frío" },
        { word: "ARCOIRIS", hint: "Sale después de la lluvia" }
    ];

    const state = {
        phase: "setup",
        setter: "novio",
        word: "",
        hint: "",
        guessedLetters: [],
        errors: 0,
        winner: null
    };

    let gameRef = null;
    let valueHandler = null;
    let hasInitialRemote = false;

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

    function normalizeLetter(ch) {
        if (ch === "Ñ" || ch === "ñ") return "Ñ";
        return ch.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }

    function cleanWordInput(raw) {
        return (raw || "")
            .trim()
            .toUpperCase()
            .split("")
            .map(ch => {
                if (ch === " ") return " ";
                const norm = normalizeLetter(ch);
                return ALPHABET.includes(norm) ? norm : "";
            })
            .join("")
            .replace(/\s+/g, " ")
            .trim();
    }

    function buildInitialPayload(setter = "novio") {
        return {
            phase: "setup",
            setter,
            word: "",
            hint: "",
            guessedLetters: [],
            errors: 0,
            winner: null
        };
    }

    function applyState(raw) {
        const src = raw || buildInitialPayload();
        state.phase = src.phase || "setup";
        state.setter = src.setter === "novia" ? "novia" : "novio";
        state.word = typeof src.word === "string" ? src.word : "";
        state.hint = typeof src.hint === "string" ? src.hint : "";
        state.guessedLetters = Array.isArray(src.guessedLetters) ? src.guessedLetters : [];
        state.errors = typeof src.errors === "number" ? src.errors : 0;
        state.winner = src.winner || null;
    }

    function syncToFirebase() {
        if (!isOnlineMode()) return;
        const ref = window.FirebaseRef("game/hangman");
        if (!ref) return;
        ref.set({
            phase: state.phase,
            setter: state.setter,
            word: state.word,
            hint: state.hint,
            guessedLetters: state.guessedLetters,
            errors: state.errors,
            winner: state.winner
        }).catch(() => {});
        Presence.markActivity();
    }

    function connectRealtime() {
        detachRealtime();
        if (!isOnlineMode()) return;

        hasInitialRemote = false;
        gameRef = window.FirebaseRef("game/hangman");
        if (!gameRef) return;

        valueHandler = snapshot => {
            const val = snapshot.val();
            if (!val) {
                const fresh = buildInitialPayload("novio");
                applyState(fresh);
                hasInitialRemote = true;
                syncToFirebase();
                render();
                updateStatus();
                return;
            }
            const prevPhase = state.phase;
            applyState(val);
            if (!hasInitialRemote) {
                hasInitialRemote = true;
            } else {
                const me = getMyRole();
                const guesser = getOpponent(state.setter);
                if (prevPhase === "setup" && state.phase === "playing" && me === guesser) {
                    GameManager.notifyActionNeeded(`🔤 ¡Tu turno! ${capitalize(state.setter)} ya puso la palabra en Ahorcado`);
                } else if (prevPhase !== "setup" && state.phase === "setup" && me === state.setter) {
                    GameManager.notifyActionNeeded("🔤 ¡Te toca poner la palabra en Ahorcado!");
                }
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
        applyState(buildInitialPayload("novio"));
        render();
        updateStatus();
        connectRealtime();
    }

    function isWordSolved() {
        if (!state.word) return false;
        return state.word.split("").every(ch => ch === " " || state.guessedLetters.includes(ch));
    }

    function updateStatus() {
        const guesser = getOpponent(state.setter);

        if (state.phase === "finished") {
            GameManager.setCustomStatus(`🏆 Ganó ${capitalize(state.winner)}`, "win");
            return;
        }

        if (state.phase === "setup") {
            if (isOnlineMode() && getMyRole() === state.setter) {
                GameManager.setCustomStatus("🔤 Escribe la palabra secreta", state.setter);
            } else {
                GameManager.setCustomStatus(`⏳ ${playerLabel(state.setter)} está pensando una palabra...`, state.setter);
            }
            return;
        }

        if (isOnlineMode()) {
            if (getMyRole() === guesser) {
                GameManager.setCustomStatus(`🔤 Tu turno de adivinar (${MAX_ERRORS - state.errors} vidas)`, guesser);
            } else {
                GameManager.setCustomStatus(`👀 ${playerLabel(guesser)} está adivinando (${MAX_ERRORS - state.errors} vidas)`, guesser);
            }
            return;
        }

        GameManager.setCustomStatus(`🔤 Adivina ${capitalize(guesser)} (${MAX_ERRORS - state.errors} vidas)`, guesser);
    }

    function startWord(rawWord, rawHint) {
        const cleaned = cleanWordInput(rawWord);
        if (cleaned.replace(/\s/g, "").length < 3 || cleaned.length > 22) {
            UI.showNotification("Escribe una palabra de 3 a 22 letras");
            return;
        }

        state.word = cleaned;
        state.hint = (rawHint || "").trim().slice(0, 60);
        state.guessedLetters = [];
        state.errors = 0;
        state.winner = null;
        state.phase = "playing";

        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity(`🔤 ${capitalize(state.setter)} puso una palabra en Ahorcado`);
    }

    function handleLetterClick(letter) {
        if (state.phase !== "playing") return;

        const guesser = getOpponent(state.setter);
        if (isOnlineMode() && getMyRole() !== guesser) {
            UI.showNotification(`Solo ${capitalize(guesser)} puede elegir letras`);
            return;
        }

        if (state.guessedLetters.includes(letter)) return;

        state.guessedLetters.push(letter);

        if (!state.word.includes(letter)) {
            state.errors++;
        }

        if (isWordSolved()) {
            state.phase = "finished";
            state.winner = guesser;
            render();
            syncToFirebase();
            GameManager.declareWinner(guesser);
            return;
        }

        if (state.errors >= MAX_ERRORS) {
            state.phase = "finished";
            state.winner = state.setter;
            render();
            syncToFirebase();
            GameManager.declareWinner(state.setter);
            return;
        }

        render();
        updateStatus();
        syncToFirebase();
    }

    function nextRound() {
        const nextSetter = getOpponent(state.setter);
        applyState(buildInitialPayload(nextSetter));
        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity(`🔤 Nueva ronda de Ahorcado: reta ${capitalize(nextSetter)}`);
    }

    /* ======================================================
       DIBUJO SVG DEL AHORCADO (SIN innerHTML)
    ====================================================== */

    function createHangmanSvg(errorsCount) {
        const NS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", "0 0 180 155");
        svg.setAttribute("class", "hm-svg");
        svg.setAttribute("aria-label", `Errores: ${errorsCount} de ${MAX_ERRORS}`);

        const addLine = (x1, y1, x2, y2, cls) => {
            const line = document.createElementNS(NS, "line");
            line.setAttribute("x1", x1);
            line.setAttribute("y1", y1);
            line.setAttribute("x2", x2);
            line.setAttribute("y2", y2);
            line.setAttribute("class", cls);
            svg.appendChild(line);
        };

        /* Base y poste */
        addLine(20, 145, 110, 145, "hm-gallows");
        addLine(45, 145, 45, 15, "hm-gallows");
        addLine(45, 15, 120, 15, "hm-gallows");
        addLine(120, 15, 120, 35, "hm-gallows");

        /* 6 partes progresivas */
        if (errorsCount >= 1) {
            const head = document.createElementNS(NS, "circle");
            head.setAttribute("cx", "120");
            head.setAttribute("cy", "49");
            head.setAttribute("r", "14");
            head.setAttribute("class", "hm-body");
            svg.appendChild(head);
        }
        if (errorsCount >= 2) addLine(120, 63, 120, 102, "hm-body");
        if (errorsCount >= 3) addLine(120, 74, 96, 92, "hm-body");
        if (errorsCount >= 4) addLine(120, 74, 144, 92, "hm-body");
        if (errorsCount >= 5) addLine(120, 102, 100, 130, "hm-body");
        if (errorsCount >= 6) addLine(120, 102, 140, 130, "hm-body");

        return svg;
    }

    function render() {
        const container = GameManager.getContainer();
        if (!container) return;

        container.replaceChildren();

        const wrapper = document.createElement("div");
        wrapper.className = "hm-wrapper";

        if (state.phase === "setup") {
            renderSetupPhase(wrapper);
        } else {
            renderPlayOrEndPhase(wrapper);
        }

        container.appendChild(wrapper);
    }

    function renderSetupPhase(wrapper) {
        const isSetter = !isOnlineMode() || getMyRole() === state.setter;

        if (!isSetter) {
            const card = document.createElement("div");
            card.className = "bs-handoff";

            const h = document.createElement("h3");
            h.textContent = `🔤 ${playerLabel(state.setter)} elige la palabra`;

            const p = document.createElement("p");
            p.textContent = "Prepárate para adivinarla en cuanto la confirme...";

            card.appendChild(h);
            card.appendChild(p);
            wrapper.appendChild(card);
            return;
        }

        const banner = document.createElement("div");
        banner.className = "bs-banner";
        banner.textContent = `🔤 Retador: ${playerLabel(state.setter)}. Escribe una palabra secreta o elige una al azar.`;
        wrapper.appendChild(banner);

        const form = document.createElement("form");
        form.className = "dg-word-form";

        const wordInput = document.createElement("input");
        wordInput.type = "text";
        wordInput.maxLength = 22;
        wordInput.placeholder = "Palabra secreta (ej. ATARDECER)";
        wordInput.autocomplete = "off";

        const hintInput = document.createElement("input");
        hintInput.type = "text";
        hintInput.maxLength = 60;
        hintInput.placeholder = "Pista opcional (ej. Momento bonito del día)";
        hintInput.autocomplete = "off";

        const actions = document.createElement("div");
        actions.className = "bs-controls";

        const randomBtn = document.createElement("button");
        randomBtn.type = "button";
        randomBtn.className = "button secondary-button";
        randomBtn.textContent = "🎲 Palabra al azar";
        randomBtn.addEventListener("click", () => {
            const pick = RANDOM_WORDS[Math.floor(Math.random() * RANDOM_WORDS.length)];
            wordInput.value = pick.word;
            hintInput.value = pick.hint;
        });

        const startBtn = document.createElement("button");
        startBtn.type = "submit";
        startBtn.className = "button primary-button";
        startBtn.textContent = "🚀 Iniciar Ahorcado";

        actions.appendChild(randomBtn);
        actions.appendChild(startBtn);

        form.appendChild(wordInput);
        form.appendChild(hintInput);
        form.appendChild(actions);

        form.addEventListener("submit", event => {
            event.preventDefault();
            startWord(wordInput.value, hintInput.value);
        });

        wrapper.appendChild(form);
    }

    function renderPlayOrEndPhase(wrapper) {
        const guesser = getOpponent(state.setter);
        const isGuesser = !isOnlineMode() || getMyRole() === guesser;
        const livesLeft = Math.max(0, MAX_ERRORS - state.errors);

        const topInfo = document.createElement("div");
        topInfo.className = "bs-fleet-status";

        const livesEl = document.createElement("div");
        livesEl.textContent = `❤️ Vidas: ${livesLeft}/${MAX_ERRORS}`;

        const roleEl = document.createElement("div");
        roleEl.textContent = `Adivina: ${playerLabel(guesser)}`;

        topInfo.appendChild(livesEl);
        topInfo.appendChild(roleEl);
        wrapper.appendChild(topInfo);

        if (state.hint) {
            const hintBar = document.createElement("div");
            hintBar.className = "bs-banner";
            hintBar.textContent = `💡 Pista: ${state.hint}`;
            wrapper.appendChild(hintBar);
        }

        if (isOnlineMode() && getMyRole() === state.setter && state.phase === "playing") {
            const secretNote = document.createElement("div");
            secretNote.className = "bs-banner";
            secretNote.textContent = `🤫 Tu palabra secreta: ${state.word}`;
            wrapper.appendChild(secretNote);
        }

        const stage = document.createElement("div");
        stage.className = "hm-stage";
        stage.appendChild(createHangmanSvg(state.errors));
        wrapper.appendChild(stage);

        /* Casillas de la palabra */
        const wordRow = document.createElement("div");
        wordRow.className = "hm-word";

        state.word.split("").forEach(ch => {
            if (ch === " ") {
                const space = document.createElement("span");
                space.className = "hm-space";
                wordRow.appendChild(space);
                return;
            }
            const slot = document.createElement("span");
            slot.className = "hm-letter";
            const revealed = state.phase === "finished" || state.guessedLetters.includes(ch);
            slot.textContent = revealed ? ch : "";
            if (state.phase === "finished" && !state.guessedLetters.includes(ch)) {
                slot.classList.add("hm-letter--missed");
            }
            wordRow.appendChild(slot);
        });
        wrapper.appendChild(wordRow);

        /* Teclado A–Z + Ñ */
        const keyboard = document.createElement("div");
        keyboard.className = "hm-keyboard";

        ALPHABET.forEach(letter => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "hm-key";
            btn.textContent = letter;

            const used = state.guessedLetters.includes(letter);
            if (used) {
                btn.classList.add(state.word.includes(letter) ? "hm-key--hit" : "hm-key--miss");
            }

            btn.disabled = used || state.phase !== "playing" || !isGuesser;
            btn.addEventListener("click", () => handleLetterClick(letter));
            keyboard.appendChild(btn);
        });

        wrapper.appendChild(keyboard);

        if (state.phase === "finished") {
            const controls = document.createElement("div");
            controls.className = "bs-controls";

            const nextBtn = document.createElement("button");
            nextBtn.type = "button";
            nextBtn.className = "button primary-button";
            nextBtn.textContent = "🔄 Siguiente Ronda (Cambiar roles)";
            nextBtn.addEventListener("click", nextRound);

            controls.appendChild(nextBtn);
            wrapper.appendChild(controls);
        }
    }

    function resetGame() {
        applyState(buildInitialPayload("novio"));
        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity("🔤 Nueva partida de Ahorcado");
    }

    function destroy() {
        detachRealtime();
        const container = GameManager.getContainer();
        if (container) container.replaceChildren();
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            phase: state.phase,
            setter: state.setter,
            errors: state.errors,
            guessedCount: state.guessedLetters.length,
            winner: state.winner
        }));
    }

    return {
        displayName: "Ahorcado",
        init,
        connectRealtime,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("hangman", HangmanGame);
