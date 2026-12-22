const test = require("node:test");
const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { encode, decode } = require("discord-rpc/src/transports/ipc");

test("patch-package upgrades pipe-only installs and reproduces the same clean install", t => {
    const cwd = fs.mkdtempSync(join(tmpdir(), "ytdp-ipc-"));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    const rpc = join(cwd, "node_modules", "discord-rpc");
    const ipc = join(rpc, "src", "transports", "ipc.js");
    fs.mkdirSync(join(rpc, "src", "transports"), { recursive: true });
    fs.writeFileSync(join(cwd, "package.json"), "{}");
    fs.copyFileSync(require.resolve("discord-rpc/package.json"), join(rpc, "package.json"));
    fs.copyFileSync(require.resolve("discord-rpc/src/transports/ipc"), ipc);
    const source = () => fs.readFileSync(ipc, "utf8").replaceAll("\r\n", "\n");
    const expected = source();
    const patch = (...args) => execFileSync(process.execPath,
        [require.resolve("patch-package"), "--error-on-fail", ...args], { cwd });

    // Undo only the decoder change to recreate an installation with the original pipe patch.
    const patches = join(__dirname, "../patches");
    const decoder = "discord-rpc+4.0.1+002+ipc-frames.patch";
    fs.mkdirSync(join(cwd, "patches"));
    fs.copyFileSync(join(patches, decoder), join(cwd, "patches", decoder));
    patch("--reverse");
    assert.match(source(), /getIPCAtIndex/);
    assert.match(source(), /const working =/);
    fs.cpSync(patches, join(cwd, "patches"), { recursive: true });
    patch();
    assert.equal(source(), expected);

    patch("--reverse");
    assert.doesNotMatch(source(), /getIPCAtIndex/);
    patch();
    assert.equal(source(), expected);
});

test("interleaved Discord clients decode their own READY frames", () => {
    const a = new PassThrough();
    const b = new PassThrough();
    const ready = id => encode(1, { evt: "READY", data: { user: { id } } });
    const packet = ready("alice");
    const received = [];
    const read = socket => decode(socket, ({ data }) => received.push([socket === a ? "a" : "b", data.data.user.id]));

    a.write(packet.subarray(0, 20));
    read(a);
    b.write(ready("bob"));
    read(b);
    a.write(packet.subarray(20));
    read(a);
    assert.deepEqual(received, [["b", "bob"], ["a", "alice"]]);
});

test("fragmented headers and UTF-8 payloads preserve the next frame", () => {
    const socket = new PassThrough();
    const first = encode(1, { name: "🎵" });
    const split = first.indexOf("🎵") + 1;
    const received = [];
    for (const chunk of [
        first.subarray(0, 3),
        first.subarray(3, split),
        Buffer.concat([first.subarray(split), encode(3, { ping: true })])
    ]) {
        socket.write(chunk);
        decode(socket, frame => received.push(frame));
    }
    assert.deepEqual(received, [
        { op: 1, data: { name: "🎵" } },
        { op: 3, data: { ping: true } }
    ]);
});
