# UAV-7LSP — SkyLink Flight Lab

A two-endpoint virtual UAV simulator and experimental seven-layer secure communication protocol built with Node.js. The project includes a browser-based flight interface, a standalone protocol demonstration, controlled security tests and an optional read-only privacy monitor.

## 1. Getting started (fresh devices)

### 1.1 Requirements

- Two computers on the same authorized private LAN or Wi-Fi network. A single computer can also run the automated tests.
- Node.js 20 or later, with npm.
- A modern browser with WebGL support for the 3D interface. A Canvas 2D compatibility renderer is available.
- The same updated project files on both computers, including the v5.2 flight backend and frontend.

Open a terminal on each computer and check the installation:

```powershell
node --version
npm --version
```

Extract or copy the source project to each computer. Open a terminal in the project directory (the directory containing `identity.mjs` and `package.json`). For example:

```powershell
cd "$HOME\Downloads\uav-7lsp-flight"
```

No third-party npm packages are required. The application uses Node.js built-in modules and native browser APIs.

### 1.2 Assign endpoint identities

| Device | Identity | Role | Local dashboard |
| --- | --- | --- | --- |
| Laptop A | `UAV001` | Sender / initiator | `8081` |
| Laptop B | `UAV002` | Receiver / responder | `8082` |

The sender initiates the connection. Both endpoints send and receive flight-state data after authentication.

### 1.3 Generate identity keys

On Laptop A only:

```powershell
node identity.mjs UAV001 keys
```

On Laptop B only:

```powershell
node identity.mjs UAV002 keys
```

Each command generates an Ed25519 signing key pair and prints the SHA-256 fingerprint of the public key.

Laptop A initially contains:

```text
keys/
├── UAV001.private.pem
└── UAV001.public.pem
```

Laptop B initially contains:

```text
keys/
├── UAV002.private.pem
└── UAV002.public.pem
```

Keep the private key on the computer that generated it. The identity script refuses to overwrite existing keys. If both devices already have working identities, skip generation and reuse them. Do not replace an existing key pair merely to update the source code.

### 1.4 Exchange and verify public keys

Copy `UAV001.public.pem` from Laptop A into Laptop B's `keys/` directory. Copy `UAV002.public.pem` from Laptop B into Laptop A's `keys/` directory. A USB drive or another trusted transfer method can be used.

Do not exchange either `.private.pem` file or the entire `keys/` directory.

Verify the fingerprint of each imported public key against the fingerprint printed on the computer that originally generated it. Compare through a trusted independent channel, such as reading the value directly from the other laptop's screen.

On Laptop A, check the imported public key:

```powershell
node -e "const c=require('node:crypto');const fs=require('node:fs');const k=c.createPublicKey(fs.readFileSync(process.argv[1]));console.log(c.createHash('sha256').update(k.export({type:'spki',format:'der'})).digest('hex'))" keys/UAV002.public.pem
```

On Laptop B, run the same command with `keys/UAV001.public.pem` as the final argument.

The hash is calculated from the DER-encoded SPKI public key, not the raw PEM file text. If the fingerprints do not match, stop and verify the exchange before proceeding.

Expected final layout:

```text
Laptop A                         Laptop B
keys/                            keys/
├── UAV001.private.pem           ├── UAV002.private.pem
├── UAV001.public.pem            ├── UAV002.public.pem
└── UAV002.public.pem            └── UAV001.public.pem
```

The private PEM files are not password-encrypted by the identity script. Restrict local filesystem access; on Windows, review folder permissions (ACLs). POSIX permission modes alone do not provide equivalent protection on Windows. Never commit keys to Git.

### 1.5 Find the receiver IP address

On Laptop B, open Command Prompt or PowerShell:

```powershell
ipconfig
```

Find the IPv4 address of the active Wi-Fi or Ethernet adapter. This guide uses `172.16.225.221` as an example receiver address. Replace it in every command if the actual address is different.

Both devices must be able to communicate on the selected private network. Ensure the system clocks are synchronized because the protocol checks handshake timestamps.

### 1.6 Start the receiver

On Laptop B:

```powershell
node flight.mjs send 10.232.217.109 5050 keys 8081
```

