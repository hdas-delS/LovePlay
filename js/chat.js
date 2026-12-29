/* ==========================================================
LOVEPLAY v1.5
chat.js — Chat cifrado AES-256, "Escribiendo..." y Reacciones
========================================================== */

window.Chat = (() => {

    const state = {
        messages: [],
        listening: false
    };

    const seenIds = new Set();
    let chatQuery = null;
    let chatRef = null;
    let childAddedHandler = null;
    let clearWatcher = null;
    let typingRef = null;
    let typingHandler = null;
    let reactionRef = null;
    let reactionHandler = null;
    let typingTimeout = null;
    let isCurrentlyTyping = false;
    let lastReactionSeq = 0;
    let lastReactionSentAt = 0;
    let joinedAt = 0;

    function createMessage(sender, text, id, timestamp) {
        return {
            id: id || LoveCrypto.generateId(),
            sender,
            text,
            timestamp: timestamp || Date.now()
        };
    }

    function validateMessage(text) {
        if (typeof text !== "string") return false;

        const trimmed = text.trim();

        if (trimmed.length === 0) return false;
        if (trimmed.length > AppConfig.MAX_MESSAGE_LENGTH) return false;

        return true;
    }

    function clearTypingTimer() {
        if (typingTimeout !== null) {
            clearTimeout(typingTimeout);
            typingTimeout = null;
        }
    }

    /* ======================================================
       ESCUCHA EN TIEMPO REAL (MENSAJES, ESCRIBIENDO, REACCIONES)
    ====================================================== */

    function startListening() {
        if (!window.isFirebaseOnline() || state.listening) return;

        stopListening();
        state.messages = [];
        seenIds.clear();
        UI.clearChat();
        UI.showTypingIndicator(null);

        joinedAt = Date.now();
        chatRef = window.FirebaseRef("chat");
        chatQuery = chatRef.limitToLast(AppConfig.MAX_CHAT_MESSAGES);

        childAddedHandler = snapshot => {
            const key = snapshot.key;
            const data = snapshot.val();
            if (!key || !data || seenIds.has(key)) return;
            seenIds.add(key);

            handleIncomingFirebaseMessage(key, data);
        };

        clearWatcher = snapshot => {
            if (snapshot.val() === null && state.messages.length > 0) {
                state.messages = [];
                seenIds.clear();
                UI.clearChat();
            }
        };

        chatQuery.on("child_added", childAddedHandler);
        chatRef.on("value", clearWatcher);

        /* Escucha de indicador "Escribiendo..." */
        typingRef = window.FirebaseRef("typing");
        typingHandler = snapshot => {
            const val = snapshot.val() || {};
            const me = Room.getCurrentUser();
            const partner = me === "novio" ? "novia" : "novio";
            const info = val[partner];
            const isFresh = Boolean(info && info.active && (!info.at || (Date.now() - info.at) < 8000));
            UI.showTypingIndicator(isFresh ? partner : null);
        };
        typingRef.on("value", typingHandler);

        /* Escucha de reacciones rápidas / lluvia de corazones */
        reactionRef = window.FirebaseRef("reactions/latest");
        reactionHandler = snapshot => {
            const val = snapshot.val();
            if (!val || !val.seq || !val.emoji) return;
            if (val.seq <= lastReactionSeq) return;
            /* Ignorar reacciones anteriores a entrar a la sala */
            if (typeof val.timestamp === "number" && val.timestamp < (joinedAt - 1500)) {
                lastReactionSeq = val.seq;
                return;
            }
            lastReactionSeq = val.seq;

            UI.launchReactionShower(val.emoji);
            const me = Room.getCurrentUser();
            const senderLabel = capitalize(val.sender || "");
            const text = val.label ? `${val.emoji} ${senderLabel}: ${val.label}` : `${val.emoji} ${senderLabel}`;
            UI.showNotification(text, 2800);

            if (val.sender && val.sender !== me && navigator && typeof navigator.vibrate === "function") {
                try { navigator.vibrate([40, 40, 40]); } catch { /* ignorar */ }
            }
        };
        reactionRef.on("value", reactionHandler);

        state.listening = true;
    }

    function stopListening() {
        notifyTyping(false);
        clearTypingTimer();

        if (chatQuery && childAddedHandler) {
            chatQuery.off("child_added", childAddedHandler);
        }
        if (chatRef && clearWatcher) {
            chatRef.off("value", clearWatcher);
        }
        if (typingRef && typingHandler) {
            typingRef.off("value", typingHandler);
        }
        if (reactionRef && reactionHandler) {
            reactionRef.off("value", reactionHandler);
        }

        chatQuery = null;
        chatRef = null;
        childAddedHandler = null;
        clearWatcher = null;
        typingRef = null;
        typingHandler = null;
        reactionRef = null;
        reactionHandler = null;
        state.listening = false;
        UI.showTypingIndicator(null);
    }

    async function handleIncomingFirebaseMessage(key, data) {
        const sender = data.sender;
        if (sender !== "novio" && sender !== "novia") return;
        if (!data.encrypted || !LoveCrypto.isReady()) return;

        try {
            const plainText = await LoveCrypto.decrypt(data.encrypted);
            if (!validateMessage(plainText)) return;

            const cleanText = plainText.trim();
            const timestamp = typeof data.timestamp === "number" ? data.timestamp : Date.now();
            const isHistorical = timestamp < (joinedAt - 1500);

            const message = createMessage(sender, cleanText, key, timestamp);
            state.messages.push({ ...message, encrypted: data.encrypted });
            trimHistory();

            UI.addUserMessage(sender, cleanText, timestamp, {
                silentBadge: isHistorical
            });
        } catch {
            if (AppConfig.DEBUG_MODE) {
                console.warn("No se pudo descifrar un mensaje antiguo");
            }
        }
    }

    /* ======================================================
       INDICADOR "ESCRIBIENDO..."
    ====================================================== */

    function notifyTyping(active) {
        if (!Room.isInRoom()) return;
        const me = Room.getCurrentUser();
        if (!me) return;

        clearTypingTimer();

        if (!active) {
            if (!isCurrentlyTyping) return;
            isCurrentlyTyping = false;
            if (window.isFirebaseOnline()) {
                window.FirebaseRef(`typing/${me}`).remove().catch(() => {});
            }
            return;
        }

        if (!isCurrentlyTyping && window.isFirebaseOnline()) {
            const myRef = window.FirebaseRef(`typing/${me}`);
            if (myRef) {
                myRef.onDisconnect().remove().catch(() => {});
                myRef.set({ active: true, at: Date.now() }).catch(() => {});
            }
            isCurrentlyTyping = true;
        }

        typingTimeout = setTimeout(() => {
            notifyTyping(false);
        }, 2600);
    }

    /* ======================================================
       REACCIONES RÁPIDAS Y TOQUECITOS DE AMOR
    ====================================================== */

    async function sendReaction(emoji, label) {
        if (!Room.isInRoom()) return false;
        if (!emoji) return false;

        const now = Date.now();
        if (now - lastReactionSentAt < 1200) {
            return false;
        }
        lastReactionSentAt = now;

        const sender = Room.getCurrentUser();
        const cleanLabel = (label || "").trim().slice(0, 40);

        if (window.isFirebaseOnline()) {
            const seq = Date.now();
            try {
                await window.FirebaseRef("reactions/latest").set({
                    sender,
                    emoji,
                    label: cleanLabel,
                    seq,
                    timestamp: window.FirebaseServerTimestamp()
                });
                Presence.logActivity(`${emoji} ${capitalize(sender)}: ${cleanLabel || emoji}`);
                return true;
            } catch {
                UI.showNotification("❌ No se pudo enviar la reacción");
                return false;
            }
        }

        /* Modo local */
        UI.launchReactionShower(emoji);
        UI.showNotification(`${emoji} ${capitalize(sender)}: ${cleanLabel || emoji}`, 2800);
        UI.addActivity(`${emoji} ${capitalize(sender)}: ${cleanLabel || emoji}`);
        return true;
    }

    /* ======================================================
       ENVÍO DE MENSAJES (CIFRADOS AES-GCM)
    ====================================================== */

    async function sendMessage(text) {
        if (!Room.isInRoom()) return false;

        if (!validateMessage(text)) {
            UI.showNotification("Mensaje inválido");
            return false;
        }

        if (!LoveCrypto.isReady()) {
            UI.showNotification("Cifrado no inicializado");
            return false;
        }

        notifyTyping(false);

        const cleanText = text.trim();
        const sender = Room.getCurrentUser();
        const encrypted = await LoveCrypto.encrypt(cleanText);

        if (window.isFirebaseOnline()) {
            try {
                await window.FirebaseRef("chat").push({
                    sender,
                    encrypted,
                    timestamp: window.FirebaseServerTimestamp()
                });
                Presence.markActivity();
                return true;
            } catch {
                UI.showNotification("❌ No se pudo enviar el mensaje");
                return false;
            }
        }

        /* Modo local sin conexión */
        const message = createMessage(sender, cleanText);
        state.messages.push({ ...message, encrypted });
        trimHistory();

        UI.addUserMessage(sender, cleanText, message.timestamp);
        UI.addActivity(`${capitalize(sender)} envió un mensaje`);

        return true;
    }

    async function receiveMessage(encryptedPayload, sender) {
        if (!LoveCrypto.isReady()) return false;
        if (sender !== "novio" && sender !== "novia") return false;

        try {
            const text = await LoveCrypto.decrypt(encryptedPayload);
            if (!validateMessage(text)) return false;

            const cleanText = text.trim();
            const message = createMessage(sender, cleanText);

            state.messages.push({ ...message, encrypted: encryptedPayload });

            trimHistory();

            UI.addUserMessage(sender, cleanText, message.timestamp);

            return true;
        } catch {
            UI.showNotification("Error al descifrar mensaje");
            return false;
        }
    }

    function trimHistory() {
        while (state.messages.length > AppConfig.MAX_CHAT_MESSAGES) {
            state.messages.shift();
        }
    }

    function clearHistory() {
        state.messages = [];
        seenIds.clear();
        UI.clearChat();
    }

    function getMessages() {
        return JSON.parse(JSON.stringify(state.messages));
    }

    function sendSystemMessage(text) {
        UI.addSystemMessage(text);
    }

    function capitalize(value) {
        if (!value) return "";
        return value.charAt(0).toUpperCase() + value.slice(1);
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            count: state.messages.length,
            listening: state.listening,
            messages: state.messages
        }));
    }

    return {
        startListening,
        stopListening,
        notifyTyping,
        sendReaction,
        sendMessage,
        receiveMessage,
        sendSystemMessage,
        clearHistory,
        getMessages,
        getState
    };

})();
