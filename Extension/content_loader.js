/*
Copyright (c) 2022–Present Michael Ren
Licensing and distribution info can be found at the GitHub repository
https://github.com/XFG16/YouTubeDiscordPresence
*/

// MAIN VARIABLE INITIALIZATION

const LOGGING = false;

const UPDATE_PRESENCE_MESSAGE = "UPDATE_PRESENCE_DATA";

// REDIRECTION OF DATA FROM INJECTED CONTENT.JS TO BACKGROUND.JS

window.addEventListener("SendToLoader", function (message) {
    chrome.runtime.sendMessage({
        messageType: UPDATE_PRESENCE_MESSAGE,
        title: message.detail.title,
        author: message.detail.author,
        musicTitle: message.detail.musicTitle,
        musicArtists: message.detail.musicArtists,
        musicArtistUrl: message.detail.musicArtistUrl,
        album: message.detail.album,
        timeLeft: message.detail.timeLeft,
        duration: message.detail.duration,
        videoId: message.detail.videoId,
        channelUrl: message.detail.channelUrl,
        applicationType: message.detail.applicationType,
        thumbnailUrl: message.detail.thumbnailUrl,
    }, (response) => {
        if (LOGGING) {
            console.log(`Data was sent by content_loader.js and received by background.js: ${message.detail}`);
        }
    });
}, false);

// INJECTION OF CONTENT.JS INTO MAIN DOM

var mainScript = document.createElement("script");
mainScript.src = chrome.runtime.getURL("/content.js");
(document.head || document.documentElement).appendChild(mainScript);
mainScript.onload = function () {
    this.remove();
};

// NATIVE APP NOT CONNECTED WARNING

// chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
//     if (message.removeWarning) {
//         let warning = document.getElementById("ytdpClientErrorContainer");
//         if (warning) {
//             warning.remove();
//         }
//     }
//     sendResponse(null);
// });

// chrome.storage.sync.get("isNativeConnected", function (result) {
//     if (result.isNativeConnected == false) {
//         fetch(chrome.runtime.getURL('/warning.html')).then(r => r.text()).then(html => {
//             document.body.insertAdjacentHTML('beforeend', html);
//         });
//     }
// });