A `LISTEN` event indicates that the receiver is waiting for a connection. Keep the terminal open.

Open <http://localhost:8082> on Laptop B.

### 1.7 Start the sender

On Laptop A:

```powershell
node flight.mjs send 172.16.225.221 5050 keys 8081
```

Open <http://localhost:8081> on Laptop A.

Wait for both dashboards to show `SECURE`. Check the layer statuses and protected RX/TX counters; the remote drone should appear after authenticated telemetry arrives.

The TCP port must match on both endpoints. The dashboard ports are local HTTP ports, not the drone communication port. The receiver's IP is used in both commands; do not substitute the sender's IP in the sender command.

### 1.8 Fly the drones

Click **Enable Keyboard / Pilot** in each dashboard. Hold `R` or `Space` to lift off before attempting horizontal movement.

| Input | Action |
| --- | --- |
| `W`, `A`, `S`, `D` or arrow keys | Move along world axes |
| `R` or `Space` | Ascend |
| `F` | Descend |
| `Q`, `E` | Rotate heading |
| `L` (hold) | Land |
| Release movement keys | Hover when airborne |

On-screen controls can also be held with a pointer. Each pilot controls only their own virtual drone. Both dashboards display the authenticated peer state.

Use Chase, Tactical or FPV view to change the camera. Focus Peer changes the camera target, not control ownership. The sidebar minimap supports automatic fit, manual zoom, horizontal range, 3D distance, bearing and altitude difference.

The v5.2 world spans 200 × 200 virtual kilometers (X/Z coordinates from -100,000 to +100,000 meters). Terrain is generated around the camera in 160-meter tiles; the world is finite. Altitude is limited to 45 virtual meters. The flight model is a simplified simulation, not an aerodynamic model or a physical autopilot.

### 1.9 Stop or restart

Press `Ctrl+C` in the running terminals. On subsequent runs, reuse the same key directories and repeat only the receiver and sender commands. If the receiver address changes, update both commands. No new key generation is needed for normal reconnection or session rotation.

## 2. Privacy monitor (optional)

The read-only privacy monitor is a separate add-on. It observes actual traffic forwarded through an explicitly configured TCP path. It does not load identity keys or decrypt flight telemetry.

Keep the flight receiver running on Laptop B. Stop the sender and any existing relay on Laptop A. In the directory containing `privacy-monitor.mjs` and `privacy-monitor.html`, run:

```powershell
node privacy-monitor.mjs 172.16.225.221 5050
```

Alternatively, use `START-PRIVACY-MONITOR.cmd` from that directory. Enter the actual receiver address when prompted.

In another terminal on Laptop A, return to the main project directory and run:

```powershell
node flight.mjs send 127.0.0.1 6060 keys 8081
```

The traffic path is now:

```text
UAV001  -->  Privacy Monitor (127.0.0.1:6060)  -->  UAV002 (receiver IP:5050)
        <--                                    <--
```

Open the following dashboards:

| Device | URL | Purpose |
| --- | --- | --- |
| Laptop A | <http://localhost:8081> | Local pilot and authenticated peer telemetry |
| Laptop A | <http://localhost:8083> | Observer activity and encrypted frame evidence |
| Laptop B | <http://localhost:8082> | Remote pilot and authenticated peer telemetry |

The monitor exposes frame counts, direction, timing, session identifiers, ciphertext and authentication tags. It does not expose readable flight coordinates, actions or session secrets in recognized protected frames. It checks frame shape, not cryptographic tag validity; only the endpoints can authenticate and decrypt the protected content. Metadata, packet sizes and timing are not hidden.

Use **Export evidence** in the observer interface to retain its recorded evidence. The monitor forwards bytes without intentional modification. It is not a Wi-Fi packet sniffer, an independent OS security boundary or proof against a compromised endpoint.

To return to direct flight, stop the sender and monitor and repeat the sender command in section 1.7.

## 3. Standalone protocol demonstration

`node.mjs` is the version 3 synthetic telemetry demonstration. `flight.mjs` uses version 5 with a different HKDF context. Do not connect one to the other.

Stop the flight and observer processes first when reusing ports 5050, 8081, 8082, 6060 or 8083.

On Laptop B:

