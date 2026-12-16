import { Component, type ErrorInfo, type ReactNode } from "react"

/** What a crash report may show: addresses lose their query (where a launch token could be), and it is kept short. */
export function crashDetails(error: Error, componentStack?: string | null): string {
  const clean = (s: string) => s.replace(/(https?:\/\/[^\s?#)]+)[?#][^\s)]*/g, "$1")
  const lines = (s: string | undefined | null, n: number) =>
    (s ?? "")
      .split("\n")
      .map((l) => l.trimEnd())
      .filter(Boolean)
      .slice(0, n)
  return [
    `Error: ${error.message}`,
    "",
    "Where (components):",
    ...lines(componentStack, 25).map((l) => clean(l.trim())),
    "",
    "Stack:",
    ...lines(error.stack, 20).map((l) => clean(l.trim())),
  ]
    .join("\n")
    .slice(0, 8000)
}

/**
 * A render crash in one surface must not leave a blank window. It says what happened, offers a reload, and keeps the
 * details (which component, and where in the code) to copy into a bug report: the window has no developer tools.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error; details?: string; copied?: boolean }> {
  override state: { error?: Error; details?: string; copied?: boolean } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Codehouse screen crashed:", error.message, info.componentStack)
    this.setState({ details: crashDetails(error, info.componentStack) })
  }

  override render() {
    if (!this.state.error) return this.props.children
    const details = this.state.details ?? crashDetails(this.state.error)
    return (
      <main role="alert" className="mx-auto mt-24 grid max-w-xl gap-3 p-6">
        <h1 className="m-0">This screen stopped working</h1>
        <p className="m-0">
          Nothing was decided or changed by this. Pending requests are still waiting in the Host and
          your phone can still answer them. Reload to carry on.
        </p>
        <p className="mono m-0 text-[13px] text-mut [overflow-wrap:anywhere]">
          {this.state.error.message}
        </p>
        <details>
          <summary className="cursor-pointer text-[13px]">Details for a bug report</summary>
          <pre className="mono mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-[12px] text-mut">{details}</pre>
        </details>
        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={() => location.reload()}>
            Reload
          </button>
          <button
            className="btn"
            onClick={() =>
              void navigator.clipboard?.writeText(details).then(
                () => this.setState({ copied: true }),
                () => undefined,
              )
            }
          >
            {this.state.copied ? "Copied" : "Copy details"}
          </button>
        </div>
      </main>
    )
  }
}
