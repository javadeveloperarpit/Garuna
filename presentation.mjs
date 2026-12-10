import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';

import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

import { privateHost } from './common.mjs';

// Configuration

const baseDirectory = path.dirname(
    fileURLToPath(import.meta.url)
);

const workingDirectory = process.cwd();
const keyDirectory = path.resolve(workingDirectory, 'keys');

const host = privateHost(
    process.argv[2] || '172.16.225.221'
);

const TARGET_PORT = 5050;
const RELAY_PORT = 6060;
const WEB_PORT = 8090;

const POLL_INTERVAL = 40;
const PROCESS_STOP_TIMEOUT = 700;
const RELAY_START_TIMEOUT = 3000;
const SENDER_TIMEOUT = 23000;
const EVIDENCE_DELAY = 150;
const CASE_DELAY = 200;

const MAX_REQUEST_SIZE = 4096;
const MAX_ERROR_LENGTH = 1200;

// Experiment definitions

const cases = [
    ['direct', 'Direct connection + fresh sessions', 0, 'A+B', 2],
    ['observe', 'Passive observation', 0, 'A+B', 1],
    ['unknown', 'Untrusted identity', 1, 'B', 1],
    ['hello-replay', 'Repeated handshake', 2, 'B', 1],
    ['fake-identity', 'Wrong signing identity', 3, 'B', 1],
    ['signed-field', 'Signed handshake integrity', 3, 'B', 1],
    ['responder-signature', 'Reverse authentication', 3, 'A', 1],
    ['invalid-x25519', 'Invalid X25519 (trusted endpoint fault)', 4, 'B', 1],
    ['finished', 'Key confirmation integrity', 5, 'B', 1],
    ['ciphertext', 'Ciphertext integrity', 6, 'B', 1],
    ['header', 'Authenticated header integrity', 6, 'B', 1],
    ['data-replay', 'Duplicate protected packet', 2, 'B', 1],
    ['old-session', 'Retired session rejection', 7, 'B', 2]
].map(([id, title, layer, side, rounds]) => ({
    id,
    title,
    layer,
    side,
    rounds
}));

// Application state

let state = {
    running: false,
    runId: null,
    results: [],
    error: null
};

const children = new Set();

// Process utilities

function sleep(duration) {
    return new Promise(resolve => {
        setTimeout(resolve, duration);
    });
}

function launch(file, args, extraEnvironment = {}) {
    const child = spawn(
        process.execPath,
        [
            path.join(baseDirectory, file),
            ...args.map(String)
        ],
        {
            cwd: workingDirectory,

            env: {
                ...process.env,
                UAV_LAB_INVALID_X25519: '0',
                UAV_LAB_CASE: '',
                ...extraEnvironment
            },

            windowsHide: true
        }
    );

    children.add(child);

    let buffer = '';
    let stderr = '';
    let exitCode = null;
    let done = false;

    const events = [];

    child.stdout.setEncoding('utf8');

    child.stdout.on('data', chunk => {
        buffer += chunk;

        let delimiterIndex;

        while (
            (delimiterIndex = buffer.indexOf('\n')) >= 0
        ) {
            const line = buffer.slice(0, delimiterIndex);

            buffer = buffer.slice(delimiterIndex + 1);

            try {
                events.push(JSON.parse(line));
            } catch {
                // Ignore non-JSON output.
            }
        }
    });

    child.stderr.on('data', chunk => {
        stderr += chunk;
    });

    const exit = new Promise(resolve => {
        child.on('error', error => {
            stderr += error.message;
            done = true;

            children.delete(child);

            resolve(-1);
        });

        child.on('close', code => {
            done = true;
            exitCode = code;

            children.delete(child);

            resolve(code);
        });
    });

    return {
        child,
        events,
        exit,

        get done() {
            return done;
        },

        get stderr() {
            return stderr;
        },

        get exitCode() {
            return exitCode;
        }
    };
}

async function until(condition, timeout) {
    const deadline = Date.now() + timeout;

    while (Date.now() < deadline) {
        if (condition()) {
            return true;
        }

        await sleep(POLL_INTERVAL);
    }

    return false;
}

async function stop(processInfo) {
    if (processInfo && !processInfo.done) {
        processInfo.child.kill();

        await Promise.race([
            processInfo.exit,
            sleep(PROCESS_STOP_TIMEOUT)
        ]);
    }
}

// Identity validation

