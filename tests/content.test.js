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

for (const source of ["oEmbed", "page fallback"]) {
    test(`delayed ${source} data only publishes for the same playing video`, async () => {
        let poll, state = 1, videoId = "abcdefghijk";
        const requests = [];
        const sent = [];
        const player = {
            getPlayerState: () => state,
            getVideoUrl: () => "https://www.youtube.com/watch?v=" + videoId,
            getDuration: () => 180,
            getCurrentTime: () => 60,
            querySelector: selector => selector.includes("ytp-title-link") ? { innerText: "Page title" } : null
        };
        runInNewContext(content, {
            document: {
                getElementById: () => player,
                querySelector: selector => selector.includes("#upload-info") ? { innerText: "Channel" } : null
            },
            window: {
                location: { href: player.getVideoUrl() },
                dispatchEvent: event => sent.push({ ...event.detail })
            },
            CustomEvent: class { constructor(type, options) { this.detail = options.detail; } },
            setInterval(fn) { poll = fn; },
            fetch: url => new Promise(respond => requests.push({ url, respond }))
        });

        async function finishRequest() {
            requests.shift().respond({ ok: source === "oEmbed", json: async () => ({ title: "API title", author_name: "Channel" }) });
            await new Promise(resolve => setImmediate(resolve));
        }

        poll();
        state = 2;
        await finishRequest();
        assert.deepEqual(sent, []);

        state = 1;
        poll();
        videoId = "12345678901";
        await finishRequest();
        assert.deepEqual(sent, []);

        videoId += "&list=playlist";
        poll();
        videoId = "12345678901#t=60";
        poll();
        await finishRequest();
        assert.equal(sent.length, 1);
        assert.equal(sent[0].title, source === "oEmbed" ? "API title" : "Page title");
        assert.equal(sent[0].videoId, "12345678901");
        assert.equal(sent[0].thumbnailUrl, "https://i.ytimg.com/vi/12345678901/mqdefault.jpg");
        assert.ok(requests[0].url.endsWith("v%3D12345678901&format=json"));
        await finishRequest();
        assert.equal(sent.length, 2);
    });
}
