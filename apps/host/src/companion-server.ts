import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk"
import {
  COMPANION_TOOLS,
  CompanionHandlers,
  MEMORY_TOOLS,
  ARTIFACT_TOOLS,
  PAGE_TOOLS,
  ABOUT_TOOLS,
  OFFER_TOOLS,
  LINKED_TOOLS,
  ROUTINE_DRAFT_TOOLS,
  ROUTINE_TOOLS,
  ORCHESTRATE_TOOLS,
  ASSUMPTION_TOOLS,
  HANDOVER_TOOLS,
  SUGGEST_TOOLS,
  SCRATCHPAD_TOOLS,
  TEST_IMPACT_TOOLS,
  CODE_INTEL_TOOLS,
  SECRET_TOOLS,
  RESOURCE_TOOLS,
  SCRATCH_TOOLS,
  BUILT_MCP_TOOLS,
  LINK_TOOLS,
  DEBUG_TOOLS,
  type CompanionDeps,
} from "@gatehouse/companion"

/**
 * The Companion as an in-process MCP server. This machine's managed policy stops stdio and http MCP
 * servers from loading into a session, but a server the Host registers itself (source "sdk") is allowed,
 * so the Host uses this form. It has the same name, so the tools keep their names (mcp__companion__*), and
 * the same handlers as the stdio Companion.
 */
export function createCompanionSdkServer(deps: CompanionDeps) {
  const handlers = new CompanionHandlers(deps)
  return createSdkMcpServer({
    name: "companion",
    version: "0.0.0",
    tools: [
      ...COMPANION_TOOLS,
      ...(deps.memory ? MEMORY_TOOLS : []),
      ...(deps.artifacts ? ARTIFACT_TOOLS : []),
      ...(deps.pages ? PAGE_TOOLS : []),
      ...(deps.about ? ABOUT_TOOLS : []),
      ...(deps.about?.offer ? OFFER_TOOLS : []),
      ...(deps.linked ? LINKED_TOOLS : []),
      ...(deps.routineDrafts ? ROUTINE_DRAFT_TOOLS : []),
      ...(deps.routines ? ROUTINE_TOOLS : []),
      ...(deps.orchestrate ? ORCHESTRATE_TOOLS : []),
      ...(deps.assumptions ? ASSUMPTION_TOOLS : []),
      ...(deps.handover ? HANDOVER_TOOLS : []),
      ...(deps.suggestions ? SUGGEST_TOOLS : []),
      ...(deps.scratchpad ? SCRATCHPAD_TOOLS : []),
      ...(deps.testImpact ? TEST_IMPACT_TOOLS : []),
      ...(deps.codeIntel ? CODE_INTEL_TOOLS : []),
      ...(deps.secrets ? SECRET_TOOLS : []),
      ...(deps.resources ? RESOURCE_TOOLS : []),
      ...(deps.scratch ? SCRATCH_TOOLS : []),
      ...(deps.builtMcp ? BUILT_MCP_TOOLS : []),
      ...(deps.links ? LINK_TOOLS : []),
      ...(deps.debug ? DEBUG_TOOLS : []),
    ].map((def) =>
      tool(
        def.name,
        def.description,
        def.shape,
        async (args: Record<string, unknown>) => {
          const out = await def.run(handlers, args)
          return {
            content: [
              ...(out.image
                ? [{ type: "image" as const, data: out.image, mimeType: "image/png" }]
                : []),
              { type: "text" as const, text: out.text },
            ],
            ...(out.isError ? { isError: true } : {}),
          }
        },
        { annotations: def.annotations },
      ),
    ),
  })
}
