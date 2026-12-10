# Identity and trust — identity.mjs

## Source walkthrough
The file imports `node:crypto`, `node:fs`, `node:path`. `process.argv.slice(2)` reads the UAV ID and destination directory. It accepts only UAV001/UAV002 and a nonempty directory. `mkdirSync` creates the destination. `generateKeyPairSync('ed25519')` returns two KeyObjects. The file paths are `<id>.private.pem` and `<id>.public.pem`. Existing paths are checked and exclusive write flag `wx` prevents overwriting.

`privateKey.export({type:'pkcs8',format:'pem'})` produces a PEM representation of a private key in PKCS#8. `publicKey.export({type:'spki',format:'pem'})` produces a public key in SubjectPublicKeyInfo. PEM is textual armor around encoded data; DER is binary ASN.1 encoding. SHA-256 is calculated on the public key DER bytes, not the entire PEM text. This avoids newline formatting differences. Only the public key is shared.

## Trust is a deployment step
On A, store A private key and B trusted public key. On B, store B private key and A trusted public key. Compare fingerprints out of band (for example, in person). A matching fingerprint only verifies the compared key; the comparison channel must be trustworthy. File mode `0o600` restricts POSIX private file access, but Windows ACLs require separate attention. Keys are not encrypted at rest by this script.

## Practice
Generate identities in a new disposable folder, record only public fingerprints, then rerun and observe the overwrite error. Verify that the original files remain unchanged. Explain what happens when a peer has the wrong public key (signature verification fails). Never copy private files between laptops.

## Expert discussion
An identity signing key is long-lived; an ephemeral X25519 key is newly generated per handshake. If an endpoint or its signing key is compromised, identity authentication may no longer provide the intended trust. No certificate authority or automatic revocation service is implemented.
