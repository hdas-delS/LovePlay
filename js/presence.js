/* ==========================================================
LOVEPLAY v1.0
presence.js — Presencia, actividad compartida y reinicio (7 min)
========================================================== */

window.Presence = (() => {

    const state = {
        users: [],
        presenceMap: {},
        activeUser: null,
        roomActive: true,
        roomResetTimer: null,
        lastActivity: null,
        listeningPresence: false,
        listeningActivity: false
    };

    let presenceRef = null;
    let presenceHandler = null;
    let connectedRef = null;
    let connectedHandler = null;
    let activityRef = null;
    let activityHandler = null;

    function now() {
        return Date.now();
    }

    function getResetTime() {
        return AppConfig.ROOM_RESET_MINUTES * 60 * 1000;
    }

    function getMyUid() {
        return (window.FirebaseState && FirebaseState.uid) || "local-session";
    }

    function capitalize(value) {
        if (!value) return "";
        return value.charAt(0).toUpperCase() + value.slice(1);
    }

    /* ======================================================
       ESCUCHA DE PRESENCIA EN TIEMPO REAL
    ====================================================== */

    function startListening() {
        if (!window.isFirebaseOnline() || state.listeningPresence) return;

        presenceRef = window.FirebaseRef("presence");
        if (!presenceRef) return;

        presenceHandler = snapshot => {
            const raw = snapshot.val() || {};
            state.presenceMap = raw;

            const onlineUsers = [];
            ["novio", "novia"].forEach(role => {
                if (raw[role] && raw[role].online) {
                    onlineUsers.push(role);
                }
            });

            state.users = onlineUsers;
            updateUI();

            if (typeof UI.updateIdentityAvailability === "function") {
                UI.updateIdentityAvailability(state.presenceMap, getMyUid());
            }

            if (onlineUsers.length === 0) {
                startResetTimer();
            } else {
                stopResetTimer();
            }
        };

        presenceRef.on("value", presenceHandler);
        state.listeningPresence = true;

        /* Restaura presencia y onDisconnect si el teléfono reconecta */
        connectedRef = window.FirebaseDB.ref(".info/connected");
        connectedHandler = snap => {
            if (snap.val() !== true || !state.activeUser) return;
            registerOnlineHook(state.activeUser);
        };
        connectedRef.on("value", connectedHandler);
    }

    function stopListening() {
        if (presenceRef && presenceHandler) {
            presenceRef.off("value", presenceHandler);
        }
        if (connectedRef && connectedHandler) {
            connectedRef.off("value", connectedHandler);
        }
        presenceRef = null;
        presenceHandler = null;
        connectedRef = null;
        connectedHandler = null;
        state.listeningPresence = false;
    }

    async function registerOnlineHook(user) {
        const userRef = window.FirebaseRef(`presence/${user}`);
        const metaRef = window.FirebaseRef("meta");
        if (!userRef) return;

        try {
            await userRef.onDisconnect().remove();
            await userRef.set({
                online: true,
                uid: getMyUid(),
                connectedAt: window.FirebaseServerTimestamp()
            });
            if (metaRef) {
                await metaRef.update({
                    emptySince: null,
                    lastActivity: window.FirebaseServerTimestamp()
                });
            }
        } catch (error) {
            if (AppConfig.DEBUG_MODE) console.error("Presence hook error:", error);
        }
    }

    /* ======================================================
       VERIFICACIÓN DE SALA VACÍA > 7 MIN (CONSERVA MARCADOR)
    ====================================================== */

    async function checkStaleRoomAndReset() {
        if (!window.isFirebaseOnline()) return false;

        try {
            const [presSnap, metaSnap] = await Promise.all([
                window.FirebaseRef("presence").once("value"),
                window.FirebaseRef("meta").once("value")
            ]);

            const pres = presSnap.val() || {};
            const anyOnline = Boolean(
                (pres.novio && pres.novio.online) ||
                (pres.novia && pres.novia.online)
            );

            if (anyOnline) return false;

            const meta = metaSnap.val() || {};
            const refTime = meta.emptySince || meta.lastActivity || 0;

            if (refTime > 0 && (now() - refTime) >= getResetTime()) {
                await resetRoom();
                return true;
            }
        } catch (error) {
            if (AppConfig.DEBUG_MODE) console.error("Stale check error:", error);
        }

        return false;
    }

    /* ======================================================
       ENTRAR / SALIR DE PRESENCIA
    ====================================================== */

    async function addUser(user) {
        if (user !== "novio" && user !== "novia") return false;

        if (window.isFirebaseOnline()) {
            const userRef = window.FirebaseRef(`presence/${user}`);
            const snap = await userRef.once("value");
            const existing = snap.val();

            if (existing && existing.online && existing.uid && existing.uid !== getMyUid()) {
                UI.showNotification(`⚠️ ${capitalize(user)} ya está conectado en otro dispositivo`);
                return false;
            }

            state.activeUser = user;
            await registerOnlineHook(user);

            if (!state.users.includes(user)) {
                state.users.push(user);
            }
            state.lastActivity = now();
            stopResetTimer();
            updateUI();
            return true;
        }

        /* Modo local sin conexión */
        if (state.users.includes(user)) return false;
        if (state.users.length >= AppConfig.MAX_USERS) return false;

        state.activeUser = user;
        state.users.push(user);
        state.lastActivity = now();

        stopResetTimer();
        updateUI();

        return true;
    }

    async function removeUser(user) {
        state.activeUser = null;

        if (window.isFirebaseOnline() && user) {
            try {
                const userRef = window.FirebaseRef(`presence/${user}`);
                await userRef.onDisconnect().cancel();
                await userRef.remove();

                const presSnap = await window.FirebaseRef("presence").once("value");
                const pres = presSnap.val() || {};
                const anyOnline = Boolean(
                    (pres.novio && pres.novio.online) ||
                    (pres.novia && pres.novia.online)
                );

                if (!anyOnline) {
                    await window.FirebaseRef("meta").update({
                        emptySince: now(),
                        lastActivity: window.FirebaseServerTimestamp()
                    });
                    startResetTimer();
                }
            } catch (error) {
                if (AppConfig.DEBUG_MODE) console.error("Remove presence error:", error);
            }
        }

        state.users = state.users.filter(current => current !== user);
        state.lastActivity = now();

        updateUI();

        if (!window.isFirebaseOnline() && state.users.length === 0) {
            startResetTimer();
        }
    }

    /* ======================================================
       REINICIO AUTOMÁTICO (7 MIN VACÍA — CONSERVA MARCADOR)
    ====================================================== */

    function startResetTimer() {
        stopResetTimer();

        state.roomResetTimer = setTimeout(() => {
            resetRoom();
        }, getResetTime());
    }

    function stopResetTimer() {
        if (!state.roomResetTimer) return;
        clearTimeout(state.roomResetTimer);
        state.roomResetTimer = null;
    }

    async function resetRoom() {
        stopResetTimer();

        if (window.isFirebaseOnline()) {
            try {
                const presSnap = await window.FirebaseRef("presence").once("value");
                const pres = presSnap.val() || {};
                const anyOnline = Boolean(
                    (pres.novio && pres.novio.online) ||
                    (pres.novia && pres.novia.online)
                );
                if (anyOnline) return;

                /* Limpia chat, partida, actividad, typing y reacciones; CONSERVA scoreboard */
                await Promise.all([
                    window.FirebaseRef("chat").remove(),
                    window.FirebaseRef("activity").remove(),
                    window.FirebaseRef("game").remove(),
                    window.FirebaseRef("typing").remove(),
                    window.FirebaseRef("reactions").remove(),
                    window.FirebaseRef("meta").update({
                        emptySince: null,
                        lastActivity: window.FirebaseServerTimestamp()
                    })
                ]);
            } catch (error) {
                if (AppConfig.DEBUG_MODE) console.error("Reset room error:", error);
            }
        }

        state.roomActive = true;
        state.lastActivity = now();

        UI.clearChat();
        UI.addActivity("🧹 Sala reiniciada automáticamente (marcador conservado)");
        UI.showNotification("Sala reiniciada (marcador conservado)");
    }

    /* ======================================================
       ACTIVIDAD COMPARTIDA EN TIEMPO REAL
    ====================================================== */

    function startActivityListening() {
        if (!window.isFirebaseOnline() || state.listeningActivity) return;

        activityRef = window.FirebaseRef("activity").limitToLast(AppConfig.MAX_ACTIVITY_ITEMS);
        activityHandler = snapshot => {
            const items = [];
            snapshot.forEach(child => {
                const val = child.val();
                if (val && typeof val.text === "string") {
                    items.push({
                        text: val.text,
                        timestamp: val.timestamp || Date.now()
                    });
                }
            });

            if (typeof UI.renderActivityList === "function") {
                UI.renderActivityList(items);
            }
        };

        activityRef.on("value", activityHandler);
        state.listeningActivity = true;
    }

    function stopActivityListening() {
        if (activityRef && activityHandler) {
            activityRef.off("value", activityHandler);
        }
        activityRef = null;
        activityHandler = null;
        state.listeningActivity = false;
    }

    function logActivity(text) {
        if (typeof text !== "string" || text.trim().length === 0) return;

        if (window.isFirebaseOnline()) {
            window.FirebaseRef("activity").push({
                text: text.trim(),
                timestamp: window.FirebaseServerTimestamp()
            }).catch(() => {});
            markActivity();
            return;
        }

        UI.addActivity(text.trim());
    }

    /* ======================================================
       HELPERS
    ====================================================== */

    function hasUser(user) {
        return state.users.includes(user);
    }

    function getUsers() {
        return [...state.users];
    }

    function getUserCount() {
        return state.users.length;
    }

    function isRoomEmpty() {
        return state.users.length === 0;
    }

    function isRoomFull() {
        return state.users.length >= AppConfig.MAX_USERS;
    }

    function updateUI() {
        UI.renderUsers(state.users);
        updateRoomStatus();
    }

    function updateRoomStatus() {
        if (state.users.length === 0) {
            UI.updateRoomStatus("Sala vacía");
            return;
        }

        if (state.users.length === 1) {
            const current = (window.Room && Room.getCurrentUser()) || state.activeUser || state.users[0];
            if (current === "novio") {
                UI.updateRoomStatus("Esperando a tu novia 💜");
            } else if (current === "novia") {
                UI.updateRoomStatus("Esperando a tu novio ❤️");
            } else {
                UI.updateRoomStatus("Esperando a tu pareja ❤️");
            }
            return;
        }

        UI.updateRoomStatus("❤️ Ambos conectados");
    }

    function markActivity() {
        state.lastActivity = now();
        if (window.isFirebaseOnline()) {
            window.FirebaseRef("meta/lastActivity").set(
                window.FirebaseServerTimestamp()
            ).catch(() => {});
        }
    }

    function getLastActivity() {
        return state.lastActivity;
    }

    function getState() {
        return JSON.parse(JSON.stringify({
            users: state.users,
            activeUser: state.activeUser,
            roomActive: state.roomActive,
            lastActivity: state.lastActivity
        }));
    }

    return {
        startListening,
        stopListening,
        startActivityListening,
        stopActivityListening,
        logActivity,
        checkStaleRoomAndReset,
        addUser,
        removeUser,
        resetRoom,
        hasUser,
        getUsers,
        getUserCount,
        isRoomEmpty,
        isRoomFull,
        markActivity,
        getLastActivity,
        getState
    };

})();
