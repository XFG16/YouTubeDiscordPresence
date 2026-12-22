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
        onMessage: { addListener(fn) { fn({ nativeVersion: "1.8.0" }); fn({ discordAccounts: [] }); } },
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
        URL,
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

test("Music keeps the artist name when linking to the uploader and respects both switches", () => {
    const app = startBackground({ youtubeMusicStatus: "artist", enableChannelLink: true });
    const channelUrl = "https://www.youtube.com/@label";
    app.play({ channelUrl });
    app.tick();
    assert.equal(app.sent[0].presenceData.state_url, channelUrl);

    app.play({ channelUrl, musicArtists: "Singer", timeLeft: 119 });
    app.tick();
    const song = app.sent[1].presenceData;
    assert.equal(song.state, "Singer");
    assert.equal(song.state_url, channelUrl);
    assert.equal(song.buttons[1].url, channelUrl);

    app.play({ channelUrl, musicArtists: "Label", timeLeft: 118 });
    app.tick();
    assert.equal(app.sent[2].presenceData.state_url, channelUrl);
    app.setSetting("enableChannelLink", false);
    app.play({ channelUrl, musicArtists: "Label", timeLeft: 117 });
    app.tick();
    assert.equal(app.sent[3].presenceData.state_url, undefined);
    assert.equal(app.sent[3].presenceData.buttons[1].url, channelUrl);
    app.setSetting("enableChannelButton", false);
    app.play({ channelUrl, musicArtists: "Label", timeLeft: 116 });
    app.tick();
    assert.equal(app.sent[4].presenceData.buttons.length, 1);
});

test("a late Music artist link updates both the name and View Channel", () => {
    const app = startBackground({ enableChannelLink: true });
    const song = { musicArtists: "BTS", author: "HYBE LABELS", channelUrl: "https://www.youtube.com/@HYBELABELS" };
    const musicArtistUrl = "https://music.youtube.com/channel/UC9vrvNSL3xcWGSkV86REBSg";
    app.play(song);
    app.tick();
    app.play({ ...song, musicArtistUrl, timeLeft: 119 });
    app.tick();
    app.play({ ...song, timeLeft: 118 });
    app.tick();
    assert.deepEqual(app.sent.map(message => message.presenceData.state_url), [song.channelUrl, musicArtistUrl, song.channelUrl]);
    assert.equal(app.sent[1].presenceData.state, "by BTS");
    for (const { presenceData } of app.sent) {
        const button = presenceData.buttons.find(button => button.label === "View Channel");
        assert.equal(button?.url, presenceData.state_url);
    }
});

test("late album metadata replaces the title in Discord hover text during playback", () => {
    const app = startBackground();
    app.play({ album: null });
    app.tick();
    app.play({ album: "Album", timeLeft: 119 });
    app.tick();
    assert.deepEqual(app.sent.map(message => message.presenceData.assets.large_text), ["Track", "Album"]);
});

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

test("video URL exclusions ignore player URL parameters and fragments", () => {
    const app = startBackground({ enableExclusions: true, videoExclusionsList: ["https://youtu.be/abcdefghijk"] });
    for (const suffix of ["", "&list=playlist", "#t=60", "?feature=share"]) {
        app.play({ applicationType: "youtube", videoId: "abcdefghijk" + suffix });
        app.tick();
        assert.equal(app.sent.length, 0, suffix);
    }
    app.play({ applicationType: "youtube", videoId: "12345678901#t=60" });
    app.tick();
    assert.equal(app.sent.length, 1);
});

test("video filters preserve leading v and accept shared YouTube URL formats", () => {
    const videoId = "vabcdefghij";
    for (const link of [
        "https://youtu.be/vabcdefghij?si=share",
        "https://music.youtube.com/watch?list=playlist&v=vabcdefghij#t=10",
        "youtube.com/shorts/vabcdefghij",
        "https://www.youtube.com/live/vabcdefghij",
        "https://www.youtube.com/embed/vabcdefghij"
    ]) {
        const app = startBackground({ enableExclusions: true, videoExclusionsList: [link] });
        app.play({ videoId });
        app.tick();
        assert.equal(app.sent.length, 0, link);
    }
    const allowed = startBackground({ enableInclusions: true, videoInclusionsList: ["youtu.be/vabcdefghij"] });
    allowed.play({ videoId: videoId + "&list=playlist" });
    allowed.tick();
    assert.equal(allowed.sent[0]?.jsVideoUrl, "https://youtube.com/watch?v=" + videoId);
});

