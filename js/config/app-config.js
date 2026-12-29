/* ==========================================================
LOVEPLAY v0.2-beta
app-config.js
========================================================== */

window.AppConfig = {

    APP_NAME: "LovePlay",
    APP_VERSION: "1.2",
    ENVIRONMENT: "production",

    /* Hash PBKDF2-SHA256 de la contraseña de acceso (nunca en texto plano).
       Para generar un nuevo hash desde la consola del navegador:
       await LoveCrypto.hashPassword("tu-nueva-contraseña") */
    ACCESS_PASSWORD_HASH: "7voEv6pOt4d78ka/RzdeLaAHHBuz7F9NYwuLxj81HQI=",
    AUTH_SALT: "loveplay-auth-v2-2026-salt",

    MAX_LOGIN_ATTEMPTS: 5,
    LOGIN_LOCKOUT_SECONDS: 30,

    ROOM_NAME: "Sala Principal",
    FIREBASE_ROOM_PATH: "rooms/main",
    ROOM_RESET_MINUTES: 7,
    MAX_USERS: 2,

    MAX_CHAT_MESSAGES: 50,
    MAX_MESSAGE_LENGTH: 500,

    MAX_ACTIVITY_ITEMS: 30,

    DEFAULT_GAME: "tictactoe",

    CRYPTO_SALT: "LOVEPLAY_V1",
    PBKDF2_ITERATIONS: 210000,
    AES_KEY_LENGTH: 256,

    TOKEN_LENGTH: 8,
    TOKEN_DURATION_MINUTES: 60,

    ENABLE_PWA: false,

    DEBUG_MODE: false

};
