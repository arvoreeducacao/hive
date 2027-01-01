import { ONLY_MODES } from "./protocol.mjs";

const iso = (at) => new Date(at).toISOString();
const isoOrNull = (at) => at > 0 ? iso(at) : null;
const baseThread = (facts, transcript) => ({
  createdBy: "user",
  creationSource: "mobile",
  id: facts.threadId,
  projectId: facts.projectId,
  title: facts.title,
  providerInstanceId: facts.selection.instanceId,
  modelSelection: facts.selection,
  ...ONLY_MODES,
  branch: null,
  worktreePath: null,
  activeProviderThreadId: null,
  lineage: { rootThreadId: facts.threadId, parentThreadId: null, relationshipToParent: null },
  forkedFrom: null,
  createdAt: iso(transcript.startedAt),
  updatedAt: iso(transcript.endedAt),
  archivedAt: null,
  settledOverride: facts.closedAt > 0 ? "settled" : null,
  settledAt: isoOrNull(facts.closedAt),
  lastVisitedAt: isoOrNull(facts.visitedAt),
  deletedAt: null
});

const runWire = (facts, run) => ({
  id: run.id,
  threadId: facts.threadId,
  ordinal: run.ordinal,
  providerInstanceId: facts.selection.instanceId,
  modelSelection: facts.selection,
  providerThreadId: null,
  userMessageId: run.userMessageId,
  rootNodeId: null,
  activeAttemptId: null,
  status: run.status,
  requestedAt: run.requestedAt,
  startedAt: run.startedAt,
  completedAt: run.completedAt,
  checkpointId: null,
  contextHandoffId: null
});

export function shellOf(facts, transcript) {
  const latest = transcript.runs.at(-1);
  const active = transcript.activeRun;
  return {
    ...baseThread(facts, transcript),
    latestRunId: latest?.id ?? null,
    latestRunRequestedAt: latest?.requestedAt ?? null,
    latestRunStartedAt: latest?.startedAt ?? null,
    latestRunCompletedAt: latest?.completedAt ?? null,
    activeRunId: active?.id ?? null,
    activityRunStartedAt: active?.startedAt ?? null,
    activityRunStatus: active?.status ?? null,
    status: latest?.status ?? "idle",
    lastError: transcript.lastError,
    pendingRuntimeRequest: transcript.pendingRequest === null ? null : { ...transcript.pendingRequest, kind: "user_input", blocking: true },
    latestVisibleMessage: transcript.latestMessage,
    latestUserMessageAt: transcript.latestUserAt,
    hasActionableProposedPlan: false,
    itemCount: transcript.items.length,
    visibleItemCount: transcript.items.length
  };
}

export const projectionOf = (facts, transcript) => ({
  thread: baseThread(facts, transcript),
  runs: transcript.runs.map((run) => runWire(facts, run)),
  attempts: [],
  nodes: [],
  subagents: [],
  providerSessions: [],
  providerThreads: [],
  providerTurns: [],
  runtimeRequests: transcript.requests,
  messages: transcript.messages,
  plans: [],
  turnItems: transcript.items,
  checkpointScopes: [],
  checkpoints: [],
  contextHandoffs: [],
  contextTransfers: [],
  visibleTurnItems: transcript.items.map((item, position) => ({
    position,
    visibility: "local",
    sourceThreadId: facts.threadId,
    sourceItemId: item.id,
    item
  })),
  updatedAt: iso(transcript.endedAt)
});

const LANES = [
  ["runs", "run.updated"],
  ["messages", "message.updated"],
  ["turnItems", "turn-item.updated"],
  ["runtimeRequests", "runtime-request.updated"]
];

export function changesBetween(before, after) {
  const changes = [];
  for (const [lane, type] of LANES) {
    const known = new Map(before[lane].map((one) => [one.id, JSON.stringify(one)]));
    for (const one of after[lane]) {
      const was = known.get(one.id);
      known.delete(one.id);
      if (was !== JSON.stringify(one)) changes.push({ type, payload: one });
    }
    if (known.size > 0) return null;
  }
  if (JSON.stringify(before.thread) !== JSON.stringify(after.thread)) {
    changes.push({ type: "thread.metadata-updated", payload: after.thread });
  }
  return changes;
}
