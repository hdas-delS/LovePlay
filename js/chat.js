/* ==========================================================
LOVEPLAY v1.0
chat.js — Chat cifrado AES-256 en tiempo real con Firebase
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

    /* ======================================================
       ESCUCHA EN TIEMPO REAL
    ====================================================== */

    function startListening() {
        if (!window.isFirebaseOnline() || state.listening) return;

        stopListening();
        state.messages = [];
        seenIds.clear();
        UI.clearChat();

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
        state.listening = true;
    }

    function stopListening() {
        if (chatQuery && childAddedHandler) {
            chatQuery.off("child_added", childAddedHandler);
        }
        if (chatRef && clearWatcher) {
            chatRef.off("value", clearWatcher);
        }
        chatQuery = null;
        chatRef = null;
        childAddedHandler = null;
        clearWatcher = null;
        state.listening = false;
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

        const cleanText = text.trim();
        const sender = Room.getCurrentUser();
        const encrypted = await LoveCrypto.encrypt(cleanText);

        if (window.isFirebaseOnline()) {
            try {
                /* Se muestra al confirmarse por child_added para evitar duplicados */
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
        sendMessage,
        receiveMessage,
        sendSystemMessage,
        clearHistory,
        getMessages,
        getState
    };

})();
