/* ==========================================================
LOVEPLAY v1.0
room.js — Acceso, identidad y entrada/salida sincronizada
========================================================== */

window.Room = (() => {

    const state = {
        currentUser: null,
        authenticated: false,
        roomJoined: false,
        failedAttempts: 0,
        lockoutUntil: 0
    };

    function getRemainingLockoutSeconds() {
        const remainingMs = state.lockoutUntil - Date.now();
        if (remainingMs <= 0) return 0;
        return Math.ceil(remainingMs / 1000);
    }

    function isLockedOut() {
        return getRemainingLockoutSeconds() > 0;
    }

    async function authenticate(password) {
        if (isLockedOut()) {
            const seconds = getRemainingLockoutSeconds();
            UI.showNotification(`⏳ Demasiados intentos. Espera ${seconds}s`);
            return false;
        }

        if (typeof password !== "string" || password.length === 0) {
            return false;
        }

        const valid = await LoveCrypto.verifyPassword(
            password,
            AppConfig.ACCESS_PASSWORD_HASH
        );

        if (!valid) {
            state.failedAttempts++;

            if (state.failedAttempts >= AppConfig.MAX_LOGIN_ATTEMPTS) {
                state.lockoutUntil = Date.now() + (AppConfig.LOGIN_LOCKOUT_SECONDS * 1000);
                state.failedAttempts = 0;
                UI.showNotification(
                    `🔒 Acceso bloqueado ${AppConfig.LOGIN_LOCKOUT_SECONDS}s por seguridad`
                );
            }

            state.authenticated = false;
            return false;
        }

        await LoveCrypto.initialize(password);

        state.failedAttempts = 0;
        state.lockoutUntil = 0;
        state.authenticated = true;

        /* Esperar a Firebase (si está disponible) y escuchar presencia en pantalla de identidad */
        if (window.FirebaseReady) {
            await window.FirebaseReady;
        }
        Presence.startListening();

        return true;
    }

    function isAuthenticated() {
        return state.authenticated;
    }

    function selectIdentity(user) {
        if (user !== "novio" && user !== "novia") {
            return false;
        }

        state.currentUser = user;
        return true;
    }

    function getCurrentUser() {
        return state.currentUser;
    }

    function hasIdentity() {
        return state.currentUser !== null;
    }

    async function joinRoom() {
        if (!state.authenticated) return false;
        if (!state.currentUser) return false;

        if (window.FirebaseReady) {
            await window.FirebaseReady;
        }

        Presence.startListening();

        /* Si la sala llevó más de 7 min vacía, reiniciar antes de entrar (conservando marcador) */
        await Presence.checkStaleRoomAndReset();

        const joined = await Presence.addUser(state.currentUser);
        if (!joined) {
            state.currentUser = null;
            return false;
        }

        state.roomJoined = true;

        UI.showScreen("room");
        UI.showTab("games");

        Presence.startActivityListening();
        Chat.startListening();
        GameManager.startListening();

        Presence.logActivity(`${capitalize(state.currentUser)} entró a la sala`);
        UI.addSystemMessage(`${capitalize(state.currentUser)} se conectó ❤️`);
        UI.showNotification("Bienvenido a LovePlay");

        return true;
    }

    async function leaveRoom() {
        if (!state.roomJoined) return;

        const leavingUser = state.currentUser;

        Presence.logActivity(`${capitalize(leavingUser)} salió de la sala`);

        Chat.stopListening();
        GameManager.stopListening();
        Presence.stopActivityListening();

        await Presence.removeUser(leavingUser);
        Presence.stopListening();

        LoveCrypto.destroyKey();
        clearSession();

        state.roomJoined = false;
        state.currentUser = null;
        state.authenticated = false;

        UI.clearChat();
        UI.showScreen("access");
    }

    function isInRoom() {
        return state.roomJoined;
    }

    function getRoomState() {
        return JSON.parse(JSON.stringify({
            currentUser: state.currentUser,
            authenticated: state.authenticated,
            roomJoined: state.roomJoined
        }));
    }

    function capitalize(value) {
        if (!value) return "";
        return value.charAt(0).toUpperCase() + value.slice(1);
    }

    /* Por seguridad, la autenticación no se persiste en localStorage */
    function saveSession() {
        return false;
    }

    function loadSession() {
        clearSession();
        return false;
    }

    function clearSession() {
        try {
            localStorage.removeItem("loveplay-session");
        } catch {
            /* Ignorar si localStorage no está disponible */
        }
    }

    return {
        authenticate,
        isAuthenticated,
        isLockedOut,
        getRemainingLockoutSeconds,
        selectIdentity,
        getCurrentUser,
        hasIdentity,
        joinRoom,
        leaveRoom,
        isInRoom,
        saveSession,
        loadSession,
        clearSession,
        getRoomState
    };

})();
