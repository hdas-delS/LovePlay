/* ==========================================================
LOVEPLAY v0.2-beta
crypto.js
========================================================== */

window.LoveCrypto = (() => {

    let encryptionKey = null;

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    function stringToBuffer(value) {
        return encoder.encode(value);
    }

    function bufferToString(buffer) {
        return decoder.decode(buffer);
    }

    function arrayBufferToBase64(buffer) {
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    }

    function base64ToArrayBuffer(value) {
        const binary = atob(value);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes.buffer;
    }

    function timingSafeEqual(aBytes, bBytes) {
        if (aBytes.length !== bBytes.length) return false;
        let diff = 0;
        for (let i = 0; i < aBytes.length; i++) {
            diff |= aBytes[i] ^ bBytes[i];
        }
        return diff === 0;
    }

    function assertWebCrypto() {
        if (!window.crypto || !window.crypto.subtle) {
            throw new Error("Web Crypto API no disponible en este navegador");
        }
    }

    async function hashPassword(password) {
        assertWebCrypto();

        if (typeof password !== "string" || password.length === 0) {
            return "";
        }

        const keyMaterial = await crypto.subtle.importKey(
            "raw",
            stringToBuffer(password),
            { name: "PBKDF2" },
            false,
            ["deriveBits"]
        );

        const derivedBits = await crypto.subtle.deriveBits(
            {
                name: "PBKDF2",
                salt: stringToBuffer(AppConfig.AUTH_SALT),
                iterations: AppConfig.PBKDF2_ITERATIONS,
                hash: "SHA-256"
            },
            keyMaterial,
            256
        );

        return arrayBufferToBase64(derivedBits);
    }

    async function verifyPassword(password, expectedHash) {
        if (typeof password !== "string" || typeof expectedHash !== "string") {
            return false;
        }
        if (password.length === 0 || expectedHash.length === 0) {
            return false;
        }

        try {
            const candidateHash = await hashPassword(password);
            const candidateBytes = new Uint8Array(base64ToArrayBuffer(candidateHash));
            const expectedBytes = new Uint8Array(base64ToArrayBuffer(expectedHash));
            return timingSafeEqual(candidateBytes, expectedBytes);
        } catch {
            return false;
        }
    }

    async function deriveKey(password) {
        assertWebCrypto();

        const keyMaterial = await crypto.subtle.importKey(
            "raw",
            stringToBuffer(password),
            { name: "PBKDF2" },
            false,
            ["deriveKey"]
        );

        return crypto.subtle.deriveKey(
            {
                name: "PBKDF2",
                salt: stringToBuffer(AppConfig.CRYPTO_SALT),
                iterations: AppConfig.PBKDF2_ITERATIONS,
                hash: "SHA-256"
            },
            keyMaterial,
            {
                name: "AES-GCM",
                length: AppConfig.AES_KEY_LENGTH
            },
            false,
            ["encrypt", "decrypt"]
        );
    }

    async function initialize(password) {
        if (typeof password !== "string" || password.length === 0) {
            throw new Error("Password requerido para inicializar cifrado");
        }
        encryptionKey = await deriveKey(password);
        return true;
    }

    function isReady() {
        return encryptionKey !== null;
    }

    async function encrypt(plainText) {
        if (!encryptionKey) {
            throw new Error("Encryption key not initialized");
        }

        const iv = crypto.getRandomValues(new Uint8Array(12));

        const encrypted = await crypto.subtle.encrypt(
            { name: "AES-GCM", iv },
            encryptionKey,
            stringToBuffer(plainText)
        );

        return {
            iv: arrayBufferToBase64(iv),
            data: arrayBufferToBase64(encrypted)
        };
    }

    async function decrypt(payload) {
        if (!encryptionKey) {
            throw new Error("Encryption key not initialized");
        }

        if (!payload || typeof payload.iv !== "string" || typeof payload.data !== "string") {
            throw new Error("Invalid encrypted payload");
        }

        const ivBytes = new Uint8Array(base64ToArrayBuffer(payload.iv));
        if (ivBytes.length !== 12) {
            throw new Error("Invalid IV length");
        }

        const decrypted = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: ivBytes },
            encryptionKey,
            base64ToArrayBuffer(payload.data)
        );

        return bufferToString(decrypted);
    }

    function generateId() {
        if (window.crypto && typeof window.crypto.randomUUID === "function") {
            return window.crypto.randomUUID();
        }
        const bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    }

    function destroyKey() {
        encryptionKey = null;
    }

    function getStatus() {
        return {
            ready: isReady(),
            algorithm: "AES-GCM",
            keyLength: AppConfig.AES_KEY_LENGTH
        };
    }

    return {
        hashPassword,
        verifyPassword,
        initialize,
        encrypt,
        decrypt,
        generateId,
        destroyKey,
        isReady,
        getStatus
    };

})();
