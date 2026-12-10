# Networking

## Network model
IPv4 is a 32-bit address. `127.0.0.1` is loopback, not the remote laptop. Private IPv4 blocks are 10/8, 172.16/12 and 192.168/16. The project restricts configured addresses to those ranges and loopback. This is a scope restriction, not authorization by itself. A subnet mask determines which addresses are on the same local network. A port identifies a transport endpoint on a host.

TCP provides an ordered reliable byte stream, not application messages. Its connection handshake is distinct from the cryptographic UAV handshake. A sender opens a socket; a listener accepts it. `net.createConnection` and `net.createServer` implement these roles.

## Application framing
The common module sends `JSON.stringify(message) + '\n'`. Incoming chunks are accumulated until a newline; each complete line is parsed. One TCP chunk may contain half a JSON object or several full messages. The queue handles already-arrived messages and pending promises handle future messages. Frame-size and queue limits reduce unbounded resource use. The existing frame limit is 65,536 JavaScript string code units, not necessarily 65,536 bytes.

## Port map
5050 is the default peer TCP service; 6060 the optional explicitly routed relay/observer; 8081 and 8082 pilot dashboards; 8083 observer dashboard; 8090 presentation console. HTTP GET reads data; POST submits an input or starts an experiment. Local dashboards bind to loopback. The receiver binds to its specified private address. The remote flight link uses TCP, not browser HTTP.

## Troubleshooting
If `LISTEN` appears, run the matching sender with the same receiver port and compatible version. If TCP fails, check IP, firewall and network client isolation. If TCP works but handshake fails, check trusted public keys, clock difference and protocol version. Do not disable the firewall globally.

## Advanced distinction
TCP delivers bytes in order; application sequence numbers still matter for authenticated message freshness. Encryption does not hide packet timing, destination addresses or packet lengths. A deliberately routed relay is not a general Wi-Fi sniffer. Explain why the HTTP token is not the TCP session key.
