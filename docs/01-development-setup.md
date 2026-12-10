# Development setup

## Start with an empty workspace
Install Node.js 20 or later. In PowerShell, run `node --version` and `npm --version`. Node executes JavaScript outside the browser; npm runs scripts defined in `package.json`. This project does not require third-party runtime packages. Use an editor such as VS Code and open the folder containing the source files.

```powershell
mkdir uav-learning
cd uav-learning
node --version
npm --version
```

Create `hello.mjs` in the learning folder:

```js
const identity = 'UAV001';
console.log(`Hello ${identity}`);
```

Run `node hello.mjs`. Expected output: `Hello UAV001`. `const` declares a binding, the backticks form a template literal, `${identity}` interpolates a value, and `console.log` prints to the terminal. `.mjs` explicitly denotes an ECMAScript module.

## Move to the project
Copy the existing project source into a separate folder. On the first laptop generate `node identity.mjs UAV001 keys`; on the second generate `node identity.mjs UAV002 keys`. Exchange public files only and compare their fingerprints using a trusted channel, following the root README. Never overwrite a working identity merely to restart the program.

On the receiver, run `ipconfig` and find the Wi-Fi IPv4 address. Use that address in both commands:

```powershell
# Receiver (replace with its actual IPv4 address)
node flight.mjs listen 172.16.225.221 5050 keys 8082
# Sender (on the other laptop)
node flight.mjs send 172.16.225.221 5050 keys 8081
```

Open `http://localhost:8082` on receiver and `http://localhost:8081` on sender. `LISTEN` means ready for a connection, not authenticated. `SECURE` indicates a completed handshake. Stop with Ctrl+C. Check TCP with `Test-NetConnection 172.16.225.221 -Port 5050` on the sender if needed. This proves reachability only, not authentication.

## Expert check
Identify which process owns which private key, which IP is remote, and which ports are local HTTP versus peer TCP. Explain why a browser cannot run `node:net` directly. Rebuild the hello example without copying it, then explain each token. Do not use an existing production keys directory for practice.
