/*
Copyright (c) 2022–Present Michael Ren
Licensing and distribution info can be found at the GitHub repository
https://github.com/XFG16/YouTubeDiscordPresence
*/

// ==================================
// SECTION 1: VARIABLE INITIALIZATION
// ==================================

// CONSTANTS/LOGGING

const LOGGING = true;

const YOUTUBE_MAIN_URL = "https://www.youtube.com/";
const YOUTUBE_MUSIC_URL = "https://music.youtube.com/";

const VIDEO_EXCLUSION_KEY = "videoExclusion_";
const VIDEO_EXCLUSION_REMOVE_KEY = "removeVideoExclusion_";
const KEYWORD_EXCLUSION_KEY = "keywordExclusion_";
const KEYWORD_EXCLUSION_REMOVE_KEY = "removeKeywordExclusion_";

const VIDEO_INCLUSION_KEY = "videoInclusion_";
const VIDEO_INCLUSION_REMOVE_KEY = "removeVideoInclusion_";
const KEYWORD_INCLUSION_KEY = "keywordInclusion_";
const KEYWORD_INCLUSION_REMOVE_KEY = "removeKeywordInclusion_";

// ==================
// SECTION 2: MODULES
// ==================

// GET CURRENT TAB BASED ON WHERE THE POPUP WAS OPENED

async function getCurrentTab() {
    let queryOptions = { active: true, lastFocusedWindow: true };
    let [tab] = await chrome.tabs.query(queryOptions);
    if (LOGGING) {
        console.log(tab);
    }
    return tab;
}

// HANDLE STORAGE KEY SAVING

function saveStorageKey(key, value) {
    let saveObject = new Object();
    saveObject[key] = value;
    chrome.storage.sync.set(saveObject, function () {
        if (LOGGING) {
            console.log(key + " (saved): ", value);
        }
    });
}

// HANDLE ON/OFF DISPLAY CHANGES FOR SWITCHES

function handleSwitchStatusAndStorage(state, status, key) {
    if (state) { // STATE IS EITHER TRUE (THIS SETTING GOT ENABLED) OR FALSE (THIS SETTING GOT DISABLED)
        status.innerHTML = "ON";
        status.style.color = "#21db46";
    }
    else {
        status.innerHTML = "OFF";
        status.style.color = "#ff0000";
    }
    if (key != null) {
        saveStorageKey(key, state);
    }
}

// CHECK IF ITEM IS ALREADY EXCLUDED OR INCLUDED

function isAlreadyInList(text, key) {
    let ieList = document.getElementById(key);
    for (let i = 0; i < ieList.children.length; ++i) {
        for (let j = 0; j < ieList.children[i].childNodes.length; ++j) {
            if (ieList.children[i].childNodes[j].nodeType == Node.TEXT_NODE && text == ieList.children[i].childNodes[j].textContent) {
                return true;
            }
        }
    }
    return false;
}

// CREATE INCLUSION/EXCLUSION HTML

function createListHtml(text, mainKey, removeKey) {
    let entry = document.createElement("li");
    let removeButton = document.createElement("div");

    removeButton.appendChild(document.createTextNode("REMOVE"));
    removeButton.classList.add("removeIeButton");
    removeButton.setAttribute("id", removeKey + text);

    entry.setAttribute("id", mainKey + text);
    entry.appendChild(document.createTextNode(text));
    entry.appendChild(removeButton);

    return entry;
}

// ADD INCLUSION OR EXCLUSION FUNCTION

function addIeElement(text, key, isDocumentInitializing) {
    let ieList = document.getElementById(key);
    if (key == "videoExclusionsList") {
        ieList.appendChild(createListHtml(text, VIDEO_EXCLUSION_KEY, VIDEO_EXCLUSION_REMOVE_KEY));
    }
    else if (key == "keywordExclusionsList") {
        ieList.appendChild(createListHtml(text, KEYWORD_EXCLUSION_KEY, KEYWORD_EXCLUSION_REMOVE_KEY));
    }
    else if (key == "videoInclusionsList") {
        ieList.appendChild(createListHtml(text, VIDEO_INCLUSION_KEY, VIDEO_INCLUSION_REMOVE_KEY));
    }
    else if (key == "keywordInclusionsList") {
        ieList.appendChild(createListHtml(text, KEYWORD_INCLUSION_KEY, KEYWORD_INCLUSION_REMOVE_KEY));
    }
    if (!isDocumentInitializing) {
        chrome.storage.sync.get(key, function (result) {
            let newIeList = result[key];
            if (newIeList && newIeList.indexOf(text) == -1) {
                newIeList.push(text);
                saveStorageKey(key, newIeList);
            }
        });
    }
}

// ==================================================
// SECTION 3: DOCUMENT INITIALIZATION AND INTERACTION
// ==================================================

