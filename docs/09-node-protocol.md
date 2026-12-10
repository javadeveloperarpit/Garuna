# Standalone protocol — node.mjs

## Purpose and entry point
This is the version 3 synthetic telemetry program, not the game. It parses role, host, port, key directory, dashboard port and rounds. Sender is UAV001 and listener is UAV002. Rounds default to 2 and are restricted to 1–20. It reads the local Ed25519 private key and peer trusted public key, then initializes `logger` and a nonce cache.

## Function flow
`check` logs PASS or REJECT and throws an error with a layer field. `authenticate` checks identity, timestamp, nonce and signature. `derive` imports peer X25519 key, calculates shared secret and four HKDF keys. `hello` creates the signed object; `handshake` sends/receives the HELLO and FINISHED sequence. `iv`, `seal`, `open` implement authenticated packet exchange; `open` records delivered synthetic plaintext only at the endpoint.

`session` creates a framed channel, logs CONNECT, handshakes, exchanges two messages per direction, logs COMPLETE and closes. Sender sends synthetic battery 87, temperature 24 and marker `UAV-LAB-SAMPLE`; receiver responds with synthetic acknowledgements. Each round uses a new TCP connection and handshake. Failure returns false and the sender sets exit code 2. `startReceiver` allows one active session. The sender waits 300 ms between rounds.

## Run it separately from the game
Stop the flight processes before reusing port 5050. Use `node node.mjs listen RECEIVER_IP 5050 keys 8082` on B and `node node.mjs send RECEIVER_IP 5050 keys 8081 2` on A. Substitute the actual private IP. Dashboard port 0 disables HTTP. Observe endpoint evidence; it contains delivered synthetic plaintext, so do not share it as if it were the observer's capture.

## Expert check
Compare protocol v3 with v5. Both use the same identity files and primitives, but the version field and HKDF context differ. Explain why two exchanges yield two delivered entries per endpoint and four DATA frames on the relay. Test counts are evidence for specific cases only.
