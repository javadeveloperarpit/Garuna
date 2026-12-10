# Automated testing

## Running the suites
From the project root: `npm test` runs `node test.mjs && node flight-test.mjs`. `npm run flight-test` runs only the flight suite. These use built-in Node APIs and disposable directories rather than real identities.

## Protocol suite
`test.mjs` creates independent A/B/R folders, generates test identities and exchanges public keys. It starts a receiver, optionally a controlled relay, and a sender. It waits for LISTEN and exit status. Eleven cases cover direct/observe, unknown identity, repeated HELLO, signed-field integrity, responder signature, key confirmation, ciphertext and header integrity, duplicate DATA and old session. The expected receiver or sender log must contain REJECT at the designated layer, and failed sender exit code must be 2. Normal cases require delivered evidence and exit 0. The relay log is checked for absence of a known plaintext marker. This is a narrow confidentiality check, not a proof.

## Flight suite
`flight-test.mjs` allocates five local ports and starts actual child processes. It polls `/state`, verifies sender's seven PASS layers and bidirectional remote state, submits input via the local HTTP token, checks movement/altitude, both UAV recording entries, remote clearing on disconnect and rejection of a corrupted protected frame. The supplied five-case suite does not fully assert both endpoints' layer status or test browser rendering. Earlier open-world patch had a separate extended boundary test; do not assume it is part of this exact supplied suite.

## Debugging and limitations
An assertion throws on a failed condition; `finally` stops processes and removes temporary files. Ports may race between allocation and bind, fixed ports may already be occupied, child exit events may be missed by late listeners, and fixed cleanup delays can be flaky. Loopback is real TCP but not a physical Wi-Fi or browser test. Preserve logs on failures in an isolated test environment. Report what was actually executed and what remains untested. A new README or formatting change does not imply tests have been rerun.
