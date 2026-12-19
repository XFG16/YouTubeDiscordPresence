const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");

const content = readFileSync(require.resolve("../Extension/content.js"), "utf8");

test("Music sends available exclusion fields without looking up a missing video ID", () => {
    let poll;
    const sent = [];
    const player = {
        getPlayerState: () => 1,
        getVideoUrl: () => "https://music.youtube.com/",
        querySelector: () => null
    };
    runInNewContext(content, {
        document: { getElementById: () => player, querySelector: () => null },
        navigator: { mediaSession: { metadata: { title: "Track", artist: "Private artist" } } },
        window: {
            location: { href: player.getVideoUrl() },
            dispatchEvent: event => sent.push({ ...event.detail })
        },
        CustomEvent: class { constructor(type, options) { this.detail = options.detail; } },
        setInterval(fn) { poll = fn; }
    });
    poll();
    assert.deepEqual(sent, [{
        applicationType: "youtubeMusic", videoId: null, musicTitle: "Track", musicArtists: "Private artist"
    }]);
});
