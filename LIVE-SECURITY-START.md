# SkyLink — Live Security Evaluation

This update keeps the existing v5 virtual flight protocol and adds an observation dashboard on the sender laptop. The dashboard's **Run all 7 checks** uses independent disposable loopback sessions, not the active flight link. It does not intercept unrelated network traffic. No remote receiver logs are collected by this dashboard; live layer evidence is from UAV001. The test suite independently verifies its own loopback receiver evidence.

## Installation

Extract the ZIP to a new folder or copy the changed files into your existing project. Back up your project first. No keys or historical logs are included. Because the original uploaded ZIP contained private keys, generate replacement identities on both devices and exchange only their public keys before further security-sensitive use. Move the old keys folder to a safe local backup (do not share it), then run `node identity.mjs UAV001 keys` on Arpit's device and `node identity.mjs UAV002 keys` on Utkarsh's device. Each machine must receive only the other machine's public PEM; verify fingerprints independently. The existing key-generation script refuses to overwrite existing keys.

## Run (three terminals)

Stop any existing flight, relay, or presentation processes first. Use the current private Wi-Fi IPv4 address of the receiver instead of the example if it has changed. Both devices must be on an authorized network and reachable.

1. Utkarsh: `node flight.mjs listen 172.16.225.221 5050 keys 8082` (or double-click `receiver-flight.cmd`). Open http://127.0.0.1:8082.
2. Arpit: `node live-security.mjs 172.16.225.221` (or double-click `live-security.cmd`). Open http://127.0.0.1:8091. This starts the existing observation-only relay on 6060, with its local event API on 8083.
3. Arpit: `node flight.mjs send 127.0.0.1 6060 keys 8081` (or double-click `sender-via-monitor.cmd`). Open http://127.0.0.1:8081.

Wait for SECURE and a matching session. Fly both drones normally. The monitor displays actual encrypted traffic and local endpoint layer results. Select a DATA row to inspect ciphertext and authentication tag. Press Run all 7 checks to run validation independently while flying. Export evidence saves the current bounded observer window, local endpoint evidence, and isolated test results. The relay's existing JSONL logger also writes a local file; stop the relay before archiving or deleting it.

## Meaning of test results

L1, L2, L3, L5, L6: controlled TCP tests on loopback using the existing relay and a fresh v5 receiver. PASS requires an actual rejection at the expected layer plus a recorded test injection. L4 and L7: local function validation using the existing `derive` and `open` functions. No real network attack, physical UAV deployment, or active-session injection is claimed. The L7 fixture checks retired-session mismatch; it is not a complete session expiration/rotation benchmark. The L4 fixture checks an invalid key type; it is not a full adversarial handshake test. Live status and isolated results must not be confused.

## Troubleshooting

- Relay stopped: free 6060 and 8083, restart the dashboard. Free 8091 if its server cannot start.
- Sender secure but no matching session: confirm sender connects through 127.0.0.1:6060, not directly to the receiver.
- Connection refused: confirm receiver's IP, firewall, TCP port and v5 backend.
- Authentication failure: check both devices use matching trusted public keys and synchronized clocks.
- No receiver logs on monitor: this is intentional. Inspect receiver's local flight dashboard independently.

## Files added or changed

- `live-security.mjs`: localhost dashboard server, observation relay launcher, independent test controller.
- `live-security.html`: responsive browser dashboard.
- `live-security-tests.mjs`: seven isolated v5 validation checks.
- `flight.mjs`: local-only validation entry point; clearer rejection messages. Normal protocol is unchanged.
- `package.json`: two new scripts.
- `live-security.cmd`, `sender-via-monitor.cmd`: Windows launchers.

Run `npm run live-security-test` for the seven checks or `npm test` for original regressions. Do not use the v3 presentation console concurrently on the same ports.
