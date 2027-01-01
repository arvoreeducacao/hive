export const PROTOCOL_VERSION = 2;
export const SCOPES = ["orchestration:read", "orchestration:operate"];
export const SESSION_METHOD = "dpop-access-token";

export const ROUTES = {
  descriptor: "/.well-known/t3/environment",
  token: "/oauth/token",
  session: "/api/auth/session",
  ticket: "/api/auth/websocket-ticket/rpc",
  socket: "/ws",
  pictures: "/api/assets/hive/",
  uploads: "/api/attachments/upload/"
};

export const ONLY_MODES = { runtimeMode: "full-access", interactionMode: "default" };

export const GRANT = {
  exchange: "urn:ietf:params:oauth:grant-type:token-exchange",
  code: "urn:t3:params:oauth:token-type:environment-bootstrap",
  accessToken: "urn:ietf:params:oauth:token-type:access_token"
};

export const CALLS = {
  config: "server.getConfig",
  watchConfig: "subscribeServerConfig",
  probe: "server.probe",
  activity: "server.reportClientActivity",
  keepPictures: "assets.persistChatAttachments",
  pictureLink: "assets.createUrl",
  uploadLink: "attachments.createUploadUrl",
  dropUpload: "attachments.delete",
  command: "orchestration.dispatchCommand",
  launch: "orchestration.launchThread",
  thread: "orchestration.getThreadProjection",
  titles: "orchestration.getThreadTitles",
  archived: "orchestration.getArchivedShellSnapshot",
  watchList: "orchestration.subscribeShell",
  watchThread: "orchestration.subscribeThread"
};

export const AUTH = {
  policy: "remote-reachable",
  bootstrapMethods: ["one-time-token"],
  sessionMethods: [SESSION_METHOD],
  sessionCookieName: "hive_session"
};

const slugOf = (text) => String(text).replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export const environmentIdOf = (audience) => `hive-${slugOf(audience).slice(0, 48) || "local"}`;

export const descriptorOf = ({ audience, label = "Hive", version = "0.0.0" }) => ({
  environmentId: environmentIdOf(audience),
  label,
  platform: { os: process.platform === "darwin" ? "darwin" : "linux", arch: process.arch === "arm64" ? "arm64" : "x64" },
  serverVersion: version,
  orchestrationProtocolVersion: PROTOCOL_VERSION,
  capabilities: {
    repositoryIdentity: false,
    connectionProbe: true,
    threadStop: true,
    threadVisitedTracking: true,
    accessTokenRenewal: true
  }
});

export const configOf = (descriptor) => ({
  environment: descriptor,
  auth: AUTH,
  cwd: "/computer",
  keybindingsConfigPath: "/computer/keybindings.json",
  keybindings: [],
  issues: [],
  providers: [],
  availableEditors: [],
  observability: { logsDirectoryPath: "/computer/logs", localTracingEnabled: false, otlpTracesEnabled: false, otlpMetricsEnabled: false },
  settings: { promptSuggestionsEnabled: false, enableProviderUpdateChecks: false, continueThreadsAfterServerUpdate: false, keepAwakeWhileAgentsWork: false },
  shellResumeCompletionMarker: true,
  threadResumeCompletionMarker: true
});
