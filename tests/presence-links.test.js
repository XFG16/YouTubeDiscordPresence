const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadBackground() {
    const event = { addListener() {} };
    const context = vm.createContext({
        URL, setTimeout() {}, setInterval() {},
        chrome: {
            storage: { local: { get() {}, set() {} }, sync: { get() {}, set() {} }, onChanged: event },
            tabs: { onRemoved: event },
            runtime: {
                onStartup: event, onMessage: event, onInstalled: event, onUpdateAvailable: event,
                connectNative: () => ({ onMessage: event, onDisconnect: event, postMessage() {} })
            }
        }
    });
    const source = fs.readFileSync(require.resolve("../Extension/background.js"), "utf8");
    return vm.runInContext(source + "\n({settings, currentMessage, generatePresenceData})", context);
}

const video = {
    title: "Example", author: "Artist", duration: 120, timeLeft: 90,
    applicationType: "youtube", thumbnailUrl: "https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg",
    videoId: "abcdefghijk", videoUrl: "https://youtube.com/watch?v=abcdefghijk",
    channelUrl: "https://www.youtube.com/@artist"
};

function activity(settings, message = {}) {
    const background = loadBackground();
    Object.assign(background.settings, settings);
    Object.assign(background.currentMessage, video, message);
    return background.generatePresenceData();
}

const links = { enableTitleLink: true, enableChannelLink: true };
const watch = "https://www.youtube.com/watch?v=abcdefghijk";

test("existing users keep both buttons and no inline links", () => {
    const data = activity({});
    assert.equal(data.buttons[0].url, video.videoUrl);
    assert.equal(data.buttons[1].url, video.channelUrl);
    assert.equal(data.details_url, undefined);
    assert.equal(data.state_url, undefined);
    assert.equal(data.assets.large_url, undefined);
});

test("links work independently of buttons and omit unrelated query parameters", () => {
    const data = activity({ ...links, enableVideoButton: false, enableChannelButton: false },
        { videoId: video.videoId + "&list=private", channelUrl: video.channelUrl + "?ref=abc" });
    assert.equal(data.buttons, undefined);
    assert.equal(data.details_url, watch);
    assert.equal(data.assets.large_image, video.thumbnailUrl);
    assert.equal(data.assets.large_url, undefined);
    assert.equal(data.state_url, video.channelUrl);
});

test("music links open YouTube Music and static icons remain unlinked", () => {
    const data = activity({ ...links, useThumbnailIcon: false }, { applicationType: "youtubeMusic" });
    assert.equal(data.details_url, watch.replace("www.", "music."));
    assert.equal(data.assets.large_url, undefined);
    assert.equal(data.buttons[0].label, "Listen Along");
});

test("artist links respect the channel switch, playback source and destination checks", () => {
    const song = { applicationType: "youtubeMusic", musicArtists: "Singer",
        musicArtistUrl: "https://music.youtube.com/channel/UC9vrvNSL3xcWGSkV86REBSg" };
    const buttonOnly = activity({}, song);
    assert.equal(buttonOnly.state_url, undefined);
    assert.equal(buttonOnly.buttons[1].url, song.musicArtistUrl);
    assert.equal(activity(links, { ...song, applicationType: "youtube" }).state_url, video.channelUrl);
    for (const musicArtistUrl of ["https://example.org/channel/artist", "https://music.youtube.com/browse/MPREb_album"]) {
        const fallback = activity(links, { ...song, musicArtistUrl });
        assert.equal(fallback.state_url, video.channelUrl);
        assert.equal(fallback.buttons[1].url, video.channelUrl);
    }
    const linkOnly = activity({ ...links, enableChannelButton: false }, song);
    assert.equal(linkOnly.state_url, song.musicArtistUrl);
    assert.equal(linkOnly.buttons.length, 1);
});

test("livestream titles can be linked without linking the thumbnail", () => {
    const data = activity({ enableTitleLink: true }, { timeLeft: -1 });
    assert.equal(data.assets.large_url, undefined);
    assert.equal(data.details_url, watch);
    assert.equal(data.state_url, undefined);
    assert.equal(data.buttons[0].label, "Watch Livestream");
});

test("channel handles can end with undefined", () => {
    const channelUrl = "https://www.youtube.com/@coderundefined";
    assert.equal(activity(links, { channelUrl }).state_url, channelUrl);
    assert.equal(activity(links, { channelUrl }).buttons[1].url, channelUrl);
});

test("invalid or missing destinations are omitted from inline links", () => {
    for (const channelUrl of [null, "invalid", "https://youtube.com.evil.example/@a",
        "https://youtube.com/redirect", "https://www.youtube.com/channel/undefined",
        "https://www.youtube.com/channel/undefined/?ref=abc"]) {
        const data = activity(links, { channelUrl, videoId: null });
        assert.equal(data.state_url, undefined);
        assert.equal(data.buttons.some(button => button.label === "View Channel"), false);
        assert.equal(data.details_url, undefined);
        assert.equal(data.assets.large_url, undefined);
    }
});