```powershell
node node.mjs listen 172.16.225.29 5050 keys 8082
```

On Laptop A:

```powershell
node node.mjs send 172.16.225.29 5050 keys 8081 2
```

The final argument requests two session rounds; each round exchanges two synthetic samples and two acknowledgments. The allowed range is 1–20. Use dashboard port `0` to disable the local HTTP dashboard. A sender with an enabled dashboard can remain running after the rounds finish; stop it with `Ctrl+C` when done.

Open the endpoint dashboards on their respective laptops. Use the connection selector to inspect one connection's evidence. `PASS`, `REJECT` and `NOT OBSERVED` describe the recorded checks, not an overall security guarantee.

### Presentation console

Keep the version 3 receiver running. Stop the standalone sender and any relay. On Laptop A:

```powershell
node presentation.mjs 172.16.225.221
```

Open <http://localhost:8090>. Run normal communication or the full set of 13 controlled scenarios. After the run, export UAV002's evidence from its dashboard and import the JSON into the presentation console. Receiver-side rejections remain unconfirmed until matching receiver events are imported.

The console distinguishes local results from receiver evidence. Exported receiver evidence is manually transferred JSON, not a signed audit report. Only run experiments on the authorized lab endpoints. The version 3 scenarios are not live-flight attacks.

## 4. Repository structure

The following layout includes the main source tree, optional observer add-on and learning documentation. The observer can also be kept in a separate directory. Keep its two source files together.

```text
uav-7lsp-flight/
├── common.mjs
├── identity.mjs
├── flight.mjs
├── flight.html
├── flight-test.mjs
├── node.mjs
├── dashboard.html
├── relay.mjs
├── presentation.mjs
├── presentation.html
├── test.mjs
├── package.json
├── .gitignore
├── sender-flight.cmd
├── receiver-flight.cmd
├── TEST-RESULTS.txt
├── privacy-monitor/                  # Optional add-on
│   ├── privacy-monitor.mjs
│   ├── privacy-monitor.html
│   ├── START-PRIVACY-MONITOR.cmd
│   ├── README.txt
│   └── TEST-RESULTS.txt
├── docs/                             # Learning documentation
│   └── README.md
└── README.md
```

Generated keys, JSONL logs, evidence exports and temporary test identities are not source files.

### File responsibilities

| File | Purpose and why it exists |
| --- | --- |
| `common.mjs` | Shared cryptographic helpers, Base64/JSON encoding, SHA-256, signatures, HMAC, nonce generation, TCP framing, connection validation and endpoint logging. Avoids repeating low-level utilities across processes. |
| `identity.mjs` | Generates long-term Ed25519 keys, saves PEM files and prints public key fingerprints. Establishes the local identity and supports manual peer trust setup. |
| `flight.mjs` | Implements the v5 authenticated session, AES-GCM telemetry exchange, local flight calculations, input validation, state synchronization and HTTP server. Keeps simulation and cryptography outside the browser. |
| `flight.html` | Browser UI for pilot input, telemetry, WebGL rendering, 2D fallback, cameras, terrain, minimap and recordings. Presents state supplied by the local backend. |
| `flight-test.mjs` | Starts isolated flight processes and checks communication, movement, recording, disconnect cleanup and integrity rejection. Does not require the two physical laptops. |
| `node.mjs` | Standalone v3 protocol demonstration using synthetic telemetry and finite rounds. Allows the security protocol to be studied separately from graphics and flight logic. |
| `dashboard.html` | Endpoint evidence viewer served by the common logger. Groups events by connection, shows layer outcomes and exports JSON. |
| `relay.mjs` | Explicitly routed lab relay for observation and controlled protocol fault tests. Separates network-path experiments from endpoint implementation. |
| `presentation.mjs` | Local controller that launches test processes, manages the 13 presentation scenarios and collects evidence. |
| `presentation.html` | Presentation UI for running scenarios, importing receiver evidence, checking combined verdicts and exporting reports. |
| `test.mjs` | Automated loopback regression suite for the v3 protocol. Uses temporary identities and checks expected connection or rejection outcomes. |
| `package.json` | Declares the Node.js requirement, ES module format and npm script entry points. |
| `.gitignore` | Excludes local keys, test keys, event logs and dependency directories from source control. Exported JSON evidence may need additional exclusions before committing. |
| `sender-flight.cmd` | Optional Windows launcher for UAV001. Prompts for the receiver IP and starts the flight sender. |
| `receiver-flight.cmd` | Optional Windows launcher for UAV002. Prompts for the receiver's local IP and starts the flight receiver. |
| `TEST-RESULTS.txt` | Historical test output shipped with the project. Rerun tests for the current checkout rather than treating this file as current verification. |
| `privacy-monitor/privacy-monitor.mjs` | Optional observer backend; forwards TCP bytes, recognizes encrypted frame structure and serves the local monitor API. Does not read UAV identity files. |
| `privacy-monitor/privacy-monitor.html` | Observer dashboard showing connection activity, ciphertext and evidence export without a flight-control interface. |
| `privacy-monitor/START-PRIVACY-MONITOR.cmd` | Optional Windows launcher for the observer. |
| `privacy-monitor/README.txt` | Original add-on setup notes. |
| `privacy-monitor/TEST-RESULTS.txt` | Historical observer verification results. |
| `docs/` | Learning notes, code walkthroughs, terminology and presentation preparation, maintained separately from the operational README. |

