/* ==========================================================
LOVEPLAY v1.2
games/basta.js — Basta / Tutti Frutti de 2 (cuenta regresiva 20s)
========================================================== */

window.BastaGame = (() => {

    const COUNTDOWN_SECONDS = 20;
    const LETTERS = [
        "A", "B", "C", "D", "E", "F", "G", "H", "I", "J",
        "L", "M", "N", "O", "P", "R", "S", "T", "U", "V"
    ];

    const CATEGORIES = [
        { id: "nombre", label: "Nombre", placeholder: "Ej. María, Mateo..." },
        { id: "animal", label: "Animal", placeholder: "Ej. Mariposa, Mono..." },
        { id: "objeto", label: "Objeto", placeholder: "Ej. Mesa, Mochila..." },
        { id: "pelicula", label: "Película / Serie", placeholder: "Ej. Matrix, Mulan..." },
        { id: "lugar", label: "Lugar", placeholder: "Ej. México, Madrid..." }
    ];

    function emptyAnswers() {
        const obj = {};
        CATEGORIES.forEach(c => { obj[c.id] = ""; });
        return obj;
    }

    function emptyValidity() {
        const obj = {};
        CATEGORIES.forEach(c => { obj[c.id] = true; });
        return obj;
    }

    const state = {
        phase: "idle",
        round: 1,
        letter: "",
        bastaCaller: null,
        bastaDeadline: 0,
        submitted: { novio: false, novia: false },
        answers: {
            novio: emptyAnswers(),
            novia: emptyAnswers()
        },
        valid: {
            novio: emptyValidity(),
            novia: emptyValidity()
        },
        winner: null,
        draw: false
    };

    /* Borrador local para que las actualizaciones de Firebase no borren lo que escribes */
    let localInputs = emptyAnswers();
    let activeRoundKey = "";
    let countdownInterval = null;
    let gameRef = null;
    let valueHandler = null;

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

    function normalizeWord(value) {
        return (value || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/\s+/g, " ")
            .trim();
    }

    function startsWithLetter(value, letter) {
        const norm = normalizeWord(value);
        if (!norm || !letter) return false;
        return norm.charAt(0) === normalizeWord(letter).charAt(0);
    }

    function pickLetter(exclude) {
        const pool = LETTERS.filter(l => l !== exclude);
        return pool[Math.floor(Math.random() * pool.length)];
    }

    function clearCountdownTimer() {
        if (countdownInterval !== null) {
            clearInterval(countdownInterval);
            countdownInterval = null;
        }
    }

    function getRemainingSeconds() {
        if (!state.bastaDeadline) return COUNTDOWN_SECONDS;
        return Math.max(0, Math.ceil((state.bastaDeadline - Date.now()) / 1000));
    }

    function buildInitialPayload(round = 1) {
        return {
            phase: "idle",
            round,
            letter: "",
            bastaCaller: null,
            bastaDeadline: 0,
            submitted: { novio: false, novia: false },
            answers: {
                novio: emptyAnswers(),
                novia: emptyAnswers()
            },
            valid: {
                novio: emptyValidity(),
                novia: emptyValidity()
            },
            winner: null,
            draw: false
        };
    }

    function normalizeAnswers(raw) {
        const out = emptyAnswers();
        CATEGORIES.forEach(c => {
            out[c.id] = (raw && typeof raw[c.id] === "string") ? raw[c.id] : "";
        });
        return out;
    }

    function normalizeValidity(raw) {
        const out = emptyValidity();
        CATEGORIES.forEach(c => {
            out[c.id] = (raw && typeof raw[c.id] === "boolean") ? raw[c.id] : true;
        });
        return out;
    }

    function applyState(raw) {
        const prevPhase = state.phase;
        const prevKey = activeRoundKey;
        const src = raw || buildInitialPayload();

        state.phase = src.phase || "idle";
        state.round = typeof src.round === "number" ? src.round : 1;
        state.letter = typeof src.letter === "string" ? src.letter : "";
        state.bastaCaller = src.bastaCaller || null;
        state.bastaDeadline = typeof src.bastaDeadline === "number" ? src.bastaDeadline : 0;
        state.submitted = {
            novio: Boolean(src.submitted && src.submitted.novio),
            novia: Boolean(src.submitted && src.submitted.novia)
        };
        state.answers = {
            novio: normalizeAnswers(src.answers && src.answers.novio),
            novia: normalizeAnswers(src.answers && src.answers.novia)
        };
        state.valid = {
            novio: normalizeValidity(src.valid && src.valid.novio),
            novia: normalizeValidity(src.valid && src.valid.novia)
        };
        state.winner = src.winner || null;
        state.draw = Boolean(src.draw);

        const nextKey = `${state.round}-${state.letter}-${state.phase}`;
        if (state.phase === "playing" && (prevPhase !== "playing" || prevKey !== nextKey)) {
            const me = getMyRole();
            if (!state.submitted[me]) {
                localInputs = emptyAnswers();
            }
            activeRoundKey = nextKey;
        }
    }

    function syncToFirebase() {
        if (!isOnlineMode()) return;
        const ref = window.FirebaseRef("game/basta");
        if (!ref) return;
        ref.set({
            phase: state.phase,
            round: state.round,
            letter: state.letter,
            bastaCaller: state.bastaCaller,
            bastaDeadline: state.bastaDeadline,
            submitted: state.submitted,
            answers: state.answers,
            valid: state.valid,
            winner: state.winner,
            draw: state.draw
        }).catch(() => {});
        Presence.markActivity();
    }

    function connectRealtime() {
        detachRealtime();
        if (!isOnlineMode()) return;

        gameRef = window.FirebaseRef("game/basta");
        if (!gameRef) return;

        valueHandler = snapshot => {
            const val = snapshot.val();
            if (!val) {
                const fresh = buildInitialPayload(1);
                applyState(fresh);
                syncToFirebase();
                render();
                updateStatus();
                return;
            }

            const prevPhase = state.phase;
            const prevCaller = state.bastaCaller;
            const prevMySubmitted = state.submitted[getMyRole()];

            applyState(val);

            if (state.phase === "playing" && state.bastaDeadline > 0) {
                ensureCountdownRunning();
            } else {
                clearCountdownTimer();
            }

            /* Si sigo escribiendo y solo llegó el aviso de BASTA del otro jugador,
               actualizar la barra de cuenta regresiva sin recrear mis inputs */
            const me = getMyRole();
            if (
                prevPhase === "playing" &&
                state.phase === "playing" &&
                !prevMySubmitted &&
                !state.submitted[me] &&
                document.getElementById("basta-form")
            ) {
                updateCountdownBannerOnly();
                updateStatus();
                if (!prevCaller && state.bastaCaller) {
                    GameManager.notifyActionNeeded(`🛑 ¡${capitalize(state.bastaCaller)} gritó BASTA! Tienes ${COUNTDOWN_SECONDS}s`);
                }
                return;
            }

            if (prevPhase !== "playing" && state.phase === "playing" && !state.submitted[me]) {
                GameManager.notifyActionNeeded(`⚡ ¡Basta iniciado! Letra "${state.letter}"`);
            }

            render();
            updateStatus();
        };

        gameRef.on("value", valueHandler);
    }

    function detachRealtime() {
        clearCountdownTimer();
        if (gameRef && valueHandler) {
            gameRef.off("value", valueHandler);
        }
        gameRef = null;
        valueHandler = null;
    }

    function init() {
        clearCountdownTimer();
        localInputs = emptyAnswers();
        activeRoundKey = "";
        applyState(buildInitialPayload(1));
        render();
        updateStatus();
        connectRealtime();
    }

    function startNewRound() {
        clearCountdownTimer();
        const nextRoundNum = state.phase === "idle" ? state.round : state.round + 1;
        const nextLetter = pickLetter(state.letter);
        const fresh = buildInitialPayload(nextRoundNum);
        fresh.phase = "playing";
        fresh.letter = nextLetter;

        localInputs = emptyAnswers();
        applyState(fresh);
        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity(`⚡ Basta Ronda ${nextRoundNum}: letra "${nextLetter}"`);
    }

    function computeDefaultValidity(answersObj) {
        const val = emptyValidity();
        CATEGORIES.forEach(c => {
            val[c.id] = startsWithLetter(answersObj[c.id], state.letter);
        });
        return val;
    }

    async function submitMyAnswers(triggerBasta) {
        if (state.phase !== "playing") return;

        const me = getMyRole();
        const enemy = getOpponent(me);
        const cleaned = emptyAnswers();
        CATEGORIES.forEach(c => {
            cleaned[c.id] = (localInputs[c.id] || "").trim().slice(0, 40);
        });

        const myValid = computeDefaultValidity(cleaned);

        if (!isOnlineMode()) {
            /* Modo local (1 dispositivo): guarda respuestas del jugador activo y pasa al otro o a revisión */
            state.answers[me] = cleaned;
            state.valid[me] = myValid;
            state.submitted[me] = true;
            state.phase = "review";
            clearCountdownTimer();
            render();
            updateStatus();
            return;
        }

        const ref = window.FirebaseRef("game/basta");
        if (!ref) return;

        const updates = {};
        updates[`answers/${me}`] = cleaned;
        updates[`valid/${me}`] = myValid;
        updates[`submitted/${me}`] = true;

        if (triggerBasta && !state.bastaCaller) {
            const deadline = Date.now() + (COUNTDOWN_SECONDS * 1000);
            updates.bastaCaller = me;
            updates.bastaDeadline = deadline;
            Presence.logActivity(`🛑 ¡${capitalize(me)} gritó BASTA! Cuenta regresiva de ${COUNTDOWN_SECONDS}s`);
        }

        if (state.submitted[enemy]) {
            updates.phase = "review";
        }

        try {
            await ref.update(updates);
            if (!updates.phase) {
                const subSnap = await ref.child("submitted").once("value");
                const sub = subSnap.val() || {};
                if (sub.novio && sub.novia) {
                    await ref.update({ phase: "review" });
                }
            }
        } catch {
            UI.showNotification("❌ No se pudieron enviar tus respuestas");
        }
    }

    function ensureCountdownRunning() {
        if (countdownInterval !== null) return;

        countdownInterval = setInterval(() => {
            if (state.phase !== "playing" || !state.bastaDeadline) {
                clearCountdownTimer();
                return;
            }

            const remaining = getRemainingSeconds();
            updateCountdownBannerOnly();
            updateStatus();

            if (remaining <= 0) {
                clearCountdownTimer();
                const me = getMyRole();
                if (!state.submitted[me]) {
                    /* El segundo jugador entrega automáticamente lo que alcanzó a escribir */
                    submitMyAnswers(false);
                } else if (isOnlineMode()) {
                    /* Pequeño margen para que el otro teléfono suba sus respuestas antes de congelar */
                    setTimeout(() => {
                        if (state.phase === "playing") {
                            const ref = window.FirebaseRef("game/basta");
                            if (ref) ref.update({ phase: "review" }).catch(() => {});
                        }
                    }, 900);
                }
            }
        }, 250);
    }

    function updateCountdownBannerOnly() {
        const banner = document.getElementById("basta-countdown");
        if (!banner) return;

        if (!state.bastaCaller || !state.bastaDeadline) {
            banner.classList.add("hidden");
            return;
        }

        const remaining = getRemainingSeconds();
        banner.classList.remove("hidden");
        banner.textContent = `⏱️ ¡${capitalize(state.bastaCaller)} gritó BASTA! Se congela en ${remaining}s`;
    }

    function calculateScores() {
        let novio = 0;
        let novia = 0;
        const perCategory = {};

        CATEGORIES.forEach(c => {
            const aNovio = (state.answers.novio[c.id] || "").trim();
            const aNovia = (state.answers.novia[c.id] || "").trim();
            const okNovio = Boolean(aNovio && state.valid.novio[c.id]);
            const okNovia = Boolean(aNovia && state.valid.novia[c.id]);

            let pNovio = 0;
            let pNovia = 0;

            if (okNovio && okNovia) {
                const same = normalizeWord(aNovio) === normalizeWord(aNovia);
                pNovio = same ? 5 : 10;
                pNovia = same ? 5 : 10;
            } else if (okNovio) {
                pNovio = 10;
            } else if (okNovia) {
                pNovia = 10;
            }

            novio += pNovio;
            novia += pNovia;
            perCategory[c.id] = { pNovio, pNovia };
        });

        return { novio, novia, perCategory };
    }

    function toggleAnswerValidity(player, catId) {
        if (state.phase !== "review") return;
        const current = Boolean(state.valid[player][catId]);
        state.valid[player][catId] = !current;

        if (isOnlineMode()) {
            const ref = window.FirebaseRef(`game/basta/valid/${player}/${catId}`);
            if (ref) ref.set(state.valid[player][catId]).catch(() => {});
        } else {
            render();
        }
    }

    function finalizeRoundScores() {
        if (state.phase !== "review") return;
        const scores = calculateScores();

        state.phase = "finished";
        if (scores.novio > scores.novia) {
            state.winner = "novio";
            state.draw = false;
        } else if (scores.novia > scores.novio) {
            state.winner = "novia";
            state.draw = false;
        } else {
            state.winner = null;
            state.draw = true;
        }

        render();
        syncToFirebase();

        if (state.winner) {
            GameManager.declareWinner(state.winner);
        } else {
            GameManager.declareDraw();
        }
    }

    function updateStatus() {
        if (state.phase === "idle") {
            GameManager.setCustomStatus("⚡ Basta — Pulsa para sortear letra");
            return;
        }

        if (state.phase === "playing") {
            if (state.bastaCaller && state.bastaDeadline) {
                const sec = getRemainingSeconds();
                GameManager.setCustomStatus(`⏱️ ¡BASTA! Letra "${state.letter}" · Quedan ${sec}s`);
            } else {
                GameManager.setCustomStatus(`⚡ Letra "${state.letter}" — ¡A escribir!`);
            }
            return;
        }

        if (state.phase === "review") {
            const s = calculateScores();
            GameManager.setCustomStatus(`📊 Revisión: Novio ${s.novio} pts · Novia ${s.novia} pts`);
            return;
        }

        const s = calculateScores();
        if (state.winner) {
            GameManager.setCustomStatus(`🏆 Ganó ${capitalize(state.winner)} (${s.novio}–${s.novia} pts)`);
        } else {
            GameManager.setCustomStatus(`🤝 Empate (${s.novio}–${s.novia} pts)`);
        }
    }

    function render() {
        const container = GameManager.getContainer();
        if (!container) return;

        container.replaceChildren();

        const wrapper = document.createElement("div");
        wrapper.className = "basta-wrapper";

        if (state.phase === "idle") {
            renderIdlePhase(wrapper);
        } else if (state.phase === "playing") {
            renderPlayingPhase(wrapper);
        } else {
            renderReviewOrFinishedPhase(wrapper);
        }

        container.appendChild(wrapper);
    }

    function renderIdlePhase(wrapper) {
        const card = document.createElement("div");
        card.className = "bs-handoff";

        const title = document.createElement("h3");
        title.textContent = "⚡ Basta / Tutti Frutti";

        const desc = document.createElement("p");
        desc.textContent = "5 categorías: Nombre, Animal, Objeto, Película/Serie y Lugar. Quien pulse ¡BASTA! activa 20 segundos antes de congelar el tablero.";

        const startBtn = document.createElement("button");
        startBtn.type = "button";
        startBtn.className = "button primary-button";
        startBtn.textContent = "🎲 Sortear Letra y Empezar";
        startBtn.addEventListener("click", startNewRound);

        card.appendChild(title);
        card.appendChild(desc);
        card.appendChild(startBtn);
        wrapper.appendChild(card);
    }

    function renderPlayingPhase(wrapper) {
        const me = getMyRole();
        const enemy = getOpponent(me);

        const letterCard = document.createElement("div");
        letterCard.className = "basta-letter-card";

        const roundTag = document.createElement("span");
        roundTag.className = "basta-round-tag";
        roundTag.textContent = `Ronda ${state.round} · Letra`;

        const bigLetter = document.createElement("div");
        bigLetter.className = "basta-letter";
        bigLetter.textContent = state.letter;

        letterCard.appendChild(roundTag);
        letterCard.appendChild(bigLetter);
        wrapper.appendChild(letterCard);

        const countdownBanner = document.createElement("div");
        countdownBanner.id = "basta-countdown";
        countdownBanner.className = "basta-countdown";
        if (!state.bastaCaller || !state.bastaDeadline) {
            countdownBanner.classList.add("hidden");
        } else {
            countdownBanner.textContent = `⏱️ ¡${capitalize(state.bastaCaller)} gritó BASTA! Se congela en ${getRemainingSeconds()}s`;
        }
        wrapper.appendChild(countdownBanner);

        if (isOnlineMode() && state.submitted[me]) {
            const waiting = document.createElement("div");
            waiting.className = "bs-handoff";

            const h = document.createElement("h3");
            h.textContent = "✅ ¡Respuestas enviadas!";

            const p = document.createElement("p");
            p.textContent = `Esperando a ${playerLabel(enemy)} mientras corre la cuenta regresiva...`;

            waiting.appendChild(h);
            waiting.appendChild(p);
            wrapper.appendChild(waiting);
            return;
        }

        const form = document.createElement("form");
        form.id = "basta-form";
        form.className = "basta-form";

        CATEGORIES.forEach(cat => {
            const row = document.createElement("div");
            row.className = "basta-field";

            const label = document.createElement("label");
            label.setAttribute("for", `basta-in-${cat.id}`);
            label.textContent = cat.label;

            const input = document.createElement("input");
            input.id = `basta-in-${cat.id}`;
            input.type = "text";
            input.maxLength = 40;
            input.autocomplete = "off";
            input.placeholder = cat.placeholder;
            input.value = localInputs[cat.id] || "";
            input.addEventListener("input", e => {
                localInputs[cat.id] = e.target.value;
            });

            row.appendChild(label);
            row.appendChild(input);
            form.appendChild(row);
        });

        const submitBtn = document.createElement("button");
        submitBtn.type = "submit";
        submitBtn.className = "button primary-button button-full";
        submitBtn.textContent = state.bastaCaller
            ? "✅ Enviar mis respuestas ahora"
            : "🛑 ¡BASTA! (Inicia 20s)";

        form.appendChild(submitBtn);
        form.addEventListener("submit", event => {
            event.preventDefault();
            submitMyAnswers(!state.bastaCaller);
        });

        wrapper.appendChild(form);
    }

    function renderReviewOrFinishedPhase(wrapper) {
        const scores = calculateScores();
        const isReview = state.phase === "review";

        const header = document.createElement("div");
        header.className = "bs-fleet-status";

        const nEl = document.createElement("div");
        nEl.textContent = `❤️ Novio: ${scores.novio} pts`;

        const lEl = document.createElement("div");
        lEl.textContent = `Letra "${state.letter}"`;

        const gEl = document.createElement("div");
        gEl.textContent = `💜 Novia: ${scores.novia} pts`;

        header.appendChild(nEl);
        header.appendChild(lEl);
        header.appendChild(gEl);
        wrapper.appendChild(header);

        if (isReview) {
            const tip = document.createElement("div");
            tip.className = "bs-banner";
            tip.textContent = "Revisa las respuestas (toca ✅/❌ para validar o anular) y confirma el resultado.";
            wrapper.appendChild(tip);
        }

        const list = document.createElement("div");
        list.className = "basta-review-list";

        CATEGORIES.forEach(cat => {
            const card = document.createElement("div");
            card.className = "basta-review-card";

            const catTitle = document.createElement("div");
            catTitle.className = "basta-review-cat";
            catTitle.textContent = cat.label;
            card.appendChild(catTitle);

            const cols = document.createElement("div");
            cols.className = "basta-review-cols";

            ["novio", "novia"].forEach(role => {
                const ans = (state.answers[role][cat.id] || "").trim();
                const isValid = Boolean(ans && state.valid[role][cat.id]);
                const pts = role === "novio"
                    ? scores.perCategory[cat.id].pNovio
                    : scores.perCategory[cat.id].pNovia;

                const box = document.createElement("div");
                box.className = "basta-answer-box";
                if (isValid) box.classList.add("basta-answer-box--valid");

                const top = document.createElement("div");
                top.className = "basta-answer-top";

                const who = document.createElement("span");
                who.textContent = `${role === "novio" ? "❤️" : "💜"} +${pts}`;
                top.appendChild(who);

                if (isReview && ans) {
                    const toggleBtn = document.createElement("button");
                    toggleBtn.type = "button";
                    toggleBtn.className = "basta-valid-btn";
                    toggleBtn.textContent = isValid ? "✅" : "❌";
                    toggleBtn.setAttribute("aria-label", `Validar respuesta de ${role} en ${cat.label}`);
                    toggleBtn.addEventListener("click", () => toggleAnswerValidity(role, cat.id));
                    top.appendChild(toggleBtn);
                }

                const text = document.createElement("div");
                text.className = "basta-answer-text";
                text.textContent = ans || "— (vacío)";

                box.appendChild(top);
                box.appendChild(text);
                cols.appendChild(box);
            });

            card.appendChild(cols);
            list.appendChild(card);
        });

        wrapper.appendChild(list);

        const controls = document.createElement("div");
        controls.className = "bs-controls";

        if (isReview) {
            const confirmBtn = document.createElement("button");
            confirmBtn.type = "button";
            confirmBtn.className = "button primary-button";
            confirmBtn.textContent = "🏆 Confirmar Puntaje de Ronda";
            confirmBtn.addEventListener("click", finalizeRoundScores);
            controls.appendChild(confirmBtn);
        } else {
            const nextBtn = document.createElement("button");
            nextBtn.type = "button";
            nextBtn.className = "button primary-button";
            nextBtn.textContent = "🎲 Siguiente Ronda (Nueva letra)";
            nextBtn.addEventListener("click", startNewRound);
            controls.appendChild(nextBtn);
        }

        wrapper.appendChild(controls);
    }

    function resetGame() {
        clearCountdownTimer();
        localInputs = emptyAnswers();
        applyState(buildInitialPayload(1));
        render();
        updateStatus();
        syncToFirebase();
        Presence.logActivity("⚡ Nueva partida de Basta");
    }

    function destroy() {
        detachRealtime();
        const container = GameManager.getContainer();
        if (container) container.replaceChildren();
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            phase: state.phase,
            round: state.round,
            letter: state.letter,
            bastaCaller: state.bastaCaller,
            bastaDeadline: state.bastaDeadline,
            submitted: state.submitted,
            winner: state.winner,
            draw: state.draw
        }));
    }

    return {
        displayName: "Basta",
        init,
        connectRealtime,
        resetGame,
        destroy,
        getState
    };

})();

GameManager.registerGame("basta", BastaGame);
