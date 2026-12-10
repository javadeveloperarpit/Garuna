
import http from 'node:http';

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Configuration

const PORT = 8092;
const HOST = '127.0.0.1';

const origin = `http://${HOST}:${PORT}`;
const token = randomBytes(24).toString('hex');

const layers = [
    {
        layer: 1,
        name: 'Identity and Trust',
        algorithm: 'Trusted identity validation'
    },
    {
        layer: 2,
        name: 'Anti-Replay Protection',
        algorithm: 'Nonce and freshness validation'
    },
    {
        layer: 3,
        name: 'Mutual Authentication',
        algorithm: 'Ed25519'
    },
    {
        layer: 4,
        name: 'Key Agreement',
        algorithm: 'X25519'
    },
    {
        layer: 5,
        name: 'Key Confirmation',
        algorithm: 'HKDF-SHA256 and HMAC'
    },
    {
        layer: 6,
        name: 'Authenticated Encryption',
        algorithm: 'AES-256-GCM'
    },
    {
        layer: 7,
        name: 'Session Security',
        algorithm: 'Session lifecycle validation'
    }
];

// Assessment state

let child = null;

function createState() {
    return {
        status: 'NOT STARTED',
        started: null,
        ended: null,
        exitCode: null,

        layers: layers.map(layer => ({
            ...layer,
            verdict: 'NOT TESTED',
            durationMs: null,
            evidence: null,
            method: null
        })),

        logs: []
    };
}

let state = createState();

function log(message) {
    state.logs.push({
        time: new Date().toISOString(),
        message
    });

    if (state.logs.length > 500) {
        state.logs.shift();
    }
}

// Process test evidence

function processLine(line) {
    let event;

    try {
        event = JSON.parse(line);
    } catch {
        if (line.trim()) {
            log(line.trim());
        }

        return;
    }

    const layer = state.layers.find(
        item => item.layer === event.layer
    );

    if (!layer) {
        return;
    }

    if (event.kind === 'start') {
        layer.verdict = 'TESTING';

        log(
            `L${layer.layer}: ${event.name} started`
        );
    }

    if (event.kind === 'result') {
        layer.verdict = event.pass
            ? 'RESISTED'
            : 'INCONCLUSIVE';

        layer.durationMs = event.durationMs ?? null;
        layer.evidence = event.evidence;
        layer.method = event.method;

        log(
            `L${layer.layer}: ${layer.verdict}`
        );

        if (event.evidence?.message) {
            log(
                `Endpoint evidence: ${event.evidence.message}`
            );
        }
    }
}

// Assessment execution

function startAssessment() {
    if (child) {
        return false;
    }

    state = createState();
    state.status = 'RUNNING';
    state.started = new Date().toISOString();

    log('Authorized laboratory assessment started');
    log('Scope: isolated loopback sessions');

    const testFile = fileURLToPath(
        new URL(
            './live-security-tests.mjs',
            import.meta.url
        )
    );

    child = spawn(
        process.execPath,
        [testFile],
        {
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe']
        }
    );

    let buffer = '';

    child.stdout.setEncoding('utf8');

    child.stdout.on('data', chunk => {
        buffer += chunk;

        let index;

        while ((index = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, index);

            buffer = buffer.slice(index + 1);

            processLine(line);
        }
    });

    child.stderr.on('data', chunk => {
        log(`Runner: ${String(chunk).trim()}`);
    });

    child.on('error', error => {
        log(error.message);
    });

    child.on('close', code => {
        if (buffer.trim()) {
            processLine(buffer.trim());
        }

        state.exitCode = code;

        for (const layer of state.layers) {
            if (
                layer.verdict === 'TESTING' ||
                layer.verdict === 'NOT TESTED'
            ) {
                layer.verdict = 'INCONCLUSIVE';
            }
        }

        const resisted = state.layers.every(
            layer => layer.verdict === 'RESISTED'
        );

        state.status = resisted && code === 0
            ? 'COMPLETED'
            : 'INCONCLUSIVE';

        state.ended = new Date().toISOString();

        log(`Assessment finished: ${state.status}`);

        child = null;
    });

    return true;
}

// Dashboard

