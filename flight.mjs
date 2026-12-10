import * as crypto from 'node:crypto';
import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

import {
    enc, B, hash, pub, key, sign, verify, mac, same,
    nonce, pair, privateHost, port, channel, connect, names
} from './common.mjs';

// Configuration

const [role, host, portArg = '5050', keyDirectory = 'keys', webPortArg] =
    process.argv.slice(2);

if (!['listen', 'send'].includes(role)) {
    throw new Error('Usage: node flight.mjs listen|send PRIVATE_IP [port] [keys] [dashboard port]');
}

privateHost(host);

const tcpPort = port(portArg);
const initiator = role === 'send';
const id = initiator ? 'UAV001' : 'UAV002';
const peer = initiator ? 'UAV002' : 'UAV001';
const webPort = port(webPortArg || (initiator ? '8081' : '8082'));

const PROTOCOL_VERSION = 5;
const WORLD_LIMIT = 100000;
const MAX_ALTITUDE = 45;
const NONCE_RETENTION = 120000;
const CLOCK_TOLERANCE = 30000;
const NONCE_LIMIT = 10000;
const SESSION_LIFETIME = 60000;
const SESSION_MESSAGE_LIMIT = 1000;
const SESSION_EXCHANGES = 400;
const FLIGHT_INTERVAL = 100;
const INPUT_TIMEOUT = 400;
const RECONNECT_DELAY = 1000;
const EVENT_LIMIT = 300;
const RECORDING_LIMIT = 6000;

// Identity keys

const privateKey = crypto.createPrivateKey(
    fs.readFileSync(path.join(keyDirectory, `${id}.private.pem`))
);

const trustedPublicKey = crypto.createPublicKey(
    fs.readFileSync(path.join(keyDirectory, `${peer}.public.pem`))
);

if (
    privateKey.asymmetricKeyType !== 'ed25519' ||
    trustedPublicKey.asymmetricKeyType !== 'ed25519'
) {
    throw new Error('Expected Ed25519 keys');
}

// Application state

const seenNonces = new Map();
const events = [];
const recording = [];

let layers = {};
let status = 'WAITING';
let sessionId = '';
let remote = null;
let active = false;
let stopping = false;
let lastPeer = 0;
let sessionCount = 0;
let txTotal = 0;
let rxTotal = 0;
let latency = null;

const start = Date.now();
const controls = new Set();
const allowedKeys = new Set([
    'w', 'a', 's', 'd', 'q', 'e', 'r', 'f', 'space', 'land'
]);

let inputAt = 0;
let inputOwner = '';
let inputCount = 0;

const local = {
    x: initiator ? -16 : 16,
    z: 0,
    y: 0,
    yaw: 0,
    battery: 100,
    action: 'HOLD',
    speed: 0,
    tick: 0
};

// Utilities

function pushBounded(items, value, limit) {
    items.push(value);

    if (items.length > limit) {
        items.shift();
    }
}

