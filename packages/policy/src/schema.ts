import { Ajv } from "ajv"
import type { Overlay, RememberFile, RulePack, RulesFile, UserRules } from "./types.js"

const stringList = { type: "array", items: { type: "string", minLength: 1 }, minItems: 1 } as const

export const ruleSchema = {
  type: "object",
  additionalProperties: false,
  required: ["id"],
  properties: {
    id: { type: "string", pattern: "^[a-z0-9][a-z0-9-]*$" },
    tools: stringList,
    exceptTools: stringList,
    commands: stringList,
    pathGlobs: stringList,
    pathInside: { const: "workspaceRoots" },
    pathOutside: { const: "workspaceRoots" },
    pathUnc: { type: "boolean" },
    mcpSource: stringList,
    sessionKinds: {
      type: "array",
      items: { enum: ["code", "chat"] },
      minItems: 1,
    },
    within: stringList,
    everySegmentMustMatch: { const: true },
    risk: { type: "integer", minimum: 0, maximum: 100 },
    message: { type: "string" },
    powershell: {
      type: "object",
      additionalProperties: false,
      properties: {
        encodedCommand: { type: "boolean" },
        invokeExpression: { type: "boolean" },
        dynamicInvocation: { type: "boolean" },
      },
    },
    bash: {
      type: "object",
      additionalProperties: false,
      properties: {
        evalDynamic: { type: "boolean" },
        pipeToShell: { type: "boolean" },
      },
    },
  },
} as const

export const rulesFileSchema = {
  type: "object",
  additionalProperties: false,
  required: ["version", "workspaceRoots", "floor", "deny", "escalate", "allow"],
  properties: {
    version: { const: 1 },
    workspaceRoots: stringList,
    defaults: {
      type: "object",
      additionalProperties: false,
      properties: {
        unknownTool: { const: "escalate" },
        parseError: { const: "escalate" },
        judge: {
          type: "object",
          additionalProperties: false,
          properties: {
            enabled: { type: "boolean" },
            model: { type: "string" },
            maxInputChars: { type: "integer", minimum: 100 },
          },
        },
      },
    },
    quietHours: {
      type: "object",
      additionalProperties: false,
      required: ["start", "end", "tz"],
      properties: {
        start: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" },
        end: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" },
        tz: { type: "string" },
        phone: { type: "boolean" },
      },
    },
    floor: { type: "array", items: ruleSchema },
    deny: { type: "array", items: ruleSchema },
    escalate: { type: "array", items: ruleSchema },
    allow: { type: "array", items: ruleSchema },
    judgeEligible: { type: "array", items: { type: "string" } },
  },
} as const

/** An overlay can only add deny or escalate rules, or remove allow rules. Nothing else is accepted. */
export const overlaySchema = {
  type: "object",
  additionalProperties: false,
  required: ["version"],
  properties: {
    version: { const: 1 },
    project: { type: "string" },
    deny: { type: "array", items: ruleSchema },
    escalate: { type: "array", items: ruleSchema },
    removeAllow: { type: "array", items: { type: "string" } },
    licences: { type: "array", items: { type: "string" } },
    // C-055: false stops signed shared rule packs adding allow rules (IT's managed policy only).
    packAllows: { type: "boolean" },
    // T-067: the organisation's settings, in IT's managed policy only. Any key not listed here is refused, so a
    // policy this version cannot enforce stops sessions instead of being half applied.
    settings: {
      type: "object",
      additionalProperties: false,
      properties: {
        managedBy: { type: "string", minLength: 1, maxLength: 80 },
        maxMode: { enum: ["plan", "default", "acceptEdits", "auto"] },
        extremeApproval: { type: "boolean" },
        providers: { type: "array", items: { enum: ["claude", "local", "gateway"] }, uniqueItems: true },
        phone: { type: "boolean" },
        locked: { type: "array", items: { type: "string", pattern: "^[A-Za-z][A-Za-z0-9]{0,60}$" }, uniqueItems: true, maxItems: 200 },
      },
    },
  },
} as const

export const rememberFileSchema = {
  type: "object",
  additionalProperties: false,
  required: ["version", "remember"],
  properties: {
    version: { const: 1 },
    remember: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "tool"],
        properties: {
          id: { type: "string", pattern: "^[a-z0-9][a-z0-9-]*$" },
          tool: { type: "string", minLength: 1 },
          command: { type: "string", minLength: 1 },
          path: { type: "string", minLength: 1 },
          host: { type: "string", pattern: "^(\\*\\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$" },
          project: { type: "string", minLength: 1, maxLength: 120 },
          createdAt: { type: "string" },
        },
      },
    },
  },
} as const

