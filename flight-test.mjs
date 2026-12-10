
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'uav-flight-')
);

const children = [];

const MAX_RETRIES = 100;
const RETRY_INTERVAL = 100;
const INPUT_INTERVAL = 100;
const CLEANUP_DELAY = 150;
const REQUIRED_PORTS = 5;

// Test utilities

function sleep(duration) {
    return new Promise(resolve => setTimeout(resolve, duration));
}

function reservePort() {
    return new Promise(resolve => {
        const server = net.createServer();

        server.listen(0, '127.0.0.1', () => {
            const port = server.address().port;

            server.close(() => resolve(port));
        });
    });
}

async function allocatePorts(count) {
    const ports = [];

    while (ports.length < count) {
        const port = await reservePort();

        if (!ports.includes(port)) {
            ports.push(port);
        }
    }

    return ports;
}

function launch(file, args) {
    const child = spawn(
        process.execPath,
        [
            path.join(root, file),
            ...args.map(String)
        ],
        {
            cwd: tempDirectory,
            stdio: ['ignore', 'pipe', 'pipe']
        }
    );

    child.stdout.resume();
    child.stderr.resume();

    children.push(child);

    return child;
}

async function until(condition) {
    let lastError;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        try {
            const result = await condition();

            if (result) {
                return result;
            }
        } catch (error) {
            lastError = error;
        }

        await sleep(RETRY_INTERVAL);
    }

    throw new Error(
        `Condition timed out ${lastError || ''}`
    );
}

// HTTP requests

function localUrl(port, endpoint = '/') {
    return `http://127.0.0.1:${port}${endpoint}`;
}

async function getState(port) {
    const response = await fetch(
        localUrl(port, '/state')
    );

    return response.json();
}

async function getHtml(port) {
    const response = await fetch(
        localUrl(port)
    );

    return response.text();
}

async function sendInput(port, keys) {
    const html = await getHtml(port);

    const token = html.match(
        /const token='([a-f0-9]+)'/
    )[1];

    const response = await fetch(
        localUrl(port, '/input'),
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-flight-token': token
            },
            body: JSON.stringify({ keys })
        }
    );

    assert.equal(response.status, 204);
}

// Identity setup

async function generateIdentities() {
    const identities = ['UAV001', 'UAV002'];

    for (const identity of identities) {
        const child = launch(
            'identity.mjs',
            [identity, 'keys']
        );

        const exitCode = await new Promise(resolve => {
            child.on('exit', resolve);
        });

        assert.equal(exitCode, 0);
    }
}

// Connection verification

async function verifyConnection(senderPort, receiverPort) {
    await until(async () => {
        const sender = await getState(senderPort);
        const receiver = await getState(receiverPort);

        const allLayersPassed =
            Object.keys(sender.layers).length === 7 &&
            Object.values(sender.layers).every(
                layer => layer.status === 'PASS'
            );

        return (
            sender.status === 'SECURE' &&
            sender.remote &&
            receiver.remote &&
            allLayersPassed
        );
    });

    console.log(
        'PASS: independent processes, TCP, all seven layers and bidirectional flight state'
    );
}

// Flight controls

async function verifyMovement(senderPort, receiverPort) {
    for (let index = 0; index < 8; index++) {
        await sendInput(senderPort, ['r', 'd']);
        await sendInput(receiverPort, ['r', 'a']);

        await sleep(INPUT_INTERVAL);
    }

    await sendInput(senderPort, []);
    await sendInput(receiverPort, []);

    await until(async () => {
        const sender = await getState(senderPort);
        const receiver = await getState(receiverPort);

        const bothAirborne =
            sender.local.y > 1 &&
            receiver.local.y > 1;

        const positionsValid =
            receiver.remote?.x > -15 &&
            sender.remote?.x < 15;

        const altitudeSynchronized =
            Math.abs(receiver.remote.y - sender.local.y) < 1 &&
            Math.abs(sender.remote.y - receiver.local.y) < 1;

        return (
            bothAirborne &&
            positionsValid &&
            altitudeSynchronized
        );
    });

    console.log(
        'PASS: both pilots independently move; authenticated mirrored positions and altitude'
    );
}

// Flight recording

async function verifyRecording(senderPort) {
    const response = await fetch(
        localUrl(senderPort, '/recording')
    );

    const { recording } = await response.json();

    const senderRecorded = recording.some(entry => {
        return (
            entry.uav === 'UAV001' &&
            entry.action.includes('ASCEND')
        );
    });

    const receiverRecorded = recording.some(entry => {
        return (
            entry.uav === 'UAV002' &&
            entry.action.includes('ASCEND')
        );
    });

    assert(senderRecorded);
    assert(receiverRecorded);

    console.log('PASS: two-UAV JSON flight recording');
}

// Peer disconnection

async function verifyDisconnection(sender, receiverPort) {
    sender.kill();

    await until(async () => {
        const receiver = await getState(receiverPort);

        return !receiver.remote;
    });

    console.log(
        'PASS: peer state removed after connection closes'
    );
}

// Ciphertext integrity

async function verifyCiphertextIntegrity(receiverPort) {
    await until(async () => {
        const receiver = await getState(receiverPort);

        return receiver.events.some(event => {
            return (
                event.layer === 6 &&
                event.status === 'REJECT'
            );
        });
    });

    const receiver = await getState(receiverPort);

    assert.equal(receiver.remote, null);

    console.log(
        'PASS: authorized virtual-flight ciphertext fault rejected at L6; remote state not released'
    );
}

// Test execution

try {
    const [
        tcpPort,
        senderWebPort,
        receiverWebPort,
        relayPort,
        relayWebPort
    ] = await allocatePorts(REQUIRED_PORTS);

    await generateIdentities();

    launch('flight.mjs', [
        'listen',
        '127.0.0.1',
        tcpPort,
        'keys',
        receiverWebPort
    ]);

    await until(async () => {
        return getState(receiverWebPort);
    });

    let sender = launch('flight.mjs', [
        'send',
        '127.0.0.1',
        tcpPort,
        'keys',
        senderWebPort
    ]);

    await verifyConnection(
        senderWebPort,
        receiverWebPort
    );

    await verifyMovement(
        senderWebPort,
        receiverWebPort
    );

    await verifyRecording(senderWebPort);

    await verifyDisconnection(
        sender,
        receiverWebPort
    );

    launch('relay.mjs', [
        '127.0.0.1',
        relayPort,
        '127.0.0.1',
        tcpPort,
        'ciphertext',
        relayWebPort
    ]);

    await until(async () => {
        const response = await fetch(
            localUrl(relayWebPort, '/events')
        );

        return response.ok;
    });

    sender = launch('flight.mjs', [
        'send',
        '127.0.0.1',
        relayPort,
        'keys',
        senderWebPort
    ]);

    await verifyCiphertextIntegrity(receiverWebPort);

} finally {
    // Cleanup

    for (const child of children) {
        child.kill();
    }

    await sleep(CLEANUP_DELAY);

    fs.rmSync(tempDirectory, {
        recursive: true,
        force: true
    });
}
