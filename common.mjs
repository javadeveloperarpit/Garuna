
import * as crypto from 'node:crypto';
import net from 'node:net';
import http from 'node:http';
import { readFileSync, appendFileSync } from 'node:fs';

const MAX_EVENTS = 3000;
const MAX_FRAME_SIZE = 65536;
const MAX_QUEUE_SIZE = 32;
const SOCKET_TIMEOUT = 15000;

// Encoding and hashing

export const enc = (value) => {
    return Buffer.from(JSON.stringify(value));
};

export const B = (value) => {
    return Buffer.from(value, 'base64');
};

export const hash = (value) => {
    return crypto
        .createHash('sha256')
        .update(enc(value))
        .digest('hex');
};

// Public key handling

export const pub = (publicKey) => {
    return publicKey
        .export({
            type: 'spki',
            format: 'der'
        })
        .toString('base64');
};

export const key = (value) => {
    return crypto.createPublicKey({
        key: B(value),
        type: 'spki',
        format: 'der'
    });
};

// Digital signatures

export const sign = (message, privateKey) => {
    return {
        ...message,
        sig: crypto
            .sign(null, enc(message), privateKey)
            .toString('base64')
    };
};

export const verify = (message, publicKey) => {
    try {
        const { sig, ...body } = message;

        return crypto.verify(
            null,
            enc(body),
            publicKey,
            B(sig)
        );
    } catch {
        return false;
    }
};

// Message authentication

export const mac = (secretKey, value) => {
    return crypto
        .createHmac('sha256', secretKey)
        .update(enc(value))
        .digest('base64');
};

export const same = (first, second) => {
    try {
        const firstBuffer = B(first);
        const secondBuffer = B(second);

        return (
            firstBuffer.length === secondBuffer.length &&
            crypto.timingSafeEqual(firstBuffer, secondBuffer)
        );
    } catch {
        return false;
    }
};

// Nonce and key generation

export const nonce = () => {
    return crypto.randomBytes(24).toString('hex');
};

export const pair = () => {
    return crypto.generateKeyPairSync('x25519');
};

// Security layers

export const names = [
    'Identity & trust',
    'Freshness / anti-replay',
    'Mutual authentication',
    'X25519 agreement',
    'HKDF & key confirmation',
    'AES-256-GCM',
    'Session lifecycle'
];

// Network validation

export function privateHost(host) {
    const privateAddress =
        /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

    if (!net.isIPv4(host) || !privateAddress.test(host)) {
        throw new Error(
            'Use an explicit private IPv4 address or loopback only'
        );
    }

    return host;
}

export function port(value) {
    const portNumber = Number(value);

    if (
        !Number.isInteger(portNumber) ||
        portNumber < 1024 ||
        portNumber > 65535
    ) {
        throw new Error('Invalid port (1024–65535)');
    }

    return portNumber;
}

// Event logging and dashboard

export function logger(role, webPort, logFile) {
    const events = [];
    let server;

    function log(layer, status, message, packet) {
        const event = {
            time: new Date().toISOString(),
            role,
            layer,
            status,
            message,
            ...(packet ? { packet } : {})
        };

        events.push(event);

        if (events.length > MAX_EVENTS) {
            events.shift();
        }

        console.log(JSON.stringify(event));

        if (logFile) {
            appendFileSync(
                logFile,
                JSON.stringify(event) + '\n'
            );
        }
    }

    if (webPort) {
        server = http.createServer((req, res) => {
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');

            if (req.url === '/events') {
                res.setHeader(
                    'Content-Type',
                    'application/json'
                );

                res.end(
                    JSON.stringify({
                        role,
                        names,
                        events
                    })
                );

                return;
            }

            if (req.url === '/') {
                res.setHeader(
                    'Content-Type',
                    'text/html; charset=utf-8'
                );

                const dashboard = readFileSync(
                    new URL('./dashboard.html', import.meta.url)
                );

                res.end(dashboard);
                return;
            }

            res.statusCode = 404;
            res.end();
        });

        server.listen(webPort, '127.0.0.1', () => {
            console.log(
                `Dashboard: http://127.0.0.1:${webPort}`
            );
        });
    }

    return {
        log,
        close: () => server?.close()
    };
}

// TCP message framing

export function channel(socket) {
    let buffer = '';
    const queue = [];
    const pending = [];
    let ended;

    const fail = (error) => {
        ended = error;

        while (pending.length) {
            pending.shift().reject(error);
        }
    };

    socket.setEncoding('utf8');

    socket.setTimeout(SOCKET_TIMEOUT, () => {
        socket.destroy(new Error('Socket timeout'));
    });

    socket.on('error', fail);

    socket.on('close', () => {
        fail(new Error('Connection closed'));
    });

    socket.on('end', () => {
        fail(new Error('Peer closed'));
    });

    socket.on('data', (chunk) => {
        buffer += chunk;

        let delimiterIndex;

        try {
            while (
                (delimiterIndex = buffer.indexOf('\n')) >= 0
            ) {
                if (delimiterIndex > MAX_FRAME_SIZE) {
                    throw new Error('Frame too large');
                }

                const message = JSON.parse(
                    buffer.slice(0, delimiterIndex)
                );

                buffer = buffer.slice(delimiterIndex + 1);

                if (
                    !message ||
                    Array.isArray(message) ||
                    typeof message !== 'object'
                ) {
                    throw new Error('Invalid frame');
                }

                if (pending.length) {
                    pending.shift().resolve(message);
                } else {
                    queue.push(message);

                    if (queue.length > MAX_QUEUE_SIZE) {
                        throw new Error('Queue limit');
                    }
                }
            }

            if (buffer.length > MAX_FRAME_SIZE) {
                throw new Error('Frame too large');
            }
        } catch (error) {
            fail(error);
            socket.destroy();
        }
    });

    return {
        recv() {
            if (queue.length) {
                return Promise.resolve(queue.shift());
            }

            if (ended) {
                return Promise.reject(ended);
            }

            return new Promise((resolve, reject) => {
                pending.push({ resolve, reject });
            });
        },

        send(message) {
            if (socket.destroyed) {
                throw new Error('Connection closed');
            }

            socket.write(JSON.stringify(message) + '\n');
        },

        end() {
            socket.end();
        },

        destroy() {
            socket.destroy();
        }
    };
}

// TCP connection

export function connect(host, portNumber) {
    return new Promise((resolve, reject) => {
        const socket = net.createConnection({
            host: privateHost(host),
            port: portNumber
        });

        socket.once('error', reject);

        socket.once('connect', () => {
            resolve(socket);
        });
    });
}
