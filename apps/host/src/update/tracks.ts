/**
 * T-133: two tracks from the same repository, product id and signing key. Stable reads releases/latest, as every
 * installed copy always has (its names never change). Nightly reads the release tagged NIGHTLY_CHANNEL_TAG, which is
 * never Latest and holds the newest update.json and update.sig of any release, stable or nightly; each version's
 * signature and parts stay on its own release (v<version>), so a nightly is checked exactly as a stable one is.
 * Moving from Nightly back to Stable never goes back a version: you stay where you are until Stable passes it (and
 * Settings can still undo the last update, as before).
 */
import { UPDATE_FILE, UPDATE_SIGNATURE } from "./tree.js"
import type { LatestRelease, UpdateSource } from "./source.js"

export type UpdateTrack = "stable" | "nightly"
export const UPDATE_TRACKS: readonly UpdateTrack[] = ["stable", "nightly"]
export const NIGHTLY_CHANNEL_TAG = "nightly-channel"
export const nightlyChannel = {
  tag: NIGHTLY_CHANNEL_TAG,
  manifest: UPDATE_FILE,
  signature: UPDATE_SIGNATURE,
  tagOf: (version: string) => `v${version}`,
}

export const isTrack = (v: unknown): v is UpdateTrack => v === "stable" || v === "nightly"

/** The source of whichever track is chosen, read at each call. */
export class TrackSource implements UpdateSource {
  constructor(
    private readonly track: () => UpdateTrack,
    private readonly stable: UpdateSource,
    private readonly nightly: UpdateSource,
  ) {}

  #now(): UpdateSource {
    return this.track() === "nightly" ? this.nightly : this.stable
  }

  describe(): string {
    return this.track() === "nightly" ? `${this.nightly.describe()} (the Nightly track)` : this.stable.describe()
  }

  latest(): Promise<LatestRelease | undefined> {
    return this.#now().latest()
  }

  download(version: string, archive: string, expect: { size: number; sha256: string }, file: string, onBytes: (n: number) => void): Promise<void> {
    return this.#now().download(version, archive, expect, file, onBytes)
  }
}
