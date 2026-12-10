# Presentation console

## Backend
`presentation.mjs` starts a loopback HTTP server on 8090. It defines thirteen scenario descriptors with ID, title, expected layer, side and rounds. It launches the standalone v3 sender and optional local controlled relay as child processes, captures JSON event output, assigns a run ID plus case token, and evaluates local status. The trusted-endpoint invalid-input case and separate test signing identity are controlled lab checks, not evidence of an external compromise. The receiver must run `node.mjs`, not `flight.mjs`.

## Browser
`presentation.html` loads `/state` every 750 ms and submits selected IDs to `/run`. The backend checks local Host, Origin and lab token, validates selected cases and guards concurrent runs. The UI displays NOT RUN, RUNNING, LOCAL PASS, FAIL, ERROR and RECEIVER EVIDENCE NEEDED. Import the receiver's JSON from its endpoint dashboard; matching uses a CASE token inside a connection group. Normal cases require expected COMPLETE and DELIVERED counts. Receiver-side rejection needs matching layer evidence. The export combines local and imported results.

## Demonstration
First show normal exchange. Then demonstrate the controlled tests on the authorized setup and import the receiver's evidence. Distinguish executed counts from locally verified and independently confirmed counts. The case token correlates reports; it is not a signed audit proof. The controller is configured for receiver port 5050 and relay 6060; stop conflicting processes first.

## Expert review
The source checks `state.running` before reading a request body; concurrent asynchronous requests warrant further review. The imported JSON is manually transferred and can be modified, so independent here means a separately collected endpoint report, not cryptographically trustworthy attestation. A local pass and a receiver confirmation mean different things. Practice explaining these distinctions without exaggerating the test coverage.
