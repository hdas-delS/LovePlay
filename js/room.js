/* ==========================================================
LOVEPLAY v0.2-beta
room.js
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

    function joinRoom() {
        if (!state.authenticated) return false;
        if (!state.currentUser) return false;

        if (Presence.isRoomFull() && !Presence.hasUser(state.currentUser)) {
            UI.showNotification("La sala está llena");
            return false;
        }

        const joined = Presence.addUser(state.currentUser);

        if (!joined) return false;

        state.roomJoined = true;

        UI.showScreen("room");
        UI.addActivity(`${capitalize(state.currentUser)} entró a la sala`);
        UI.addSystemMessage(`${capitalize(state.currentUser)} se conectó ❤️`);
        UI.showNotification("Bienvenido a LovePlay");

        return true;
    }

    function leaveRoom() {
        if (!state.roomJoined) return;

        Presence.removeUser(state.currentUser);

        UI.addActivity(`${capitalize(state.currentUser)} salió de la sala`);
        UI.addSystemMessage(`${capitalize(state.currentUser)} se desconectó`);

        LoveCrypto.destroyKey();
        clearSession();

        state.roomJoined = false;
        state.currentUser = null;
        state.authenticated = false;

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
