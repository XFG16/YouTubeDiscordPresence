/*
Copyright (c) 2022–Present Michael Ren
Copyright (c) 2026–Present Charles Kim
Licensing and distribution info can be found at the GitHub repository
https://github.com/XFG16/YouTubeDiscordPresence
*/

(function() {
// MAIN VARIABLE INITIALIZATION
const LOGGING = false;
const NORMAL_MESSAGE_DELAY = 1000;

const AD_SELECTOR = "div.ytp-ad-player-overlay-instream-info"; // DOCUMENT; THIS HAS TO BE DONE BECAUSE IF AN AD PLAYS IN THE MIDDLE OF A VIDEO, THEN GETPLAYERSTATE WILL STILL RETURN 1
const LIVESTREAM_ELEMENT_SELECTOR = "div.ytp-chrome-bottom > div.ytp-chrome-controls > div.ytp-left-controls > div.ytp-time-display.notranslate.ytp-live > button"; // VIDEO PLAYER
const MINIPLAYER_ELEMENT_SELECTOR = "div.ytp-miniplayer-ui"; // VIDEO PLAYER
const MAIN_LIVESTREAM_TITLE_SELECTOR = "div.ytp-chrome-top > div.ytp-title > div.ytp-title-text > a.ytp-title-link"; // VIDEO PLAYER
const MAIN_LIVESTREAM_AUTHOR_SELECTOR = "#upload-info > #channel-name > #container > #text-container > #text > a"; // DOCUMENT HTML
const MINIPLAYER_LIVESTREAM_AUTHOR_SELECTOR = "#video-container #info-bar #owner-name"; // DOCUMENT HTML
const NO_MINIPLAYER_ATTRIBUTE = "display: none;";
const YES_MINIPLAYER_ATRRIBUTE = "";
const LIVESTREAM_TIME_ID = -1;
const MUSIC_LIVESTREAM_THRESHOLD_SECONDS = 100 * 60 * 60;

let documentData = new Object();
let videoPlayer = document.getElementById("movie_player");

// LOGGING

if (LOGGING) {
    console.log("YouTubeDiscordPresence - content.js created");
}

// GET VIDEO ID FROM LINK FROM videoPlayer.getVideoUrl()

function getVideoId(url) {
    return url.match(/^[^#]*?[?&]v=([^&#?]+)/)?.[1] ?? null;
}

// WEB REQUEST FOR VIDEO DATA (https://stackoverflow.com/questions/2499567/how-to-make-a-json-call-to-an-url/2499647#2499647)
// ALSO SEE OEMBED DETAILS: (https://stackoverflow.com/questions/30084140/youtube-video-title-with-api-v3-without-api-key)

const getOEmbedJSON = async videoId => {
    const response = await fetch("https://www.youtube.com/oembed?url=http%3A//youtube.com/watch%3Fv%3D" + videoId + "&format=json");
    if (!response.ok) {
        throw new Error(response.statusText);
    }
    const data = response.json();
    return data;
}

// DOCUMENT SCANNING IF VIDEO IS LIVESTREAM OR OEMBED DOESN'T WORK (https://developers.google.com/youtube/iframe_api_reference)
// ALSO SEE (https://stackoverflow.com/questions/9515704/use-a-content-script-to-access-the-page-context-letiables-and-functions)

function getLivestreamData() {
    let miniplayerHTML = videoPlayer.querySelector(MINIPLAYER_ELEMENT_SELECTOR);
    if (!miniplayerHTML || (miniplayerHTML && miniplayerHTML.getAttribute("style") == NO_MINIPLAYER_ATTRIBUTE)) {
        let titleHTML = videoPlayer.querySelector(MAIN_LIVESTREAM_TITLE_SELECTOR);
        let authorHTML = document.querySelector(MAIN_LIVESTREAM_AUTHOR_SELECTOR);
        if (titleHTML) {
            documentData.title = titleHTML.innerText;
        }
        else {
            documentData.title = null;
        }
        if (authorHTML) {
            documentData.author = authorHTML.innerText;
            documentData.channelUrl = authorHTML.href;
        }
        else {
            documentData.author = null;
        }
    }
    else if (miniplayerHTML && miniplayerHTML.getAttribute("style") == YES_MINIPLAYER_ATRRIBUTE) {
        let titleHTML = videoPlayer.querySelector(MAIN_LIVESTREAM_TITLE_SELECTOR);
        let authorHTML = document.querySelector(MINIPLAYER_LIVESTREAM_AUTHOR_SELECTOR);
        if (titleHTML) {
            documentData.title = titleHTML.innerText;
        }
        else {
            documentData.title = null;
        }
        if (authorHTML) {
            documentData.author = authorHTML.innerText;
            documentData.channelUrl = authorHTML.href;
        }
        else {
            documentData.author = null;
        }
    }
}

// SEPARATE FUNCTION FOR GETTING VIDEO TIMES
// HAS TO BE A SEPARATE FUNCTION BECAUSE THE OEMBED REQUEST IS ASYNCHRONOUS, WHICH CAN CAUSE THE PRESENCE TO DISPLAY THE WRONG TIME IF PUT INTO THE MAIN FUNCTION DIRECTLY

function getTimeData(livestreamHTML = null) {
    const duration = videoPlayer.getDuration();
    const isLivestream = documentData.applicationType == "youtubeMusic"
        ? duration > MUSIC_LIVESTREAM_THRESHOLD_SECONDS && (livestreamHTML || videoPlayer.getVideoData?.()?.isLive === true)
        : livestreamHTML;
    if (isLivestream) {
        documentData.duration = null;
        documentData.timeLeft = LIVESTREAM_TIME_ID;
        return;
    }

    const currentTime = videoPlayer.getCurrentTime();
    if (duration && currentTime) {
        documentData.duration = duration;
        documentData.timeLeft = duration - currentTime;
        if (documentData.timeLeft < 0) {
            documentData.timeLeft = null;
        }
    }
    else {
        documentData.timeLeft = null;
        console.log("Unable to get timestamp data for YouTubeDiscordPresence");
    }
}

// SEPARATE FUNCTION FOR COMMUNICATION TO PREVENT ASYNC FROM CAUSING WRONG DATA TO GET SENT

function sendDocumentData() {
    if (documentData.title && documentData.author && Number.isFinite(documentData.timeLeft)) {
        if (documentData.author.endsWith(" - Topic")) {
            documentData.author = documentData.author.slice(0, -8);
        }
        let messageEvent = new CustomEvent("SendToLoader", { detail: documentData });
        window.dispatchEvent(messageEvent);
    }
}

function getMusicByline() {
    return document.querySelector('yt-formatted-string.byline.ytmusic-player-bar') ||
        document.querySelector('.subtitle.ytmusic-player-bar yt-formatted-string.byline') ||
        document.querySelector('ytmusic-player-bar .byline');
}

function extractAlbumFromDOM(byline) {
    if (navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.album) {
        return navigator.mediaSession.metadata.album;
    }

    if (byline) {
        let links = byline.querySelectorAll("a");
        for (let i = 0; i < links.length; i++) {
            let href = links[i].getAttribute("href") || links[i].href || "";
            if (href.includes("browse/MPREb") || href.includes("list=OLAK5uy")) {
                return links[i].innerText.trim();
            }
        }

        if (links.length >= 2) {
            let lastLink = links[links.length - 1];
            let href = lastLink.getAttribute("href") || lastLink.href || "";
            if (!href.includes("channel/") && !href.includes("/browse/UC")) {
                return lastLink.innerText.trim();
            }
        }
    }

    let queueItem = document.querySelector("ytmusic-player-queue-item[play-button-state='playing'], ytmusic-player-queue-item[selected]");
    if (queueItem) {
        let queueAlbum = queueItem.querySelector(".byline a[href*='browse/MPREb'], .byline a[href*='list=OLAK5uy']");
        if (queueAlbum && queueAlbum.innerText) {
            return queueAlbum.innerText.trim();
        }
    }

    return null;
}

function isPlaying() {
    return videoPlayer && videoPlayer.getPlayerState() == 1 && document.querySelector(AD_SELECTOR) == null;
}

function isCurrentPlayback(videoId) {
    return isPlaying() && documentData.videoId === videoId && getVideoId(videoPlayer.getVideoUrl()) === videoId;
}

// SEPARATE FUNCTION FOR LIVESTREAM DATA OR MINIPLAYERS THAT INCLUDE THE AUTHOR

function handleYouTubeData() {
    let livestreamHTML = videoPlayer.querySelector(LIVESTREAM_ELEMENT_SELECTOR);
    const videoId = getVideoId(videoPlayer.getVideoUrl());
    documentData.videoId = videoId;
    documentData.applicationType = window.location.href.includes("music.youtube") ? "youtubeMusic" : "youtube";
    documentData.album = null;
    documentData.musicTitle = null;
    documentData.musicArtists = null;
    if (documentData.applicationType == "youtubeMusic") {
        const mediaMetadata = navigator.mediaSession?.metadata;
        const trackTitle = document.querySelector('.title.ytmusic-player-bar, .ytmusicTrackInfoTitle');
        documentData.musicTitle = trackTitle?.textContent.trim() || mediaMetadata?.title?.trim() || null;
        const byline = getMusicByline();
        const artistByline = byline || document.querySelector('.ytmusicTrackInfoByline');
        const artistText = artistByline?.textContent.split("•", 1)[0];
        documentData.musicArtists = artistText?.trim().replace(/\s+/g, " ") ||
            mediaMetadata?.artist?.trim() || null;
        if (videoId?.length !== 11) {
            // Only send current exclusion fields while the player has no usable ID.
            const { applicationType, musicTitle, musicArtists } = documentData;
            window.dispatchEvent(new CustomEvent("SendToLoader", {
                detail: { applicationType, videoId, musicTitle, musicArtists }
            }));
            return;
        }
        documentData.album = extractAlbumFromDOM(byline);
    }

    documentData.thumbnailUrl = `https://i.ytimg.com/vi/${documentData.videoId}/mqdefault.jpg`;

    if (!livestreamHTML) {
        getOEmbedJSON(videoId).then(data => { // TRY USING OEMBED FIRST
            if (!isCurrentPlayback(videoId)) return;
            documentData.title = data.title;
            documentData.author = data.author_name;
            documentData.channelUrl = data.author_url;
            getTimeData();
            sendDocumentData();
        }).catch(error => { // IF THAT DOESN'T WORK, USE SELECTORS
            if (!isCurrentPlayback(videoId)) return;
            getLivestreamData();
            getTimeData();
            sendDocumentData();
            console.error(error);
        });
    }
    else { // ALWAYS USE SELECTORS FOR LIVESTREAMS
        getLivestreamData();
        getTimeData(livestreamHTML);
        sendDocumentData();
    }
}

// SENDER OF DATA TO CONTENT_LOADER.JS FOR REDIRECTION TO BACKGROUND.JS

setInterval(function () {
    if (!videoPlayer) {
        videoPlayer = document.getElementById("movie_player");
    }
    if (isPlaying()) {
        handleYouTubeData();
    }
}, NORMAL_MESSAGE_DELAY);
})();
