# internal-soul-tlog

## Internal ADHVAN Repository Notice

This repository is an internal ADHVAN hardening workspace.

It is not a public SWALL release artifact, not a partner-facing package, and not an external reference implementation. Do not share, publish, fork, export, demo, or quote material from this repository externally without explicit ADHVAN approval.

Public, partner-facing, auditor-facing, or other external materials must be prepared through a separate reviewed extraction process with clean history and explicit disclosure scope.

Public archive and witness for the [SWALL](<SWALL_PLATFORM_REPO>) transparency log. The witness is operated by SWALL, with its own key; it is not an independent third party. Witnesses outside SWALL are planned, not running.

## What this repo does

Every time SWALL issues a credential, it appends a leaf to a Merkle tree and publishes a **Signed Tree Head (STH)** — a snapshot of the tree root signed with the authority Ed25519 key. That STH is committed to this repo as `sth/{YYYY-MM-DD}/{treeSize}.json`.

Whenever started manually, a GitHub Actions workflow in this repo:

1. Fetches the latest STH from the SWALL API
2. Resolves the authority identity from `/.well-known/swall.json` and verifies the authority signature — refuses to co-sign if it doesn't check out
3. Signs the same payload with a **separate witness key** (held in this repository's Actions secrets, operated by SWALL)
4. Posts the co-signature back to the API (stored in Firestore, served to browsers)
5. Updates the archive file in this repo to add `witnessSignature`

The result: each archived STH carries two Ed25519 signatures from two separate keys, both operated by SWALL. Anyone can verify both without trusting any server; the second key shows that the log did not fork between checks, not that a third party agreed.

**Status:** the SWALL API is offline while the platform is developed locally, and the witness workflow runs only when started manually (2026-11-22, to save GitHub Actions usage), so no new tree heads are archived. The archive up to the last successful run stays verifiable.

## Archive format

```
sth/
  2026-05-18/
    862.json   ← STH for tree_size=862
    863.json
    ...
  2026-05-19/
    ...
```

Each file:

```json
{
  "sth": {
    "root": "502834a9d459c0ef...",
    "treeSize": 904,
    "timestamp": "2026-05-19T02:46:08.411Z",
    "nodeId": "<AUTHORITY_NODE_ID>"
  },
  "signature": "K4b3A-dD7UQ3fGL...",
  "witnessSignature": "ozvY-AfbjBhv...",
  "witnessKeyId": "<WITNESS_KEY_ID>",
  "witnessedAt": "2026-05-19T02:50:01.000Z"
}
```

Files without `witnessSignature` were committed by the API but not yet co-signed.

## Verifying a signature

Using the [Web Crypto API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API) or Node.js `crypto`:

```js
import { canonicalize } from 'json-canonicalize';

const sthFile = await fetch(
  '<TLOG_ARCHIVE_RAW_URL>'
).then(r => r.json());

const payload = new TextEncoder().encode(canonicalize(sthFile.sth));

// Verify authority signature
const authorityKey = await fetchEd25519Key('https://<CANONICAL_SWALL_DOMAIN>/.well-known/swall.json');
const authorityOk  = await crypto.subtle.verify('Ed25519', authorityKey, fromB64url(sthFile.signature), payload);

// Verify witness signature
const witnessKey = await fetchEd25519Key('https://<CANONICAL_SWALL_DOMAIN>/.well-known/witness-swall.json');
const witnessOk  = await crypto.subtle.verify('Ed25519', witnessKey, fromB64url(sthFile.witnessSignature), payload);
```

Both signatures cover the same canonical JSON payload (`json-canonicalize` of the `sth` object).

## Witness key

The witness public key is published at:

```
<SWALL_API_BASE>/.well-known/witness-swall.json
```

The signing workflow is `.github/workflows/witness.yml` in this repo. The `WITNESS_PRIVATE_KEY` lives in GitHub Actions Secrets and is never exposed.

## Running the witness by hand

The signer is a plain Node program, so it can run on your own machine instead of GitHub Actions. This is the way to run it while the API is offline or while hosted Actions is unavailable. Do not register a self-hosted runner for this repository: it is public, and a fork pull request could run code on that machine.

```
npm ci && npm run build
export SWALL_ENV=development        # required: development, test, staging or production
export SWALL_API_BASE=<base URL of the SWALL API>
export WITNESS_PRIVATE_KEY=<base64url raw 32-byte Ed25519 private key>
export SWALL_AUTHORITY_PUBLIC_KEY=<base64url raw authority public key>   # optional pin
export SWALL_LOG_PATH=/swall/trust/log                                   # optional, default /swall/log
node dist/cli/sign-sth.js
```

Run it from the repository root. The signer fetches the authority identity, checks the authority signature and that the head extends the last one it co-signed, co-signs, and posts the signature to the API. It then adds the witness signature to the archive file `sth/<date>/<treeSize>.json`, but only if the API has already committed that file. Commit the result by hand with `git add sth/`, as the workflow does.

Keep `WITNESS_PRIVATE_KEY` on your own machine and out of shell history; it is the same key the workflow reads from Actions secrets.

To try it without any real key, run a throwaway local API with a synthetic witness key (`WITNESS_PUBLIC_KEY` on the API), a synthetic authority key and its own storage. Against such an API the signer verifies the authority signature, co-signs, and the API accepts the signature. A second run reports "already co-signed". With a local API the archive file does not exist, so the signature is stored with the API only and the signer says so.

## Why a public witness?

A transparency log is only useful if its append-only property is independently verifiable. The authority signature proves the SWALL server signed a given tree head. The witness signature proves a **separate process** (this GitHub Actions workflow, auditable by anyone, but still operated by SWALL) also saw and validated that tree head. Together they make silent log equivocation detectable.