function verifyFiles() {
    const requiredFiles = [
        'UAV001.private.pem',
        'UAV002.public.pem'
    ];

    for (const file of requiredFiles) {
        const filePath = path.join(keyDirectory, file);

        if (!fs.existsSync(filePath)) {
            throw new Error(
                `Missing keys/${file}; reuse your existing identity folder.`
            );
        }
    }
}

function testIdentity() {
    const directory = path.resolve(
        workingDirectory,
        'presentation-test-keys'
    );

    fs.mkdirSync(directory, {
        recursive: true
    });

    const privateKeyPath = path.join(
        directory,
        'UAV001.private.pem'
    );

    if (!fs.existsSync(privateKeyPath)) {
        const result = spawnSync(
            process.execPath,
            [
                path.join(baseDirectory, 'identity.mjs'),
                'UAV001',
                directory
            ],
            {
                cwd: workingDirectory,
                encoding: 'utf8'
            }
        );

        if (result.status !== 0) {
            throw new Error(
                result.stderr || 'Test identity setup failed'
            );
        }
    }

    fs.copyFileSync(
        path.join(keyDirectory, 'UAV002.public.pem'),
        path.join(directory, 'UAV002.public.pem')
    );

    return directory;
}

// Experiment results

function evaluateResult(result, experiment, usesRelay) {
    const delivered = result.sender.filter(event => {
        return event.status === 'DELIVERED';
    }).length;

    const injected = result.relay.some(event => {
        return event.status === 'TEST_INJECTED';
    });

    const localReject = result.sender.some(event => {
        return (
            event.layer === experiment.layer &&
            event.status === 'REJECT'
        );
    });

    const observed = result.relay.filter(event => {
        return (
            event.status === 'OBSERVED' &&
            event.packet?.type === 'DATA'
        );
    }).length;

    result.observedData = observed;
    result.injected = injected;
    result.localDelivered = delivered;

    if (experiment.layer === 0) {
        const validExchange =
            result.exitCode === 0 &&
            delivered === experiment.rounds * 2 &&
            (
                !usesRelay ||
                observed === experiment.rounds * 4
            );

        return validExchange
            ? 'LOCAL PASS'
            : 'FAIL';
    }

    if (experiment.side === 'A') {
        const rejectedLocally =
            localReject &&
            result.exitCode === 2 &&
            injected;

        return rejectedLocally
            ? 'LOCAL PASS'
            : 'FAIL';
    }

    const requiresReceiverEvidence =
        result.exitCode === 2 &&
        (!usesRelay || injected);

    return requiresReceiverEvidence
        ? 'RECEIVER EVIDENCE NEEDED'
        : 'FAIL';
}

// Experiment execution

async function runExperiment(experiment) {
    const token = `${state.runId}-${experiment.id}`;

    const result = {
        ...experiment,
        token,
        started: new Date().toISOString(),
        status: 'RUNNING',
        sender: [],
        relay: []
    };

    state.results.push(result);

    let relay;
    let client;

    try {
        const directCases = [
            'direct',
            'fake-identity',
            'invalid-x25519'
        ];

        const usesRelay = !directCases.includes(
            experiment.id
        );

        if (usesRelay) {
            relay = launch('relay.mjs', [
                '127.0.0.1',
                RELAY_PORT,
                host,
                TARGET_PORT,
                experiment.id
            ]);

            result.relay = relay.events;

            const ready = await until(
                () => {
                    return (
                        relay.events.some(event => {
                            return event.status === 'LISTEN';
                        }) ||
                        relay.done
                    );
                },
                RELAY_START_TIMEOUT
            );

            if (!ready || relay.done) {
                throw new Error(
                    `Relay failed to start. Free port ${RELAY_PORT}. ${relay.stderr}`
                );
            }
        }

        const senderHost = usesRelay
            ? '127.0.0.1'
            : host;

        const senderPort = usesRelay
            ? RELAY_PORT
            : TARGET_PORT;

        const senderKeyDirectory =
            experiment.id === 'fake-identity'
                ? testIdentity()
                : keyDirectory;

        client = launch(
            'node.mjs',
            [
                'send',
                senderHost,
                senderPort,
                senderKeyDirectory,
                0,
                experiment.rounds
            ],
            {
                UAV_LAB_CASE: token,

                UAV_LAB_INVALID_X25519:
                    experiment.id === 'invalid-x25519'
                        ? '1'
                        : '0'
            }
        );

        result.sender = client.events;

        const finished = await until(
            () => client.done,
            SENDER_TIMEOUT
        );

        if (!finished) {
            throw new Error('Sender timed out');
        }

        result.exitCode = client.exitCode;

        await sleep(EVIDENCE_DELAY);

        result.status = evaluateResult(
            result,
            experiment,
            usesRelay
        );

        if (client.stderr) {
            result.error = client.stderr.slice(
                0,
                MAX_ERROR_LENGTH
            );
        }
    } catch (error) {
        result.status = 'ERROR';
        result.error = error.message;
    } finally {
        await stop(client);
        await stop(relay);

        result.ended = new Date().toISOString();

        await sleep(CASE_DELAY);
    }
}

