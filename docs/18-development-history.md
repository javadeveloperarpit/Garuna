# Development history and decisions

## Supported development stages
The initial research design specifies identity trust, freshness, mutual authentication, ephemeral key agreement, key derivation/confirmation, authenticated encryption and lifecycle management. Earlier lab archives include v2 and v3, then v4 presentation tooling and v5 flight simulation. The standalone `node.mjs` retains protocol version 3. The flight backend uses protocol version 5 and a separate HKDF context.

The v5.1 patch introduced WebGL graphics, camera modes and input diagnostics. v5.2 extends the virtual world from the earlier small bounded airfield to ±100 km in x/z and adds a minimap. Both endpoints need the corresponding backend limits. The optional Privacy Monitor displays protected traffic without receiving the session secrets. Later formatting work reorganized code, meaningful local identifiers and section comments while intending to preserve wire contracts.

## Why changes matter
- Separate directional traffic keys and sequence IVs establish nonce domains.
- Fresh sessions and retirement limit the lifetime of traffic keys.
- Input ownership and expiration help avoid competing tabs and stale pilot commands.
- Terrain streaming bounds cached local content despite a large map.
- Evidence correlation prevents reporting an unobserved receiver rejection as confirmed.

## Change discipline
For every actual edit, record file, before/after behaviour, reason, compatibility effect, test command and observed result. Re-run tests after coordinated changes. A formatting-only change must preserve serialized field order, endpoint paths, data names, control token substitution and expected error/status strings. Do not claim a particular design decision or historical test result unless its source or recorded evidence supports it.

## Next steps for mastery
Reconstruct a small TCP message channel, then identity generation, then a signed handshake, then protected synthetic telemetry, then the simulator. Do this in a separate learning workspace. The operational project remains frozen until modifications are intentionally tested.
