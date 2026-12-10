# Presentation and viva

## Suggested demonstration sequence
Start with the problem: two virtual UAVs exchange private telemetry over a network. Show both device identities and public fingerprint comparison; do not open private files. Show the connection establishment, all seven layer status cards, two independent pilots, synchronized positions and minimap. Then show the passive Privacy Monitor with ciphertext and visible metadata, not plaintext coordinates. For controlled security tests, stop the flight processes and switch to the v3 standalone receiver and presentation console. Import independent receiver evidence, explain confirmed versus pending results and finish with limitations.

## Viva questions and model answers
**Why Ed25519 and X25519?** Ed25519 authenticates signed messages; X25519 establishes an ephemeral shared secret. Their responsibilities differ.

**Why HKDF?** It derives purpose-separated keys from shared material and transcript context rather than directly using a shared secret as a traffic key.

**Why encrypt after authentication?** Encryption without authenticated peer identity can establish a secure-looking connection with the wrong party. Transcript signatures and key confirmation bind the session.

**Why does AAD remain visible?** Routing/session fields must be available to the receiver; GCM authenticates them without concealing them.

**What prevents replay?** Timestamp/nonce checks during handshake, exact sequence within a session, session identifier and expiry. These are scoped checks, not an absolute guarantee.

**What does the relay prove?** Specific controlled scenarios produced expected observations or rejections; no general network compromise or formal security theorem is established.

**Is the map infinite?** No; 200×200 km finite virtual region with local procedural tiles. No physical drone, GPS receiver or flight certification.

**What if the endpoint is compromised?** The endpoint has plaintext and local identity keys; network encryption cannot independently protect it from arbitrary local compromise.

**What is the main research contribution?** An educational implementation and demonstrable integration of a seven-layer protocol with virtual cooperative telemetry and controlled evidence, not invention of the standard cryptographic primitives.

## Expert presentation standard
Be able to draw the handshake from memory, name the input/output of each primitive, trace one keyboard press through local HTTP and protected TCP, calculate peer distance, interpret a rejected frame, and identify limitations. Report actual results with the run context. Do not claim that the system is unhackable, real-aircraft safe or formally verified.
