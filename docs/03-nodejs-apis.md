# Node.js APIs

## Runtime and modules
`import * as crypto from 'node:crypto'` imports a namespace; `import { spawn } from 'node:child_process'` imports a named export. `node:` denotes a built-in module. `import.meta.url` is the module URL; `fileURLToPath` converts it to a filesystem path. `process.cwd()` is the current working directory, which may differ from the file location. `process.argv.slice(2)` skips the executable and script path.

| Module | Project role |
|---|---|
| `node:crypto` | Randomness, signatures, X25519, HKDF, AES-GCM |
| `node:net` | TCP client/server |
| `node:http` | Local dashboard endpoints |
| `node:fs` | Keys, HTML, logs, temporary files |
| `node:path` | Platform-independent path construction |
| `node:child_process` | Launch isolated test processes |
| `node:os` | Temporary directory |
| `node:assert/strict` | Test assertions |
| `node:string_decoder` | Observer UTF-8 stream decoding |

## Buffers and streams
A Buffer is a byte sequence. `Buffer.from('ABC')` contains bytes 65, 66, 67. `.toString('hex')` returns `414243`; `.toString('base64')` returns `QUJD`. `Buffer.alloc(12)` creates 12 zero bytes. `writeBigUInt64BE` writes a big-endian unsigned 64-bit integer. A socket is a duplex stream: data can arrive in chunks of arbitrary boundaries. `setEncoding('utf8')` decodes stream bytes to strings.

## Files and processes
`readFileSync` blocks the JS thread until reading completes; `writeFileSync` writes bytes; `appendFileSync` appends log lines. `mkdirSync({recursive:true})` creates parent directories. `spawn` starts another process asynchronously; `spawnSync` waits for completion. Exit status 0 is success by convention; the standalone sender uses 2 for a failed round. `process.execPath` is the actual Node executable.

## Expert check
Explain why separate child processes provide independent memory but not independent physical devices. Describe event-loop I/O, callbacks, promises and the effect of synchronous log writes on latency. Distinguish `error`, `end`, `close` and a timeout on a socket. Practice with non-secret sample strings; never print real private keys.
