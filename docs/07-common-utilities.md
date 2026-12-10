# Common utilities — common.mjs

## Function reference
| Function | Inputs and return |
|---|---|
| `enc(value)` | JSON-serializable value → UTF-8 Buffer |
| `B(value)` | Base64 input → Buffer |
| `hash(value)` | SHA-256 of `enc(value)` → hex string |
| `pub(key)` | SPKI DER public key → Base64 string |
| `key(value)` | SPKI DER Base64 → public KeyObject |
| `sign(message,key)` | Object plus Base64 Ed25519 `sig` |
| `verify(message,key)` | Boolean signature result; false on errors |
| `mac(key,value)` | HMAC-SHA256 over `enc(value)` → Base64 |
| `same(a,b)` | Decodes, checks equal lengths and compares bytes |
| `nonce()` | 24 random bytes → 48 hex characters |
| `pair()` | X25519 private/public KeyObjects |
| `privateHost(host)` | Valid private or loopback IPv4 string, or throws |
| `port(value)` | Integer from 1024 to 65535, or throws |
| `logger(role,port,file)` | Event log and optional HTTP dashboard |
| `channel(socket)` | Object with `send`, `recv`, `end`, `destroy` |
| `connect(host,port)` | Promise resolving to a connected socket |

## Follow the data
For `enc({x:2})`, JSON is `{"x":2}` and the buffer is 7 bytes. `sign` spreads the body into a new object and appends `sig`; `verify` destructures the signature and verifies exactly the remaining serialized fields. Hashing and signature serialization must agree on both sides. `timingSafeEqual` compares same-length buffers; length checks and surrounding code are not automatically constant-time.

## Channel internals
When `recv()` is called, it returns a queued message, rejects on a recorded failure, or returns a new pending promise. The data event parses lines and resolves a waiter or queues the object. `fail` rejects pending waiters. Socket timeout is 15 seconds of inactivity, not the 60-second cryptographic session lifetime. Logger retains up to 3,000 events and can append JSONL records.

## Expert review
JSON key order is part of this implementation's serialization convention; a formal interoperable protocol would define canonical serialization. Frame limits count string units; the implementation does not explicitly handle write backpressure. Logs are local evidence, not signed audit records. Test malformed JSON only in the authorized local lab.
