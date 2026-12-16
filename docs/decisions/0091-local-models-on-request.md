# 0091: Codehouse downloads and runs local models when you choose (owner, 16 Dec)

Status: accepted, 16 Dec 2026. Owner: "can we add to codehouse the ability for it to download and run local models if
the user chooses it". The owner is allowed to run local models: the new laptop is for Accenture AI developers, with an
NVIDIA RTX 5000 Ada (16 GB).

Supersedes one line of ADR 0011: "It needs IT to package the runtime; Codehouse will not download one itself." That
was written before the owner's 9 Nov decision "No IT requests". Everything else in ADR 0011 and in
`apps/host/src/providers/local-runtime.ts` stands: a runtime on 127.0.0.1 only, never a redirect, Ollama 0.17.1 or
newer, models only from your list, a digest when listed, the licence shown, and IT's signed list of models, when there
is one, having the last word.

Choices made under the owner's standing "choose the recommended option" (for the owner to confirm):

- **Ollama**, not Foundry Local: the widest choice of open models, NVIDIA GPUs used with no code in Codehouse, and the
  digest checks Codehouse already makes. A Foundry Local you install yourself stays supported as before.
- **Ollama's version is pinned in Codehouse**, with the SHA-256 of each platform's archive, as dependencies are pinned
  in the lockfile. A newer Ollama arrives with a Codehouse update, never by itself.

## Decision

### The runtime

- **Off until you choose it**, in Settings, Sessions, Local models, on the desktop only. Never from the phone, a push
  channel, CNW or a Claude session: it is an admin API call, not a tool.
- **Downloaded from Ollama's GitHub release** of the pinned version (`ollama-windows-amd64.zip`, `ollama-darwin.tgz`),
  over HTTPS with no redirect away from GitHub's release hosts. The archive is refused unless its SHA-256 is the one
  written into Codehouse. Nothing is run before that check.
- **Unpacked into Codehouse's data folder** (`runtimes/ollama-<version>`), so no administrator rights and nothing in
  Program Files or Applications. A partial download or unpack is deleted, never used.
- **Run by the Host** as `ollama serve` with `OLLAMA_HOST=127.0.0.1:<free port>` and `OLLAMA_MODELS` in the data
  folder. It has no updater of its own in this form. It stops when the Host stops, and starts again with the Host only
  if you left it on. Invariant 7 holds: it listens on this computer only, and the existing runtime check refuses
  anything else.
- **The runtime settings are filled in by Codehouse** (kind `ollama`, its address, the models you downloaded), so every
  existing check applies to it unchanged.

### Models

- **Downloaded through the runtime** (`/api/pull`) from a short list of suggested models with their size and whether
  they fit the graphics card's memory, or by name. Progress is shown and a pull can be stopped.
- **Pinned after download:** the model's digest, as the runtime reports it, is written to its entry, so only that exact
  copy is used afterwards. Its licence is shown before first use (B19). IT's list still applies.
- **Remove** deletes a model and frees its space.

### Records

- Each install, start, stop, model download and removal is audited by name, size and digest only (invariant 13). No
  credential exists or is sent (invariant 6 untouched).

### Updating the runtime

- A Codehouse update that pins a newer Ollama offers **Update the runtime** on the desktop. The new version is
  downloaded and checked beside the old one, and the old one is removed only after the new one answers the runtime
  check. Models are kept.

## Consequences

- Codehouse now downloads and runs a third-party program, so the threat model gains entries for a swapped archive
  (refused by the pinned hash), a runtime that listens beyond 127.0.0.1 (refused by the runtime check), and a model
  that changes after download (refused by its digest).
- The Windows archive is large (about 1.8 GB, as it carries NVIDIA's CUDA libraries); the window says so before it
  starts.
- Mac and Windows get the same feature (one look and layout, CLAUDE.md "Two machines").