function initializeDesktopStatus() {
    const connectionWarning = document.getElementById("clientErrorContainer");
    const versionWarning = document.getElementById("versionWarningContainer");
    const desktopVersion = document.getElementById("desktopVersion");
    const statusKeys = ["nativeVersion", "nativeVersionStatus", "isNativeConnected"];

    chrome.storage.sync.get("minimizeVersionWarning", function (result) {
        if (result.minimizeVersionWarning) {
            versionWarning.querySelector(".minimizeBody").style.display = "none";
            versionWarning.style.paddingBottom = "10px";
            versionWarning.querySelector("span.returnBack").innerHTML = "+";
        }
    });

    chrome.runtime.getPlatformInfo(function (info) {
        const isWindows = info.os === "win";
        if (!isWindows) {
            document.getElementById("osIncompatibleContainer").style.display = "block";
        }

        function refresh() {
            chrome.storage.local.get(statusKeys, function (result) {
                const connected = result.isNativeConnected;
                connectionWarning.style.display = isWindows && connected === false ? "block" : "none";
                versionWarning.style.display = isWindows && connected === true && result.nativeVersionStatus === -1
                    ? "block" : "none";

                if (result.nativeVersion) {
                    desktopVersion.textContent = `Desktop: v${result.nativeVersion}`;
                } else if (connected === true) {
                    desktopVersion.textContent = "Desktop: Connected";
                } else if (connected === false) {
                    desktopVersion.textContent = "Desktop: Not connected";
                } else {
                    desktopVersion.textContent = "Desktop: Loading...";
                }
            });
        }

        chrome.storage.onChanged.addListener((changes, namespace) => {
            if (namespace === "local" && statusKeys.some(key => key in changes)) refresh();
        });
        refresh();
    });
}

// SET KNOWN VALUES WHEN POP.JS IS INITIALIZED

