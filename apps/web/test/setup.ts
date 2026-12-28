import "@testing-library/jest-dom/vitest"

// Tests start as if setup had been completed. The wizard tests set this themselves.
if (typeof localStorage !== "undefined") localStorage.setItem("gatehouse.setup", "done")

// Owner, 28 Dec: in the window only the Send button sends. Tests of what sending does still press Enter, so Enter sends
// here; test/send-key.test.tsx takes this away and checks the window's own rule.
;(globalThis as { __codehouseTestSendKey?: string }).__codehouseTestSendKey = "enter"
