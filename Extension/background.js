/*
Copyright (c) 2022–Present Michael Ren
Licensing and distribution info can be found at the GitHub repository
https://github.com/XFG16/YouTubeDiscordPresence
*/

// MAIN VARIABLE INITIALIZATION

const LOGGING = true;

const NMF = Object.freeze({ // NMF = NATIVE_MESSAGE_FORMAT (FOR HANDLING BY YTDPwin.exe)
    TITLE: ":TITLE001:",
    AUTHOR: ":AUTHOR002:",
    TIME_LEFT: ":TIMELEFT003:",
    END: ":END004:",
    IDLE: "#*IDLE*#"
});

const NORMAL_MESSAGE_DELAY = 1000;
const LIVESTREAM_TIME_ID = -1;
const UPDATE_PRESENCE_MESSAGE = "UPDATE_PRESENCE_DATA";
const REQUIRED_NATIVE_VERSION = "1.7.0";

let nativeVersionStatus = -2;
let currentMessage = new Object();
let previousMessage = new Object();
let lastUpdated = 9007199254740991;
let isIdle = true;

let settings = {
    enabled: true,
    enableOnStartup: true,
    tabEnabledList: new Object(),

    enableExclusions: false,
    videoExclusionsList: new Array(),
    keywordExclusionsList: new Array(),

    enableInclusions: false,
    videoInclusionsList: new Array(),
    keywordInclusionsList: new Array(),

    enableYouTube: true,
    enableYouTubeMusic: true,
    enableTitleLink: false,
    enableChannelLink: false,
    enableThumbnailLink: false,
    enableVideoButton: true,
    enableChannelButton: true,
    enablePlayingIcon: true,
    addByAuthor: true,
    useThumbnailIcon: true
}

// MUST RUN EVERY TIME BACKGROUND.JS STARTS - INITIALIZES KEYS JUST IN CASE THEY WEREN'T INITIALIZED BEFORE
// isNativeConnected is saved separately

for (const key of Object.keys(settings)) {
    chrome.storage.sync.get(key, function (result) {
        if (result[key] == undefined) {
            saveStorageKey(key, settings[key]);
        }
        else {
            settings[key] = result[key];
        }
    });
}

// VERSION COMPARER (REFERENCE: https://gist.github.com/TheDistantSea/8021359)

function versionCompare(v1, v2, options) { // CHECKS IF V1 IS GREATER THAN (1), EQUAL (0), OR LESS THAN V2 (-1)
    var lexicographical = options && options.lexicographical,
        zeroExtend = options && options.zeroExtend,
        v1parts = v1.split('.'),
        v2parts = v2.split('.');

    function isValidPart(x) {
        return (lexicographical ? /^\d+[A-Za-z]*$/ : /^\d+$/).test(x);
    }

    if (!v1parts.every(isValidPart) || !v2parts.every(isValidPart)) {
        return NaN;
    }

    if (zeroExtend) {
        while (v1parts.length < v2parts.length) v1parts.push("0");
        while (v2parts.length < v1parts.length) v2parts.push("0");
    }

    if (!lexicographical) {
        v1parts = v1parts.map(Number);
        v2parts = v2parts.map(Number);
    }

    for (var i = 0; i < v1parts.length; ++i) {
        if (v2parts.length == i) {
            return 1;
        }

        if (v1parts[i] == v2parts[i]) {
            continue;
        }
        else if (v1parts[i] > v2parts[i]) {
            return 1;
        }
        else {
            return -1;
        }
    }

    if (v1parts.length != v2parts.length) {
        return -1;
    }

    return 0;
}

// NODE.JS APPLICATION HANDLER

const handleNativeMessage = (message) => {
    if (!isNativeConnected) {
        isNativeConnected = true;
        previousMessage = {};
        saveStorageKey("isNativeConnected", true);
    }

    if (LOGGING && message.data) {
        if (message.data.toLowerCase().includes("error")) {
            console.error(`Received from application:\n    ${message.data}`);
        }
        else {
            console.log(`Received from application:\n    ${message.data}`);
        }
    }
    else if (message.nativeVersion) {
        nativeVersionStatus = versionCompare(message.nativeVersion, REQUIRED_NATIVE_VERSION);
        saveStorageKey("nativeVersionStatus", nativeVersionStatus);
        saveStorageKey("nativeVersion", message.nativeVersion);
    }
    else if (LOGGING) {
        console.log(`Unknown application message:\n   ${message}`);
    }
}