const html = `
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport"
      content="width=device-width, initial-scale=1">

<title>SkyLink | Security Assessment</title>

<style>

* {
    box-sizing: border-box;
}

body {
    margin: 0;
    background: #080e19;
    color: #e5edf7;
    font-family: Arial, sans-serif;
}

main {
    max-width: 1400px;
    margin: auto;
    padding: 30px;
}

header {
    margin-bottom: 30px;
}

h1 {
    font-size: 30px;
    margin: 12px 0;
}

h2 {
    font-size: 19px;
}

p {
    color: #94a3b8;
    line-height: 1.6;
}

.brand {
    color: #38bdf8;
    font-weight: bold;
    letter-spacing: 3px;
    font-size: 13px;
}

.panel {
    background: #111c2c;
    border: 1px solid #253449;
    border-radius: 12px;
    padding: 22px;
    margin-bottom: 20px;
}

.metrics {
    display: grid;
    grid-template-columns: repeat(
        auto-fit, minmax(160px, 1fr)
    );
    gap: 15px;
    margin-bottom: 20px;
}

.metric {
    background: #111c2c;
    border: 1px solid #253449;
    padding: 20px;
    border-radius: 10px;
}

.metric span {
    color: #94a3b8;
    font-size: 13px;
}

.metric strong {
    display: block;
    font-size: 28px;
    margin-top: 10px;
}

button {
    background: #38bdf8;
    color: #08111e;
    border: 0;
    padding: 13px 20px;
    border-radius: 7px;
    font-weight: bold;
    cursor: pointer;
    margin: 5px 5px 5px 0;
}

button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

.secondary {
    background: #243449;
    color: #e5edf7;
}

.progress {
    background: #263449;
    height: 8px;
    border-radius: 20px;
    overflow: hidden;
}

#progressBar {
    background: #38bdf8;
    width: 0%;
    height: 100%;
    transition: width 0.3s;
}

.layer {
    border-bottom: 1px solid #253449;
    padding: 20px 0;
}

.layer:last-child {
    border-bottom: none;
}

.layer-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 15px;
    flex-wrap: wrap;
}

.layer-name {
    font-size: 17px;
    font-weight: bold;
}

.status {
    font-size: 12px;
    font-weight: bold;
    padding: 7px 12px;
    border: 1px solid currentColor;
    border-radius: 5px;
}

.resisted {
    color: #4ade80;
}

.testing {
    color: #38bdf8;
}

.inconclusive {
    color: #fbbf24;
}

.pending {
    color: #94a3b8;
}

.detail {
    color: #94a3b8;
    font-size: 13px;
    margin-top: 8px;
    overflow-wrap: anywhere;
}

.evidence {
    background: #080e19;
    border-left: 3px solid #38bdf8;
    padding: 12px;
    margin-top: 12px;
    line-height: 1.5;
    overflow-wrap: anywhere;
}

#terminal {
    background: #050a12;
    color: #a5d8ff;
    min-height: 240px;
    max-height: 420px;
    overflow: auto;
    padding: 18px;
    border-radius: 8px;
    font-family: Consolas, monospace;
    font-size: 13px;
    line-height: 1.8;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}

@media (max-width: 600px) {
    main {
        padding: 15px;
    }
}

</style>
</head>

<body>

<main>

<header>
    <div class="brand">SKYLINK / UAV-7LSP</div>

    <h1>Adversarial Security Assessment</h1>

    <p>
        Protocol V5 |
        Authorized virtual UAV laboratory |
        Isolated security validation
    </p>
</header>

<div class="metrics">

    <div class="metric">
        <span>Security controls</span>
        <strong>07</strong>
    </div>

    <div class="metric">
        <span>Controls resisted</span>
        <strong id="resisted"
                class="resisted">0</strong>
    </div>

    <div class="metric">
        <span>Inconclusive</span>
        <strong id="inconclusive"
                class="inconclusive">0</strong>
    </div>

    <div class="metric">
        <span>Completed checks</span>
        <strong id="completed">0 / 7</strong>
    </div>

    <div class="metric">
        <span>Elapsed time</span>
        <strong id="elapsed">0 s</strong>
    </div>

</div>

<section class="panel">

    <h2>Assessment Control</h2>

    <p id="assessmentStatus">
        Status: NOT STARTED
    </p>

    <button id="start">
        Run Full Security Assessment
    </button>

    <button id="export" class="secondary">
        Export Research Evidence
    </button>

    <p id="requestError"
       class="inconclusive"></p>

    <p>Assessment progress</p>

    <div class="progress">
        <div id="progressBar"></div>
    </div>

</section>

<section class="panel">

    <h2>Seven-Layer Resistance Analysis</h2>

    <p>
        Results are based on actual test evidence.
        An unverified outcome is inconclusive.
    </p>

    <div id="layers"></div>

</section>

<section class="panel">

    <h2>Live Assessment Terminal</h2>

    <pre id="terminal">Waiting for assessment...</pre>

</section>

<section class="panel">

    <h2>Evaluation Scope</h2>

    <p>
        Five isolated TCP experiments and two local
        validation-function checks. Disposable test
        identities are used.
    </p>

    <p>
        Active flight sessions are not modified.
        Results do not establish that the protocol
        is universally secure or impossible to bypass.
    </p>

</section>

</main>

<script>

const token = '__TOKEN__';

const $ = id => document.getElementById(id);

let snapshot = null;
let requesting = false;

function element(tag, text, className) {
    const node = document.createElement(tag);

    node.textContent = text ?? '';

    if (className) {
        node.className = className;
    }

    return node;
}

function statusClass(verdict) {
    switch (verdict) {
        case 'RESISTED':
            return 'resisted';

        case 'TESTING':
            return 'testing';

        case 'INCONCLUSIVE':
            return 'inconclusive';

        default:
            return 'pending';
    }
}

function renderLayer(layer) {
    const container = element('div', '', 'layer');

    const header = element(
        'div', '', 'layer-header'
    );

    header.append(
        element(
            'span',
            'L' + layer.layer + ' — ' + layer.name,
            'layer-name'
        ),
        element(
            'span',
            layer.verdict,
            'status ' + statusClass(layer.verdict)
        )
    );

    container.append(
        header,
        element(
            'div',
            'Mechanism: ' + layer.algorithm,
            'detail'
        ),
        element(
            'div',
            'Expected outcome: Reject invalid test input',
            'detail'
        )
    );

    if (layer.method) {
        container.append(
            element(
                'div',
                'Test method: ' + layer.method,
                'detail'
            )
        );
    }

    if (layer.durationMs !== null) {
        container.append(
            element(
                'div',
                'Measured duration: ' +
                layer.durationMs + ' ms',
                'detail'
            )
        );
    }

    if (layer.evidence) {
        container.append(
            element(
                'div',
                'Actual evidence: ' +
                (layer.evidence.message ||
                    JSON.stringify(layer.evidence)),
                'evidence'
            )
        );
    }

    return container;
}

function render(data) {
    snapshot = data;

    const resisted = data.layers.filter(
        layer => layer.verdict === 'RESISTED'
    ).length;

    const inconclusive = data.layers.filter(
        layer => layer.verdict === 'INCONCLUSIVE'
    ).length;

    const completed = resisted + inconclusive;

    $('resisted').textContent = resisted;
    $('inconclusive').textContent = inconclusive;
    $('completed').textContent = completed + ' / 7';

    $('assessmentStatus').textContent =
        'Status: ' + data.status;

    $('progressBar').style.width =
        (completed / 7 * 100) + '%';

    $('start').disabled =
        requesting || data.status === 'RUNNING';

    if (data.started) {
        const end = data.ended
            ? new Date(data.ended).getTime()
            : Date.now();

        const elapsed = Math.max(
            0,
            end - new Date(data.started).getTime()
        );

        $('elapsed').textContent =
            (elapsed / 1000).toFixed(1) + ' s';
    }

    $('layers').replaceChildren(
        ...data.layers.map(renderLayer)
    );

    const terminal = $('terminal');

    terminal.textContent = data.logs.map(entry => {
        const time = new Date(
            entry.time
        ).toLocaleTimeString();

        return '[' + time + '] ' + entry.message;

    }).join('\\n') || 'Waiting for assessment...';

    terminal.scrollTop = terminal.scrollHeight;
}

async function refresh() {
    try {
        const response = await fetch('/state', {
            cache: 'no-store'
        });

        if (!response.ok) {
            throw new Error('Dashboard unavailable');
        }

        render(await response.json());

    } catch (error) {
        $('assessmentStatus').textContent =
            error.message;

    } finally {
        setTimeout(refresh, 400);
    }
}

$('start').addEventListener('click', async () => {
    requesting = true;

    $('start').disabled = true;
    $('requestError').textContent = '';

    try {
        const response = await fetch('/run', {
            method: 'POST',
            headers: {
                'x-lab-token': token
            }
        });

        if (!response.ok) {
            throw new Error(
                'Request failed: ' + response.status
            );
        }

    } catch (error) {
        $('requestError').textContent =
            error.message;

    } finally {
        requesting = false;
    }
});

$('export').addEventListener('click', () => {
    if (!snapshot) {
        return;
    }

    const blob = new Blob(
        [JSON.stringify(snapshot, null, 2)],
        { type: 'application/json' }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');

    link.href = url;
    link.download = 'skylink-assessment.json';
    link.click();

    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 1000);
});

refresh();

</script>

</body>
</html>
`.replace('__TOKEN__', token);

