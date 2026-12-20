const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");

const background = readFileSync(require.resolve("../Extension/background.js"), "utf8");

function startBackground(settings = {}) {
    const sent = [];
    let receive, change, tick, now = 1000000;
    const ignore = () => {};
    const unused = { addListener: ignore };
    const port = {
        onMessage: { addListener(fn) { fn({ nativeVersion: "1.7.0" }); fn({ discordAccounts: [] }); } },
        onDisconnect: unused,
        postMessage(message) { if (message.presenceData) sent.push(message); }
    };
    const chrome = {
        storage: {
            local: { get: (_, cb) => cb({ discordAccountId: "A" }), set: ignore },
            sync: { get: (_, cb) => cb(settings), set: ignore },
            onChanged: { addListener(fn) { change = fn; } }
        },
        runtime: {
            connectNative: () => port,
            onMessage: { addListener(fn) { receive = fn; } },
            onStartup: unused, onInstalled: unused, onUpdateAvailable: unused
        },
        tabs: { onRemoved: unused }
    };
    runInNewContext(background, {
        chrome,
        setTimeout: ignore,
        Date: class extends Date {
            constructor() { super(now); }
            static now() { return now; }
        },
        setInterval(fn, delay) { if (delay === 1000) tick = fn; }
    });
    return {
        sent,
        play(fields = {}, id = 1) {
            receive({
                messageType: "UPDATE_PRESENCE_DATA", applicationType: "youtubeMusic",
                title: "Track", author: "Label", videoId: "abcdefghijk",
                duration: 180, timeLeft: 120, ...fields
            }, { tab: { id } }, ignore);
        },
        switchAccount() { change({ discordAccountId: { newValue: "B" } }, "local"); },
        setSetting(key, newValue) { change({ [key]: { newValue } }, "sync"); },
        tick(elapsed = 1000) { now += elapsed; tick(); return now; }
    };
}

test("disabling a tab or app prevents replay on a new account", () => {
    for (const [key, value, applicationType] of [
        ["tabEnabledList", { 1: false }, "youtubeMusic"],
        ["enableYouTubeMusic", false, "youtubeMusic"],
        ["enableYouTube", false, "youtube"]
    ]) {
        const app = startBackground();
        app.play({ applicationType });
        app.tick(300);
        app.setSetting(key, value);
        app.switchAccount();
        app.play({ applicationType });
        app.tick();
        assert.equal(app.sent[0].discordAccountId, "A");
        assert.equal(app.sent[1].presenceData, "#*IDLE*#");
        assert.equal(app.sent.length, 2);
    }
});

test("late artist exclusion clears the active track before an account switch", () => {
    const app = startBackground({ enableExclusions: true, videoExclusionsList: ["Artist"] });
    app.play();
    app.tick();
    assert.equal(app.sent[0].discordAccountId, "A");
    app.play({ musicArtists: "Artist" });
    assert.equal(app.sent[1]?.presenceData, "#*IDLE*#");
    app.switchAccount();
    for (const videoId of [null, "", "partial"]) {
        app.play({ musicArtists: null, videoId });
        app.tick();
        assert.equal(app.sent.length, 2);
    }
    app.play({ musicArtists: null, videoId: "abcdefghijk&list=playlist" });
    app.tick();
    app.play({ musicArtists: null });
    app.tick();
    assert.equal(app.sent.length, 2);
    app.play({ title: "Next", videoId: "12345678901" });
    app.tick();
    assert.equal(app.sent[2].discordAccountId, "B");
    assert.equal(app.sent[2].presenceData.details, "Next");
});

test("late exclusions without a usable ID stop playback only on the matching tab", () => {
    for (const videoId of [null, "", "partial"]) {
        const app = startBackground({ enableExclusions: true, keywordExclusionsList: ["private"] });
        app.play();
        app.tick(300);
        app.play({ videoId, musicArtists: "Private artist" }, 2);
        assert.equal(app.sent.length, 1);
        app.play({ videoId, title: undefined, author: undefined, musicArtists: "Private artist" });
        assert.equal(app.sent[1]?.presenceData, "#*IDLE*#");
        app.switchAccount();
        app.play();
        app.tick();
        assert.equal(app.sent.length, 2);
        app.play({ musicArtists: "Allowed" });
        app.tick();
        assert.equal(app.sent[2].discordAccountId, "B");
    }
});

test("missing music fields stay excluded until corrected or the filter changes", () => {
    const app = startBackground({ enableExclusions: true, videoExclusionsList: ["Private", "Artist"] });
    app.play({ musicTitle: "Private", musicArtists: "Artist" });
    app.play({ musicTitle: null, musicArtists: "Other" });
    app.tick();
    assert.equal(app.sent.length, 0);
    app.play({ musicTitle: "Allowed", musicArtists: "Other" });
    app.tick();
    assert.equal(app.sent.length, 1);
    app.play({ musicArtists: "Artist" });
    app.setSetting("videoExclusionsList", []);
    app.play({ musicArtists: null });
    app.tick();
    assert.equal(app.sent.at(-1).presenceData.details, "Track");
});

test("an excluded title cancels a track before the first publish", () => {
    const app = startBackground({ enableExclusions: true, keywordExclusionsList: ["private"] });
    app.play();
    app.play({ musicTitle: "Private" });
    app.tick();
    assert.equal(app.sent.length, 0);
});

test("only the active tab can clear its presence and release the tab lock", () => {
    const app = startBackground({ enableExclusions: true, keywordExclusionsList: ["private"] });
    app.play();
    app.play({ musicTitle: "Private" }, 2);
    app.tick();
    assert.equal(app.sent[0].presenceData.details, "Track");
    app.play({ musicTitle: "Private" });
    app.play({ musicTitle: null }, 2);
    app.tick();
    assert.equal(app.sent.at(-1).presenceData, "#*IDLE*#");
    app.play({ title: "New track", videoId: "12345678901" }, 2);
    app.tick();
    assert.equal(app.sent.at(-1).presenceData.details, "New track");
});