// CONNECTING TO DESKTOP APP

let isNativeConnected = false;
let nativePort = null;

function handleNativeDisconnect(port, error = null) {
    if (nativePort != port) return;

    let portError = error || port.error || chrome.runtime.lastError;
    nativePort = null;
    isNativeConnected = false;
    saveStorageKey("isNativeConnected", false);
    console.log(`The YouTubeDiscordPresence desktop component was not properly installed${portError ? `: ${portError.message}` : "."}\nVisit https://github.com/XFG16/YouTubeDiscordPresence#installation`);
}

function sendNativeMessage(message) {
    if (!nativePort) return false;

    let port = nativePort;
    try {
        port.postMessage(message);
        return true;
    }
    catch (error) {
        handleNativeDisconnect(port, error);
        return false;
    }
}

function connectNative() {
    if (nativePort) return;

    let port = chrome.runtime.connectNative("com.ytdp.discord.presence");
    nativePort = port;
    port.onMessage.addListener((message) => {
        if (nativePort == port) handleNativeMessage(message);
    });
    port.onDisconnect.addListener(() => {
        handleNativeDisconnect(port);
    });
    sendNativeMessage({ getNativeVersion: true });
}

function assertNativeExistence(callback = null) {
    connectNative();
    if (callback && isNativeConnected) callback();
}

assertNativeExistence();
setTimeout(() => {
    if (nativeVersionStatus == -2) saveStorageKey("nativeVersionStatus", -1);
}, 1000);
setInterval(() => {
    assertNativeExistence();
}, 3000);

// STORAGE SAVING HANDLER

function saveStorageKey(key, value) {
    let saveObject = new Object();
    saveObject[key] = value;
    chrome.storage.sync.set(saveObject);
}

// PARSE YOUTUBE URLS (https://stackoverflow.com/questions/3452546/how-do-i-get-the-youtube-video-id-from-a-url)

