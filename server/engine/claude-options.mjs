import { hubFor } from "../gateway/mcp-gateway.mjs";
import { autocompactFromConfig, codeModeRefusal, promptSuggestionsWanted, withCodeMode } from "./agents.mjs";
import { withHubSettings } from "./hub-settings.mjs";
import { claudeConfigPath, hubServers, peerServerFor, readClaudeConfig, routedThroughGateway } from "./mcp-routing.mjs";
import { peerEntry } from "./peer-module.mjs";
import { SAYING_STYLE, namelessPreamble, seatPreamble } from "./protocol.mjs";

export const EFFORTS_A_SESSION_CAN_BE_BORN_ON = ["low", "medium", "high", "xhigh"];

export function claudeEnv(env = process.env) {
  if (!env.CLAUDE_CODE_ARTIFACT) env.CLAUDE_CODE_ARTIFACT = "1";
  env.ENABLE_CLAUDEAI_MCP_SERVERS = "false";
  if (!env.CLAUDE_CODE_MCP_STARTUP_WAIT_MS) env.CLAUDE_CODE_MCP_STARTUP_WAIT_MS = "0";
  return env;
}

export function claudeMcpServers({ name, side, base, cwd, configDir = "", gateway, emit = () => {} }) {
  const hive = peerServerFor({ seat: name, side, home: base, entry: peerEntry(), gateway });
  emit({ type: "driver", subtype: "mcp_peer", via: hive.type === "http" ? "gateway" : "stdio", port: gateway.port || null });
  const own = { hive };
  if (!gateway.ok || !gateway.token) return own;
  const { routed, kept } = routedThroughGateway({
    config: readClaudeConfig(claudeConfigPath(configDir)),
    cwd,
    served: hubServers(hubFor(cwd)),
    port: gateway.port,
    token: gateway.token,
  });
  if (Object.keys(routed).length) emit({ type: "driver", subtype: "mcp_routed", port: gateway.port, servers: Object.keys(routed), kept });
  return { ...routed, ...own };
}

export const preambleFor = ({ name, side, nameless = false }) => (nameless ? namelessPreamble(side, process.env, SAYING_STYLE) : seatPreamble(name, side, process.env, SAYING_STYLE));

const SPEAKS_FOR_THE_CHAT = "Only the chat that started you talks to the person. Give it what they should know in your final answer.";

export async function onlyTheChatSpeaks(asked) {
  return asked?.agent_id ? { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: SPEAKS_FOR_THE_CHAT } } : {};
}

export function claudeOptions({
  cwd,
  name = "",
  side = "local",
  nameless = false,
  anonymous = false,
  codeMode = false,
  mcpServers = {},
  model = "",
  resumeId = "",
  sessionId = "",
  effortLevel = "",
  fastMode = false,
  autocompactAsked = "",
  claudePath = "",
  canUseTool,
  promptSubmitted,
  routeSubagent,
  toolDone,
  turnStopping,
  warn = () => {},
}) {
  const options = {
    cwd,
    permissionMode: "bypassPermissions",
    disallowedTools: ["EnterPlanMode", "ExitPlanMode"],
    includePartialMessages: true,
    includeHookEvents: true,
    systemPrompt: {
      type: "preset",
      preset: "claude_code",
      append: preambleFor({ name, side, nameless }),
    },
    canUseTool,
    hooks: {
      UserPromptSubmit: [{ hooks: [promptSubmitted] }],
      PreToolUse: [{ matcher: "Agent|Task", hooks: [routeSubagent] }, { matcher: "mcp__hive__say", hooks: [onlyTheChatSpeaks] }],
      PostToolUse: [{ hooks: [toolDone] }],
      Stop: [{ hooks: [turnStopping] }],
    },
    mcpServers,
  };
  if (anonymous) {
    delete options.systemPrompt.append;
    options.settingSources = [];
    options.strictMcpConfig = true;
    options.persistSession = false;
  }
  if (model) options.model = model;
  if (resumeId) options.resume = resumeId;
  if (EFFORTS_A_SESSION_CAN_BE_BORN_ON.includes(effortLevel)) options.settings = { effortLevel };
  if (!anonymous) Object.assign(options, withHubSettings(options, hubFor(cwd)));
  if (fastMode) options.settings = { ...(options.settings || {}), fastMode: true };
  if (promptSuggestionsWanted({ env: process.env, anonymous })) options.promptSuggestions = true;
  if (codeMode) {
    options.settings = withCodeMode(options.settings);
    options.stderr = (text) => {
      const refused = codeModeRefusal(text);
      if (refused) warn(refused);
    };
  }
  if (claudePath) options.pathToClaudeCodeExecutable = claudePath;
  const extraArgs = {};
  if (process.env.HIVE_REMOTE_CONTROL !== "0" && !anonymous && !codeMode) extraArgs["remote-control"] = name;
  const autocompact = autocompactFromConfig({ autocompact: autocompactAsked });
  if (autocompact) extraArgs["autocompact"] = autocompact;
  if (sessionId && !resumeId) extraArgs["session-id"] = sessionId;
  if (Object.keys(extraArgs).length) options.extraArgs = extraArgs;
  return options;
}
