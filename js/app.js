/* ==========================================================
LOVEPLAY v1.0
app.js
========================================================== */

window.App = (() => {

    const elements = {

        accessForm: document.getElementById("access-form"),
        accessPassword: document.getElementById("access-password"),
        accessSubmit: document.querySelector("#access-form button[type='submit']"),
        togglePasswordButton: document.getElementById("btn-toggle-password"),

        novioButton: document.getElementById("btn-novio"),
        noviaButton: document.getElementById("btn-novia"),

        chatForm: document.getElementById("chat-form"),
        chatInput: document.getElementById("chat-input"),

        leaveButton: document.getElementById("btn-leave-room"),

        gameSelector: document.getElementById("game-selector"),
        resetScoreboardButton: document.getElementById("btn-reset-scoreboard"),
        navButtons: Array.from(document.querySelectorAll(".bottom-nav-item"))
    };

    let verifyingAccess = false;
    let joiningRoom = false;
    let confirmResetTimer = null;
    let awaitingResetConfirm = false;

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
        bindNavigationEvents();
    }

    function setPasswordVisible(visible) {
        if (!elements.accessPassword || !elements.togglePasswordButton) return;
        elements.accessPassword.type = visible ? "text" : "password";
        elements.togglePasswordButton.classList.toggle("is-visible", visible);
        elements.togglePasswordButton.setAttribute("aria-pressed", visible ? "true" : "false");
        elements.togglePasswordButton.setAttribute(
            "aria-label",
            visible ? "Ocultar contraseña" : "Mostrar contraseña"
        );
    }

    function bindAccessEvents() {
        if (elements.accessForm) {
            elements.accessForm.addEventListener("submit", handleAccess);
        }

        if (elements.togglePasswordButton && elements.accessPassword) {
            elements.togglePasswordButton.addEventListener("click", () => {
                const isHidden = elements.accessPassword.type === "password";
                setPasswordVisible(isHidden);
            });
        }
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
            setPasswordVisible(false);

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

    async function handleIdentity(identity) {
        if (joiningRoom) return;
        joiningRoom = true;

        if (elements.novioButton) elements.novioButton.disabled = true;
        if (elements.noviaButton) elements.noviaButton.disabled = true;

        try {
            Room.selectIdentity(identity);
            await Room.joinRoom();
        } finally {
            joiningRoom = false;
            if (elements.novioButton) elements.novioButton.disabled = false;
            if (elements.noviaButton) elements.noviaButton.disabled = false;
        }
    }

    function bindChatEvents() {
        if (elements.chatForm) {
            elements.chatForm.addEventListener("submit", handleSendMessage);
        }

        if (elements.chatInput) {
            elements.chatInput.addEventListener("input", () => {
                const hasText = Boolean(elements.chatInput.value && elements.chatInput.value.trim().length > 0);
                Chat.notifyTyping(hasText);
            });
            elements.chatInput.addEventListener("blur", () => {
                Chat.notifyTyping(false);
            });
        }

        document.querySelectorAll(".reaction-chip").forEach(btn => {
            btn.addEventListener("click", () => {
                Chat.sendReaction(btn.dataset.emoji, btn.dataset.label);
            });
        });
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

    async function handleLeaveRoom() {
        await Room.leaveRoom();
        UI.resetUnreadChat();
        UI.resetGamesTurnBadge();
        setPasswordVisible(false);
        if (elements.accessPassword) {
            elements.accessPassword.value = "";
        }
    }

    function bindNavigationEvents() {
        elements.navButtons.forEach(button => {
            button.addEventListener("click", () => {
                const targetTab = button.dataset.tab;
                if (targetTab) {
                    UI.showTab(targetTab);
                }
            });
        });
    }

    /* ======================================================
       JUEGOS (conecta y sincroniza el selector de juegos)
    ====================================================== */

    function resetScoreButtonVisual() {
        awaitingResetConfirm = false;
        if (confirmResetTimer !== null) {
            clearTimeout(confirmResetTimer);
            confirmResetTimer = null;
        }
        if (elements.resetScoreboardButton) {
            elements.resetScoreboardButton.textContent = "↺ Restablecer marcador";
            elements.resetScoreboardButton.classList.remove("score-reset-btn--confirm");
        }
    }

    function handleResetScoreboard() {
        if (!awaitingResetConfirm) {
            awaitingResetConfirm = true;
            if (elements.resetScoreboardButton) {
                elements.resetScoreboardButton.textContent = "⚠️ Toca otra vez para poner en 0";
                elements.resetScoreboardButton.classList.add("score-reset-btn--confirm");
            }
            confirmResetTimer = setTimeout(resetScoreButtonVisual, 3500);
            return;
        }

        resetScoreButtonVisual();
        GameManager.resetScoreboard();
    }

    function bindGameEvents() {
        if (elements.gameSelector) {
            elements.gameSelector.addEventListener("change", handleGameChange);
        }

        if (elements.resetScoreboardButton) {
            elements.resetScoreboardButton.addEventListener("click", handleResetScoreboard);
        }
    }

    function handleGameChange(event) {
        const selected = event.target.value;
        GameManager.startGame(selected, { broadcast: true });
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