function getVideoId(url) {
    let regExp = /^.*((youtu.be\/)|(v\/)|(\/u\/\w\/)|(embed\/)|(watch\?))\??v?=?([^#&?]*).*/;
    let match = url.match(regExp);
    return (match && match[7].length == 11) ? match[7] : null;
}

// CHECK WHETHER OR NOT VIDEO/CHANNEL TITLE OR VIDEO ID IS EXCLUDED

function isExcluded(title, author, videoUrl) {
    if (settings.enableExclusions == false) {
        return false;
    }
    for (let i = 0; i < settings.videoExclusionsList.length; ++i) {
        excludedVideoId = getVideoId(settings.videoExclusionsList[i]);
        if (excludedVideoId && getVideoId(videoUrl) == excludedVideoId) {
            return true;
        }
        if (title == settings.videoExclusionsList[i] || author == settings.videoExclusionsList[i]) {
            return true;
        }
    }
    for (let i = 0; i < settings.keywordExclusionsList.length; ++i) {
        let keyword = settings.keywordExclusionsList[i].toLowerCase();
        if (title.toLowerCase().includes(keyword) || author.toLowerCase().includes(keyword)) {
            return true;
        }
    }
    return false;
}

// CHECK WHETHER OR NOT VIDEO/CHANNEL TITLE OR VIDEO ID IS INCLUDED

function isIncluded(title, author, videoId) {
    if (settings.enableInclusions == false) {
        return true;
    }
    for (let i = 0; i < settings.videoInclusionsList.length; ++i) {
        includedVideoId = getVideoId(settings.videoInclusionsList[i]);
        if (includedVideoId && videoId == includedVideoId) {
            return true;
        }
        if (title == settings.videoInclusionsList[i] || author == settings.videoInclusionsList[i]) {
            return true;
        }
    }
    for (let i = 0; i < settings.keywordInclusionsList.length; ++i) {
        let keyword = settings.keywordInclusionsList[i].toLowerCase();
        if (title.toLowerCase().includes(keyword) || author.toLowerCase().includes(keyword)) {
            return true;
        }
    }
    return false;
}

// STORAGE INITIALIZER WHEN CHROME IS OPENED

chrome.runtime.onStartup.addListener(function () {
    chrome.storage.sync.get("enableOnStartup", function (result) {
        saveStorageKey("enableOnStartup", result.enableOnStartup == undefined || result.enableOnStartup == true);
        saveStorageKey("enabled", result.enableOnStartup == undefined || result.enableOnStartup == true);
        settings.enabled = (result.enableOnStartup == undefined || result.enableOnStartup == true);
    });
    saveStorageKey("tabEnabledList", new Object());
    settings.tabEnabledList = new Object();
});

// REMOVE ENABLEONTHISTAB WHEN TAB IS CLOSED

chrome.tabs.onRemoved.addListener(function (tab) {
    chrome.storage.sync.get("tabEnabledList", function (result) {
        let newTabEnabledList = result.tabEnabledList;
        if (tab in newTabEnabledList) {
            delete newTabEnabledList[tab];
        }
        saveStorageKey("tabEnabledList", newTabEnabledList);
    });
});

// DETECT CHANGE IN ENABLED SETTING

chrome.storage.onChanged.addListener(function (changes, namespace) {
    for (let [key, { oldValue, newValue }] of Object.entries(changes)) {
        if (LOGGING) {
            console.log("the key {", key, "} has been changed from", oldValue, "to", newValue)
        }
        settings[key] = newValue;
        // Refresh links even when playback hasn't changed.
        if (oldValue !== newValue && ["enableTitleLink", "enableChannelLink", "enableThumbnailLink", "useThumbnailIcon"].includes(key)) {
            previousMessage = {};
        }
    }
});

// LISTENER FOR DATA FROM CONTENT_LOADER.JS
// SELECTION ON WHICH TAB TO DISPLAY IS BASED ON WHICH ONE IS LOADED FIRST BY SETTING CURRENTMESSAGE.SCRIPTID TO NULL

function isApplicationTypeEnabled(applicationType) {
    if (applicationType == "youtube") {
        return settings.enableYouTube;
    }
    else {
        return settings.enableYouTubeMusic;
    }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.messageType == UPDATE_PRESENCE_MESSAGE && (sender.tab.id == currentMessage.scriptId || currentMessage.scriptId == null) && !isExcluded(message.title, message.author, message.videoId) && isIncluded(message.title, message.author, message.videoId) && isApplicationTypeEnabled(message.applicationType)) {
        if (!(sender.tab.id in settings.tabEnabledList)) {
            settings.tabEnabledList[sender.tab.id] = true;
        }
        if (settings.tabEnabledList[sender.tab.id]) {
            currentMessage.scriptId = sender.tab.id;
            currentMessage.title = message.title;
            currentMessage.author = message.author;
            currentMessage.album = message.album;
            currentMessage.timeLeft = message.timeLeft;
            currentMessage.duration = message.duration;
            currentMessage.videoId = message.videoId;
            currentMessage.videoUrl = "https://youtube.com/watch?v=" + message.videoId;
            currentMessage.channelUrl = message.channelUrl;
            currentMessage.applicationType = message.applicationType;
            currentMessage.thumbnailUrl = message.thumbnailUrl;
            lastUpdated = new Date().getTime();
            sendResponse(null);
        }
    }
    return true;
});

// NATIVE MESSAGING HANDLER

const IDLE_DATA_OBJECT = {
    cppData: NMF.TITLE + NMF.IDLE + NMF.AUTHOR + NMF.IDLE + NMF.TIME_LEFT + NMF.IDLE + NMF.END,
    jsTitle: NMF.IDLE,
    presenceData: NMF.IDLE
};

function idleCallback() {
    if (LOGGING) console.log("Idle data sent:\n    #*IDLE*#");
    sendNativeMessage(IDLE_DATA_OBJECT);

    currentMessage.scriptId = null;
    previousMessage = {};
    isIdle = true;
}

// FOR 1.5.2 OR ABOVE, ALL PRESENCE DATA WILL BE HANDLED AND SENT IN THE EXTENSION UNDER presenceData. OTHER OBJECT KEY PAIRS ARE FOR BACKWARDS COMPATIBILITY