function initializeDocument(tab) {
    initializeDesktopStatus();

    // FLASH EDIT PRESENCE
    chrome.storage.sync.get("flashEditPresence", function (result) {
        if (result.flashEditPresence == true) {
            document.getElementById("editPresenceLabel").classList.add("flashOrange");
        }
    });

    // OVERALL EXTENSION ENABLED
    let enabledLabel = document.getElementById("enabledLabel");
    chrome.storage.sync.get("enabled", function (result) {
        let status = enabledLabel.querySelector("span.switchStatus");
        let statusSwitch = enabledLabel.querySelector("label.switch > input");
        if (result.enabled) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.enabled, status, null);
    });

    // ENABLE EXTENSION ON STARTUP
    let enableOnStartupLabel = document.getElementById("enableOnStartupLabel");
    chrome.storage.sync.get("enableOnStartup", function (result) {
        let status = enableOnStartupLabel.querySelector("span.switchStatus");
        let statusSwitch = enableOnStartupLabel.querySelector("label.switch > input");
        if (result.enableOnStartup) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.enableOnStartup, status, null);
    });

    // ENABLE EXTENSION ON CURRENT TAB
    let enableOnThisTabLabel = document.getElementById("enableOnThisTabLabel");
    if (tab.url.startsWith(YOUTUBE_MAIN_URL) || tab.url.startsWith(YOUTUBE_MUSIC_URL)) {
        chrome.storage.sync.get("tabEnabledList", function (result) {
            let status = enableOnThisTabLabel.querySelector("span.switchStatus");
            let statusSwitch = enableOnThisTabLabel.querySelector("label.switch > input");
            let newTabEnabledList = result.tabEnabledList;
            if (newTabEnabledList[tab.id] == undefined) {
                newTabEnabledList[tab.id] = true;
            }
            if (newTabEnabledList[tab.id] == true) {
                statusSwitch.checked = "checked";
                handleSwitchStatusAndStorage(true, status, null);
                saveStorageKey("tabEnabledList", newTabEnabledList);
            }
        });
    }
    else { // REMOVE ABILITY TO INTERACT WITH [ENABLE ON THIS TAB] IF TAB IS NOT YOUTUBE OR YOUTUBE MUSIC
        let status = enableOnThisTabLabel.querySelector("span.switchStatus");
        status.innerHTML = "NOT AVAILABLE";
        status.style.color = "#545454";
        let statusSwitchLabel = enableOnThisTabLabel.querySelector("label.switch")
        enableOnThisTabLabel.style.color = "#545454";
        statusSwitchLabel.style.display = "none";
    }

    // ENABLE VIDEO/KEYWORD EXCLUSIONS
    let enableExclusionsLabel = document.getElementById("enableExclusionsLabel");
    chrome.storage.sync.get("enableExclusions", function (result) {
        let status = enableExclusionsLabel.querySelector("span.switchStatus");
        let statusSwitch = enableExclusionsLabel.querySelector("label.switch > input");
        if (result.enableExclusions) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.enableExclusions, status, null);
    });

    // ENABLE VIDEO/KEYWORD INCLUSIONS
    let enableInclusionsLabel = document.getElementById("enableInclusionsLabel");
    chrome.storage.sync.get("enableInclusions", function (result) {
        let status = enableInclusionsLabel.querySelector("span.switchStatus");
        let statusSwitch = enableInclusionsLabel.querySelector("label.switch > input");
        if (result.enableInclusions) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.enableInclusions, status, null);
    });

    // LIST VIDEO EXCLUSIONS
    chrome.storage.sync.get("videoExclusionsList", function (result) {
        for (let i = 0; i < result.videoExclusionsList.length; ++i) {
            addIeElement(result.videoExclusionsList[i], "videoExclusionsList", true);
        }
    });

    // LIST KEYWORD EXCLUSIONS
    chrome.storage.sync.get("keywordExclusionsList", function (result) {
        for (let i = 0; i < result.keywordExclusionsList.length; ++i) {
            addIeElement(result.keywordExclusionsList[i], "keywordExclusionsList", true);
        }
    })

    // LIST VIDEO INCLUSIONS
    chrome.storage.sync.get("videoInclusionsList", function (result) {
        for (let i = 0; i < result.videoInclusionsList.length; ++i) {
            addIeElement(result.videoInclusionsList[i], "videoInclusionsList", true);
        }
    });

    // LIST KEYWORD INCLUSIONS
    chrome.storage.sync.get("keywordInclusionsList", function (result) {
        for (let i = 0; i < result.keywordInclusionsList.length; ++i) {
            addIeElement(result.keywordInclusionsList[i], "keywordInclusionsList", true);
        }
    });

    // ENABLE ON YOUTUBE
    let enableYouTubeLabel = document.getElementById("enableYouTubeLabel");
    chrome.storage.sync.get("enableYouTube", function (result) {
        let status = enableYouTubeLabel.querySelector("span.switchStatus");
        let statusSwitch = enableYouTubeLabel.querySelector("label.switch > input");
        if (result.enableYouTube) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.enableYouTube, status, null);
    });

    // ENABLE ON YOUTUBE MUSIC
    let enableYouTubeMusicLabel = document.getElementById("enableYouTubeMusicLabel");
    chrome.storage.sync.get("enableYouTubeMusic", function (result) {
        let status = enableYouTubeMusicLabel.querySelector("span.switchStatus");
        let statusSwitch = enableYouTubeMusicLabel.querySelector("label.switch > input");
        if (result.enableYouTubeMusic) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.enableYouTubeMusic, status, null);
    });

    // CLICKABLE LINKS
    for (const input of document.querySelectorAll("input.presenceLink")) {
        const status = input.closest(".settingsOption").querySelector(".switchStatus");
        chrome.storage.sync.get(input.name, function (result) {
            input.checked = result[input.name] === true;
            handleSwitchStatusAndStorage(input.checked, status, null);
        });
        input.addEventListener("change", function () {
            handleSwitchStatusAndStorage(input.checked, status, input.name);
        });
    }

    const youtubeMusicStatus = document.getElementById("youtubeMusicStatus");
    chrome.storage.sync.get("youtubeMusicStatus", function (result) {
        youtubeMusicStatus.value = result.youtubeMusicStatus;
        if (!youtubeMusicStatus.value) {
            youtubeMusicStatus.value = "title";
        }
    });

    // ENABLE VIDEO BUTTON IN PRESENCE
    let enableVideoButtonLabel = document.getElementById("enableVideoButtonLabel");
    chrome.storage.sync.get("enableVideoButton", function (result) {
        let status = enableVideoButtonLabel.querySelector("span.switchStatus");
        let statusSwitch = enableVideoButtonLabel.querySelector("label.switch > input");
        if (result.enableVideoButton) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.enableVideoButton, status, null);
    });

    // ENABLE CHANNEL BUTTON IN PRESENCE
    let enableChannelButtonLabel = document.getElementById("enableChannelButtonLabel");
    chrome.storage.sync.get("enableChannelButton", function (result) {
        let status = enableChannelButtonLabel.querySelector("span.switchStatus");
        let statusSwitch = enableChannelButtonLabel.querySelector("label.switch > input");
        if (result.enableChannelButton) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.enableChannelButton, status, null);
    });

    // ENABLE PLAYING ICON IN PRESENCE
    let enablePlayingIconLabel = document.getElementById("enablePlayingIconLabel");
    chrome.storage.sync.get("enablePlayingIcon", function (result) {
        let status = enablePlayingIconLabel.querySelector("span.switchStatus");
        let statusSwitch = enablePlayingIconLabel.querySelector("label.switch > input");
        if (result.enablePlayingIcon) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.enablePlayingIcon, status, null);
    });

    // ADD "BY" BEFORE AUTHOR IN PRESENCE
    let addByAuthorLabel = document.getElementById("addByAuthorLabel");
    chrome.storage.sync.get("addByAuthor", function (result) {
        let status = addByAuthorLabel.querySelector("span.switchStatus");
        let statusSwitch = addByAuthorLabel.querySelector("label.switch > input");
        if (result.addByAuthor) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.addByAuthor, status, null);
    });


    // USE THUMBNAIL FOR LARGE ICON
    let useThumbnailIconLabel = document.getElementById("useThumbnailIconLabel");
    chrome.storage.sync.get("useThumbnailIcon", function (result) {
        let status = useThumbnailIconLabel.querySelector("span.switchStatus");
        let statusSwitch = useThumbnailIconLabel.querySelector("label.switch > input");
        if (result.useThumbnailIcon) {
            statusSwitch.checked = "checked";
        }
        handleSwitchStatusAndStorage(result.useThumbnailIcon, status, null);
    });

    // DISPLAY VERSION INFORMATION
    // Get extension version from manifest
    const manifestData = chrome.runtime.getManifest();
    const extensionVersion = manifestData.version;
    document.getElementById("extensionVersion").textContent = `Extension: v${extensionVersion}`;
}

