/* ==========================================================
LOVEPLAY v1.0
firebase-config.js
========================================================== */

window.FirebaseConfig = {

    ENABLED: true,

    apiKey: "AIzaSyCqHX5sZUDhZF-AdIv28EObKqofXGgW5fY",
    authDomain: "loveplay-app.firebaseapp.com",
    databaseURL: "https://loveplay-app-default-rtdb.firebaseio.com",
    projectId: "loveplay-app",
    storageBucket: "loveplay-app.firebasestorage.app",
    messagingSenderId: "222729208979",
    appId: "1:222729208979:web:ddcd25c4d5a2a51cb9b966"
};

/* ==========================================================
ESTADO Y HELPERS DE CONEXIÓN
========================================================== */

window.FirebaseState = {
    initialized: false,
    connected: false,
    uid: null
};

window.FirebaseDB = null;

window.isFirebaseOnline = function isFirebaseOnline() {
    return Boolean(
        window.FirebaseConfig &&
        window.FirebaseConfig.ENABLED &&
        window.FirebaseState &&
        window.FirebaseState.connected &&
        window.FirebaseDB
    );
};

window.FirebaseRef = function FirebaseRef(subPath) {
    if (!window.FirebaseDB) return null;
    const base = (window.AppConfig && AppConfig.FIREBASE_ROOM_PATH) || "rooms/main";
    if (!subPath) return window.FirebaseDB.ref(base);
    return window.FirebaseDB.ref(`${base}/${subPath}`);
};

window.FirebaseServerTimestamp = function FirebaseServerTimestamp() {
    if (window.firebase && firebase.database && firebase.database.ServerValue) {
        return firebase.database.ServerValue.TIMESTAMP;
    }
    return Date.now();
};

/* ==========================================================
INICIALIZACIÓN Y AUTENTICACIÓN ANÓNIMA
========================================================== */

window.FirebaseReady = (async () => {
    if (!window.FirebaseConfig.ENABLED || typeof window.firebase === "undefined") {
        if (window.AppConfig && AppConfig.DEBUG_MODE) {
            console.warn("Firebase SDK no disponible (modo local)");
        }
        return false;
    }

    try {
        if (!firebase.apps || firebase.apps.length === 0) {
            firebase.initializeApp(window.FirebaseConfig);
        }

        window.FirebaseState.initialized = true;
        window.FirebaseDB = firebase.database();

        const existingUser = firebase.auth().currentUser;
        if (existingUser) {
            window.FirebaseState.connected = true;
            window.FirebaseState.uid = existingUser.uid;
        } else {
            const cred = await firebase.auth().signInAnonymously();
            window.FirebaseState.connected = true;
            window.FirebaseState.uid = cred && cred.user ? cred.user.uid : null;
        }

        if (window.UI) {
            UI.showNotification("✅ Firebase conectado");
        }

        if (window.AppConfig && AppConfig.DEBUG_MODE) {
            console.log("Firebase: sesión anónima iniciada");
        }

        return true;
    } catch (error) {
        window.FirebaseState.connected = false;

        if (window.UI) {
            UI.showNotification("❌ Sin conexión en tiempo real (modo local)");
        }

        if (window.AppConfig && AppConfig.DEBUG_MODE) {
            console.error("Firebase auth error:", error);
        }

        return false;
    }
})();
