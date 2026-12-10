# Configuration and launchers

## package.json
`name` identifies the package; `version` is a package release label; `private:true` prevents accidental npm publishing; `type:module` selects ECMAScript module defaults for `.js`; `.mjs` is a module regardless. `engines.node: >=20` declares the supported runtime range. `scripts` maps npm commands to Node entry points. `&&` runs the second suite only when the first command succeeds. Package version 5.0.0 is not the same as protocol version 3 or 5, nor the v5.2 UI patch label.

## Windows launchers
`@echo off` suppresses command echo, `cd /d "%~dp0"` changes to the launcher's folder (and drive), `set /p` reads input, `%IP%` substitutes an environment variable, and `pause` keeps the window open. The receiver and sender launchers default to the previously used IP; replace it when the network changes. The privacy monitor launcher is in its separate add-on directory.

## File hygiene
Keep source, README and docs under version control. Keep actual keys, recordings, JSONL logs and test identities outside public commits. Example suggested ignore patterns (add only if consistent with your repository):

```gitignore
keys/
presentation-test-keys/
*.private.pem
*.jsonl
*-flight-recording.json
uav-research-*.json
node_modules/
```

A `.gitignore` does not remove files already tracked or erase history. Rotate compromised keys if they have been exposed. Public keys are shareable but verify fingerprints before trusting them. Never publish private flight recordings as demonstration evidence without appropriate permission.

## Practice
Explain `npm run presentation` vs `node presentation.mjs RECEIVER_IP`; how npm forwards arguments with `--`; and why cwd affects key path lookup. Check the actual launcher before assuming its working directory.