// HANDLE USER INTERACTIONS ON MAIN PAGE

function handleMainChanges(tab) {
    // OVERALL EXTENSION ENABLED
    let enabledLabel = document.getElementById("enabledLabel");
    enabledLabel.querySelector("label.switch").addEventListener("change", function () {
        chrome.storage.sync.get("enabled", function (result) {
            let status = enabledLabel.querySelector("span.switchStatus");
            handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "enabled");
        });
    });

    // ENABLE EXTENSION ON STARTUP
    let enableOnStartupLabel = document.getElementById("enableOnStartupLabel");
    enableOnStartupLabel.querySelector("label.switch").addEventListener("change", function () {
        chrome.storage.sync.get("enableOnStartup", function (result) {
            let status = enableOnStartupLabel.querySelector("span.switchStatus");
            handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "enableOnStartup");
        });
    });

    // ENABLE EXTENSION ON CURRENT TAB
    let enableOnThisTabLabel = document.getElementById("enableOnThisTabLabel");
    enableOnThisTabLabel.querySelector("label.switch").addEventListener("change", function () {
        chrome.storage.sync.get("tabEnabledList", function (result) {
            let status = enableOnThisTabLabel.querySelector("span.switchStatus");
            let newTabEnabledList = result.tabEnabledList;
            newTabEnabledList[tab.id] = (status.innerHTML == "OFF"); // THIS FUNCTION HAS TO COME FIRST, BECAUSE handleSwitchStatusAndStorage CHANGES THE INNERHTML
            saveStorageKey("tabEnabledList", newTabEnabledList);
            handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, null);
        });
    });

    // UPDATE MESSAGE CLICK
    // let updateMessageContainer = document.getElementById("updateMessageContainer");
    // updateMessageContainer.querySelector("span.returnBack").onclick = function () {
    //     saveStorageKey("nodeUpdateMessage_two", false);
    //     document.getElementById("updateMessageContainer").style.display = "none";
    // };

    // WARNING MINIMIZE BUTTON
    let versionWarningContainer = document.getElementById("versionWarningContainer");
    let versionWarningMinimizeBody = versionWarningContainer.querySelector(".minimizeBody");
    let versionWarningReturnBack = versionWarningContainer.querySelector("span.returnBack");

    versionWarningReturnBack.onclick = function () {
        if (versionWarningMinimizeBody.style.display == "block") {
            versionWarningMinimizeBody.style.display = "none";
            versionWarningContainer.style.paddingBottom = "10px";
            versionWarningReturnBack.innerHTML = "+";
            saveStorageKey("minimizeVersionWarning", true);
        }
        else {
            versionWarningMinimizeBody.style.display = "block";
            versionWarningContainer.style.paddingBottom = "5px";
            versionWarningReturnBack.innerHTML = "&#8722";
            saveStorageKey("minimizeVersionWarning", false);
        }
    };
}

// HANDLE CHANGES TO EXCLUSIONS SECTION

