// @vitest-environment jsdom
// ADR 0091: the Local models card. Install says the size first, starting asks before it replaces your own runtime,
// and models say whether they fit the graphics card.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const calls: Array<{ method: string; url: string; body?: unknown }> = []
let state: Record<string, unknown> = {}
let startAnswers: Array<{ ok: boolean; status: number; data?: unknown; error?: string }> = []

vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (method: string, url: string, body?: unknown) => {
    calls.push({ method, url, body })
    if (url === "/api/local-runtime/start") return startAnswers.shift() ?? { ok: true, status: 200, data: state }
    return { ok: true, status: 200, data: state }
  }),
}))

import { LocalModelsCard } from "../src/components/LocalModelsCard"

const base = {
  version: "0.40.22",
  downloadBytes: 1_770_695_005,
  on: false,
  models: [],
  suggested: [
    { name: "qwen3:8b", gb: 5.2, what: "General use, quick" },
    { name: "devstral:24b", gb: 14.3, what: "Code, agent-style" },
  ],
}

afterEach(() => {
  cleanup()
  calls.length = 0
  startAnswers = []
})

describe("the Local models card", () => {
  it("says how large the download is before you install", async () => {
    state = { ...base, phase: "absent" }
    render(<LocalModelsCard />)
    const install = await screen.findByRole("button", { name: "Install Ollama (1.8 GB download)" })
    fireEvent.click(install)
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.url === "/api/local-runtime/install")).toBe(true))
  })

  it("asks before replacing a runtime you set up, and replaces only when you say so", async () => {
    state = { ...base, phase: "installed" }
    startAnswers = [{ ok: false, status: 409, error: "Another model runtime is set up." }]
    render(<LocalModelsCard />)
    fireEvent.click(await screen.findByRole("button", { name: "Start" }))
    const ask = await screen.findByRole("alertdialog", { name: "Replace your model runtime" })
    expect(ask.textContent).toMatch(/Your runtime itself is not touched/)
    fireEvent.click(screen.getByRole("button", { name: "Replace" }))
    await waitFor(() =>
      expect(calls.filter((c) => c.url === "/api/local-runtime/start").map((c) => c.body)).toEqual([{}, { replace: true }]),
    )
  })

  it("says which suggested models fit the graphics card, and hides those already downloaded", async () => {
    state = { ...base, phase: "running", url: "http://127.0.0.1:41234", on: true, models: [{ name: "qwen3:8b", digest: "a".repeat(64) }] }
    render(<LocalModelsCard gpuGb={16} />)
    const suggested = await screen.findByRole("list", { name: "Suggested models" })
    expect(suggested.textContent).not.toMatch(/qwen3:8b/)
    expect(suggested.textContent).toMatch(/devstral:24b.*larger than your graphics card's memory/)
    expect((await screen.findByRole("list", { name: "Downloaded models" })).textContent).toMatch(/qwen3:8b/)
  })

  it("shows the download's progress as the Host sends it", async () => {
    const { useStore } = await import("../src/store")
    state = { ...base, phase: "downloading", done: 0 }
    render(<LocalModelsCard />)
    expect(await screen.findByText(/Downloading: 0\.0 of 1\.8 GB/)).toBeTruthy()
    act(() => useStore.setState({ localRuntime: { ...base, phase: "downloading", done: 885_000_000 } }))
    expect(await screen.findByText(/Downloading: 0\.9 of 1\.8 GB/)).toBeTruthy()
    act(() => useStore.setState({ localRuntime: undefined }))
  })

  it("offers the update when an earlier Ollama is installed, with its size", async () => {
    state = { ...base, phase: "running", url: "http://127.0.0.1:41234", on: true, update: { from: "0.39.0" } }
    render(<LocalModelsCard />)
    expect((await screen.findByRole("note")).textContent).toMatch(/Ollama 0\.39\.0 is installed; this version of Codehouse uses 0\.40\.22/)
    fireEvent.click(screen.getByRole("button", { name: "Update to 0.40.22 (1.8 GB download)" }))
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.url === "/api/local-runtime/install")).toBe(true))
  })

  it("shows nothing where Codehouse cannot install a runtime", async () => {
    state = { ...base, phase: "unsupported" }
    const { container } = render(<LocalModelsCard />)
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))
    expect(container.textContent).toBe("")
  })
})
