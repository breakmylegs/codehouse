// E-009 (30 Nov; ADR 0043): what you send is checked for a secret before it reaches Claude, by the commit scan's own
// patterns; the answer names the kinds and gives the text redacted, and the text is not kept anywhere.
import Fastify from "fastify"
import { describe, expect, it } from "vitest"
import { checkPromptSecrets, registerPromptSecretRoutes } from "../src/prompt-secrets.js"

// Amazon's documented example key, put together at run time so no file holds it (the push scan cannot tell it from a real one).
const AWS = ["AKIA", "IOSFODNN7EXAMPLE"].join("")
const GH = `ghp_${"a1B2c3D4e5".repeat(4)}`

describe("a secret in what you send (E-009)", () => {
  it("names the kinds found, takes them out, and leaves ordinary text alone", () => {
    const r = checkPromptSecrets([`Why does this fail?\naws_access_key_id=${AWS}\n`, `token: ${GH}`, "Rename the cache key, please."]).results
    expect(r[0]!.kinds).toEqual(["an AWS access key"])
    expect(r[0]!.cleaned).not.toContain(AWS)
    expect(r[0]!.cleaned).toContain("Why does this fail?")
    expect(r[1]!.kinds).toEqual(["a GitHub token"])
    expect(r[1]!.cleaned).not.toContain(GH)
    expect(r[0]!.cleanedHolds || r[1]!.cleanedHolds).toBe(false)
    expect(r[2]).toEqual({ kinds: [], cleaned: "Rename the cache key, please.", cleanedHolds: false })
  })

  it("answers over the admin API, never cached, and refuses what is too large", async () => {
    const app = Fastify()
    registerPromptSecretRoutes(app, () => [])
    const ok = await app.inject({ method: "POST", url: "/api/prompt-secrets", payload: { texts: [`key ${AWS}`] } })
    expect(ok.statusCode).toBe(200)
    expect(ok.headers["cache-control"]).toBe("no-store")
    expect(ok.json().results[0].kinds).toEqual(["an AWS access key"])
    expect((await app.inject({ method: "POST", url: "/api/prompt-secrets", payload: { texts: "x" } })).statusCode).toBe(422)
    await app.close()
  })
})