function handleExclusionsChanges() {
    // CHANGE PAGE FROM MAIN TO EXCLUSIONS WHEN CLICKED
    let ytdpSettingsOutside = document.getElementById("ytdpSettingsOutside");
    let exclusionsOutside = document.getElementById("exclusionsOutside");
    let addExclusionsLabel = document.getElementById("addExclusionsLabel");
    addExclusionsLabel.onclick = function () {
        ytdpSettingsOutside.style.display = "none";
        exclusionsOutside.style.display = "flex";
    }

    // EXCLUSIONS ENABLING
    let enableExclusionsLabel = document.getElementById("enableExclusionsLabel");
    enableExclusionsLabel.querySelector("label.switch").addEventListener("change", function () {
        let status = enableExclusionsLabel.querySelector("span.switchStatus");
        handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "enableExclusions");
    });

    // X BUTTON TO RETURN BACK TO MAIN PAGE FROM EXCLUSIONS
    let returnFromExclusionsLabel = document.getElementById("returnFromExclusionsLabel");
    returnFromExclusionsLabel.onclick = function () {
        ytdpSettingsOutside.style.display = "flex";
        exclusionsOutside.style.display = "none";
    }

    // ADD VIDEO EXCLUSION BUTTON COLOR HANDLING
    let root = document.querySelector(":root");
    let videoExclusionsInputForm = document.getElementById("videoExclusionsInput");
    let videoExclusionsInputField = videoExclusionsInputForm.querySelector("input");
    videoExclusionsInputField.addEventListener("input", function (temp) {
        if (videoExclusionsInputField.value && !isAlreadyInList(videoExclusionsInputField.value, "videoExclusionsList")) {
            root.style.setProperty("--videoExclusionsInputButtonBackgroundColor", "rgb(35, 155, 77)");
            root.style.setProperty("--videoExclusionsInputButtonTextColor", "rgb(210, 210, 210)");
            root.style.setProperty("--videoExclusionsInputButtonBackgroundColorHover", "rgb(35, 180, 77)");
        }
        else {
            root.style.setProperty("--videoExclusionsInputButtonBackgroundColor", "rgb(60, 60, 60)");
            root.style.setProperty("--videoExclusionsInputButtonTextColor", "rgb(90, 90, 90)");
            root.style.setProperty("--videoExclusionsInputButtonBackgroundColorHover", "rgb(60, 60, 60)");
        }
    });

    // ADD VIDEO EXCLUSION WHEN ADD BUTTON IS CLICKED
    let videoExclusionsInputButton = videoExclusionsInputForm.querySelector("span");
    videoExclusionsInputButton.onclick = function () {
        if (!videoExclusionsInputField.value || isAlreadyInList(videoExclusionsInputField.value, "videoExclusionsList")) {
            return;
        };
        addIeElement(videoExclusionsInputField.value, "videoExclusionsList", false);
        videoExclusionsInputField.value = "";
        root.style.setProperty("--videoExclusionsInputButtonBackgroundColor", "rgb(60, 60, 60)");
        root.style.setProperty("--videoExclusionsInputButtonTextColor", "rgb(90, 90, 90)");
        root.style.setProperty("--videoExclusionsInputButtonBackgroundColorHover", "rgb(60, 60, 60)");
    }

    // HANDLE ANY VIDEO EXCLUSION REMOVALS
    let videoExclusionsList = document.getElementById("videoExclusionsList");
    videoExclusionsList.addEventListener("click", function (element) {
        if (element.target.className == "removeIeButton") {
            let exclusion = element.target.id.substring(VIDEO_EXCLUSION_REMOVE_KEY.length);
            chrome.storage.sync.get("videoExclusionsList", function (result) {
                let newExclusionsList = result.videoExclusionsList;
                let exclusionIndex = newExclusionsList.indexOf(exclusion);
                if (exclusionIndex > -1) {
                    newExclusionsList.splice(exclusionIndex, 1);
                }
                saveStorageKey("videoExclusionsList", newExclusionsList);
            });
            let entry = document.getElementById(VIDEO_EXCLUSION_KEY + exclusion);
            entry.remove();
        }
    });

    // ADD KEYWORD EXCLUSION BUTTON COLOR HANDLING
    let keywordExclusionsInputForm = document.getElementById("keywordExclusionsInput");
    let keywordExclusionsInputField = keywordExclusionsInputForm.querySelector("input");
    keywordExclusionsInputField.addEventListener("input", function (temp) {
        if (keywordExclusionsInputField.value && !isAlreadyInList(keywordExclusionsInputField.value, "keywordExclusionsList")) {
            root.style.setProperty("--keywordExclusionsInputButtonBackgroundColor", "rgb(35, 155, 77)");
            root.style.setProperty("--keywordExclusionsInputButtonTextColor", "rgb(210, 210, 210)");
            root.style.setProperty("--keywordExclusionsInputButtonBackgroundColorHover", "rgb(35, 180, 77)");
        }
        else {
            root.style.setProperty("--keywordExclusionsInputButtonBackgroundColor", "rgb(60, 60, 60)");
            root.style.setProperty("--keywordExclusionsInputButtonTextColor", "rgb(90, 90, 90)");
            root.style.setProperty("--keywordExclusionsInputButtonBackgroundColorHover", "rgb(60, 60, 60)");
        }
    });

    // ADD KEYWORD EXCLUSION WHEN ADD BUTTON IS CLICKED
    let keywordExclusionsInputButton = keywordExclusionsInputForm.querySelector("span");
    keywordExclusionsInputButton.onclick = function () {
        if (!keywordExclusionsInputField.value || isAlreadyInList(keywordExclusionsInputField.value, "keywordExclusionsList")) {
            return;
        };
        addIeElement(keywordExclusionsInputField.value, "keywordExclusionsList", false);
        keywordExclusionsInputField.value = "";
        root.style.setProperty("--keywordExclusionsInputButtonBackgroundColor", "rgb(60, 60, 60)");
        root.style.setProperty("--keywordExclusionsInputButtonTextColor", "rgb(90, 90, 90)");
        root.style.setProperty("--keywordExclusionsInputButtonBackgroundColorHover", "rgb(60, 60, 60)");
    }

    // HANDLE ANY KEYWORD EXCLUSION REMOVALS
    let keywordExclusionsList = document.getElementById("keywordExclusionsList");
    keywordExclusionsList.addEventListener("click", function (element) {
        if (element.target.className == "removeIeButton") {
            let exclusion = element.target.id.substring(KEYWORD_EXCLUSION_REMOVE_KEY.length);
            chrome.storage.sync.get("keywordExclusionsList", function (result) {
                let newExclusionsList = result.keywordExclusionsList;
                let exclusionIndex = newExclusionsList.indexOf(exclusion);
                if (exclusionIndex > -1) {
                    newExclusionsList.splice(exclusionIndex, 1);
                }
                saveStorageKey("keywordExclusionsList", newExclusionsList);
            });
            let entry = document.getElementById(KEYWORD_EXCLUSION_KEY + exclusion);
            entry.remove();
        }
    });
}