function delay(duration) {
    return new Promise(resolve => setTimeout(resolve, duration));
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

// Event logging and recording

function log(layer, status, message) {
    const event = {
        time: new Date().toISOString(),
        role: id,
        layer,
        status,
        message,
        session: sessionId
    };

    if (layer) {
        const previous = layers[layer];
        layers[layer] = event;

        if (previous?.status === status && previous?.message === message) {
            return;
        }
    }

    pushBounded(events, event, EVENT_LIMIT);
    console.log(JSON.stringify(event));
}

function record(uav, state) {
    pushBounded(recording, {
        time: new Date().toISOString(),
        uav,
        session: sessionId,
        ...state
    }, RECORDING_LIMIT);
}

function check(valid, layer, message) {
    const rejectionMessages = {
        1: 'Unexpected identity, peer, role or protocol version',
        3: 'Ed25519 signature or signed transcript verification failed',
        5: 'Peer key confirmation failed',
        7: 'Session identifier, lifetime or message limit rejected'
    };
    const logMessage = valid ? message : (rejectionMessages[layer] || message);

    log(layer, valid ? 'PASS' : 'REJECT', logMessage);

    if (!valid) {
        const error = new Error(logMessage);
        error.layer = layer;
        throw error;
    }
}

// Identity and freshness checks

function authenticate(message, expectedType) {
    check(
        message.type === expectedType &&
        message.from === peer &&
        message.to === id &&
        message.v === PROTOCOL_VERSION,
        1,
        'Expected identity, peer and role'
    );

    for (const [nonceValue, timestamp] of seenNonces) {
        if (Date.now() - timestamp > NONCE_RETENTION) {
            seenNonces.delete(nonceValue);
        }
    }

    check(
        Number.isSafeInteger(message.ts) &&
        Math.abs(Date.now() - message.ts) <= CLOCK_TOLERANCE &&
        typeof message.nonce === 'string' &&
        /^[a-f0-9]{48}$/.test(message.nonce) &&
        !seenNonces.has(message.nonce) &&
        seenNonces.size < NONCE_LIMIT,
        2,
        'Fresh timestamp and unused nonce'
    );

    check(verify(message, trustedPublicKey), 3, 'Peer Ed25519 signature verified');
    seenNonces.set(message.nonce, Date.now());
}

// Key agreement and derivation

function derive(ephemeralPrivateKey, encodedPeerKey, transcriptHash) {
    let sharedSecret;

    try {
        const peerPublicKey = key(encodedPeerKey);

        if (peerPublicKey.asymmetricKeyType !== 'x25519') {
            throw new Error();
        }

        sharedSecret = crypto.diffieHellman({
            privateKey: ephemeralPrivateKey,
            publicKey: peerPublicKey
        });

        if (sharedSecret.every(value => !value)) {
            throw new Error();
        }
    } catch {
        check(false, 4, 'Invalid X25519 input');
    }

    check(true, 4, 'Independent ephemeral X25519 secret derived (not logged)');

    const keys = {};

    for (const label of ['A-data', 'B-data', 'A-finish', 'B-finish']) {
        keys[label] = Buffer.from(crypto.hkdfSync(
            'sha256',
            sharedSecret,
            Buffer.from(transcriptHash, 'hex'),
            Buffer.from('UAV-7LSP/flight-v5 ' + label),
            32
        ));
    }

    sharedSecret.fill(0);
    return keys;
}

function finished(keys, transcriptHash, side) {
    return {
        type: 'FINISHED_' + side,
        proof: mac(keys[side + '-finish'], [side, transcriptHash])
    };
}

function verifyFinished(message, keys, transcriptHash, side) {
    check(
        message.type === 'FINISHED_' + side &&
        same(message.proof, finished(keys, transcriptHash, side).proof),
        5,
        'Peer ' + side + ' key confirmation verified'
    );
}

// Mutual authentication

function hello(type, ephemeralKeys, extra = {}) {
    return sign({
        type,
        from: id,
        to: peer,
        v: PROTOCOL_VERSION,
        ts: Date.now(),
        nonce: nonce(),
        ephemeral: pub(ephemeralKeys.publicKey),
        ...extra
    }, privateKey);
}

async function handshake(connection) {
    const ephemeralKeys = pair();
    let helloMessage;
    let acknowledgment;
    let keys;

    try {
        if (initiator) {
            helloMessage = hello('HELLO', ephemeralKeys);
            connection.send(helloMessage);

            acknowledgment = await connection.recv();
            authenticate(acknowledgment, 'HELLO_ACK');
            check(
                acknowledgment.helloHash === hash(helloMessage),
                3,
                'Responder bound to original HELLO'
            );
        } else {
            helloMessage = await connection.recv();

            if (
                typeof helloMessage.labCase === 'string' &&
                /^[a-f0-9]{16}-[a-z0-9-]{1,40}$/.test(helloMessage.labCase)
            ) {
                log(0, 'CASE', helloMessage.labCase);
            }

            authenticate(helloMessage, 'HELLO');
            acknowledgment = hello('HELLO_ACK', ephemeralKeys, {
                helloHash: hash(helloMessage)
            });
            connection.send(acknowledgment);
        }

        const transcriptHash = hash([helloMessage, acknowledgment]);
        const peerEphemeralKey = initiator
            ? acknowledgment.ephemeral
            : helloMessage.ephemeral;

        keys = derive(ephemeralKeys.privateKey, peerEphemeralKey, transcriptHash);

        if (initiator) {
            connection.send(finished(keys, transcriptHash, 'A'));
            verifyFinished(await connection.recv(), keys, transcriptHash, 'B');
        } else {
            const confirmation = await connection.recv();

            if (confirmation.type === 'HELLO' && seenNonces.has(confirmation.nonce)) {
                check(false, 2, 'Repeated HELLO nonce');
            }

            verifyFinished(confirmation, keys, transcriptHash, 'A');
            connection.send(finished(keys, transcriptHash, 'B'));
        }

        log(7, 'PASS', 'Fresh mutually authenticated session ' + transcriptHash.slice(0, 16));

        return {
            keys,
            t: transcriptHash,
            expires: Date.now() + SESSION_LIFETIME,
            tx: 0,
            rx: 0
        };
    } catch (error) {
        if (keys) {
            for (const sessionKey of Object.values(keys)) {
                sessionKey.fill(0);
            }
        }

        throw error;
    }
}

// Authenticated encryption

function iv(sequence) {
    const buffer = Buffer.alloc(12);
    buffer.writeBigUInt64BE(BigInt(sequence), 4);
    return buffer;
}

function seal(session, data) {
    check(
        Date.now() < session.expires && session.tx < SESSION_MESSAGE_LIMIT,
        7,
        'Send within key lifetime and message limit'
    );

    const header = {
        type: 'DATA',
        from: id,
        to: peer,
        session: session.t,
        seq: ++session.tx
    };

    const cipher = crypto.createCipheriv(
        'aes-256-gcm',
        session.keys[initiator ? 'A-data' : 'B-data'],
        iv(session.tx)
    );

    cipher.setAAD(enc(header));

    const ciphertext = Buffer.concat([
        cipher.update(enc(data)),
        cipher.final()
    ]).toString('base64');

    return {
        ...header,
        ciphertext,
        tag: cipher.getAuthTag().toString('base64')
    };
}

function open(session, packet) {
    check(
        Date.now() < session.expires && packet.session === session.t,
        7,
        'Active session and lifetime verified'
    );

    check(
        Number.isSafeInteger(packet.seq) &&
        packet.seq === session.rx + 1 &&
        packet.seq <= SESSION_MESSAGE_LIMIT,
        2,
        'Fresh receive sequence'
    );

    const { ciphertext, tag, ...header } = packet;
    let data;

    try {
        const decipher = crypto.createDecipheriv(
            'aes-256-gcm',
            session.keys[initiator ? 'B-data' : 'A-data'],
            iv(packet.seq),
            { authTagLength: 16 }
        );

        decipher.setAAD(enc(header));
        decipher.setAuthTag(B(tag));

        const plaintext = Buffer.concat([
            decipher.update(B(ciphertext)),
            decipher.final()
        ]);

        if (packet.type !== 'DATA' || packet.from !== peer || packet.to !== id) {
            throw new Error();
        }

        data = JSON.parse(plaintext.toString());
    } catch {
        check(false, 6, 'Authentication tag, header or protected payload invalid');
    }

    check(true, 6, 'Authenticated decryption before flight-state release');
    session.rx = packet.seq;
    return data;
}

// Flight simulation

function step() {
    const heldKeys = Date.now() - inputAt < INPUT_TIMEOUT && status === 'SECURE'
        ? controls
        : new Set();

    const previousAction = local.action;
    let dx = 0;
    let dz = 0;
    let dy = 0;
    let turn = 0;
    const actions = [];

    if (heldKeys.has('w')) {
        dz -= 1;
        actions.push('FORWARD');
    }
    if (heldKeys.has('s')) {
        dz += 1;
        actions.push('BACK');
    }
    if (heldKeys.has('a')) {
        dx -= 1;
        actions.push('LEFT');
    }
    if (heldKeys.has('d')) {
        dx += 1;
        actions.push('RIGHT');
    }
    if (heldKeys.has('r') || heldKeys.has('space')) {
        dy += 1;
        actions.push('ASCEND');
    }
    if (heldKeys.has('f')) {
        dy -= 1;
        actions.push('DESCEND');
    }
    if (heldKeys.has('q')) {
        turn -= 1;
        actions.push('YAW LEFT');
    }
    if (heldKeys.has('e')) {
        turn += 1;
        actions.push('YAW RIGHT');
    }
    if (heldKeys.has('land')) {
        dy = -1;
        dx = dz = 0;
        actions.splice(0, actions.length, 'LAND');
    }
    if (local.battery <= 0) {
        dy = -1;
        dx = dz = 0;
        actions.splice(0, actions.length, 'BATTERY LAND');
    }

    const airborne = local.y > 0.01 || dy > 0;
    const magnitude = Math.hypot(dx, dz) || 1;

    local.x = clamp(local.x + (airborne ? dx / magnitude * 0.85 : 0), -WORLD_LIMIT, WORLD_LIMIT);
    local.z = clamp(local.z + (airborne ? dz / magnitude * 0.85 : 0), -WORLD_LIMIT, WORLD_LIMIT);
    local.y = clamp(local.y + dy * 0.48, 0, MAX_ALTITUDE);
    local.yaw = (local.yaw + turn * 5 + 360) % 360;
    local.speed = airborne ? Math.round(Math.hypot(dx, dz) * 8.5) : 0;
    local.action = actions.join(' + ') || (local.y > 0 ? 'HOVER' : 'HOLD');

    if (airborne) {
        local.battery = Math.max(0, local.battery - 0.008);
    }

    local.tick++;

    if (previousAction !== local.action) {
        log(0, 'FLIGHT', id + ' ' + local.action);
    }

    return {
        ...local,
        battery: Math.round(local.battery * 100) / 100
    };
}

// Flight state validation

function validate(message) {
    if (
        !message ||
        message.kind !== 'virtual-flight-state' ||
        !message.state ||
        message.id !== peer
    ) {
        throw new Error('Unexpected virtual flight payload');
    }

    const state = message.state;
    const limits = [
        ['x', -WORLD_LIMIT, WORLD_LIMIT],
        ['z', -WORLD_LIMIT, WORLD_LIMIT],
        ['y', 0, MAX_ALTITUDE],
        ['yaw', 0, 360],
        ['battery', 0, 100],
        ['speed', 0, 20],
        ['tick', 0, Number.MAX_SAFE_INTEGER]
    ];

    for (const [field, min, max] of limits) {
        if (
            typeof state[field] !== 'number' ||
            !Number.isFinite(state[field]) ||
            state[field] < min ||
            state[field] > max
        ) {
            throw new Error('Invalid flight state');
        }
    }

    if (typeof state.action !== 'string' || state.action.length > 100) {
        throw new Error('Invalid flight action');
    }

    return {
        x: state.x,
        z: state.z,
        y: state.y,
        yaw: state.yaw,
        battery: state.battery,
        speed: state.speed,
        tick: state.tick,
        action: state.action
    };
}

function payload() {
    const state = step();
    record(id, state);
    return { kind: 'virtual-flight-state', id, state };
}

function receive(session, packet) {
    const state = validate(open(session, packet));
    remote = state;
    lastPeer = Date.now();
    rxTotal++;
    record(peer, state);
}

// Session lifecycle

async function session(socket) {
    const connection = channel(socket);
    let secureSession;

    layers = {};
    sessionId = '';
    status = 'AUTHENTICATING';
    remote = null;
    controls.clear();

    try {
        log(0, 'CONNECT', `TCP peer ${socket.remoteAddress}:${socket.remotePort}`);
        secureSession = await handshake(connection);
        sessionId = secureSession.t;
        sessionCount++;
        status = 'SECURE';
        log(0, 'SECURE', 'Virtual flight link authenticated');

        for (let index = 0; index < SESSION_EXCHANGES && !stopping; index++) {
            const startedAt = Date.now();

            if (initiator) {
                connection.send(seal(secureSession, payload()));
                txTotal++;
                receive(secureSession, await connection.recv());
                latency = Date.now() - startedAt;
                await delay(Math.max(0, FLIGHT_INTERVAL - latency));
            } else {
                receive(secureSession, await connection.recv());
                connection.send(seal(secureSession, payload()));
                txTotal++;
            }
        }

        log(7, 'ROTATE', 'Retire traffic keys; next session requires fresh mutual authentication');
        connection.end();
        status = 'REKEYING';
    } catch (error) {
        status = 'DISCONNECTED';
        log(0, 'CLOSED', error.message);
        connection.destroy();
    } finally {
        controls.clear();
        remote = null;

        if (secureSession) {
            for (const sessionKey of Object.values(secureSession.keys)) {
                sessionKey.fill(0);
            }
        }
    }
}

// Dashboard state

function view() {
    return {
        id,
        peer,
        status,
        worldLimit: WORLD_LIMIT,
        local: { ...local },
        remote,
        lastPeer,
        sessionId,
        sessionCount,
        txTotal,
        rxTotal,
        latency,
        layers,
        names,
        events: events.slice(-90),
        recording: recording.slice(-120),
        recordCount: recording.length,
        input: {
            keys: [...controls],
            age: inputAt ? Date.now() - inputAt : null,
            count: inputCount,
            enabled: status === 'SECURE'
        },
        elapsed: Math.floor((Date.now() - start) / 1000)
    };
}

// Local validation fixtures (no network listeners or live traffic).
if (process.argv[7] === '--local-validation') {
    if (host !== '127.0.0.1') throw new Error('Local validation requires loopback');
    const results = [];
    const fixtures = [
        [4, () => derive(pair().privateKey, pub(crypto.generateKeyPairSync('ed25519').publicKey), '00'.repeat(32))],
        [7, () => open({ expires: Date.now() + 1000, t: 'current-session', rx: 0 }, { session: 'retired-session', seq: 1 })]
    ];
    for (const [layer, fixture] of fixtures) {
        try { fixture(); results.push({ layer, pass: false }); }
        catch (error) { results.push({ layer, pass: error.layer === layer, message: layers[layer]?.message || error.message }); }
    }
    console.log(JSON.stringify({ kind: 'local-validation', results }));
    process.exit(results.every(result => result.pass) ? 0 : 1);
}

// Local HTTP server

const token = crypto.randomBytes(24).toString('hex');
const html = fs.readFileSync(
    new URL('./flight.html', import.meta.url),
    'utf8'
).replace('__CONTROL_TOKEN__', token);

async function handleInput(req, res) {
    if (req.headers['x-flight-token'] !== token) {
        res.writeHead(403).end();
        return;
    }

    try {
        let body = '';

        for await (const chunk of req) {
            body += chunk;

            if (body.length > 1024) {
                throw new Error();
            }
        }

        const input = JSON.parse(body);

        if (
            !Array.isArray(input.keys) ||
            input.keys.length > 10 ||
            input.keys.some(key => !allowedKeys.has(key))
        ) {
            throw new Error();
        }

        const owner = typeof input.client === 'string' &&
            /^[a-zA-Z0-9-]{1,80}$/.test(input.client)
            ? input.client
            : 'legacy';

        if (inputOwner && owner !== inputOwner && Date.now() - inputAt < INPUT_TIMEOUT) {
            res.writeHead(409).end();
            return;
        }

        inputOwner = owner;
        controls.clear();

        for (const key of input.keys) {
            controls.add(key);
        }

        inputAt = Date.now();
        inputCount++;
        res.writeHead(204).end();
    } catch {
        res.writeHead(400).end();
    }
}

const webServer = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"
    );

    if (
        req.headers.host !== `127.0.0.1:${webPort}` &&
        req.headers.host !== `localhost:${webPort}`
    ) {
        res.writeHead(403).end();
        return;
    }

    if (req.method === 'GET' && req.url === '/') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(html);
    } else if (req.method === 'GET' && req.url === '/state') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(view()));
    } else if (req.method === 'GET' && req.url === '/recording') {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${id}-flight-recording.json"`);
        res.end(JSON.stringify({ id, peer, events, recording }, null, 2));
    } else if (req.method === 'POST' && req.url === '/input') {
        await handleInput(req, res);
    } else {
        res.writeHead(404).end();
    }
});

webServer.listen(webPort, '127.0.0.1', () => {
    console.log(`Flight simulator: http://127.0.0.1:${webPort}`);
});

// TCP transport

async function startSender() {
    while (!stopping) {
        try {
            await session(await connect(host, tcpPort));
        } catch (error) {
            status = 'DISCONNECTED';
            log(0, 'CLOSED', error.message);
        }

        await delay(RECONNECT_DELAY);
    }
}

function startReceiver() {
    net.createServer(socket => {
        if (active) {
            socket.destroy();
            return;
        }

        active = true;
        session(socket).finally(() => {
            active = false;
        });
    }).listen(tcpPort, host, () => {
        log(0, 'LISTEN', `${host}:${tcpPort}`);
    });
}

if (initiator) {
    startSender();
} else {
    startReceiver();
}