for (const link of [
    "https://www.youtube.com:443/watch?v=abcdefghijk",
    "youtube.com./watch?v=abcdefghijk",
    "https://www.youtube.com/watch?v=abcdefghijk?si=test",
    "https://youtu.be./abcdefghijk"
]) {
    test(`video exclusions and inclusions recognize ${link}`, () => {
        const blocked = startBackground({ enableExclusions: true, videoExclusionsList: [link] });
        blocked.play();
        blocked.tick();
        assert.equal(blocked.sent.length, 0);

        const allowed = startBackground({ enableInclusions: true, videoInclusionsList: [link] });
        allowed.play();
        allowed.tick();
        assert.equal(allowed.sent.length, 1);
    });
}

test("invalid links and unrelated hosts cannot match by video ID", () => {
    const app = startBackground({ enableInclusions: true, videoInclusionsList: [
        "A title with spaces",
        "https://youtube.com:bad/watch?v=abcdefghijk",
        "https://notyoutube.com/watch?v=abcdefghijk",
        "https://youtube.com.example.org/watch?v=abcdefghijk",
        "https://youtu.be@example.org/abcdefghijk"
    ] });
    app.play();
    app.tick();
    assert.equal(app.sent.length, 0);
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
    for (const suffix of ["&list=playlist", "#t=60", "?feature=share", ""]) {
        app.play({ musicArtists: null, videoId: "abcdefghijk" + suffix });
        app.tick();
        assert.equal(app.sent.length, 2, suffix);
    }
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

test("a growing stream keeps a finite countdown at the live edge", () => {
    const app = startBackground();
    for (let i = 0; i <= 30; i++) {
        app.play({ duration: 3600 + i, timeLeft: 2 });
        const now = app.tick();
        const { start, end } = app.sent.at(-1).presenceData.timestamps;
        assert.ok(end > now);
        assert.equal(start, app.sent[0].presenceData.timestamps.start);
    }
    assert.ok(app.sent.length < 31);
});

test("a growing stream refreshes on drift or earlier expiry", () => {
    for (const timeLeft of [1, 30]) {
        const app = startBackground();
        app.play({ duration: 3600, timeLeft });
        app.tick();
        app.play({ duration: 3601, timeLeft });
        app.tick();
        assert.equal(app.sent.length, timeLeft === 1 ? 2 : 1);
        app.play({ duration: 3602, timeLeft });
        const now = app.tick();
        assert.equal(app.sent.at(-1).presenceData.timestamps.end, now + timeLeft * 1000);
    }
});

test("a paused stream never refreshes its timer from the last playback sample", () => {
    for (const delay of [500, 1000]) {
        const app = startBackground();
        app.play({ duration: 3600, timeLeft: 1.5 });
        app.tick();
        app.play({ duration: 3601, timeLeft: 1.5 });
        app.tick(delay);
        app.tick();
        assert.equal(app.sent.length, 1);
        app.tick(2000 - delay);
        assert.equal(app.sent[1].presenceData, "#*IDLE*#");
    }
});

test("a normal countdown through zero sends only one update", () => {
    const app = startBackground();
    for (let timeLeft = 10; timeLeft >= 0; timeLeft--) {
        app.play({ timeLeft });
        app.tick();
    }
    assert.equal(app.sent.length, 1);
});

test("elapsed live timers stay stable and switch back to a finite end at zero", () => {
    const app = startBackground();
    app.play({ duration: 360000, timeLeft: 0 });
    app.tick();
    for (let i = 0; i < 5; i++) {
        app.play({ duration: null, timeLeft: -1 });
        app.tick();
    }
    app.play({ duration: 360000, timeLeft: 0 });
    const now = app.tick();
    assert.equal(app.sent.length, 3);
    assert.ok(app.sent[0].presenceData.timestamps.end);
    assert.equal(app.sent[1].presenceData.timestamps.end, undefined);
    assert.equal(app.sent[2].presenceData.timestamps.end, now);
});
