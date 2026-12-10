# Flight backend — flight.mjs

## Module responsibilities
The backend combines the version 5 handshake with a virtual simulation and local HTTP server. `step` reads fresh pilot controls only when SECURE, computes displacement and updates local state. `payload` records local state and builds a `virtual-flight-state` message. `receive` calls `open` then `validate` before publishing remote state. `session` clears controls, handshakes, exchanges state, rotates and clears peer state on exit.

## Flight math
Initial x is -16 for UAV001, +16 for UAV002, y and z zero. W/S change z; A/D change x; R/Space ascend, F descends; Q/E yaw; L lands. At each step, horizontal input is normalized by `Math.hypot(dx,dz)||1` and scaled by 0.85 virtual m if airborne. For D+W: dx=1,dz=-1, each component is 0.85/√2 ≈ 0.601 m. Vertical displacement is 0.48 m per step; nominal 10 Hz means about 4.8 m/s ascent. Yaw changes 5° per step. World coordinates are clamped to ±100,000 m, altitude 0–45 m. Battery drains 0.008 per airborne step. These are simulation constants, not measured UAV physics. Displayed speed uses unnormalized input magnitude, so diagonal speed can differ from the normalized actual displacement.

## Local HTTP API
GET `/` loads HTML with a per-process random control token. GET `/state` returns UI state; GET `/recording` downloads retained recordings. POST `/input` validates token, payload size, allowed keys and recent pilot client ownership. 204 means accepted; 403 token/host failure; 409 another pilot owns recent input; 400 invalid input. Controls expire after 400 ms. State includes identity, local/remote telemetry, lastPeer, layer status, session counters and input diagnostics. The HTTP server binds loopback.

## Advanced review
The sender targets 100 ms per exchange, minus measured exchange latency; actual update rate can vary. Receiver is driven by incoming messages. Remote fields are validated numerically after authenticated decryption, but plausibility and actual GPS authenticity are not established. Session rotation clears remote state and controls; this may briefly affect flying. The `stopping` flag is not a complete graceful-shutdown implementation. Practice tracing a single R+D input from HTTP request to peer display, then explain failure at every boundary.