// Page events can supply these values. Only link to YouTube watch and channel pages.
function getWatchLink(videoId, applicationType) {
    const match = typeof videoId === "string" && videoId.match(/^([\w-]{11})(?:[&#]|$)/);
    if (!match) return null;
    const host = applicationType === "youtubeMusic" ? "music.youtube.com" : "www.youtube.com";
    return `https://${host}/watch?v=${match[1]}`;
}

function getChannelLink(value) {
    if (typeof value !== "string") return null;
    try {
        const url = new URL(value);
        if (!["https://www.youtube.com", "https://music.youtube.com", "https://youtube.com"].includes(url.origin)) return null;
        if (!/^\/(?:@|(?:channel|user|c)\/)[^/]+\/?$/.test(url.pathname) || url.pathname.endsWith("undefined")) return null;
        return url.origin + url.pathname;
    } catch {
        return null;
    }
}

function generatePresenceData() {
    let stateData = "";
    let activityType = 3; // Activity: Watching
    if (currentMessage.timeLeft != LIVESTREAM_TIME_ID) {
        stateData = settings.addByAuthor ? `by ${currentMessage.author}` : currentMessage.author;
    }
    else {
        stateData = settings.addByAuthor ? `[LIVE] on ${currentMessage.author}` : currentMessage.author;
    }

    // large_text and details must be >1 char long, pad with zws
    let paddedTitle = currentMessage.title.padEnd(2, '\u200b');
    let largeHoverText = (currentMessage.album ? currentMessage.album.padEnd(2, '\u200b') : paddedTitle).substring(0, 128);

    let assetsData = {
        large_image: "youtube3",
        large_text: largeHoverText
    };
    if (currentMessage.applicationType == "youtubeMusic") {
        activityType = 2; // Activity: Listening
        
        if (settings.useThumbnailIcon) {
            assetsData.large_image = currentMessage.thumbnailUrl;
        }
        else {
            assetsData.large_image = "youtube-music";
        }
    }
    else {
        activityType = 3;
        
        if (settings.useThumbnailIcon) {
            assetsData.large_image = currentMessage.thumbnailUrl;
        }
        else if (currentMessage.timeLeft == LIVESTREAM_TIME_ID) {
            assetsData.large_image = "youtubelive1";
        }
    }

    if (settings.enablePlayingIcon) {
        assetsData.small_image = "playing-icon-6";
        assetsData.small_text = "YouTubeDiscordPresence on GitHub";
    }

    let timeStampsData = {};
    if (currentMessage.timeLeft != LIVESTREAM_TIME_ID) {
        timeStampsData.start = Date.now() - ((currentMessage.duration - currentMessage.timeLeft) * 1000);
        timeStampsData.end = Date.now() + (currentMessage.timeLeft * 1000);
    }
    else {
        timeStampsData.start = Date.now();
    }

    let buttonsData = [];
    if (settings.enableVideoButton && currentMessage.videoUrl) {
        if (currentMessage.applicationType == "youtubeMusic") {
            buttonsData.push({
                label: "Listen Along",
                url: currentMessage.videoUrl
            });
        }
        else if (currentMessage.timeLeft == LIVESTREAM_TIME_ID) {
            buttonsData.push({
                label: "Watch Livestream",
                url: currentMessage.videoUrl
            });
        }
        else {
            buttonsData.push({
                label: "Watch Video",
                url: currentMessage.videoUrl
            });
        }
    }
    if (settings.enableChannelButton && currentMessage.channelUrl && !currentMessage.channelUrl.endsWith("undefined")) {
        buttonsData.push({
            label: "View Channel",
            url: currentMessage.channelUrl
        });
    }

    let presenceData = {
        details: paddedTitle.substring(0, 128),
        state: stateData.substring(0, 128),
        assets: assetsData,
        timestamps: timeStampsData,
        type: activityType,
    };
    if (currentMessage.applicationType == "youtubeMusic") {
        presenceData.status_display_type = 2; // Show song name as status instead of "YouTube Music"
    }
    const watchLink = getWatchLink(currentMessage.videoId, currentMessage.applicationType);
    if (settings.enableTitleLink && watchLink) {
        presenceData.details_url = watchLink;
    }
    if (settings.enableThumbnailLink && settings.useThumbnailIcon && assetsData.large_image && watchLink) {
        assetsData.large_url = watchLink;
    }
    if (settings.enableChannelLink && currentMessage.author) {
        const channelLink = getChannelLink(currentMessage.channelUrl);
        if (channelLink) presenceData.state_url = channelLink;
    }
    if (buttonsData.length > 0) {
        presenceData.buttons = buttonsData;
    }

    return presenceData;
}

function updateCallback() {
    let dataObject = {
        cppData: NMF.TITLE + currentMessage.title + NMF.AUTHOR + currentMessage.author + NMF.TIME_LEFT + Math.round(currentMessage.timeLeft) + NMF.END,
        jsTitle: currentMessage.title,
        jsAuthor: currentMessage.author,
        jsAlbum: currentMessage.album,
        jsTimeLeft: currentMessage.timeLeft,
        jsVideoUrl: currentMessage.videoUrl,
        jsChannelUrl: currentMessage.channelUrl,
        jsPresenceSettings: {
            enableVideoButton: settings.enableVideoButton,
            enableChannelButton: settings.enableChannelButton,
            enablePlayingIcon: settings.enablePlayingIcon,
            addByAuthor: settings.addByAuthor
        },
        jsApplicationType: currentMessage.applicationType,
        presenceData: generatePresenceData()

    };

    if (LOGGING) console.log("Presence data:", dataObject);
    sendNativeMessage(dataObject);
}

let pipeInterval = setInterval(function () {
    let inclusionExclusionStatus = false;
    if (!(Object.keys(currentMessage).length == 0) && (isExcluded(currentMessage.title, currentMessage.author, currentMessage.videoUrl) || !isIncluded(currentMessage.title, currentMessage.author, currentMessage.videoId))) {
        inclusionExclusionStatus = true;
    }
    let delaySinceUpdate = new Date().getTime() - lastUpdated;
    if (!settings.enabled || !(currentMessage.scriptId in settings.tabEnabledList) || delaySinceUpdate >= 3 * NORMAL_MESSAGE_DELAY || inclusionExclusionStatus) {
        if (!isIdle) {
            assertNativeExistence(idleCallback);
        }
        return;
    }
    if (delaySinceUpdate >= 2 * NORMAL_MESSAGE_DELAY) {
        currentMessage.scriptId = null;
    }

    let skipMessage = false;
    if (previousMessage.timeLeft >= currentMessage.timeLeft && ((1000 * (previousMessage.timeLeft - currentMessage.timeLeft) < 2 * NORMAL_MESSAGE_DELAY) || (previousMessage.timeLeft == LIVESTREAM_TIME_ID && currentMessage.timeLeft != LIVESTREAM_TIME_ID))) {
        skipMessage = true;
    }
    const sameMedia = previousMessage.videoId === currentMessage.videoId &&
        previousMessage.channelUrl === currentMessage.channelUrl &&
        previousMessage.title === currentMessage.title &&
        previousMessage.author === currentMessage.author &&
        previousMessage.album === currentMessage.album &&
        previousMessage.thumbnailUrl === currentMessage.thumbnailUrl &&
        previousMessage.applicationType === currentMessage.applicationType;
    if (!sameMedia || !skipMessage) {
        if (nativeVersionStatus < 0) {
            function getNativeVersion() {
                sendNativeMessage({ getNativeVersion: true });
            }
            assertNativeExistence(getNativeVersion);
        }
        assertNativeExistence(updateCallback);
    }

    previousMessage.applicationType = currentMessage.applicationType;
    previousMessage.videoId = currentMessage.videoId;
    previousMessage.channelUrl = currentMessage.channelUrl;
    previousMessage.title = currentMessage.title;
    previousMessage.author = currentMessage.author;
    previousMessage.album = currentMessage.album;
    previousMessage.timeLeft = currentMessage.timeLeft;
    previousMessage.thumbnailUrl = currentMessage.thumbnailUrl;
    isIdle = false;
}, NORMAL_MESSAGE_DELAY);

// EXTENSION UPDATE HANDLER

chrome.runtime.onUpdateAvailable.addListener(function (details) {
    console.log(`YTDP IS updating to ${details.version}`);
    chrome.runtime.reload();
});

// OPEN INSTALLATION PAGE ON CHROME EXTENSION ADDED

chrome.runtime.onInstalled.addListener(function (install) {
    if (install.reason == chrome.runtime.OnInstalledReason.INSTALL) {
        chrome.tabs.create({ url: "https://github.com/XFG16/YouTubeDiscordPresence/tree/main#installation" }, function (tab) {
            console.log("Redirected user to installation page at\nhttps://github.com/XFG16/YouTubeDiscordPresence/tree/main#installation");
        });
        saveStorageKey("flashEditPresence", true);
    }
});
