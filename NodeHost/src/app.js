const { version } = require("./version.json");
const rpc = require("discord-rpc");
const IPCTransport = require("discord-rpc/src/transports/ipc");

const YT_APP_ID = "847682519214456862";
const YT_MUSIC_APP_ID = "1064295774592180254";
const IDLE_MESSAGE = "#*IDLE*#";

const clients = new Map();
const connecting = new Map();
let applicationId = YT_APP_ID;
let presenceData = null;
let discordAccountId = "";
let clearingPresence = Promise.resolve();
let switching = false;

function sendNativeMessage(message) {
    const payload = Buffer.from(JSON.stringify(message));
    const header = Buffer.alloc(4);
    header.writeUInt32LE(payload.length);
    process.stdout.write(Buffer.concat([header, payload]));
}

function log(success, message) {
    sendNativeMessage({ data: `${success ? "0_SUCCESS" : "1_CLIENT_ERROR"}: ${message}` });
}

function sendDiscordAccounts() {
    const accounts = new Map();
    for (const { client } of clients.values()) {
        const user = client.user;
        if (!user?.id || !user.username) continue;
        const name = user.discriminator && user.discriminator !== "0"
            ? `${user.username}#${user.discriminator}`
            : user.username;
        accounts.set(user.id, { id: user.id, name });
    }
    sendNativeMessage({ discordAccounts: [...accounts.values()] });
}

function activityFor(client) {
    return !discordAccountId || client.user?.id === discordAccountId ? presenceData : null;
}

async function queuePresence(entry, activity) {
    if (activity) await clearingPresence;
    entry.pending = entry.pending.then(() => applyPresence(entry, activity));
    return entry.pending;
}

async function applyPresence(entry, activity) {
    if (clients.get(entry.pipeIndex) !== entry) return;
    if (activity && activity !== activityFor(entry.client)) return;
    if (!activity && !entry.hasPresence) return;

    let timeout;
    try {
        await Promise.race([
            entry.client.request("SET_ACTIVITY", { pid: process.pid, activity }),
            new Promise((resolve, reject) => {
                timeout = setTimeout(() => reject(new Error("Discord did not acknowledge activity")), 5000);
            })
        ]);
        entry.hasPresence = Boolean(activity);
    } catch (error) {
        log(false, `PRESENCE_UPDATING_ERROR: Pipe ${entry.pipeIndex}: ${error}`);
        if (clients.get(entry.pipeIndex) === entry) {
            entry.client.transport.socket.destroy();
        }
    } finally {
        clearTimeout(timeout);
    }
}

function refreshPresence() {
    const selected = [];
    const clearing = [];
    for (const entry of clients.values()) {
        if (activityFor(entry.client)) selected.push(entry);
        else clearing.push(queuePresence(entry, null));
    }
    clearingPresence = Promise.all(clearing);
    for (const entry of selected) queuePresence(entry, presenceData);
}

async function closeClient(client) {
    let timeout;
    try {
        await Promise.race([
            client.destroy(),
            new Promise((resolve, reject) => {
                timeout = setTimeout(() => reject(new Error("Discord did not close")), 1000);
            })
        ]);
    } catch {
        client.transport.socket.destroy();
    } finally {
        clearTimeout(timeout);
    }
}

function discoverAndConnect() {
    if (switching) return;
    for (let pipeIndex = 0; pipeIndex < 10; pipeIndex++) {
        if (clients.has(pipeIndex) || connecting.has(pipeIndex)) continue;
        connectPipe(pipeIndex);
    }
}

async function connectPipe(pipeIndex) {
    const client = new rpc.Client({ transport: "ipc", pipeIndex });
    connecting.set(pipeIndex, client);
    client.once("disconnected", () => {
        if (connecting.get(pipeIndex) === client) connecting.delete(pipeIndex);
        if (clients.get(pipeIndex)?.client !== client) return;
        clients.delete(pipeIndex);
        sendDiscordAccounts();
    });
    try {
        await client.login({ clientId: applicationId });
    } catch {
        if (connecting.get(pipeIndex) === client) connecting.delete(pipeIndex);
        if (client.transport.socket) closeClient(client);
        return;
    }

    if (connecting.get(pipeIndex) !== client) {
        closeClient(client);
        return;
    }
    connecting.delete(pipeIndex);
    const entry = { client, pipeIndex, hasPresence: false, pending: Promise.resolve() };
    clients.set(pipeIndex, entry);
    client.on("connected", () => {
        if (switching || clients.get(pipeIndex) !== entry) return;
        sendDiscordAccounts();
        queuePresence(entry, activityFor(client));
    });
    sendDiscordAccounts();
    queuePresence(entry, activityFor(client));
}

async function handleExtensionPayload(message) {
    if (!message.presenceData) return;

    const idle = message.presenceData === IDLE_MESSAGE;
    const nextApplicationId = message.jsApplicationType
        ? (message.jsApplicationType === "youtubeMusic" ? YT_MUSIC_APP_ID : YT_APP_ID)
        : applicationId;
    const changeApp = !idle && nextApplicationId !== applicationId;
    if (!idle) {
        applicationId = nextApplicationId;
        discordAccountId = message.discordAccountId || "";
    }
    presenceData = idle ? null : message.presenceData;
    if (switching) return;
    if (changeApp) {
        switching = true;
        connecting.clear();
        const oldClients = [...clients.values()];
        await Promise.all(oldClients.map(entry => queuePresence(entry, null)));
        clients.clear();
        sendDiscordAccounts();
        await Promise.all(oldClients.map(({ client }) => closeClient(client)));
        switching = false;
        discoverAndConnect();
        return;
    }
    refreshPresence();
}

if (!IPCTransport.prototype.connect.toString().includes("getIPCAtIndex")) {
    log(false, "FATAL_RUNTIME_ERROR: The 'discord-rpc' package is not patched. Run 'npx patch-package' in the NodeHost directory.");
}

let pending = Buffer.alloc(0);
process.stdin.on("data", chunk => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 4) {
        const end = 4 + pending.readUInt32LE();
        if (pending.length < end) break;
        const payload = pending.subarray(4, end);
        pending = pending.subarray(end);
        try {
            const message = JSON.parse(payload);
            if (message.getNativeVersion) {
                // Version and capability replies do not depend on Discord connections.
                sendNativeMessage({ nativeVersion: version });
                sendDiscordAccounts();
            } else {
                handleExtensionPayload(message).catch(error => log(false, `FATAL_RUNTIME_ERROR: ${error}`));
            }
        } catch (error) {
            log(false, `FATAL_RUNTIME_ERROR: ${error}`);
        }
    }
});

discoverAndConnect();
const discoveryInterval = setInterval(discoverAndConnect, 10000);
process.stdin.on("end", async () => {
    clearInterval(discoveryInterval);
    connecting.clear();
    if (!switching) await Promise.all([...clients.values()].map(({ client }) => closeClient(client)));
    process.exit(0);
});