// HANDLE CHANGES TO INCLUSIONS SECTION

function handleInclusionsChanges() {
    // CHANGE PAGE FROM MAIN TO INCLUSIONS WHEN CLICKED
    let ytdpSettingsOutside = document.getElementById("ytdpSettingsOutside");
    let inclusionsOutside = document.getElementById("inclusionsOutside");
    let addInclusionsLabel = document.getElementById("addInclusionsLabel");
    addInclusionsLabel.onclick = function () {
        ytdpSettingsOutside.style.display = "none";
        inclusionsOutside.style.display = "flex";
    }

    // INCLUSIONS ENABLING
    let enableInclusionsLabel = document.getElementById("enableInclusionsLabel");
    enableInclusionsLabel.querySelector("label.switch").addEventListener("change", function () {
        let status = enableInclusionsLabel.querySelector("span.switchStatus");
        handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "enableInclusions");
    });

    // X BUTTON TO RETURN BACK TO MAIN PAGE FROM INCLUSIONS
    let returnFromInclusionsLabel = document.getElementById("returnFromInclusionsLabel");
    returnFromInclusionsLabel.onclick = function () {
        ytdpSettingsOutside.style.display = "flex";
        inclusionsOutside.style.display = "none";
    }

    // ADD VIDEO INCLUSION BUTTON COLOR HANDLING
    let root = document.querySelector(":root");
    let videoInclusionsInputForm = document.getElementById("videoInclusionsInput");
    let videoInclusionsInputField = videoInclusionsInputForm.querySelector("input");
    videoInclusionsInputField.addEventListener("input", function (temp) {
        if (videoInclusionsInputField.value && !isAlreadyInList(videoInclusionsInputField.value, "videoInclusionsList")) {
            root.style.setProperty("--videoInclusionsInputButtonBackgroundColor", "rgb(35, 155, 77)");
            root.style.setProperty("--videoInclusionsInputButtonTextColor", "rgb(210, 210, 210)");
            root.style.setProperty("--videoInclusionsInputButtonBackgroundColorHover", "rgb(35, 180, 77)");
        }
        else {
            root.style.setProperty("--videoInclusionsInputButtonBackgroundColor", "rgb(60, 60, 60)");
            root.style.setProperty("--videoInclusionsInputButtonTextColor", "rgb(90, 90, 90)");
            root.style.setProperty("--videoInclusionsInputButtonBackgroundColorHover", "rgb(60, 60, 60)");
        }
    });

    // ADD VIDEO INCLUSION WHEN ADD BUTTON IS CLICKED
    let videoInclusionsInputButton = videoInclusionsInputForm.querySelector("span");
    videoInclusionsInputButton.onclick = function () {
        if (!videoInclusionsInputField.value || isAlreadyInList(videoInclusionsInputField.value, "videoInclusionsList")) {
            return;
        };
        addIeElement(videoInclusionsInputField.value, "videoInclusionsList", false);
        videoInclusionsInputField.value = "";
        root.style.setProperty("--videoInclusionsInputButtonBackgroundColor", "rgb(60, 60, 60)");
        root.style.setProperty("--videoInclusionsInputButtonTextColor", "rgb(90, 90, 90)");
        root.style.setProperty("--videoInclusionsInputButtonBackgroundColorHover", "rgb(60, 60, 60)");
    }

    // HANDLE ANY VIDEO INCLUSION REMOVALS
    let videoInclusionsList = document.getElementById("videoInclusionsList");
    videoInclusionsList.addEventListener("click", function (element) {
        if (element.target.className == "removeIeButton") {
            let inclusion = element.target.id.substring(VIDEO_INCLUSION_REMOVE_KEY.length);
            chrome.storage.sync.get("videoInclusionsList", function (result) {
                let newInclusionsList = result.videoInclusionsList;
                let inclusionIndex = newInclusionsList.indexOf(inclusion);
                if (inclusionIndex > -1) {
                    newInclusionsList.splice(inclusionIndex, 1);
                }
                saveStorageKey("videoInclusionsList", newInclusionsList);
            });
            let entry = document.getElementById(VIDEO_INCLUSION_KEY + inclusion);
            entry.remove();
        }
    });

    // ADD KEYWORD INCLUSION BUTTON COLOR HANDLING
    let keywordInclusionsInputForm = document.getElementById("keywordInclusionsInput");
    let keywordInclusionsInputField = keywordInclusionsInputForm.querySelector("input");
    keywordInclusionsInputField.addEventListener("input", function (temp) {
        if (keywordInclusionsInputField.value && !isAlreadyInList(keywordInclusionsInputField.value, "keywordInclusionsList")) {
            root.style.setProperty("--keywordInclusionsInputButtonBackgroundColor", "rgb(35, 155, 77)");
            root.style.setProperty("--keywordInclusionsInputButtonTextColor", "rgb(210, 210, 210)");
            root.style.setProperty("--keywordInclusionsInputButtonBackgroundColorHover", "rgb(35, 180, 77)");
        }
        else {
            root.style.setProperty("--keywordInclusionsInputButtonBackgroundColor", "rgb(60, 60, 60)");
            root.style.setProperty("--keywordInclusionsInputButtonTextColor", "rgb(90, 90, 90)");
            root.style.setProperty("--keywordInclusionsInputButtonBackgroundColorHover", "rgb(60, 60, 60)");
        }
    });

    // ADD KEYWORD INCLUSION WHEN ADD BUTTON IS CLICKED
    let keywordInclusionsInputButton = keywordInclusionsInputForm.querySelector("span");
    keywordInclusionsInputButton.onclick = function () {
        if (!keywordInclusionsInputField.value || isAlreadyInList(keywordInclusionsInputField.value, "keywordInclusionsList")) {
            return;
        };
        addIeElement(keywordInclusionsInputField.value, "keywordInclusionsList", false);
        keywordInclusionsInputField.value = "";
        root.style.setProperty("--keywordInclusionsInputButtonBackgroundColor", "rgb(60, 60, 60)");
        root.style.setProperty("--keywordInclusionsInputButtonTextColor", "rgb(90, 90, 90)");
        root.style.setProperty("--keywordInclusionsInputButtonBackgroundColorHover", "rgb(60, 60, 60)");
    }

    // HANDLE ANY KEYWORD INCLUSION REMOVALS
    let keywordInclusionsList = document.getElementById("keywordInclusionsList");
    keywordInclusionsList.addEventListener("click", function (element) {
        if (element.target.className == "removeIeButton") {
            let inclusion = element.target.id.substring(KEYWORD_INCLUSION_REMOVE_KEY.length);
            chrome.storage.sync.get("keywordInclusionsList", function (result) {
                let newInclusionsList = result.keywordInclusionsList;
                let inclusionIndex = newInclusionsList.indexOf(inclusion);
                if (inclusionIndex > -1) {
                    newInclusionsList.splice(inclusionIndex, 1);
                }
                saveStorageKey("keywordInclusionsList", newInclusionsList);
            });
            let entry = document.getElementById(KEYWORD_INCLUSION_KEY + inclusion);
            entry.remove();
        }
    });
}

