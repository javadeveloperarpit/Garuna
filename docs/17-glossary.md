# Glossary

## Language and runtime
| Term | Meaning / source use |
|---|---|
| `import`, `from`, `as`, `export` | Module loading, alias and public bindings; common.mjs |
| `const`, `let` | Block-scoped binding declarations |
| `function`, `return` | Function definition and result |
| `async`, `await` | Promise-returning function and asynchronous suspension |
| `new`, `throw`, `try`, `catch`, `finally` | Construction, errors and cleanup |
| `if`, `else`, `for`, `while`, `break` | Control flow |
| `===`, `!==`, `&&`, `||`, `!` | Strict comparison and logical operators |
| `?.`, `??`, `...` | Optional chaining, nullish default, spread/rest |
| `=>`, `++`, `+=`, `^` | Arrow function, increment, addition assignment, bitwise XOR |
| JSON | Text representation of structured data |
| Buffer | Node byte storage |
| Promise | Future completion or rejection |
| Map / Set | Key-value collection / unique values |
| Event loop | Scheduling of JS callbacks and asynchronous I/O |
| DOM | Browser document object model |
| Blob | Browser binary data object used for exports |
| API | Interface exposed for another component to use |
| CLI | Command-line interface |
| ESM | ECMAScript modules |

## Networking and security
| Term | Meaning / source use |
|---|---|
| TCP | Ordered reliable byte stream |
| HTTP | Request/response application protocol |
| IPv4 / port | Host address / transport endpoint number |
| Loopback | Local host only, 127.0.0.1 |
| Socket | Network communication endpoint |
| Frame | One newline-delimited JSON application message |
| RTT | Measured round-trip time |
| Nonce | Value intended for one use in a context |
| Replay | Reuse of a previously sent message |
| Entropy | Uncertainty of a random source |
| SHA-256 | 256-bit cryptographic hash |
| HMAC | Keyed message authentication code |
| Ed25519 | Digital signature scheme |
| X25519 | Elliptic-curve key agreement |
| HKDF | Extract-and-expand key derivation |
| AES-256-GCM | Authenticated encryption using 256-bit AES key |
| AAD | Additional authenticated but unencrypted data |
| IV | Initialization vector / nonce for GCM |
| Tag | Authentication value for ciphertext and AAD |
| PEM / DER | Text-armored / binary key encodings |
| SPKI / PKCS#8 | Public / private key structures |
| Transcript | Ordered handshake messages |
| Session | Bounded communication context with derived keys |
| Fingerprint | Public key digest for comparison |
| Rekeying | Establishing new session keys |
| Threat model | Assumptions about adversaries and protected assets |

## Simulation and graphics
| Term | Meaning |
|---|---|
| Telemetry | Reported state measurements (virtual here) |
| Yaw | Rotation about vertical axis |
| Bearing | Direction of peer relative to north |
| HUD / FPV | Heads-up display / first-person view |
| Vector / matrix | Ordered coordinates / linear transformation representation |
| Mesh / vertex | Geometry of triangles / point in geometry |
| Shader | Program executed by graphics pipeline |
| WebGL / GLSL | Browser graphics API / shader language |
| Interpolation | Smooth transition between values |
| Procedural generation | Algorithmically generated content |
| Chunk streaming | Loading nearby terrain and retiring distant terrain |
| Assertion | Test condition that must hold |
| Regression | Previously working behaviour that breaks |
| JSONL | One JSON record per line |

This is a starter searchable glossary, not an exhaustive inventory of every identifier. Add exact source references and examples as each file is studied.
