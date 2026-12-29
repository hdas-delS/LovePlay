/* ==========================================================
LOVEPLAY v1.0
ui.js
========================================================== */

window.UI = (() => {

    const elements = {

        accessScreen: document.getElementById("screen-access"),
        identityScreen: document.getElementById("screen-identity"),
        roomScreen: document.getElementById("screen-room"),

        novioButton: document.getElementById("btn-novio"),
        noviaButton: document.getElementById("btn-novia"),

        roomStatus: document.getElementById("room-status"),
        headerPresence: document.getElementById("header-presence"),
        usersList: document.getElementById("users-list"),

        chatMessages: document.getElementById("chat-messages"),
        chatBadge: document.getElementById("chat-badge"),
        gamesBadge: document.getElementById("games-badge"),
        typingIndicator: document.getElementById("typing-indicator"),
        typingText: document.getElementById("typing-text"),
        reactionStage: document.getElementById("reaction-stage"),

        activityFeed: document.getElementById("activity-feed"),

        scoreNovio: document.getElementById("score-novio"),
        scoreNovia: document.getElementById("score-novia"),
        scoreDraws: document.getElementById("score-draws"),

        gameStatus: document.getElementById("game-status"),
        gameSelector: document.getElementById("game-selector"),

        notifications: document.getElementById("notifications"),

        tabPanels: {
            games: document.getElementById("tab-games"),
            chat: document.getElementById("tab-chat"),
            room: document.getElementById("tab-room")
        },

        navButtons: Array.from(document.querySelectorAll(".bottom-nav-item"))
    };

    let activeTab = "games";
    let unreadChatCount = 0;

    function formatTime(value) {
        const date = value ? new Date(value) : new Date();
        return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }

    function formatUserLabel(user) {
        if (user === "novio") return "❤️ Novio";
        if (user === "novia") return "💜 Novia";
        return user;
    }

    function hideAllScreens() {
        elements.accessScreen?.classList.remove("active-screen");
        elements.identityScreen?.classList.remove("active-screen");
        elements.roomScreen?.classList.remove("active-screen");
    }

    function showScreen(screenId) {
        hideAllScreens();

        switch (screenId) {
            case "access":
                elements.accessScreen?.classList.add("active-screen");
                break;
            case "identity":
                elements.identityScreen?.classList.add("active-screen");
                break;
            case "room":
                elements.roomScreen?.classList.add("active-screen");
                showTab(activeTab);
                break;
        }
    }

    function showTab(tabId) {
        if (!elements.tabPanels[tabId]) return;

        activeTab = tabId;

        Object.entries(elements.tabPanels).forEach(([key, panel]) => {
            if (!panel) return;
            panel.classList.toggle("active-tab", key === tabId);
        });

        elements.navButtons.forEach(button => {
            const isSelected = button.dataset.tab === tabId;
            button.classList.toggle("active", isSelected);
            button.setAttribute("aria-selected", isSelected ? "true" : "false");
        });

        if (tabId === "chat") {
            resetUnreadChat();
            scrollChatToBottom();
        } else if (tabId === "games") {
            resetGamesTurnBadge();
        }

        window.scrollTo(0, 0);
    }

    function getActiveTab() {
        return activeTab;
    }

    function updateChatBadge() {
        if (!elements.chatBadge) return;
        if (unreadChatCount <= 0) {
            elements.chatBadge.textContent = "0";
            elements.chatBadge.classList.add("hidden");
            return;
        }
        elements.chatBadge.textContent = unreadChatCount > 9 ? "9+" : String(unreadChatCount);
        elements.chatBadge.classList.remove("hidden");
    }

    function resetUnreadChat() {
        unreadChatCount = 0;
        updateChatBadge();
    }

    function setGamesTurnBadge(show) {
        if (!elements.gamesBadge) return;
        elements.gamesBadge.classList.toggle("hidden", !show);
    }

    function resetGamesTurnBadge() {
        setGamesTurnBadge(false);
    }

    function updateRoomStatus(text) {
        if (!elements.roomStatus) return;
        elements.roomStatus.textContent = text;
    }

    function updateIdentityAvailability(presenceMap, myUid) {
        const pairs = [
            { role: "novio", btn: elements.novioButton, defaultHint: "Entrar como Novio" },
            { role: "novia", btn: elements.noviaButton, defaultHint: "Entrar como Novia" }
        ];

        pairs.forEach(({ role, btn, defaultHint }) => {
            if (!btn) return;
            const info = presenceMap && presenceMap[role];
            const takenByOther = Boolean(info && info.online && info.uid && info.uid !== myUid);
            const hint = btn.querySelector(".identity-hint");
            if (hint) {
                hint.textContent = takenByOther ? "🟢 En línea en otro dispositivo" : defaultHint;
            }
            btn.classList.toggle("identity-choice--taken", takenByOther);
        });
    }

    function renderUsers(users) {
        if (elements.headerPresence) {
            elements.headerPresence.replaceChildren();
            users.forEach(user => {
                const chip = document.createElement("span");
                chip.className = "presence-chip";

                const dot = document.createElement("span");
                dot.className = "presence-dot";
                dot.setAttribute("aria-hidden", "true");

                const label = document.createElement("span");
                label.textContent = user === "novio" ? "Novio" : (user === "novia" ? "Novia" : user);

                chip.appendChild(dot);
                chip.appendChild(label);
                elements.headerPresence.appendChild(chip);
            });
        }

        if (!elements.usersList) return;

        elements.usersList.replaceChildren();

        if (!users || users.length === 0) {
            const empty = document.createElement("div");
            empty.className = "users-empty";
            empty.textContent = "Nadie conectado todavía";
            elements.usersList.appendChild(empty);
            return;
        }

        users.forEach(user => {
            const item = document.createElement("div");
            item.className = "user-item";

            const left = document.createElement("div");
            left.className = "user-item-left";

            const dot = document.createElement("span");
            dot.className = "presence-dot";
            dot.setAttribute("aria-hidden", "true");

            const name = document.createElement("span");
            name.textContent = formatUserLabel(user);

            left.appendChild(dot);
            left.appendChild(name);

            const status = document.createElement("span");
            status.className = "user-status-badge";
            status.textContent = "En línea";

            item.appendChild(left);
            item.appendChild(status);
            elements.usersList.appendChild(item);
        });
    }

    /* ======================================================
       CHAT (burbujas con hora — sin innerHTML)
    ====================================================== */

    function addUserMessage(sender, message, timestamp, options = {}) {
        if (!elements.chatMessages) return;

        const currentUser = window.Room ? Room.getCurrentUser() : null;
        const isOwn = currentUser ? sender === currentUser : sender === "novio";

        const node = document.createElement("div");
        node.className = "message";
        node.classList.add(isOwn ? "message-own" : "message-other");

        const meta = document.createElement("div");
        meta.className = "message-meta";

        const senderLabel = document.createElement("span");
        senderLabel.className = "message-sender";
        senderLabel.textContent = sender;

        const timeLabel = document.createElement("span");
        timeLabel.className = "message-time";
        timeLabel.textContent = formatTime(timestamp);

        meta.appendChild(senderLabel);
        meta.appendChild(timeLabel);

        const body = document.createElement("div");
        body.className = "message-text";
        body.textContent = message;

        node.appendChild(meta);
        node.appendChild(body);

        elements.chatMessages.appendChild(node);

        if (!options.silentBadge && !isOwn && activeTab !== "chat") {
            unreadChatCount++;
            updateChatBadge();
        }

        scrollChatToBottom();
    }

    function addSystemMessage(message) {
        if (!elements.chatMessages) return;

        const node = document.createElement("div");
        node.className = "message message-system";
        node.textContent = message;

        elements.chatMessages.appendChild(node);

        scrollChatToBottom();
    }

    function clearChat() {
        if (!elements.chatMessages) return;
        elements.chatMessages.replaceChildren();
        resetUnreadChat();
    }

    function scrollChatToBottom() {
        if (!elements.chatMessages) return;
        elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
    }

    function addActivity(text, timestamp) {
        if (!elements.activityFeed) return;

        const item = document.createElement("div");
        item.className = "activity-item";
        item.textContent = `[${formatTime(timestamp)}] ${text}`;

        elements.activityFeed.appendChild(item);

        while (elements.activityFeed.children.length > AppConfig.MAX_ACTIVITY_ITEMS) {
            elements.activityFeed.firstElementChild?.remove();
        }

        elements.activityFeed.scrollTop = elements.activityFeed.scrollHeight;
    }

    function renderActivityList(items) {
        if (!elements.activityFeed) return;

        elements.activityFeed.replaceChildren();

        if (!items || items.length === 0) {
            const empty = document.createElement("div");
            empty.className = "activity-item";
            empty.textContent = "LovePlay activo ❤️";
            elements.activityFeed.appendChild(empty);
            return;
        }

        items.forEach(entry => {
            const item = document.createElement("div");
            item.className = "activity-item";
            item.textContent = `[${formatTime(entry.timestamp)}] ${entry.text}`;
            elements.activityFeed.appendChild(item);
        });

        elements.activityFeed.scrollTop = elements.activityFeed.scrollHeight;
    }

    function setGameSelectorValue(gameName) {
        if (!elements.gameSelector) return;
        if (elements.gameSelector.value !== gameName) {
            elements.gameSelector.value = gameName;
        }
    }

    function updateScoreboard(score) {
        if (!score) return;

        if (elements.scoreNovio) elements.scoreNovio.textContent = score.novio;
        if (elements.scoreNovia) elements.scoreNovia.textContent = score.novia;
        if (elements.scoreDraws) elements.scoreDraws.textContent = score.empates;
    }

    function setGameStatus(text, tone) {
        if (!elements.gameStatus) return;
        elements.gameStatus.textContent = text;
        elements.gameStatus.classList.remove(
            "game-status--novio",
            "game-status--novia",
            "game-status--win"
        );
        if (tone === "novio" || tone === "novia" || tone === "win") {
            elements.gameStatus.classList.add(`game-status--${tone}`);
        }
    }

    function showNotification(text, duration = 3000) {
        if (!elements.notifications) {
            if (window.AppConfig && AppConfig.DEBUG_MODE) {
                console.log(text);
            }
            return;
        }

        const notification = document.createElement("div");
        notification.className = "notification";
        notification.setAttribute("role", "status");
        notification.textContent = text;

        while (elements.notifications.children.length >= 2) {
            elements.notifications.firstElementChild?.remove();
        }

        elements.notifications.appendChild(notification);

        setTimeout(() => {
            notification.remove();
        }, duration);
    }

    function showTypingIndicator(user) {
        if (!elements.typingIndicator || !elements.typingText) return;
        if (!user) {
            elements.typingIndicator.classList.add("hidden");
            return;
        }
        elements.typingText.textContent = `${formatUserLabel(user)} está escribiendo`;
        elements.typingIndicator.classList.remove("hidden");
        scrollChatToBottom();
    }

    function launchReactionShower(emoji) {
        if (!elements.reactionStage || !emoji) return;

        const laneClasses = [
            "reaction-lane-1", "reaction-lane-2", "reaction-lane-3",
            "reaction-lane-4", "reaction-lane-5", "reaction-lane-6",
            "reaction-lane-7", "reaction-lane-8"
        ];
        const delayClasses = [
            "reaction-delay-0", "reaction-delay-1", "reaction-delay-2",
            "reaction-delay-3", "reaction-delay-4"
        ];
        const sizeClasses = ["reaction-size-sm", "reaction-size-md", "reaction-size-lg"];

        for (let i = 0; i < 14; i++) {
            const particle = document.createElement("span");
            const lane = laneClasses[i % laneClasses.length];
            const delay = delayClasses[i % delayClasses.length];
            const size = sizeClasses[i % sizeClasses.length];
            particle.className = `reaction-particle ${lane} ${delay} ${size}`;
            particle.textContent = emoji;
            elements.reactionStage.appendChild(particle);

            setTimeout(() => {
                particle.remove();
            }, 2600);
        }
    }

    return {
        showScreen,
        showTab,
        getActiveTab,
        resetUnreadChat,
        setGamesTurnBadge,
        resetGamesTurnBadge,
        showTypingIndicator,
        launchReactionShower,
        updateRoomStatus,
        updateIdentityAvailability,
        renderUsers,
        addUserMessage,
        addSystemMessage,
        clearChat,
        addActivity,
        renderActivityList,
        setGameSelectorValue,
        updateScoreboard,
        setGameStatus,
        showNotification
    };

})();
