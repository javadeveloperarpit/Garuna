import net from 'node:net';

import {
    privateHost,
    port,
    logger,
    channel,
    connect,
    B
} from './common.mjs';

// Configuration

const [
    bindAddress,
    listenPortArg,
    targetHost,
    targetPortArg,
    mode = 'observe',
    webPortArg = '0'
] = process.argv.slice(2);

privateHost(bindAddress);
privateHost(targetHost);

const listenPort = port(listenPortArg);
const targetPort = port(targetPortArg);

const modes = [
    'observe',
    'unknown',
    'hello-replay',
    'signed-field',
    'responder-signature',
    'finished',
    'ciphertext',
    'header',
    'data-replay',
    'old-session'
];

if (!modes.includes(mode)) {
    throw new Error(`Modes: ${modes.join(', ')}`);
}

// Evidence logging

const { log } = logger(
    'LAB-RELAY',
    webPortArg === '0' ? 0 : port(webPortArg),
    'relay-events.jsonl'
);

// Relay state

let priorData;
let active = false;

// Packet utilities

function flipFirstBit(value) {
    const buffer = B(value);

    if (buffer.length) {
        buffer[0] ^= 1;
    }

    return buffer.toString('base64');
}

// Session handling

async function handleConnection(socket) {
    if (active) {
        socket.destroy();
        return;
    }

    active = true;

    let senderChannel;
    let receiverChannel;

    try {
        senderChannel = channel(socket);

        const receiverSocket = await connect(
            targetHost,
            targetPort
        );

        receiverChannel = channel(receiverSocket);

        log(
            0,
            'CONNECT',
            `Explicitly routed lab session; mode=${mode}`
        );

        let changed = false;

        // Packet forwarding

        async function pump(source, destination, direction) {
            while (true) {
                const packet = await source.recv();

                log(
                    0,
                    'OBSERVED',
                    `${direction} ${packet.type}`,
                    packet
                );

                let forwardedPacket = structuredClone(packet);
                let duplicate = false;

                // Controlled protocol tests

                if (!changed) {
                    if (
                        direction === 'A>B' &&
                        packet.type === 'HELLO' &&
                        mode === 'unknown'
                    ) {
                        forwardedPacket.from = 'LAB-UNKNOWN';
                        changed = true;

                    } else if (
                        direction === 'A>B' &&
                        packet.type === 'HELLO' &&
                        mode === 'hello-replay'
                    ) {
                        duplicate = true;
                        changed = true;

                    } else if (
                        direction === 'A>B' &&
                        packet.type === 'HELLO' &&
                        mode === 'signed-field'
                    ) {
                        forwardedPacket.ephemeral = flipFirstBit(
                            packet.ephemeral
                        );

                        changed = true;

                    } else if (
                        direction === 'B>A' &&
                        packet.type === 'HELLO_ACK' &&
                        mode === 'responder-signature'
                    ) {
                        forwardedPacket.sig = flipFirstBit(
                            packet.sig
                        );

                        changed = true;

                    } else if (
                        direction === 'A>B' &&
                        packet.type === 'FINISHED_A' &&
                        mode === 'finished'
                    ) {
                        forwardedPacket.proof = flipFirstBit(
                            packet.proof
                        );

                        changed = true;

                    } else if (
                        direction === 'A>B' &&
                        packet.type === 'DATA'
                    ) {
                        if (mode === 'ciphertext') {
                            forwardedPacket.ciphertext = flipFirstBit(
                                packet.ciphertext
                            );

                            changed = true;

                        } else if (mode === 'header') {
                            forwardedPacket.from = 'LAB-MODIFIED';
                            changed = true;

                        } else if (mode === 'data-replay') {
                            duplicate = true;
                            changed = true;

                        } else if (mode === 'old-session') {
                            if (
                                priorData &&
                                priorData.session !== packet.session
                            ) {
                                forwardedPacket = priorData;
                                changed = true;

                            } else if (!priorData) {
                                priorData = structuredClone(packet);
                            }
                        }
                    }
                }

                destination.send(forwardedPacket);

                if (duplicate) {
                    destination.send(forwardedPacket);
                }

                const packetModified =
                    JSON.stringify(forwardedPacket) !==
                    JSON.stringify(packet);

                if (changed && (duplicate || packetModified)) {
                    log(
                        0,
                        'TEST_INJECTED',
                        mode,
                        forwardedPacket
                    );
                }
            }
        }

        // Bidirectional communication

        await Promise.race([
            pump(
                senderChannel,
                receiverChannel,
                'A>B'
            ),

            pump(
                receiverChannel,
                senderChannel,
                'B>A'
            )
        ]);

    } catch (error) {
        log(
            0,
            'CLOSED',
            `${error.message} (consult endpoint log for actual rejection)`
        );

    } finally {
        senderChannel?.destroy();
        receiverChannel?.destroy();

        socket.destroy();

        active = false;
    }
}

// TCP server

const server = net.createServer(handleConnection);

server.listen(listenPort, bindAddress, () => {
    log(
        0,
        'LISTEN',
        `${bindAddress}:${listenPort} -> ${targetHost}:${targetPort} | ${mode}`
    );
});