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

test("Music tracks album and artist links as the player layout changes", async () => {
    let poll, albumLink = null, artistLink = null;
    const album = "First Band On The Moon";
    const artistUrl = "https://music.youtube.com/channel/UC8Qd_AQogYoq1Fqy0YaJ06g";
    const artistUrls = [];
    const albums = [];
    const metadata = { album: "" };
    const byline = {
        textContent: "The Cardigans",
        querySelector: selector => selector.includes("browse/MPRE") ? albumLink : artistLink
    };
    const player = {
        getPlayerState: () => 1,
        getVideoUrl: () => "https://music.youtube.com/watch?v=MX5DhzuwLfc",
        getDuration: () => 230,
        getCurrentTime: () => 10,
        querySelector: () => null
    };
    runInNewContext(content, {
        document: {
            getElementById: () => player,
            querySelector: selector => selector.includes(".byline") ? byline : null
        },
        navigator: { mediaSession: { metadata } },
        window: {
            location: { href: player.getVideoUrl() },
            dispatchEvent(event) {
                albums.push(event.detail.album);
                artistUrls.push(event.detail.musicArtistUrl);
            }
        },
        CustomEvent: class { constructor(type, options) { this.detail = options.detail; } },
        setInterval(fn) { poll = fn; },
        fetch: async () => ({ ok: true, json: async () => ({ title: "Step On Me", author_name: "The Cardigans" }) })
    });

    async function sample() {
        poll();
        await new Promise(resolve => setImmediate(resolve));
    }

    await sample();
    metadata.album = album;
    await sample();
    byline.textContent = "The Cardigans • First Band On The Moon • 1996";
    artistLink = { textContent: "The Cardigans", href: artistUrl };
    albumLink = { textContent: album };
    metadata.album = "Previous album";
    await sample();
    albumLink = null;
    metadata.album = "";
    await sample();
    byline.textContent = "The Cardigans & Another Artist";
    await sample();
    assert.deepEqual(albums, [null, album, album, album, null]);
    assert.deepEqual(artistUrls, [null, null, artistUrl, artistUrl, null]);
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