## 5. Architecture and execution flow

```text
Laptop A                                      Laptop B
flight.html                                   flight.html
     | local HTTP                                  | local HTTP
flight.mjs (UAV001) <-- encrypted TCP --> flight.mjs (UAV002)
     |                                             |
common.mjs + local identity keys              common.mjs + local identity keys
```

The browser submits pilot input to the local server. The flight process calculates its own state, encrypts it and exchanges it with the peer. Incoming state is authenticated, decrypted and validated before being published to the dashboard. The browser does not perform the UAV session handshake or hold the traffic keys.

The standalone protocol follows the same broad cryptographic design but uses version-specific messages and synthetic payloads.

### Security layers

| Layer | Mechanism | Implementation |
| --- | --- | --- |
| L1 — Identity and trust | Expected sender, recipient, message type and protocol version; configured peer public key | `authenticate()` |
| L2 — Freshness / anti-replay | Timestamp window, nonce cache and strictly increasing receive sequence | `authenticate()`, `handshake()`, `open()` |
| L3 — Mutual authentication | Ed25519 signatures and binding the response to the original HELLO | `hello()`, `authenticate()`, `handshake()` |
| L4 — Key agreement | Ephemeral X25519 and input validation | `derive()` |
| L5 — Key derivation and confirmation | HKDF-SHA256 and HMAC-SHA256 confirmation proofs | `derive()`, `finished()`, `verifyFinished()` |
| L6 — Authenticated encryption | AES-256-GCM with authenticated headers and separate directional traffic keys | `seal()`, `open()` |
| L7 — Session lifecycle | Session identifier, expiry, message limit, key retirement and fresh handshake | `handshake()`, `session()`, `seal()`, `open()` |

The signed handshake exchanges public ephemeral keys, not private keys or the shared secret. Both endpoints derive corresponding traffic keys independently. The session uses a 60-second lifetime and a 1,000-message limit per direction. The flight process normally rotates after 400 exchanges (approximately 40 seconds on a fast link). Reconnection may temporarily clear peer state.

### Ports

| Port | Service | Binding |
| --- | --- | --- |
| `5050` | UAV TCP communication | Receiver's private IPv4 address |
| `6060` | Optional observer or lab relay | Loopback in the documented setup |
| `8081` | Sender HTTP dashboard | Loopback |
| `8082` | Receiver HTTP dashboard | Loopback |
| `8083` | Observer / optional relay HTTP dashboard | Loopback |
| `8090` | Presentation controller | Loopback |

Only one service can bind to the same address and port at a time. The flight and standalone TCP servers must not use port 5050 simultaneously on the receiver.

### Local HTTP endpoints

