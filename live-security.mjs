import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { privateHost } from './common.mjs';
import { fileURLToPath } from 'node:url';

const target = privateHost(process.argv[2] || '172.16.225.221');
const PORT = 8091;
const token = randomBytes(24).toString('hex');
const origin = `http://127.0.0.1:${PORT}`;
const children = new Set();
let relay = { state: 'STARTING', error: '' };
let suite = { state: 'NOT RUN', results: [], output: [], started: null, ended: null };
const html = readFileSync(new URL('./live-security.html', import.meta.url), 'utf8').replace('__LAB_TOKEN__', token);

function launch(file, args, onLine, onExit) {
    const child = spawn(process.execPath, [fileURLToPath(new URL(file, import.meta.url)), ...args], {
        cwd: process.cwd(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
    });
    children.add(child);
    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
        buffer += chunk;
        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
            onLine(buffer.slice(0, index).trim());
            buffer = buffer.slice(index + 1);
        }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => onLine(chunk.trim()));
    child.on('error', error => onLine(error.message));
    child.on('close', code => {
        children.delete(child);
        if (buffer.trim()) onLine(buffer.trim());
        onExit(code);
    });
    return child;
}

// This relay is observation-only. Existing fault tests run separately on loopback.
launch('./relay.mjs', ['127.0.0.1', '6060', target, '5050', 'observe', '8083'], line => {
    try {
        const event = JSON.parse(line);
        if (event.status === 'LISTEN') relay.state = 'READY';
    } catch {
        if (line && !line.startsWith('Dashboard:')) relay.error = (relay.error + '\n' + line).slice(-1000);
    }
}, code => { relay.state = 'STOPPED'; relay.error ||= `Relay exited (${code})`; });

async function readLocal(port, route) {
    try {
        const response = await fetch(`http://127.0.0.1:${port}${route}`, { signal: AbortSignal.timeout(1000) });
        if (!response.ok) return null;
        return await response.json();
    } catch { return null; }
}

function runSuite() {
    suite = { state: 'RUNNING', results: [], output: [], started: new Date().toISOString(), ended: null };
    launch('./live-security-tests.mjs', [], line => {
        try {
            const value = JSON.parse(line);
            if (value.kind === 'result') { suite.results.push(value); return; }
        } catch {}
        suite.output.push(line.slice(0, 1000));
        if (suite.output.length > 100) suite.output.shift();
    }, code => {
        suite.state = code === 0 && suite.results.length === 7 && suite.results.every(r => r.pass) ? 'PASS' : 'FAIL';
        suite.ended = new Date().toISOString();
    });
}

function send(res, status, data, type = 'application/json') {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'" });
    res.end(type === 'application/json' ? JSON.stringify(data) : data);
}

const server = http.createServer(async (req, res) => {
    if (![ `127.0.0.1:${PORT}`, `localhost:${PORT}` ].includes(req.headers.host)) return send(res, 403, { error: 'Local console only' });
    if (req.method === 'GET' && req.url === '/') return send(res, 200, html, 'text/html; charset=utf-8');
    if (req.method === 'GET' && req.url === '/state') {
        const [sender, observer] = await Promise.all([readLocal(8081, '/state'), relay.state === 'READY' ? readLocal(8083, '/events') : null]);
        const all = observer?.role === 'LAB-RELAY' ? observer.events || [] : [];
        const packets = all.filter(e => e.status === 'OBSERVED' && e.packet);
        const recent = packets.slice(-50).map(e => ({ time: e.time, direction: e.message, type: e.packet.type, from: e.packet.from, to: e.packet.to, session: e.packet.session, seq: e.packet.seq, ciphertext: e.packet.ciphertext, tag: e.packet.tag }));
        const last = all.filter(e => ['CONNECT', 'CLOSED'].includes(e.status)).at(-1);
        const matched = sender?.id === 'UAV001' && sender.sessionId && packets.some(e => e.packet.session === sender.sessionId);
        return send(res, 200, { target, relay, sender: sender?.id === 'UAV001' ? { status: sender.status, sessionId: sender.sessionId, sessionCount: sender.sessionCount, txTotal: sender.txTotal, rxTotal: sender.rxTotal, latency: sender.latency, layers: sender.layers, events: sender.events, remotePresent: !!sender.remote } : null,
            observed: { active: last?.status === 'CONNECT', matched: !!matched, count: packets.length, dataCount: packets.filter(e => e.packet.type === 'DATA').length, recent }, suite });
    }
    if (req.method === 'POST' && req.url === '/test') {
        if (![origin, `http://localhost:${PORT}`].includes(req.headers.origin) || req.headers['x-lab-token'] !== token) return send(res, 403, { error: 'Invalid local request' });
        if (suite.state === 'RUNNING') return send(res, 409, { error: 'Tests already running' });
        runSuite(); return send(res, 202, { ok: true });
    }
    send(res, 404, { error: 'Not found' });
});
server.on('error', error => { console.error(error.message); shutdown(); });
server.listen(PORT, '127.0.0.1', () => console.log(`Live security console: ${origin} | receiver ${target}:5050`));
function shutdown() { for (const child of children) child.kill(); server.close(); process.exit(0); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