// HANDLE PRESENCE EDITING CHANGES

function handleEditPresenceChanges() {
    // CHANGE PAGE FROM MAIN TO EDIT PRESENCE WHEN CLICKED
    let ytdpSettingsOutside = document.getElementById("ytdpSettingsOutside");
    let editPresenceOutside = document.getElementById("editPresenceOutside");
    let editPresenceLabel = document.getElementById("editPresenceLabel");

    editPresenceLabel.onclick = function () {
        if (document.getElementById("editPresenceLabel").classList.contains("flashOrange")) {
            saveStorageKey("flashEditPresence", false);
            document.getElementById("editPresenceLabel").classList.remove("flashOrange");
        }
        ytdpSettingsOutside.style.display = "none";
        editPresenceOutside.style.display = "flex";
    }

    // X BUTTON TO RETURN BACK TO MAIN PAGE FROM EDIT PRESENCE
    let returnFromEditPresenceLabel = document.getElementById("returnFromEditPresenceLabel");
    returnFromEditPresenceLabel.onclick = function () {
        ytdpSettingsOutside.style.display = "flex";
        editPresenceOutside.style.display = "none";
    }

    // ENABLE ON YOUTUBE
    let enableYouTubeLabel = document.getElementById("enableYouTubeLabel");
    enableYouTubeLabel.querySelector("label.switch").addEventListener("change", function () {
        chrome.storage.sync.get("enableYouTube", function (result) {
            let status = enableYouTubeLabel.querySelector("span.switchStatus");
            handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "enableYouTube");
        });
    });

    // ENABLE ON YOUTUBE MUSIC
    let enableYouTubeMusicLabel = document.getElementById("enableYouTubeMusicLabel");
    enableYouTubeMusicLabel.querySelector("label.switch").addEventListener("change", function () {
        chrome.storage.sync.get("enableYouTubeMusic", function (result) {
            let status = enableYouTubeMusicLabel.querySelector("span.switchStatus");
            handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "enableYouTubeMusic");
        });
    });

    const youtubeMusicStatus = document.getElementById("youtubeMusicStatus");
    youtubeMusicStatus.addEventListener("change", function () {
        saveStorageKey("youtubeMusicStatus", youtubeMusicStatus.value);
    });

    // VIDEO BUTTON
    let enableVideoButtonLabel = document.getElementById("enableVideoButtonLabel");
    enableVideoButtonLabel.querySelector("label.switch").addEventListener("change", function () {
        chrome.storage.sync.get("enableVideoButton", function (result) {
            let status = enableVideoButtonLabel.querySelector("span.switchStatus");
            handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "enableVideoButton");
        });
    });

    // CHANNEL BUTTON
    let enableChannelButtonLabel = document.getElementById("enableChannelButtonLabel");
    enableChannelButtonLabel.querySelector("label.switch").addEventListener("change", function () {
        chrome.storage.sync.get("enableChannelButton", function (result) {
            let status = enableChannelButtonLabel.querySelector("span.switchStatus");
            handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "enableChannelButton");
        });
    });

    // PLAYING ICON
    let enablePlayingIconLabel = document.getElementById("enablePlayingIconLabel");
    enablePlayingIconLabel.querySelector("label.switch").addEventListener("change", function () {
        chrome.storage.sync.get("enablePlayingIcon", function (result) {
            let status = enablePlayingIconLabel.querySelector("span.switchStatus");
            handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "enablePlayingIcon");
        });
    });

    // ADD "BY" BEFORE AUTHOR
    let addByAuthorLabel = document.getElementById("addByAuthorLabel");
    addByAuthorLabel.querySelector("label.switch").addEventListener("change", function () {
        chrome.storage.sync.get("addByAuthor", function (result) {
            let status = addByAuthorLabel.querySelector("span.switchStatus");
            handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "addByAuthor");
        });
    });


    // USE THUMBNAIL FOR LARGE ICON
    let useThumbnailIconLabel = document.getElementById("useThumbnailIconLabel");
    useThumbnailIconLabel.querySelector("label.switch").addEventListener("change", function () {
        chrome.storage.sync.get("useThumbnailIcon", function (result) {
            let status = useThumbnailIconLabel.querySelector("span.switchStatus");
            handleSwitchStatusAndStorage(status.innerHTML == "OFF", status, "useThumbnailIcon");
        });
    });
}

