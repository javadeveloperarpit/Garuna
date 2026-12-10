
import * as crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [id, directory] = process.argv.slice(2);
const validIdentities = ['UAV001', 'UAV002'];

// Identity configuration

if (!validIdentities.includes(id) || !directory) {
    throw new Error('Usage: node identity.mjs UAV001 keys');
}

fs.mkdirSync(directory, {
    recursive: true,
    mode: 0o700
});

// Key generation

const { privateKey, publicKey } =
    crypto.generateKeyPairSync('ed25519');

const privateKeyPath = path.join(
    directory,
    `${id}.private.pem`
);

const publicKeyPath = path.join(
    directory,
    `${id}.public.pem`
);

if (
    fs.existsSync(privateKeyPath) ||
    fs.existsSync(publicKeyPath)
) {
    throw new Error('Identity already exists; refusing overwrite');
}

// Key storage

fs.writeFileSync(
    privateKeyPath,
    privateKey.export({
        type: 'pkcs8',
        format: 'pem'
    }),
    {
        mode: 0o600,
        flag: 'wx'
    }
);

fs.writeFileSync(
    publicKeyPath,
    publicKey.export({
        type: 'spki',
        format: 'pem'
    }),
    {
        flag: 'wx'
    }
);

// Public key fingerprint

const fingerprint = crypto
    .createHash('sha256')
    .update(
        publicKey.export({
            type: 'spki',
            format: 'der'
        })
    )
    .digest('hex');

console.log('Share ONLY', publicKeyPath);
console.log('Verify fingerprint out of band:', fingerprint);
