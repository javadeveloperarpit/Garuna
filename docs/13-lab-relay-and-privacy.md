# Authorized relay and privacy monitor

## Two separate tools
`relay.mjs` is the controlled test relay used by the standalone presentation and regression suite. `privacy-monitor.mjs` is the optional read-only observer of explicitly routed virtual flight traffic, with `privacy-monitor.html` as its browser interface. Neither is a generic Wi-Fi interception program. Use only the owned lab endpoints and agreed network.

## Read-only observation
The monitor forwards TCP bytes, decodes stream boundaries for observation, recognizes HELLO, HELLO_ACK, FINISHED and DATA types, and counts frames and bytes. It checks the expected DATA field shape and tag length, but cannot verify the GCM tag without the traffic key. It can display from/to, session ID, sequence, ciphertext, tag and timing. It does not receive private keys or expose the pilot-control endpoint. The observer's dashboard therefore cannot directly decode encrypted coordinates. Endpoint logs and `/state` are different and do contain readable data.

## Use and interpretation
Run the privacy monitor following the root README while the friend receiver stays active, then route the authorized sender through local port 6060. Observe the dashboard on port 8083. A changing ciphertext counter while both pilots see positions demonstrates protected network traffic in this setup. It does not prove that all metadata is hidden, that no endpoint can leak state, or that all ciphertext is correctly encrypted merely because its format looks right.

## Advanced review
The test relay changes only designated synthetic test frames for integrity/freshness checks; interpret rejection using endpoint evidence, not just a relay label. A passive observer can still infer traffic patterns from sizes and timing; no padding or traffic-shaping guarantee is implemented. The monitor runs on the sender laptop in the two-device demonstration, so it does not model a separate machine with OS isolation. Explain the difference between an honest-but-curious observer, an active network adversary and a compromised endpoint.
