/* ==========================================================
LOVEPLAY v0.2-beta
app.js
========================================================== */

window.App = (() => {

    const elements = {

        accessForm: document.getElementById("access-form"),
        accessPassword: document.getElementById("access-password"),
        accessSubmit: document.querySelector("#access-form button[type='submit']"),

        novioButton: document.getElementById("btn-novio"),
        noviaButton: document.getElementById("btn-novia"),

        chatForm: document.getElementById("chat-form"),
        chatInput: document.getElementById("chat-input"),

        leaveButton: document.getElementById("btn-leave-room"),

        gameSelector: document.getElementById("game-selector")
    };

    let verifyingAccess = false;

    async function initialize() {
        try {
            Room.clearSession();
            bindEvents();
            initializeUI();
            initializeGames();

            UI.addActivity("🚀 LovePlay iniciado");

            if (AppConfig.DEBUG_MODE) {
                console.log(`${AppConfig.APP_NAME} ${AppConfig.APP_VERSION}`);
            }

        } catch (error) {
            if (AppConfig.DEBUG_MODE) {
                console.error(error);
                UI.showNotification("Error: " + error.message);
            } else {
                UI.showNotification("No se pudo iniciar LovePlay. Recarga la página.");
            }
        }
    }

    function initializeUI() {
        UI.showScreen("access");
        UI.updateRoomStatus("Sala vacía");
        UI.setGameStatus("Esperando partida");
    }

    function initializeGames() {
        GameManager.initialize();
    }

    function bindEvents() {
        bindAccessEvents();
        bindIdentityEvents();
        bindChatEvents();
        bindRoomEvents();
        bindGameEvents();
    }

    function bindAccessEvents() {
        if (!elements.accessForm) return;

        elements.accessForm.addEventListener("submit", handleAccess);
    }

    async function handleAccess(event) {
        event.preventDefault();

        if (verifyingAccess) return;

        if (Room.isLockedOut()) {
            const seconds = Room.getRemainingLockoutSeconds();
            UI.showNotification(`⏳ Demasiados intentos. Espera ${seconds}s`);
            return;
        }

        const password = elements.accessPassword?.value?.trim() || "";

        if (!password) {
            UI.showNotification("Ingresa la contraseña");
            return;
        }

        verifyingAccess = true;
        if (elements.accessSubmit) {
            elements.accessSubmit.disabled = true;
        }

        try {
            const success = await Room.authenticate(password);

            if (elements.accessPassword) {
                elements.accessPassword.value = "";
            }

            if (!success) {
                if (!Room.isLockedOut()) {
                    UI.showNotification("Contraseña incorrecta");
                }
                return;
            }

            UI.showScreen("identity");
            UI.showNotification("Acceso concedido");
        } catch (error) {
            if (AppConfig.DEBUG_MODE) {
                console.error(error);
            }
            UI.showNotification("Error al verificar el acceso");
        } finally {
            verifyingAccess = false;
            if (elements.accessSubmit) {
                elements.accessSubmit.disabled = false;
            }
        }
    }

    function bindIdentityEvents() {
        elements.novioButton?.addEventListener("click", () => handleIdentity("novio"));
        elements.noviaButton?.addEventListener("click", () => handleIdentity("novia"));
    }

    function handleIdentity(identity) {
        Room.selectIdentity(identity);
        Room.joinRoom();
    }

    function bindChatEvents() {
        if (!elements.chatForm) return;

        elements.chatForm.addEventListener("submit", handleSendMessage);
    }

    async function handleSendMessage(event) {
        event.preventDefault();

        const message = elements.chatInput?.value?.trim();

        if (!message) return;

        const sent = await Chat.sendMessage(message);

        if (sent) {
            elements.chatInput.value = "";
        }
    }

    function bindRoomEvents() {
        elements.leaveButton?.addEventListener("click", handleLeaveRoom);
    }

    function handleLeaveRoom() {
        Chat.sendSystemMessage("👋 Usuario salió de la sala");
        Room.leaveRoom();
        if (elements.accessPassword) {
            elements.accessPassword.value = "";
        }
    }

    /* ======================================================
       JUEGOS (conecta el selector de juegos)
    ====================================================== */

    function bindGameEvents() {
        if (!elements.gameSelector) return;

        elements.gameSelector.addEventListener("change", handleGameChange);
    }

    function handleGameChange(event) {
        const selected = event.target.value;
        GameManager.startGame(selected);
    }

    function getState() {
        return {
            room: Room.getRoomState(),
            chat: Chat.getState(),
            game: GameManager.getState(),
            crypto: LoveCrypto.getStatus()
        };
    }

    return {
        initialize,
        getState
    };

})();

document.addEventListener("DOMContentLoaded", () => {
    App.initialize();
});
