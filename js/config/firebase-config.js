/* ==========================================================
LOVEPLAY v0.3-beta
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
INICIALIZACIÓN
========================================================== */

window.FirebaseState = {
    initialized: false,
    connected: false
};

window.FirebaseDB = null;

if (typeof window.firebase !== "undefined") {

    firebase.initializeApp(window.FirebaseConfig);

    window.FirebaseState.initialized = true;
    window.FirebaseDB = firebase.database();

    /* ======================================================
    AUTENTICACIÓN ANÓNIMA
    ====================================================== */

    firebase.auth().signInAnonymously()

        .then(() => {

            window.FirebaseState.connected = true;

            if (window.UI) {
                UI.showNotification("✅ Firebase conectado");
            }

            if (window.AppConfig && AppConfig.DEBUG_MODE) {
                console.log("Firebase: sesión anónima iniciada");
            }
        })

        .catch(error => {

            if (window.UI) {
                UI.showNotification("❌ Error de conexión Firebase");
            }

            if (window.AppConfig && AppConfig.DEBUG_MODE) {
                console.error("Firebase auth error:", error);
            }
        });

} else if (window.AppConfig && AppConfig.DEBUG_MODE) {
    console.warn("Firebase SDK no disponible (modo sin conexión)");
}