async function run(ids) {
    state = {
        running: true,
        runId: randomBytes(8).toString('hex'),
        results: [],
        error: null
    };

    try {
        verifyFiles();

        const selectedCases = cases.filter(experiment => {
            return ids.includes(experiment.id);
        });

        for (const experiment of selectedCases) {
            await runExperiment(experiment);
        }
    } catch (error) {
        state.error = error.message;
    } finally {
        state.running = false;
    }
}

// HTTP responses

function respond(
    response,
    status,
    data,
    contentType = 'application/json'
) {
    response.writeHead(status, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    });

    const content = contentType === 'application/json'
        ? JSON.stringify(data)
        : data;

    response.end(content);
}

// Request validation

const origin = `http://127.0.0.1:${WEB_PORT}`;
const localhostOrigin = `http://localhost:${WEB_PORT}`;

const nonce = randomBytes(24).toString('hex');

function isLocalHost(request) {
    return (
        request.headers.host === `127.0.0.1:${WEB_PORT}` ||
        request.headers.host === `localhost:${WEB_PORT}`
    );
}

function isValidOrigin(request) {
    return (
        request.headers.origin === origin ||
        request.headers.origin === localhostOrigin
    );
}

function isValidToken(request) {
    return request.headers['x-lab-token'] === nonce;
}

function isValidCaseSelection(ids) {
    return (
        Array.isArray(ids) &&
        ids.length > 0 &&
        ids.every(id => {
            return cases.some(experiment => {
                return experiment.id === id;
            });
        })
    );
}

// Run endpoint

async function handleRunRequest(request, response) {
    if (!isValidOrigin(request)) {
        return respond(response, 403, {
            error: 'Invalid origin'
        });
    }

    if (!isValidToken(request)) {
        return respond(response, 403, {
            error: 'Invalid token'
        });
    }

    if (state.running) {
        return respond(response, 409, {
            error: 'A run is already in progress'
        });
    }

    let body = '';

    for await (const chunk of request) {
        body += chunk;

        if (body.length > MAX_REQUEST_SIZE) {
            return respond(response, 400, {
                error: 'Too large'
            });
        }
    }

    try {
        const { ids } = JSON.parse(body);

        if (!isValidCaseSelection(ids)) {
            throw new Error('Invalid cases');
        }

        void run(ids);

        return respond(response, 202, {
            ok: true
        });
    } catch (error) {
        return respond(response, 400, {
            error: error.message
        });
    }
}

// HTTP server

const server = http.createServer(
    async (request, response) => {
        if (!isLocalHost(request)) {
            return respond(response, 403, {
                error: 'Local console only'
            });
        }

        if (
            request.method === 'GET' &&
            request.url === '/'
        ) {
            const html = fs.readFileSync(
                path.join(
                    baseDirectory,
                    'presentation.html'
                ),
                'utf8'
            );

            return respond(
                response,
                200,
                html,
                'text/html; charset=utf-8'
            );
        }

        if (
            request.method === 'GET' &&
            request.url === '/state'
        ) {
            return respond(response, 200, {
                host,
                cases,
                state,
                nonce
            });
        }

        if (
            request.method === 'POST' &&
            request.url === '/run'
        ) {
            return handleRunRequest(
                request,
                response
            );
        }

        return respond(response, 404, {
            error: 'Not found'
        });
    }
);

// Server initialization

server.listen(WEB_PORT, '127.0.0.1', () => {
    console.log(
        `Presentation console: ${origin} | receiver ${host}:${TARGET_PORT}`
    );
});

// Process cleanup

function shutdown() {
    for (const child of children) {
        child.kill();
    }

    server.close();

    process.exit(0);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, shutdown);
}