const idPattern = { type: "string", pattern: "^[a-z0-9][a-z0-9-]*$" } as const

export const packSchema = {
  type: "object",
  additionalProperties: false,
  required: ["version", "id", "title", "description"],
  properties: {
    version: { const: 1 },
    id: idPattern,
    title: { type: "string", minLength: 1 },
    description: { type: "string", minLength: 1 },
    allow: { type: "array", items: ruleSchema },
    escalate: { type: "array", items: ruleSchema },
    deny: { type: "array", items: ruleSchema },
    turnsOff: { type: "array", items: idPattern },
    cases: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["tool", "input", "expect"],
        properties: {
          tool: { type: "string", minLength: 1 },
          input: { type: "object" },
          expect: { enum: ["allow", "deny", "escalate"] },
          rule: { type: "string" },
          note: { type: "string" },
        },
      },
    },
  },
} as const

/** Your rules file cannot hold floor rules or change the workspace, the defaults or the judge. */
export const userRulesSchema = {
  type: "object",
  additionalProperties: false,
  required: ["version"],
  properties: {
    version: { const: 1 },
    packs: { type: "array", items: idPattern },
    disabled: {
      type: "array",
      items: {
        anyOf: [
          idPattern,
          { type: "object", additionalProperties: false, required: ["id", "within"], properties: { id: idPattern, within: stringList } },
        ],
      },
    },
    allow: { type: "array", items: ruleSchema },
    escalate: { type: "array", items: ruleSchema },
    deny: { type: "array", items: ruleSchema },
    unattended: { type: "object", additionalProperties: false, properties: { refuse: stringList } },
  },
} as const

const ajv = new Ajv({ allErrors: true, strict: true })
const validateRules = ajv.compile<RulesFile>(rulesFileSchema)
const validateOverlay = ajv.compile<Overlay>(overlaySchema)
const validateRemember = ajv.compile<RememberFile>(rememberFileSchema)
const validatePack = ajv.compile<RulePack>(packSchema)
const validateUserRules = ajv.compile<UserRules>(userRulesSchema)

function describe(errors: typeof validateRules.errors): string[] {
  return (errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? "is invalid"}`)
}

export function checkRulesFile(data: unknown): { ok: true; value: RulesFile } | { ok: false; errors: string[] } {
  return validateRules(data) ? { ok: true, value: data } : { ok: false, errors: describe(validateRules.errors) }
}

export function checkOverlay(data: unknown): { ok: true; value: Overlay } | { ok: false; errors: string[] } {
  if (typeof data === "object" && data !== null) {
    const widening = ["allow", "floor", "workspaceRoots", "defaults", "quietHours", "judgeEligible"].filter(
      (k) => k in data,
    )
    if (widening.length > 0) {
      return {
        ok: false,
        errors: widening.map((k) => `/${k} is not allowed in an overlay (overlays can only tighten)`),
      }
    }
  }
  return validateOverlay(data) ? { ok: true, value: data } : { ok: false, errors: describe(validateOverlay.errors) }
}

export function checkRememberFile(data: unknown): { ok: true; value: RememberFile } | { ok: false; errors: string[] } {
  return validateRemember(data) ? { ok: true, value: data } : { ok: false, errors: describe(validateRemember.errors) }
}

export function checkPack(data: unknown): { ok: true; value: RulePack } | { ok: false; errors: string[] } {
  return validatePack(data) ? { ok: true, value: data } : { ok: false, errors: describe(validatePack.errors) }
}

export function checkUserRules(data: unknown): { ok: true; value: UserRules } | { ok: false; errors: string[] } {
  if (typeof data === "object" && data !== null) {
    const widening = ["floor", "workspaceRoots", "defaults", "quietHours", "judgeEligible"].filter((k) => k in data)
    if (widening.length > 0)
      return { ok: false, errors: widening.map((k) => `/${k} is not allowed in your rules file`) }
  }
  return validateUserRules(data)
    ? { ok: true, value: data }
    : { ok: false, errors: describe(validateUserRules.errors) }
}
