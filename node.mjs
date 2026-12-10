import * as crypto from 'node:crypto';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';

import {
    enc,
    B,
    hash,
    pub,
    key,
    sign,
    verify,
    mac,
    same,
    nonce,
    pair,
    privateHost,
    port,
    logger,
    channel,
    connect
} from './common.mjs';

// Configuration

const PROTOCOL_VERSION = 3;
const MAX_ROUNDS = 20;
const NONCE_RETENTION = 120000;
const CLOCK_TOLERANCE = 30000;
const NONCE_LIMIT = 10000;
const SESSION_LIFETIME = 60000;
const SESSION_MESSAGE_LIMIT = 1000;
const SAMPLES_PER_ROUND = 2;
const ROUND_DELAY = 300;

const [
    role,
    host,
    portArg,
    keyDirectory = 'keys',
    webPortArg = '0',
    roundsArg = '2'
] = process.argv.slice(2);

if (!['listen', 'send'].includes(role)) {
    throw new Error(
        'Usage: node node.mjs listen|send PRIVATE_IP PORT [keys] [dashboard_port or 0] [rounds]'
    );
}

privateHost(host);

const tcpPort = port(portArg);
const rounds = Number(roundsArg);

if (
    !Number.isInteger(rounds) ||
    rounds < 1 ||
    rounds > MAX_ROUNDS
) {
    throw new Error('rounds must be 1–20');
}

const initiator = role === 'send';
const id = initiator ? 'UAV001' : 'UAV002';
const peer = initiator ? 'UAV002' : 'UAV001';

// Identity keys

const privateKey = crypto.createPrivateKey(
    fs.readFileSync(
        path.join(keyDirectory, `${id}.private.pem`)
    )
);

const trustedPublicKey = crypto.createPublicKey(
    fs.readFileSync(
        path.join(keyDirectory, `${peer}.public.pem`)
    )
);

if (
    privateKey.asymmetricKeyType !== 'ed25519' ||
    trustedPublicKey.asymmetricKeyType !== 'ed25519'
) {
    throw new Error('Expected Ed25519 keys');
}

// Evidence logging

const { log } = logger(
    id,
    webPortArg === '0' ? 0 : port(webPortArg),
    `${id}-events.jsonl`
);

const seenNonces = new Map();

