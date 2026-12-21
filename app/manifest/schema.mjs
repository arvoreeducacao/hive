
export const schema = {
  $schema: "http://json-schema.org/draft-07/schema#",
  title: "Workspace manifest",
  description:
    "Declares which skills and MCP servers apply to which repositories. It does not describe skills or MCP servers themselves — it only points at them.",
  type: "object",
  required: ["repos"],
  additionalProperties: false,
  properties: {
    $schema: { type: "string" },
    repos: {
      description: "Repositories in the workspace, as org/name.",
      type: "array",
      items: { type: "string", pattern: "^[\\w.-]+/[\\w.-]+$" },
      uniqueItems: true,
    },
    skills: {
      description: "Skill name to the repositories it applies to.",
      type: "object",
      additionalProperties: { $ref: "#/definitions/scope" },
    },
    mcps: {
      description: "MCP server name to the repositories it is wired into.",
      type: "object",
      additionalProperties: { $ref: "#/definitions/scope" },
    },
    env: {
      description: "Repository to its env file, when it is not .env.",
      type: "object",
      additionalProperties: { type: "string" },
    },
    autocompact: {
      description: "Team default for how far a chat's conversation runs before it is summed up: auto, or 100k to 1000k. A person's own setting wins.",
      type: "string",
      pattern: "^(auto|([1-9][0-9]{2}|1000)\\s*[kK])$",
    },
    models: {
      description: "Models the team adds to a provider's list before its CLI lists them. Only claude, by id. A model the CLI already lists is not added twice.",
      type: "object",
      additionalProperties: false,
      properties: {
        claude: {
          type: "array",
          items: { type: "string", pattern: "^claude-[a-z]+-[0-9]+(-[0-9]{1,2})?$" },
          uniqueItems: true,
        },
      },
    },
    router: {
      description: "Team defaults for the model and effort router. A person's own setting wins, value by value; a value neither sets keeps the built-in default.",
      type: "object",
      additionalProperties: false,
      properties: {
        model: {
          description: "Model per role: routine (a chat opened by another chat whose mission is routine), other (any other opened chat), readOnly (a subagent that only reads), writes (any other subagent), steer (decision model for queued messages, or off to keep them queued). default means the account's own model.",
          type: "object",
          additionalProperties: false,
          properties: Object.fromEntries(["routine", "other", "readOnly", "writes", "steer"].map((leaf) => [leaf, { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._\\[\\]:/@-]{0,159}$" }])),
        },
        certainty: {
          description: "How sure the decision model must be, in whole percent from 50 to 99: routine (opened chat is routine), hard (a turn is hard), readOnly (a subagent only reads), steer (a queued message fits the active turn).",
          type: "object",
          additionalProperties: false,
          properties: Object.fromEntries(["routine", "hard", "readOnly", "steer"].map((leaf) => [leaf, { type: "integer", minimum: 50, maximum: 99 }])),
        },
        effort: {
          description: "Effort per rule: light (Hive notices, messages from other chats, short replies), regular (any other turn), hard (planning, design or cross-repo debugging).",
          type: "object",
          additionalProperties: false,
          properties: Object.fromEntries(["light", "regular", "hard"].map((leaf) => [leaf, { type: "string", enum: ["low", "medium", "high", "xhigh", "max"] }])),
        },
      },
    },
    integrations: {
      type: "object",
      additionalProperties: false,
      properties: {
        branch: { type: "string", description: "Branch pattern, e.g. {task}-{slug}." },
        slack: { type: "string", description: "Slack channel id notified on delivery." },
      },
    },
  },
  definitions: {
    scope: {
      description:
        '"*" for every repository, one repository, a list, or {repo, path} to narrow it to a path.',
      oneOf: [
        { const: "*" },
        { $ref: "#/definitions/target" },
        { type: "array", items: { $ref: "#/definitions/target" }, minItems: 1 },
      ],
    },
    target: {
      oneOf: [
        { type: "string", minLength: 1, description: "Repository name." },
        {
          type: "object",
          required: ["repo", "path"],
          additionalProperties: false,
          properties: {
            repo: { type: "string" },
            path: { type: "string", description: "Glob relative to the repository root." },
          },
        },
      ],
    },
  },
};

/**
 * editor completar nome real em vez de texto livre. JSON Schema puro só expressa
 * isso como enum, por isso é construído e não escrito.
 *
 * @param {{ skills?: string[], mcps?: string[] }} available
 */
export function schemaWith(available) {
  const named = (names, base) =>
    names?.length ? { ...base, propertyNames: { enum: names } } : base;

  return {
    ...schema,
    properties: {
      ...schema.properties,
      skills: named(available.skills, schema.properties.skills),
      mcps: named(available.mcps, schema.properties.mcps),
    },
  };
}
