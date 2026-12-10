# Cryptography foundations

## Representation versus secrecy
A bit is 0 or 1; eight bits form a byte. Hex represents four bits per character; Base64 represents six bits per character (with padding). Encoding is reversible without a key. Encryption requires a key for recovery. Hashing maps input to a fixed-size digest and is not an encryption algorithm.

SHA-256 gives 256 bits (32 bytes, 64 hex characters). A 24-byte random nonce has 192 bits and 48 hex characters. For n independent uniformly random 192-bit nonces the approximate collision probability is n(n-1)/2^193 when n is small relative to 2^96. This is an idealized model, not a proof of software correctness.

## Authentication primitives
Ed25519 signs with a private key and verifies using the matching public key. It does not encrypt telemetry. X25519 allows both sides to derive a shared secret from their own ephemeral private key and the peer's public key. It does not by itself authenticate who owns that peer key. The signed handshake binds identities to ephemeral keys. HKDF uses extract and expand to derive independent-purpose keys from shared secret and context. HMAC-SHA256 confirms possession of the derived keys without sending them.

## Authenticated encryption
AES-256-GCM uses a 256-bit key, a nonce/IV, plaintext and additional authenticated data (AAD). It outputs ciphertext and a tag. The tag authenticates ciphertext and AAD; AAD is not encrypted. A nonce must never repeat under the same key. This project uses directional keys and sequence-derived IVs. A 128-bit tag does not mean a real system is unbreakable; correct usage and limits matter.

## Mathematics
For an ideal 256-bit key with exhaustive search, average guesses are 2^255, assuming a uniformly chosen key and one correct candidate. This does not quantify weaknesses in implementation, compromised devices, side channels or availability. Do not claim all seven layers multiply their key sizes.

## Practice
Hash a harmless string using `crypto.createHash('sha256').update('hello').digest('hex')`. Explain why a public key fingerprint is not a private key. Explain why a signature and a MAC are different and why encryption without authentication would not be enough.
