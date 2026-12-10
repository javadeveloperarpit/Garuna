# Seven-layer protocol

## Message sequence
```text
A                                      B
HELLO (signed identity, nonce, X25519) ->
                       <- HELLO_ACK (signed, helloHash)
FINISHED_A (HMAC proof)                 ->
                       <- FINISHED_B (HMAC proof)
DATA (AAD, ciphertext, tag)             ->
                       <- DATA (AAD, ciphertext, tag)
```

| Layer | Source mechanism | What it establishes |
|---|---|---|
| 1 | `authenticate`: type/from/to/v | Expected message role and configured identity |
| 2 | Timestamp, nonce cache, exact sequence | Freshness within policy |
| 3 | Ed25519 and `helloHash` | Signed peer messages and transcript binding |
| 4 | X25519, key type and nonzero secret | Ephemeral shared secret |
| 5 | HKDF and `FINISHED_A/B` | Directional keys and possession confirmation |
| 6 | AES-GCM tag and header verification | Confidentiality and integrity of protected data |
| 7 | Session ID, lifetime, message bounds | Session separation and key retirement |

## Transcript and keys
`hash([hello, acknowledgment])` is a SHA-256 digest of the signed transcript. It serves as session identifier and HKDF salt. HKDF produces four 32-byte buffers: A-data, B-data, A-finish, B-finish. The context is `UAV-7LSP/v3 ` for `node.mjs` and `UAV-7LSP/flight-v5 ` for `flight.mjs`. They are not interchangeable. FINISHED uses HMAC on `[side, transcriptHash]`.

## Protected packets
Header fields: type, from, to, session, seq. Header bytes are AAD. A 12-byte IV is four zero bytes followed by an eight-byte big-endian sequence. First send sequence is 1. Separate directional keys avoid nonce reuse between directions. Receiver requires the next expected sequence, session lifetime, matching session ID and valid GCM tag, then validates the payload before flight-state release. Lifetime is 60,000 ms and maximum 1,000 messages per direction; the flight loop rotates after 400 exchanges under normal progress.

## Limits and advanced questions
Timestamp tolerance is ±30 seconds; nonce cache retention is 120 seconds and bound is 10,000 entries. Freshness depends on local clocks and cache state. A peer who owns a valid key can still provide false but well-formed telemetry. Session buffers are overwritten on retirement; this is not a guarantee that every runtime copy is erased. This is a custom research protocol, not a formal proof or a production replacement for standardized secure transports. Explain why key confirmation is needed after X25519 and why L2 checks do not replace GCM verification.
