import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

// All negative tests use disposable identities and loopback only.
const root = mkdtempSync(join(tmpdir(), 'uav-v5-validation-'));
const children = new Set();
const file = name => fileURLToPath(new URL(name, import.meta.url));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let failed = false;



const testStartTimes = new Map();

function beginTest(layer, name) {
    testStartTimes.set(layer, performance.now());

    console.log(JSON.stringify({
        kind: 'start',
        layer,
        name,
        time: new Date().toISOString()
    }));
}

function result(layer, name, pass, evidence, method) {
    failed ||= !pass;

    const started = testStartTimes.get(layer);

    const durationMs = started === undefined
        ? null
        : Math.round(performance.now() - started);

    console.log(JSON.stringify({
        kind: 'result',
        layer,
        name,
        pass,
        verdict: pass ? 'RESISTED' : 'INCONCLUSIVE',
        evidence,
        method,
        durationMs,
        time: new Date().toISOString()
    }));
}
function launch(name, args) {
    const child = spawn(process.execPath, [file(name), ...args.map(String)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    children.add(child);
    const info = { child, events: [], errors: '', done: false };
    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
        buffer += chunk;
        let i;
        while ((i = buffer.indexOf('\n')) >= 0) {
            try { info.events.push(JSON.parse(buffer.slice(0, i))); } catch {}
            buffer = buffer.slice(i + 1);
        }
    });
    child.stderr.on('data', chunk => { info.errors += chunk; });
    child.on('error', error => { info.errors += error.message; });
    info.exit = new Promise(resolve => child.on('close', code => { info.done = true; children.delete(child); resolve(code); }));
    return info;
}
async function stop(info) {
    if (!info || info.done) return;
    info.child.kill(); await Promise.race([info.exit, pause(1200)]);
}
async function until(fn, ms = 8000) {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) { const value = fn(); if (value) return value; await pause(40); }
    throw new Error('Expected endpoint evidence not observed');
}
async function ports(count) {
    const servers = [];
    try {
        for (let i = 0; i < count; i++) {
            const s = net.createServer(); servers.push(s);
            await new Promise((resolve, reject) => { s.once('error', reject); s.listen(0, '127.0.0.1', resolve); });
        }
        return servers.map(s => s.address().port);
    } finally { await Promise.all(servers.map(s => new Promise(resolve => s.close(resolve)))); }
}
async function wireCase(layer, mode, name) {

    beginTest(layer, name);
    let receiver, relay, sender;
    try {
        const [tcp, proxy, aWeb, bWeb] = await ports(4);
        receiver = launch('flight.mjs', ['listen', '127.0.0.1', tcp, 'keys', bWeb]);
        await until(() => receiver.events.some(e => e.status === 'LISTEN'));
        relay = launch('relay.mjs', ['127.0.0.1', proxy, '127.0.0.1', tcp, mode]);
        await until(() => relay.events.some(e => e.status === 'LISTEN'));
        sender = launch('flight.mjs', ['send', '127.0.0.1', proxy, 'keys', aWeb]);
        const evidence = await until(() => receiver.events.find(e => e.layer === layer && e.status === 'REJECT'));
        const injected = await until(() => relay.events.some(e => e.status === 'TEST_INJECTED'));
        result(layer, name, !!injected, evidence, 'Isolated v5 TCP / receiver log');
    } catch (error) {
        result(layer, name, false, { message: error.message, details: [receiver?.errors, relay?.errors, sender?.errors].filter(Boolean).join(' ').slice(0, 400) }, 'Isolated v5 TCP');
    } finally { await stop(sender); await stop(relay); await stop(receiver); }
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
    for (const child of children) child.kill();
    setTimeout(() => { try { rmSync(root, { recursive: true, force: true }); } catch {} process.exit(1); }, 300);
});
try {
    for (const id of ['UAV001', 'UAV002']) {
        const run = spawnSync(process.execPath, [file('identity.mjs'), id, 'keys'], { cwd: root, encoding: 'utf8' });
        if (run.status !== 0) throw new Error(run.stderr || 'Temporary key setup failed');
    }
    await wireCase(1, 'unknown', 'Identity validation');
    await wireCase(2, 'hello-replay', 'Handshake freshness');
    await wireCase(3, 'signed-field', 'Signature verification');
    const [tcp, web] = await ports(2);
    beginTest(4, 'Invalid key agreement');
    beginTest(7, 'Retired session validation');
    const local = spawnSync(process.execPath, [file('flight.mjs'), 'listen', '127.0.0.1', String(tcp), 'keys', String(web), '--local-validation'], { cwd: root, encoding: 'utf8', timeout: 5000 });
    const fixture = (local.stdout || '').split('\n').map(line => { try { return JSON.parse(line); } catch { return null; } }).find(e => e?.kind === 'local-validation');
    for (const [layer, name] of [[4, 'Invalid key agreement'], [7, 'Retired session validation']]) {
        const check = fixture?.results?.find(e => e.layer === layer);
        result(layer, name, !!check?.pass, check || { message: local.stderr || 'No validation evidence' }, 'Local v5 validation function / no network');
    }
    await wireCase(5, 'finished', 'Key confirmation');
    await wireCase(6, 'ciphertext', 'Encrypted data integrity');
} catch (error) { failed = true; console.error(error.message); }
finally { for (const child of children) child.kill(); await pause(200); rmSync(root, { recursive: true, force: true }); }
process.exitCode = failed ? 1 : 0;