| Process | Method | Path | Purpose |
| --- | --- | --- | --- |
| Flight | GET | `/` | Pilot interface |
| Flight | GET | `/state` | Local and remote flight state and security events |
| Flight | POST | `/input` | Pilot input with control token |
| Flight | GET | `/recording` | JSON flight evidence |
| Standalone / relay logger | GET | `/` | Evidence dashboard (when enabled) |
| Standalone / relay logger | GET | `/events` | Recorded endpoint or relay events |
| Presentation | GET | `/` | Presentation interface |
| Presentation | GET | `/state` | Cases and current run state |
| Presentation | POST | `/run` | Start selected lab scenarios with local origin and token checks |
| Privacy monitor | GET | `/` | Observer interface |
| Privacy monitor | GET | `/status` | Observer state |
| Privacy monitor | GET | `/export` | Observer evidence JSON |

## 6. Automated tests

From the main project directory, stop conflicting processes and run:

```powershell
npm test
```

Run an individual suite:

```powershell
node test.mjs
npm run flight-test
```

The supplied `test.mjs` defines 11 protocol scenarios. The supplied `flight-test.mjs` defines five integration checks. These are separate from the 13-scenario presentation console. The suites create temporary identities and use local TCP processes; they do not require existing pilot keys or physical aircraft.

Tests check selected expected outcomes, not every possible attack. Rerun them after source changes. The flight test depends on the current HTML control-token declaration format. Browser rendering, keyboard focus, Wi-Fi conditions and physical-device behaviour require separate manual checks.

## 7. Troubleshooting

| Symptom | Check |
| --- | --- |
| Receiver prints `LISTEN` but no connection arrives | Start the sender using the receiver's actual IP and the same TCP port. |
| Connection timeout or refusal | Check the private network, receiver process, Wi-Fi client isolation and scoped firewall rules. |
| `EADDRINUSE` | Stop the old process using the conflicting port. Do not start both protocol versions on the same receiver port. |
| Missing key file | Verify the working directory and the key layout in section 1.4. |
| L1 or L3 rejection | Check protocol versions, endpoint roles and verified peer public keys. |
| L2 rejection on a fresh handshake | Check both system clocks and investigate nonce/sequence errors. |
| Peer appears but own drone does not move | Activate pilot controls, keep the tab focused and hold `R` or `Space` to lift. Check the backend input acknowledgment. |
| Input HTTP 403 | Reload the local dashboard; its control token may be stale. |
| Input HTTP 409 | Close other pilot tabs that are submitting input. |
| Peer disappears | Check the secure link and session rotation; stale or unauthenticated remote state is not retained for display. |
| No 3D graphics | Check browser WebGL support and hardware acceleration; compatibility graphics may be used. |
| Privacy Monitor has no traffic | Check that the sender is connected to `127.0.0.1:6060`, not directly to the receiver. |

From Laptop A, PowerShell can check TCP reachability:

```powershell
Test-NetConnection 172.16.225.221 -Port 5050
```

`TcpTestSucceeded : True` means the TCP port was reachable, not that cryptographic authentication succeeded. This check can create a short connection in the receiver log. If Windows Firewall blocks the application, use an authorized private-network rule scoped to the lab, rather than disabling the firewall or exposing the service to the internet.

## 8. Evidence and limitations

Flight recording retains up to 6,000 local/remote samples in memory per process. The standalone logger writes endpoint-specific JSONL event files, which intentionally include decrypted synthetic telemetry at the legitimate endpoint. Observer evidence contains network metadata and encrypted payload fields. Treat exported recordings and local endpoint logs as potentially private; review before sharing.

This is a research and teaching testbed, not a production security product. It uses standard cryptographic primitives in a custom protocol that has not been formally verified or independently audited. Trust depends on correct key exchange, endpoint security and correct implementation. The project does not protect against all denial-of-service attacks, OS compromise, private-key theft or traffic analysis. It does not connect to physical drones, conceal real GPS locations or provide flight certification. The seven layers are logical protocol checks, not seven independent encryption algorithms.

## 9. Learning documentation

Start with the [learning index](docs/README.md) when the documentation folder has been added. Keep the operational setup in this README and the detailed learning material in `docs/`. The learning notes will cover the actual source line by line, including JavaScript and Node.js terminology, networking, cryptography, mathematical foundations, browser rendering, testing and presentation preparation.

## Live security dashboard (new)

See [LIVE-SECURITY-START.md](LIVE-SECURITY-START.md) for the three-terminal flight setup, passive observation and isolated v5 seven-layer validation.
