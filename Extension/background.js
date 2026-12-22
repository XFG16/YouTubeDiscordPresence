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
const REQUIRED_NATIVE_VERSION = "1.8.0";
const PRESENCE_TEXT_LIMIT = 128;

let nativeVersionStatus = null;
let currentMessage = new Object();
let previousMessage = new Object();
const musicMetadataByTab = new Map();
let lastUpdated = 9007199254740991;
let isIdle = true;
let discordAccountId;
let nativeSupportsDiscordAccounts = false;

chrome.storage.local.get("discordAccountId", function (result) {
    if (discordAccountId === undefined) {
        discordAccountId = result.discordAccountId || "";
        previousMessage = {};
    }
});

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
    youtubeMusicStatus: "title",
    enableVideoButton: true,
    enableChannelButton: true,
    enablePlayingIcon: true,
    addByAuthor: true,
    useThumbnailIcon: true
}

// MUST RUN EVERY TIME BACKGROUND.JS STARTS - INITIALIZES KEYS JUST IN CASE THEY WEREN'T INITIALIZED BEFORE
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
        chrome.storage.local.set({ isNativeConnected: true });
    }

    if (LOGGING && message.data) {
        if (message.data.toLowerCase().includes("error")) {
            console.error(`Received from application:\n    ${message.data}`);
        }
        else {
            console.log(`Received from application:\n    ${message.data}`);
        }
    }
    else if (typeof message.nativeVersion === "string") {
        const comparison = versionCompare(message.nativeVersion, REQUIRED_NATIVE_VERSION);
        if (!Number.isNaN(comparison)) {
            nativeVersionStatus = comparison;
            chrome.storage.local.set({ nativeVersionStatus, nativeVersion: message.nativeVersion });
        }
    }
    else if (Array.isArray(message.discordAccounts)) {
        if (!nativeSupportsDiscordAccounts) previousMessage = {};
        nativeSupportsDiscordAccounts = true;
        chrome.storage.local.set({ discordAccounts: message.discordAccounts });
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
    nativeVersionStatus = null;
    nativeSupportsDiscordAccounts = false;
    chrome.storage.local.set({
        isNativeConnected: false,
        nativeVersionStatus: null,
        nativeVersion: null,
        discordAccounts: null
    });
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

chrome.storage.local.set({
    isNativeConnected: null,
    nativeVersionStatus: null,
    nativeVersion: null,
    discordAccounts: null
});
assertNativeExistence();
setInterval(() => {
    assertNativeExistence();
}, 3000);

// STORAGE SAVING HANDLER

function saveStorageKey(key, value) {
    let saveObject = new Object();
    saveObject[key] = value;
    chrome.storage.sync.set(saveObject);
}

function getVideoId(value) {
    const link = value.trim().replace(/^(?:https?:)?\/\//i, "");
    if (!link.includes("/")) return null;
    let url;
    try {
        url = new URL("https://" + link);
    } catch {
        return null;
    }
    const host = url.hostname.replace(/\.$/, "");
    if (!/^(?:[\w-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(host)) return null;
    let id;
    if (host.endsWith("youtu.be")) id = url.pathname.split("/")[1];
    else if (/^\/watch\/?$/.test(url.pathname)) id = url.searchParams.get("v")?.split("?", 1)[0];
    else id = url.pathname.match(/^\/(?:shorts|live|embed|v|u\/\w+)\/([^/]+)/)?.[1];
    return id?.length === 11 ? id : null;
}

// CHECK WHETHER OR NOT VIDEO/CHANNEL TITLE OR VIDEO ID IS EXCLUDED

function isExcludedText(text) {
    if (!text) return false;
    return settings.videoExclusionsList.includes(text) ||
        settings.keywordExclusionsList.some(keyword => text.toLowerCase().includes(keyword.toLowerCase()));
}

function isExcluded({ title, author, videoId, applicationType, musicTitle, musicArtists, scriptId }, tabId = scriptId) {
    if (settings.enableExclusions == false) {
        return false;
    }
    const fields = [title, author];
    if (applicationType === "youtubeMusic") {
        const known = musicMetadataByTab.get(tabId);
        if (known && known.videoId === videoId) {
            musicTitle ||= known.musicTitle;
            musicArtists ||= known.musicArtists;
        }
        if (musicTitle) fields.push(musicTitle);
        if (musicArtists) fields.push(musicArtists);
    }
    return fields.some(isExcludedText) ||
        Boolean(videoId && settings.videoExclusionsList.some(exclusion => getVideoId(exclusion) === videoId));
}

// CHECK WHETHER OR NOT VIDEO/CHANNEL TITLE OR VIDEO ID IS INCLUDED

function isIncluded(title, author, videoId) {
    if (settings.enableInclusions == false) {
        return true;
    }
    for (let i = 0; i < settings.videoInclusionsList.length; ++i) {
        const includedVideoId = getVideoId(settings.videoInclusionsList[i]);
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
    musicMetadataByTab.delete(tab);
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
    if (namespace === "local" && changes.discordAccountId) {
        discordAccountId = changes.discordAccountId.newValue || "";
        previousMessage = {};
        // An older host would broadcast a presence update to every account.
        if (discordAccountId && !nativeSupportsDiscordAccounts) sendNativeMessage(IDLE_DATA_OBJECT);
    }
    if (namespace !== "sync") return;

    for (let [key, { oldValue, newValue }] of Object.entries(changes)) {
        if (LOGGING) {
            console.log("the key {", key, "} has been changed from", oldValue, "to", newValue)
        }
        settings[key] = newValue;
        // Refresh links even when playback hasn't changed.
        if (oldValue !== newValue && ["enableTitleLink", "enableChannelLink", "enableChannelButton", "enableThumbnailLink", "useThumbnailIcon"].includes(key)) {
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
    if (message.messageType !== UPDATE_PRESENCE_MESSAGE) return;
    // Keep exclusion checks stable if the player temporarily loses its byline or title.
    const tabId = sender.tab.id;
    message.videoId = message.videoId?.split(/[&#?]/, 1)[0];
    if (message.applicationType === "youtubeMusic") {
        const { videoId } = message;
        let known = musicMetadataByTab.get(tabId);
        if (videoId?.length !== 11) {
            // Unidentified samples can reveal an exclusion, never lift one.
            if (known && isExcluded(message, tabId)) {
                if (isExcludedText(message.musicTitle)) known.musicTitle = message.musicTitle;
                if (isExcludedText(message.musicArtists)) known.musicArtists = message.musicArtists;
                if (tabId === currentMessage.scriptId) idleCallback();
            }
            return;
        }
        if (known?.videoId !== videoId) {
            known = { videoId };
            musicMetadataByTab.set(tabId, known);
        }
        if (message.musicTitle) known.musicTitle = message.musicTitle;
        if (message.musicArtists) known.musicArtists = message.musicArtists;
    } else {
        musicMetadataByTab.delete(tabId);
    }
    if (currentMessage.scriptId != null && tabId !== currentMessage.scriptId) return;
    if (isExcluded(message, tabId)) {
        // Music metadata can reveal an exclusion after the first update.
        if (tabId === currentMessage.scriptId) idleCallback();
        return;
    }
    if (isIncluded(message.title, message.author, message.videoId) && isApplicationTypeEnabled(message.applicationType)) {
        if (!(tabId in settings.tabEnabledList)) {
            settings.tabEnabledList[tabId] = true;
        }
        if (settings.tabEnabledList[tabId]) {
            currentMessage.scriptId = tabId;
            currentMessage.title = message.title;
            currentMessage.author = message.author;
            currentMessage.musicTitle = message.musicTitle;
            currentMessage.musicArtists = message.musicArtists;
            currentMessage.musicArtistUrl = message.musicArtistUrl;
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
    if (!isIdle) {
        if (LOGGING) console.log("Idle data sent:\n    #*IDLE*#");
        sendNativeMessage(IDLE_DATA_OBJECT);
    }

    currentMessage = {};
    previousMessage = {};
    isIdle = true;
}

function truncatePresenceText(text, limit = PRESENCE_TEXT_LIMIT) {
    // Drop a high surrogate if the limit splits a Unicode character.
    return text.substring(0, limit).replace(/[\uD800-\uDBFF]$/, "");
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
        if (!/^\/(?:@|(?:channel|user|c)\/)[^/]+\/?$/.test(url.pathname)) return null;
        if (/^\/channel\/undefined\/?$/.test(url.pathname)) return null;
        return url.origin + url.pathname;
    } catch {
        return null;
    }
}

function generatePresenceData() {
    const isYouTubeMusic = currentMessage.applicationType == "youtubeMusic";
    const author = isYouTubeMusic ? currentMessage.musicArtists || currentMessage.author : currentMessage.author;
    let stateData = "";
    let activityType = 3; // Activity: Watching
    if (currentMessage.timeLeft != LIVESTREAM_TIME_ID) {
        stateData = settings.addByAuthor ? `by ${author}` : author;
    }
    else {
        stateData = settings.addByAuthor ? `[LIVE] on ${author}` : author;
    }

    // large_text and details must be >1 char long, pad with zws
    let paddedTitle = currentMessage.title.padEnd(2, '\u200b');
    let largeHoverText = truncatePresenceText(currentMessage.album ? currentMessage.album.padEnd(2, '\u200b') : paddedTitle);

    let assetsData = {
        large_image: "youtube3",
        large_text: largeHoverText
    };
    if (isYouTubeMusic) {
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
        timeStampsData.start = Math.round(Date.now() - ((currentMessage.duration - currentMessage.timeLeft) * 1000));
        timeStampsData.end = Math.round(Date.now() + (currentMessage.timeLeft * 1000));
    }
    else {
        timeStampsData.start = Date.now();
    }

    let buttonsData = [];
    if (settings.enableVideoButton && currentMessage.videoUrl) {
        if (isYouTubeMusic) {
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

    let presenceData = {
        details: truncatePresenceText(paddedTitle),
        state: truncatePresenceText(stateData),
        assets: assetsData,
        timestamps: timeStampsData,
        type: activityType,
    };
    if (isYouTubeMusic) {
        presenceData.status_display_type = 2; // Use details for the member-list status.
        if (settings.youtubeMusicStatus == "artist") {
            presenceData.status_display_type = 1; // Use state for the member-list status.
            presenceData.state = truncatePresenceText(author.padEnd(2, '\u200b'));
        }
        else if (settings.youtubeMusicStatus == "titleAndArtist") {
            const separator = " - ";
            let songTitle = currentMessage.musicTitle || currentMessage.title;
            const artistPrefix = author + separator;
            if (songTitle.startsWith(artistPrefix)) {
                songTitle = songTitle.slice(artistPrefix.length).trimStart() || songTitle;
            }
            const textBudget = PRESENCE_TEXT_LIMIT - separator.length;
            // Leave space for the artist even when the title is long.
            const artistLimit = Math.max(Math.floor(textBudget / 2), textBudget - songTitle.length);
            const statusArtist = truncatePresenceText(author, artistLimit);
            const statusTitle = truncatePresenceText(songTitle, textBudget - statusArtist.length);
            presenceData.details = statusTitle + separator + statusArtist;
        }
    }
    const watchLink = getWatchLink(currentMessage.videoId, currentMessage.applicationType);
    if (settings.enableTitleLink && watchLink) {
        presenceData.details_url = watchLink;
    }
    if (settings.enableThumbnailLink && settings.useThumbnailIcon && assetsData.large_image && watchLink) {
        assetsData.large_url = watchLink;
    }
    const artistLink = isYouTubeMusic && currentMessage.musicArtists && getChannelLink(currentMessage.musicArtistUrl);
    const channelLink = artistLink || getChannelLink(currentMessage.channelUrl);
    if (settings.enableChannelLink && channelLink) {
        presenceData.state_url = channelLink;
    }
    if (settings.enableChannelButton && channelLink) {
        buttonsData.push({ label: "View Channel", url: channelLink });
    }
    if (buttonsData.length > 0) {
        presenceData.buttons = buttonsData;
    }

    return presenceData;
}

function updateCallback() {
    if (discordAccountId === undefined || (discordAccountId && !nativeSupportsDiscordAccounts)) return;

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
        discordAccountId,
        presenceData: generatePresenceData()

    };

    if (LOGGING) console.log("Presence data:", dataObject);
    if (sendNativeMessage(dataObject)) {
        previousMessage.sentDuration = currentMessage.duration;
        previousMessage.sentEnd = dataObject.presenceData.timestamps.end;
    }
}

let pipeInterval = setInterval(function () {
    if (!currentMessage.applicationType) return;
    const now = Date.now();
    const delaySinceUpdate = now - lastUpdated;
    if (!settings.enabled || !settings.tabEnabledList[currentMessage.scriptId] ||
        !isApplicationTypeEnabled(currentMessage.applicationType) || delaySinceUpdate >= 3 * NORMAL_MESSAGE_DELAY ||
        isExcluded(currentMessage) || !isIncluded(currentMessage.title, currentMessage.author, currentMessage.videoId)) {
        idleCallback();
        return;
    }
    if (delaySinceUpdate >= 2 * NORMAL_MESSAGE_DELAY) {
        currentMessage.scriptId = null;
        return;
    }

    const sameLiveStatus = (previousMessage.timeLeft == LIVESTREAM_TIME_ID) === (currentMessage.timeLeft == LIVESTREAM_TIME_ID);
    // At the live edge the duration can grow while timeLeft stays constant.
    const endMoved = lastUpdated !== previousMessage.lastUpdated &&
        currentMessage.duration > previousMessage.sentDuration &&
        (now + currentMessage.timeLeft * 1000 - previousMessage.sentEnd >= 2 * NORMAL_MESSAGE_DELAY ||
            (currentMessage.timeLeft > 0 && now >= previousMessage.sentEnd));
    const skipMessage = sameLiveStatus && !endMoved && previousMessage.timeLeft >= currentMessage.timeLeft &&
        1000 * (previousMessage.timeLeft - currentMessage.timeLeft) < 2 * NORMAL_MESSAGE_DELAY;
    const youtubeMusicStatus = currentMessage.applicationType == "youtubeMusic" ? settings.youtubeMusicStatus : null;
    const musicTitle = youtubeMusicStatus == "titleAndArtist" ? currentMessage.musicTitle : null;
    if (!(previousMessage.applicationType === currentMessage.applicationType &&
        previousMessage.videoId === currentMessage.videoId &&
        previousMessage.channelUrl === currentMessage.channelUrl &&
        previousMessage.title == currentMessage.title &&
        previousMessage.author == currentMessage.author &&
        previousMessage.musicTitle == musicTitle &&
        previousMessage.musicArtists == currentMessage.musicArtists &&
        previousMessage.musicArtistUrl === currentMessage.musicArtistUrl &&
        previousMessage.youtubeMusicStatus == youtubeMusicStatus &&
        previousMessage.album == currentMessage.album &&
        previousMessage.thumbnailUrl == currentMessage.thumbnailUrl &&
        skipMessage)) {
        if (nativeVersionStatus === null) {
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
    previousMessage.lastUpdated = lastUpdated;
    previousMessage.title = currentMessage.title;
    previousMessage.author = currentMessage.author;
    previousMessage.musicTitle = musicTitle;
    previousMessage.musicArtists = currentMessage.musicArtists;
    previousMessage.musicArtistUrl = currentMessage.musicArtistUrl;
    previousMessage.youtubeMusicStatus = youtubeMusicStatus;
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
