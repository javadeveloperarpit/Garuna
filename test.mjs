import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

// Configuration

const BASE_PORT = 24500;
const MAX_READY_ATTEMPTS = 80;
const READY_INTERVAL = 50;
const EXIT_TIMEOUT = 10000;
const EVIDENCE_DELAY = 100;
const CLEANUP_DELAY = 100;

const baseDirectory = process.cwd();

const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'uav-network-')
);

const senderDirectory = path.join(tempDirectory, 'A');
const receiverDirectory = path.join(tempDirectory, 'B');
const relayDirectory = path.join(tempDirectory, 'R');

// Test cases

const testCases = [
    ['direct', 0, ''],
    ['observe', 0, ''],
    ['unknown', 1, 'B'],
    ['hello-replay', 2, 'B'],
    ['signed-field', 3, 'B'],
    ['responder-signature', 3, 'A'],
    ['finished', 5, 'B'],
    ['ciphertext', 6, 'B'],
    ['header', 6, 'B'],
    ['data-replay', 2, 'B'],
    ['old-session', 7, 'B']
];

// Test environment

function createDirectories() {
    const directories = [
        senderDirectory,
        receiverDirectory,
        relayDirectory
    ];

    for (const directory of directories) {
        fs.mkdirSync(directory);
    }
}

function generateIdentities() {
    const identities = [
        ['UAV001', senderDirectory],
        ['UAV002', receiverDirectory]
    ];

    for (const [id, directory] of identities) {
        const result = spawnSync(
            process.execPath,
            [
                path.join(baseDirectory, 'identity.mjs'),
                id,
                directory
            ]
        );

        assert.equal(result.status, 0);
    }
}

function exchangePublicKeys() {
    const identities = [
        ['UAV001', senderDirectory, receiverDirectory],
        ['UAV002', receiverDirectory, senderDirectory]
    ];

    for (const [id, source, destination] of identities) {
        const filename = `${id}.public.pem`;

        fs.copyFileSync(
            path.join(source, filename),
            path.join(destination, filename)
        );
    }
}

// Process utilities

function sleep(duration) {
    return new Promise(resolve => {
        setTimeout(resolve, duration);
    });
}

function launch(file, args, workingDirectory) {
    const child = spawn(
        process.execPath,
        [
            path.join(baseDirectory, file),
            ...args.map(String)
        ],
        {
            cwd: workingDirectory
        }
    );

    let output = '';

    child.stdout.on('data', chunk => {
        output += chunk;
    });

    child.stderr.on('data', chunk => {
        output += chunk;
    });

    return {
        child,

        get text() {
            return output;
        },

        stop() {
            child.kill();
        }
    };
}

async function waitUntilReady(processInfo) {
    for (
        let attempt = 0;
        attempt < MAX_READY_ATTEMPTS;
        attempt++
    ) {
        if (processInfo.text.includes('"status":"LISTEN"')) {
            return;
        }

        await sleep(READY_INTERVAL);
    }

    throw new Error(processInfo.text);
}

async function waitForExit(processInfo) {
    let timer;

    try {
        const processExit = new Promise(resolve => {
            processInfo.child.once('exit', resolve);
        });

        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => {
                reject(
                    new Error(`timeout ${processInfo.text}`)
                );
            }, EXIT_TIMEOUT);
        });

        return await Promise.race([
            processExit,
            timeout
        ]);
    } finally {
        clearTimeout(timer);
    }
}

// Receiver and relay

async function startReceiver(serverPort) {
    const receiver = launch(
        'node.mjs',
        [
            'listen',
            '127.0.0.1',
            serverPort,
            receiverDirectory
        ],
        receiverDirectory
    );

    return receiver;
}

function startRelay(mode, relayPort, serverPort) {
    return launch(
        'relay.mjs',
        [
            '127.0.0.1',
            relayPort,
            '127.0.0.1',
            serverPort,
            mode
        ],
        relayDirectory
    );
}

// Sender

function startSender(mode, serverPort, relayPort) {
    const targetPort = mode === 'direct'
        ? serverPort
        : relayPort;

    const rounds =
        mode === 'old-session' || mode === 'direct'
            ? 2
            : 1;

    return launch(
        'node.mjs',
        [
            'send',
            '127.0.0.1',
            targetPort,
            senderDirectory,
            '0',
            rounds
        ],
        senderDirectory
    );
}

// Result verification

function verifyRejection(
    mode,
    layer,
    side,
    sender,
    receiver,
    exitCode
) {
    const evidence = side === 'A'
        ? sender.text
        : receiver.text;

    const expectedRejection =
        `"layer":${layer},"status":"REJECT"`;

    assert(
        evidence.includes(expectedRejection),
        `${mode} ${evidence}`
    );

    assert.equal(exitCode, 2, mode);
}

function verifyCommunication(sender, receiver, exitCode) {
    assert.equal(exitCode, 0, sender.text);

    assert(
        sender.text.includes('"status":"DELIVERED"')
    );

    assert(
        receiver.text.includes('"status":"DELIVERED"')
    );
}

function verifyConfidentiality(relay) {
    assert(
        !relay.text.includes('UAV-LAB-SAMPLE'),
        'plaintext appeared at relay'
    );
}

// Test execution

async function runTest(mode, layer, side, index) {
    const serverPort = BASE_PORT + index * 2;
    const relayPort = serverPort + 1;

    let receiver;
    let relay;
    let sender;

    try {
        receiver = await startReceiver(serverPort);

        await waitUntilReady(receiver);

        if (mode !== 'direct') {
            relay = startRelay(
                mode,
                relayPort,
                serverPort
            );

            await waitUntilReady(relay);
        }

        sender = startSender(
            mode,
            serverPort,
            relayPort
        );

        const exitCode = await waitForExit(sender);

        await sleep(EVIDENCE_DELAY);

        if (layer) {
            verifyRejection(
                mode,
                layer,
                side,
                sender,
                receiver,
                exitCode
            );
        } else {
            verifyCommunication(
                sender,
                receiver,
                exitCode
            );
        }

        if (relay) {
            verifyConfidentiality(relay);
        }

        const result = layer
            ? `rejected L${layer}`
            : 'authenticated and delivered';

        console.log(`${mode}: PASS | ${result}`);
    } finally {
        sender?.stop();
        relay?.stop();
        receiver?.stop();

        await sleep(CLEANUP_DELAY);
    }
}

// Entry point

try {
    createDirectories();
    generateIdentities();
    exchangePublicKeys();

    let count = 0;

    for (const [mode, layer, side] of testCases) {
        await runTest(
            mode,
            layer,
            side,
            count
        );

        count++;
    }
} finally {
    fs.rmSync(tempDirectory, {
        recursive: true,
        force: true
    });
}