// HTTP server

function respond(
    response,
    status,
    data,
    type = 'application/json'
) {
    response.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    });

    response.end(
        type === 'application/json'
            ? JSON.stringify(data)
            : data
    );
}

const server = http.createServer(
    (request, response) => {
        const allowedHosts = [
            HOST + ':' + PORT,
            'localhost:' + PORT
        ];

        if (!allowedHosts.includes(
            request.headers.host
        )) {
            return respond(response, 403, {
                error: 'Local dashboard only'
            });
        }

        if (
            request.method === 'GET' &&
            request.url === '/'
        ) {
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
            return respond(response, 200, state);
        }

        if (
            request.method === 'POST' &&
            request.url === '/run'
        ) {
            const allowedOrigins = [
                origin,
                'http://localhost:' + PORT
            ];

            if (
                !allowedOrigins.includes(
                    request.headers.origin
                ) ||
                request.headers['x-lab-token'] !== token
            ) {
                return respond(response, 403, {
                    error: 'Invalid local request'
                });
            }

            if (!startAssessment()) {
                return respond(response, 409, {
                    error: 'Assessment already running'
                });
            }

            return respond(response, 202, {
                ok: true
            });
        }

        return respond(response, 404, {
            error: 'Not found'
        });
    }
);

server.on('error', error => {
    console.error(error.message);
    process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
    console.log(
        'SkyLink Assessment Console: ' + origin
    );
});

function shutdown() {
    child?.kill();

    server.close(() => {
        process.exit(0);
    });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