function check(valid, layer, message) {
    const status = valid ? 'PASS' : 'REJECT';

    const logMessage =
        !valid && layer === 3
            ? 'Ed25519 signature or signed transcript verification failed'
            : message;

    log(layer, status, logMessage);

    if (!valid) {
        const error = new Error(message);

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

    for (const [value, timestamp] of seenNonces) {
        if (Date.now() - timestamp > NONCE_RETENTION) {
            seenNonces.delete(value);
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

    check(
        verify(message, trustedPublicKey),
        3,
        'Peer Ed25519 signature verified'
    );

    seenNonces.set(message.nonce, Date.now());
}

// Key agreement and derivation

function derive(ephemeralPrivateKey, peerPublicKey, transcriptHash) {
    let sharedSecret;

    try {
        const publicKey = key(peerPublicKey);

        if (publicKey.asymmetricKeyType !== 'x25519') {
            throw new Error('Invalid key type');
        }

        sharedSecret = crypto.diffieHellman({
            privateKey: ephemeralPrivateKey,
            publicKey
        });

        if (sharedSecret.every(value => value === 0)) {
            throw new Error('Invalid shared secret');
        }
    } catch {
        check(false, 4, 'Invalid X25519 input');
    }

    check(
        true,
        4,
        'Independent ephemeral X25519 secret derived (not logged)'
    );

    const keys = {};

    const labels = [
        'A-data',
        'B-data',
        'A-finish',
        'B-finish'
    ];

    for (const label of labels) {
        keys[label] = Buffer.from(
            crypto.hkdfSync(
                'sha256',
                sharedSecret,
                Buffer.from(transcriptHash, 'hex'),
                Buffer.from(`UAV-7LSP/v3 ${label}`),
                32
            )
        );
    }

    sharedSecret.fill(0);

    return keys;
}

// Key confirmation

function finished(keys, transcriptHash, side) {
    return {
        type: `FINISHED_${side}`,
        proof: mac(
            keys[`${side}-finish`],
            [side, transcriptHash]
        )
    };
}

function verifyFinished(message, keys, transcriptHash, side) {
    check(
        message.type === `FINISHED_${side}` &&
        same(
            message.proof,
            finished(keys, transcriptHash, side).proof
        ),
        5,
        `Peer ${side} key confirmation verified`
    );
}

// Handshake messages

function hello(type, keyPair, extra = {}) {
    const invalidKeyTest =
        initiator &&
        process.env.UAV_LAB_INVALID_X25519 === '1';

    const labCase = process.env.UAV_LAB_CASE || '';

    const validLabCase =
        initiator &&
        /^[a-f0-9]{16}-[a-z0-9-]{1,40}$/.test(labCase);

    const message = {
        type,
        from: id,
        to: peer,
        v: PROTOCOL_VERSION,
        ts: Date.now(),
        nonce: nonce(),

        ephemeral: invalidKeyTest
            ? 'invalid-lab-test-key'
            : pub(keyPair.publicKey),

        ...(validLabCase ? { labCase } : {}),

        ...extra
    };

    return sign(message, privateKey);
}

// Mutual authentication

async function handshake(connection) {
    const keyPair = pair();

    let helloMessage;
    let acknowledgment;
    let keys;

    try {
        if (initiator) {
            helloMessage = hello('HELLO', keyPair);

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
                /^[a-f0-9]{16}-[a-z0-9-]{1,40}$/.test(
                    helloMessage.labCase
                )
            ) {
                log(0, 'CASE', helloMessage.labCase);
            }

            authenticate(helloMessage, 'HELLO');

            acknowledgment = hello(
                'HELLO_ACK',
                keyPair,
                {
                    helloHash: hash(helloMessage)
                }
            );

            connection.send(acknowledgment);
        }

        const transcriptHash = hash([
            helloMessage,
            acknowledgment
        ]);

        const peerPublicKey = initiator
            ? acknowledgment.ephemeral
            : helloMessage.ephemeral;

        keys = derive(
            keyPair.privateKey,
            peerPublicKey,
            transcriptHash
        );

        if (initiator) {
            connection.send(
                finished(keys, transcriptHash, 'A')
            );

            const confirmation = await connection.recv();

            verifyFinished(
                confirmation,
                keys,
                transcriptHash,
                'B'
            );
        } else {
            const confirmation = await connection.recv();

            if (
                confirmation.type === 'HELLO' &&
                seenNonces.has(confirmation.nonce)
            ) {
                check(false, 2, 'Repeated HELLO nonce');
            }

            verifyFinished(
                confirmation,
                keys,
                transcriptHash,
                'A'
            );

            connection.send(
                finished(keys, transcriptHash, 'B')
            );
        }

        log(
            7,
            'PASS',
            `Fresh mutually authenticated session ${transcriptHash.slice(0, 16)}`
        );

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

// Initialization vector

function iv(sequence) {
    const buffer = Buffer.alloc(12);

    buffer.writeBigUInt64BE(BigInt(sequence), 4);

    return buffer;
}

// Authenticated encryption

function seal(secureSession, data) {
    check(
        Date.now() < secureSession.expires &&
        secureSession.tx < SESSION_MESSAGE_LIMIT,
        7,
        'Send within key lifetime and message limit'
    );

    const header = {
        type: 'DATA',
        from: id,
        to: peer,
        session: secureSession.t,
        seq: ++secureSession.tx
    };

    const encryptionKey =
        secureSession.keys[initiator ? 'A-data' : 'B-data'];

    const cipher = crypto.createCipheriv(
        'aes-256-gcm',
        encryptionKey,
        iv(secureSession.tx)
    );

    cipher.setAAD(enc(header));

    const ciphertext = Buffer.concat([
        cipher.update(enc(data)),
        cipher.final()
    ]).toString('base64');

    const tag = cipher
        .getAuthTag()
        .toString('base64');

    return {
        ...header,
        ciphertext,
        tag
    };
}

// Authenticated decryption

function open(secureSession, packet) {
    check(
        Date.now() < secureSession.expires &&
        packet.session === secureSession.t,
        7,
        'Active session and lifetime verified'
    );

    check(
        Number.isSafeInteger(packet.seq) &&
        packet.seq === secureSession.rx + 1 &&
        packet.seq <= SESSION_MESSAGE_LIMIT,
        2,
        'Fresh receive sequence'
    );

    const {
        ciphertext,
        tag,
        ...header
    } = packet;

    let data;

    try {
        const decryptionKey =
            secureSession.keys[initiator ? 'B-data' : 'A-data'];

        const decipher = crypto.createDecipheriv(
            'aes-256-gcm',
            decryptionKey,
            iv(packet.seq),
            {
                authTagLength: 16
            }
        );

        decipher.setAAD(enc(header));
        decipher.setAuthTag(B(tag));

        const plaintext = Buffer.concat([
            decipher.update(B(ciphertext)),
            decipher.final()
        ]);

        if (
            packet.type !== 'DATA' ||
            packet.from !== peer ||
            packet.to !== id
        ) {
            throw new Error('Invalid packet header');
        }

        data = JSON.parse(plaintext.toString());
    } catch {
        check(
            false,
            6,
            'Authentication tag, header or protected payload invalid'
        );
    }

    check(
        true,
        6,
        'Authenticated decryption before plaintext release'
    );

    secureSession.rx = packet.seq;

    log(0, 'DELIVERED', JSON.stringify(data));

    return data;
}

// Telemetry exchange

async function sendTelemetry(connection, secureSession) {
    const payload = {
        kind: 'synthetic telemetry',
        battery: 87,
        temperature: 24,
        marker: 'UAV-LAB-SAMPLE'
    };

    for (let index = 0; index < SAMPLES_PER_ROUND; index++) {
        const message = {
            ...payload,
            sample: index + 1
        };

        connection.send(
            seal(secureSession, message)
        );

        const response = await connection.recv();

        open(secureSession, response);
    }
}

async function receiveTelemetry(connection, secureSession) {
    for (let index = 0; index < SAMPLES_PER_ROUND; index++) {
        const message = await connection.recv();

        open(secureSession, message);

        const acknowledgment = {
            kind: 'synthetic acknowledgement',
            received: true,
            sample: index + 1
        };

        connection.send(
            seal(secureSession, acknowledgment)
        );
    }
}

// Session lifecycle

async function session(socket) {
    const connection = channel(socket);

    let secureSession;

    try {
        log(
            0,
            'CONNECT',
            `TCP peer ${socket.remoteAddress}:${socket.remotePort}`
        );

        secureSession = await handshake(connection);

        if (initiator) {
            await sendTelemetry(connection, secureSession);
        } else {
            await receiveTelemetry(connection, secureSession);
        }

        log(
            0,
            'COMPLETE',
            'Round complete; retiring traffic keys'
        );

        connection.end();

        return true;
    } catch (error) {
        log(0, 'CLOSED', error.message);

        connection.destroy();

        return false;
    } finally {
        if (secureSession) {
            for (const sessionKey of Object.values(secureSession.keys)) {
                sessionKey.fill(0);
            }
        }
    }
}

// Sender

async function startSender() {
    for (let index = 0; index < rounds; index++) {
        let completed = false;

        try {
            const socket = await connect(host, tcpPort);

            completed = await session(socket);
        } catch (error) {
            log(0, 'CLOSED', error.message);
        }

        if (!completed) {
            process.exitCode = 2;

            break;
        }

        if (index + 1 < rounds) {
            log(
                7,
                'ROTATE',
                'New TCP connection and full fresh authenticated handshake'
            );

            await new Promise(resolve => {
                setTimeout(resolve, ROUND_DELAY);
            });
        }
    }
}

// Receiver

function startReceiver() {
    let active = false;

    const server = net.createServer(socket => {
        if (active) {
            socket.destroy();

            return;
        }

        active = true;

        session(socket).finally(() => {
            active = false;
        });
    });

    server.listen(tcpPort, host, () => {
        log(0, 'LISTEN', `${host}:${tcpPort}`);
    });
}

// Entry point

if (initiator) {
    await startSender();
} else {
    startReceiver();
}