// ========================
// SECTION 4: PROGRAM ENTRY
// ========================

// LOAD DOCUMENT WHEN ALL ELEMENTS ARE READY

function initializeDiscordAccountSelection() {
    const select = document.getElementById("discordAccountId");
    const help = document.getElementById("discordAccountHelp");
    const keys = ["discordAccounts", "discordAccountId", "isNativeConnected", "nativeVersionStatus"];

    function refresh() {
        chrome.storage.local.get(keys, function (result) {
            const selectedId = result.discordAccountId || "";
            const accounts = result.discordAccounts || [];
            select.replaceChildren(new Option("All clients", ""));
            for (const account of accounts) {
                select.add(new Option(account.name, account.id));
            }
            if (selectedId && !accounts.some(account => account.id === selectedId)) {
                select.add(new Option("Selected account (offline)", selectedId));
            }
            select.value = selectedId;
            select.disabled = !accounts.length && !selectedId;

            help.textContent = "";
            if (result.isNativeConnected && !accounts.length) {
                if (result.discordAccounts) {
                    help.textContent = "Open Discord to see your accounts.";
                } else if (result.nativeVersionStatus === -1) {
                    help.textContent = "Update the desktop app to choose an account.";
                } else if (result.nativeVersionStatus != null) {
                    help.textContent = "Account selection is unavailable.";
                }
            }
            help.hidden = !help.textContent;
        });
    }

    select.addEventListener("change", () => chrome.storage.local.set({ discordAccountId: select.value }));
    chrome.storage.onChanged.addListener((changes, namespace) => {
        if (namespace === "local" && keys.some(key => key in changes)) refresh();
    });
    refresh();
}

window.onload = function () {
    initializeDiscordAccountSelection();
    getCurrentTab().then(tab => {
        if (LOGGING) {
            console.log(tab.id);
            console.log(tab.url);
        }
        initializeDocument(tab);
        handleMainChanges(tab);
        handleExclusionsChanges();
        handleInclusionsChanges();
        handleEditPresenceChanges();

        let extensionsLink = document.getElementById('extensions-link');
        if (window.location.protocol == 'moz-extension:') {
            extensionsLink.textContent = 'about:addons';
            extensionsLink.removeAttribute('href');
        }
        else {
            extensionsLink.addEventListener('click', (event) => {
                event.preventDefault(); // Stops the '#' from adding to the URL
                chrome.tabs.create({ url: 'chrome://extensions' });
            });
        }
    }).catch(error => {
        console.error(error);
    });
}
