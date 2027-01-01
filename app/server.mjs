import { END_OLD_AUTOPUSH } from "./lib/old-autopush.mjs";
import { UNREAD, WORKTREE_STATS, createGoneReader, createPullHeads, readWorktreeStats } from "./lib/unpushed.mjs";
import { createGate, whyItStaysHere } from "../server/open-repository.mjs";
import { dropQueue, foregroundProgram, pickTerminalShell, runnableFile, shellHome, stillToRestore, tiedShellWindow } from "./lib/shell-window.mjs";
import { catalogRun as runProviderCatalog, catalogRpc as rpcProviderCatalog } from "../server/provider-catalog.mjs";
import { createServer } from "node:http";
import * as nodeFs from "node:fs";
import { connectDrive, driveAddressOfShelfPage, driveGrantStore, driveItemTitle, publishToDrive } from "./lib/drive.mjs";
import { execFile, spawn } from "node:child_process";
import { mkdtemp, open, readdir, readFile } from "node:fs/promises";
import { accessSync, chmodSync, closeSync, constants as fsConstants, createReadStream, existsSync, realpathSync, mkdirSync, openSync, readdirSync, readFileSync, readSync as readBytesSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { CREDENTIAL_SAVED, loginConfirmed } from "./lib/server-login.mjs";
import { serverGuideOf } from "./lib/server-guide.mjs";
import { writeFile, mkdir, rename, rm, unlink, appendFile } from "node:fs/promises";
import { parse as parseJsonc, printParseErrorCode } from "jsonc-parser";
import { createHash, randomUUID } from "node:crypto";
import { seatKey, fleetPlan, ownsFleet, localRestoreScript, localRestorePlan, seatIsRestorable, archiveEntry, seatFromArchive, archiveOrder, GAVE_UP_NOTHING_TO_RESUME, withoutTheLiving, HELD_STILL_ANSWERS, settleSpawnJobs, forgetSpawnJobsOf } from "./lib/fleet.mjs";
import { isVaultRef, secretsForSeats, valueFor, vaultThroughGateway, withVaultValues } from "./lib/secrets.mjs";
import { PEER_MODULE_PROBE, peerToolsCommand } from "./lib/peer-tools.mjs";
import { peerEntry } from "../server/engine/peer-module.mjs";
import { accountsDir, readAccounts as accountsHeld, shapeAccount } from "./lib/accounts.mjs";
import { PROVIDERS, PROVIDER_IDS, machineNeeds, parseVersion, providerHomeOf, providerReadiness, providerSettings, readProviderAccounts, shapeProviderAccount } from "./lib/providers.mjs";
import { accountNameInCommand, isProvider, oneLoginOnly, providerEnv, providerEnvDir } from "../server/engine/providers.mjs";
import { DEFAULT_ACCOUNT, accountDir, accountOrder, accountsRoot, cleanAccountLabel, dropAccountMeta, loginForNewChat, noteBack, readAccountMeta, writeAccountLabel, writeAccountPaused, writeOrder } from "../server/engine/accounts.mjs";
import { apiKeyVia, apiRoom, budgetFrom, checkApiKey, readApiLogin, writeApiLogin } from "../server/engine/api-login.mjs";
import { registerProviderRoutes } from "./routes/providers.mjs";
import { accountDirOf, seatArgv, seatCommand, spareCommand, spareTitle } from "../server/engine/seat-command.mjs";
import { spareSockPath } from "../server/engine/paths.mjs";
import { oneshot } from "../server/bridge.mjs";
import { hubClaudeArgs, hubSettingsFile } from "../server/engine/hub-settings.mjs";
import { inlineImageMarks, missionImagesFile, peerSayText } from "../server/engine/protocol.mjs";
import { hiveShellExec, writeHiveShellRc } from "../server/engine/hive-shell.mjs";
import { renameOver } from "../server/engine/rename-over.mjs";
import { socketPathFor, isNamedPipe, whoHasTheDoor, sweepStale } from "./lib/doorstep.mjs";
import { strandedHelpers, strandedServers } from "./lib/helpers.mjs";
import { loginUrlIn, loginVerdict } from "./lib/mcp-login.mjs";
import { runRemoteMcpOAuthLogin } from "./lib/mcp-oauth-login.mjs";
import { keepShot, readShot } from "./lib/shot.mjs";
import { machineName, nameOfSigner, peerOfTheBoard, teamFromBoard, liveliestOfDev, POKE_FRESH, GRANT_MS, LIVE_DIR, panelOf, pagesOf, watchersOf, readPanel, knockOf, pokeOf, readKnock, readSay, sayLine, grantLive, turnsOfTail, TURNS, TURN_CHARS, liveOfTail, liveFileOf, readPoke, canPoke, askOf, readAsk, readOutbox, answerOf, readAnswer, askLine, owedOf, owedLive, owedText, owedFrom, OWED_FILE } from "./lib/team.mjs";
import { ASKED_FILE, createAsked } from "./lib/asked.mjs";
import { channelOf, channelOfBuild, stampedTagOf, pickRepo, runsFromBundle, builtBundle, notesFromSubjects, updateFromReleases, updatePicked, releasesQuery, releaseOf, downloadScript, verifyScript, unpackScript, unpackedBundle, rpmInstallOf } from "./main/update.js";
import { packOf, signatureOf, verifyPack, jsRootOf, sweepJsScript, unpackPackScript, signingTeam, sdkAgreement } from "./main/ota.js";
import { ATTACHMENT_BYTES, extensionOf, refuseDrop, FILE_CEILING } from "./assets/drops.mjs";
import { WEBP_DATA_URL, addComment, labelError, proposalCommitLine, proposalOf, readProposalThumb, shelveProposal, TELAS_TAKE_PROPOSALS, askedTab, canonicalLabel, catchUp, commentCommitLine, commitLine, keepPrint, oneAtATime, PRINT_KINDS, printsPage, readComments as readShelfComments, readPage as readShelfPage, readMeta as readShelfMeta, readPrints, keepThumb, readThumb, sendToShelf, settleComment, settleCommitLine, shelfIndex, shelve, slugOf, tabOf, TABS, thumbQueue } from "./lib/shelf.mjs";
import { withPinShim } from "./lib/shelf-pins.mjs";
import { rebuildWhenStale } from "./lib/fresh-bundle.mjs";
import { REVALIDATE, answerUnchanged, etagOf, fileStat, sendFile } from "./lib/static-file.mjs";
import { byErrand, errandOf, forgetOldKin, goneKin, keepErrands, markTold, noteErrand, readErrands, withErrands } from "./lib/errands.mjs";
import { OPENER_TICK_MS, childrenWaited, openerNotice, someoneWaits, talkOfTail } from "./lib/opener-notice.mjs";
import { seatsOfStatus, takeoverMessages } from "./lib/canopy-watch.mjs";
import { assertSpawnArgs } from "./lib/spawn-args.mjs";
import { SPARE_IDLE_MS, SPARE_WINDOW, batterySaver, createSpareKeeper, idleFor, spareAllowed, spareFit, spareRefusal, spareSessionOf, strainRefusal } from "./lib/warm-spare.mjs";
import { freeNameAmong, nameFromMission, namerCommand, namesThatLived, pastHandles, slug } from "./lib/naming.mjs";
import { TITLE_SCHEMA, buildTitlePrompt, formatTitleContext, githubLinksIn, titleFallback, titleFromAnswer, titleMessagesOf } from "./lib/titling.mjs";
import { projectOfChat, titleInstructionsFor } from "./assets/title-instructions.mjs";
import { codexKnownServers, codexServerToAdd } from "./lib/codex-mcp.mjs";
import { cleanAutocompact, cleanAvatar, cleanBlockSize, cleanBrandFace, cleanChannel, cleanExperience, cleanExperienceOff, cleanExtensions, cleanFlag, cleanFont, cleanGaze, cleanInfoHeight, cleanInfoWidth, cleanKeys, cleanLanguage, cleanLayout, cleanLook, cleanMachine, cleanPatch, cleanPet, cleanProviders, cleanQuietDays, cleanQuitShortcut, cleanScreenReader, cleanShelf, cleanDrive, cleanSound, cleanSounds, cleanSttLanguage, cleanSttModel, cleanTerminal, cleanTerminalShell, cleanThemeName, cleanThemes, cleanThreadWidth, cleanTimeFormat, cleanTitleInstructions, cleanToolCalls, cleanVisual, cleanVolume, cleanWear, CONTEXT_USAGE_ENV, contextUsageEnv, FONT_DEFAULTS, GITHUB_REPO_URL, isPlainObject, sameGithubRepo, cleanPrViews, cleanAppearance, cleanThemeLight, cleanContrast, cleanGlass, cleanSky, cleanPanelMotion, cleanChatWidth, seatTuningEnv, SEAT_TUNING_ENVS, cleanSendShortcut, cleanFollowUp, cleanStartOver } from "./lib/config.mjs";
import { editLeaves } from "./lib/config-leaves.mjs";
import { GLANCE_BEFORE, GLANCE_TURNS, seatGlance } from "./lib/seat-glance.mjs";
import { buildNextPromptAsk, nextPromptFromAnswer, nextPromptSkip } from "./lib/next-prompt.mjs";
import { seatsGoneQuiet, quietReason, QUIET_SWEEP_EVERY_MS } from "./lib/quiet-seats.mjs";
import { foldClosedChats, foldedPath, tailOfChat, transcriptsIn, unfoldFile } from "./lib/chat-fold.mjs";
import { lendsToAnother, lentPackages, onlyOnThisMachine, scratchRoot, sweepScratch } from "./lib/leftovers.mjs";
import { agentOf, diariesToPrune, pruneDiary, readDiaries, readSeatMeta, syncedSessionIds } from "./lib/diary-prune.mjs";
import { autocompactFromConfig } from "../server/engine/agents.mjs";
import { leftoversOf, readTable, reap } from "../server/engine/leftovers.mjs";
import { builtinClaudePath, bundledClaudeVersion, chosenClaude, claudeOnPath } from "../server/engine/claude-binary.mjs";
import { AGENT_INSTALLS, AUTO_UPDATE_EVERY, AUTO_UPDATE_FIRST, behindOf, createAutoUpdater, createLatestVersions, installPlanOf, needsOwnPrefix, pathWith, tailOfUpdate, updatePlanOf } from "./lib/agent-updates.mjs";
import { readScreen, findThinking, deriveState, modelOnScreen, since } from "./lib/screen.mjs";
import { TRAILS_KEPT, trailCwds, treesOfSeat } from "./lib/trails.mjs";
import { inTree, sameTree } from "./lib/tree-paths.mjs";
import { CHANGES_SCRIPT, DIFF_SCRIPT, DISCARD_SCRIPT, createFolderChanges, readDiff } from "./lib/changes.mjs";
import { patternProblem, readSearchProblem, searchFlags, searchOptions } from "./assets/code-search.mjs";
import { createProjectFiles } from "./lib/project-files.mjs";
import { createReach } from "./lib/cloud-reach.mjs";
import { bridgeTerminal } from "./lib/seat-terminal.mjs";
import { browserState, registerBrowserRoutes } from "./routes/browser.mjs";
import { registerRenderRoutes, renderShots } from "./routes/render.mjs";
import { deviceState, registerDeviceRoutes } from "./routes/device.mjs";
import { registerPrRoutes } from "./routes/prs.mjs";
import { registerPrReviewRoutes } from "./routes/pr-review.mjs";
import { registerPrWorkRoutes } from "./routes/pr-work.mjs";
import { registerWorkspaceRoutes } from "./routes/workspace.mjs";
import { registerPrActionRoutes } from "./routes/pr-actions.mjs";
import { registerAccountRoutes } from "./routes/accounts.mjs";
import { createAccountWishes } from "./lib/account-wishes.mjs";
import { registerArchiveRoutes } from "./routes/archive.mjs";
import { registerMessageSearchRoutes } from "./routes/message-search.mjs";
import { createMessageSearch } from "./lib/message-search.mjs";
import { registerArtifactRoutes } from "./routes/artifacts.mjs";
import { registerCanopyRoutes } from "./routes/canopy.mjs";
import { registerConfigRoutes } from "./routes/config.mjs";
import { createFontList } from "./lib/system-fonts.mjs";
import { createLinkFacts, registerLinkRoutes } from "./routes/links.mjs";
import { readLinkServices } from "./lib/link-services.mjs";
import { createSttInstaller, registerSttRoutes } from "./routes/stt.mjs";
import { createSttEngine } from "./lib/stt-engine.mjs";
import { registerDoctorRoutes } from "./routes/doctor.mjs";
import { registerTaskRoutes } from "./routes/tasks.mjs";
import { tasksShelfUnlessDrive } from "./lib/tasks.mjs";
import { registerRoutineRoutes } from "./routes/routines.mjs";
import { registerBackgroundServiceRoutes } from "./routes/background-service.mjs";
import { startFreshSession } from "./lib/routines.mjs";
import { registerParkRoutes } from "./routes/parked.mjs";
import { readParked, withParks } from "./lib/parked.mjs";
import { createPlaces } from "./lib/park-places.mjs";
import { askHubTool, gatewayToken } from "./lib/hub-tool.mjs";
import { chatPrsFromRegistry, registerPrWatchRoutes } from "./routes/pr-watch.mjs";
import { PR_WATCH_EVERY_MS, readWatches, withWatches } from "./lib/pr-watch.mjs";
import { registerExtensionRoutes } from "./routes/extensions.mjs";
import { createRegistry as createExtensionRegistry } from "./lib/extensions.mjs";
import { createStore as createExtensionStore } from "./lib/extension-store.mjs";
import { registerFilesRoutes } from "./routes/files.mjs";
import { registerChangesRoutes } from "./routes/changes.mjs";
import { registerChatPanelRoutes } from "./routes/chat-panel.mjs";
import { registerProjectFileRoutes } from "./routes/project-files.mjs";
import { registerSecretAskRoutes } from "./routes/secret-asks.mjs";
import { registerCheckpointRoutes } from "./routes/checkpoints.mjs";
import { registerRewindRoutes } from "./routes/rewind.mjs";
import { createTurnCheckpoints } from "./lib/turn-checkpoints.mjs";
import { createSharedRead, inTime } from "./lib/shared-read.mjs";
import { createStaleWhileRefresh } from "./lib/stale-while-refresh.mjs";
import { createTraces } from "./lib/traces.mjs";
import { registerExternalMcpRoutes } from "./routes/external-mcp.mjs";
import { narrowest, readCeiling, writeCeiling } from "../server/peer/ceilings.mjs";
import { shareAgentTools } from "../server/peer/agent-tools.mjs";
import { behaviorHas, cleanBehavior } from "./lib/behavior-config.mjs";
import { agentCompat } from "./lib/agent-compat.mjs";
import { createSecretAsks } from "./lib/secret-asks.mjs";
import { readForFill, shapedFor } from "./lib/secret-items.mjs";
import { registerHistoryRoutes } from "./routes/history.mjs";
import { registerHiveRoutes } from "./routes/hive.mjs";
import { createInternet } from "./lib/internet.mjs";
import { registerDraftRoutes } from "./routes/drafts.mjs";
import { registerRoutingRoutes } from "./routes/routing.mjs";
import { awsProfilesOf, keyAsWritten, keyFromAws, noteRoute, runAws, pinRoute, readRoutes, routerKeyHolder, withRoutes } from "./lib/model-routing.mjs";
import { askJev, routeSpawn, routerFrom } from "../server/engine/routing.mjs";
import { readVaultValue } from "./lib/hub-vault.mjs";
import { draftOf, dropGoneDrafts, keepDraft, readDrafts } from "./lib/drafts.mjs";
import { registerInboxRoutes } from "./routes/inbox.mjs";
import { readMarks } from "./lib/inbox-marks.mjs";
import { seatSettled, whenSeatSettles } from "./lib/settle-cleanup.mjs";
import { closeLeftovers } from "./lib/settle-terminals.mjs";
import { lookDue, outOfTheWay } from "./lib/folder-watch.mjs";
import { seatServers, stopSeatServer } from "./lib/local-servers.mjs";
import { createClosedSeats, sameChat } from "./lib/closed-seats.mjs";
import { readErased, rememberErased } from "./lib/erased.mjs";
import { keepMarks } from "./lib/inbox-marks.mjs";
import { cleanThreads } from "./assets/thread-rules.mjs";
import { registerMcpRoutes } from "./routes/mcp.mjs";
import { createEntrance } from "./lib/entrance.mjs";
import { registerOnboardingRoutes } from "./routes/onboarding.mjs";
import { registerPortariaRoutes } from "./routes/portaria.mjs";
import { createSeatCloser, registerSeatRoutes } from "./routes/seats.mjs";
import { registerAttachmentRoutes } from "./routes/attachments.mjs";
import { registerMediaRoutes } from "./routes/media.mjs";
import { createPosters } from "./lib/posters.mjs";
import { registerPrSearchRoutes } from "./routes/pr-search.mjs";
import { registerSlackRoutes } from "./routes/slack.mjs";
import { registerTeamRoutes } from "./routes/team.mjs";
import { registerBondRoutes } from "./routes/bonds.mjs";
import { BOND_FILE, BOND_NOTE, createBonds, heldBack, heldBackSaid, personSlug, withoutSecrets } from "./lib/bonds.mjs";
import { createBondDesk } from "./lib/bond-desk.mjs";
import { registerThreadRoutes } from "./routes/threads.mjs";
import { registerUpdateRoutes } from "./routes/updates.mjs";
import { registerUsageRoutes } from "./routes/usage.mjs";
import { USAGE_HISTORY_FILE, withCostHistory } from "./usage/cost-history.mjs";
import { registerWorktreeRoutes } from "./routes/worktrees.mjs";
import { registerStorageRoutes } from "./routes/storage.mjs";
import { registerResourceRoutes } from "./routes/resources.mjs";
import { REPORT_FRESH_MS, chatRows, driverRoots, resourcesReport, memoryByRoot, memoryBySeat, memoryHeat, readDisk, readMemory, readRss, readWindowsProcesses } from "./lib/resources.mjs";
import { registerProjectRoutes } from "./routes/projects.mjs";
import { dropMadeFolder, hubProjects, projectBranches, seatFolder } from "./lib/hub-projects.mjs";
import { registerMemoryRoutes } from "./routes/memories.mjs";
import { createChatLeft } from "./lib/chat-left.mjs";
import { talkInTail, transcriptMessages } from "./lib/transcript-tail.mjs";
import { createLocalMemories } from "./lib/local-memories.mjs";
import { createScopeJudge, JUDGE_TIMEOUT_MS } from "./lib/memory-judge.mjs";
import { createMemoryAudit } from "./lib/memory-audit.mjs";
import { createTeamMemoryClient, createTeamSender, readTeamFolder } from "./lib/team-memory.mjs";
import { TEAM_MEMORY_DIR } from "../server/team-memory-rules.mjs";
import { PULL_EVERY_MS, materializeTeamMemory } from "../server/team-memory.mjs";
import { asTheSystemWritesIt, HOME, HIVE_HOME, SANDBOX, HIVE_ENV_CONFIG, NS, AWS_PROFILE, CLUSTER, RELEASE_REPO, releaseRepoOfBuild, HUB_FOLDER, REPO_FOLDER, POD_HUB, serverIsWanted, urlServerIsWanted, sshHostAsked, clusterIsWanted, HUB, DEV, POD, STS, ENV_FILE, POKERS, DEPLOYMENT_DIR, EXTENSIONS_REPO, readHiveEnvConfig, loadConfig, withHub, SHIPPED_DEPLOYMENTS } from "./lib/env.mjs";
import { commitInCheckout, createReleaseHome } from "./lib/release-home.mjs";
import { measureShots, sweepShots } from "./lib/shots-sweep.mjs";
import { CLEANUP_CHECK_MS, STALE_WORKTREE_HOURS, cleanCleanupDays, cleanCleanupFolders, cleanupDue, readCleanupStamp, readDuSizes, storageReport, sweepEntries, writeCleanupStamp } from "./lib/storage-cleanup.mjs";
import { withinRoots } from "./lib/bounds.mjs";
import { SLACK_LINK, threadKey, threadCache, storeSessionThreads, collectThreads, readThreadRegistry, writeThreadRegistry, replyOnSlack, reactOnSlack, markOnSlack, slackFileOut, facesOnSlack, nameFromEmail } from "./lib/slack.mjs";
import { prLinkOf, readPrLinks, readPrRegistry, storeSessionPrs, writePrLinks } from "./lib/prs.mjs";
import { createLoginMarkCheck } from "./lib/login-marks.mjs";
import { directSignInUrl, signInBrowserEnv, signInUrlFile } from "./lib/sign-in-browser.mjs";
import { antigravityLimitsPerAccount, codexLimitsPerAccount, createPlanMemory, dryAccounts, kimiFileStore, kimiLimitsPerAccount, kiroLimitsPerAccount, limitsPerAccount, revivedAccounts, tightestAccount } from "./lib/limits.mjs";
import { KEEP_AWAKE_TICK_MS, createKeepAwake, createKeepAwakeTick, inhibitorCommand, keepAwakeRunsHere } from "./lib/keep-awake.mjs";
import { createComputerName } from "./lib/computer-name.mjs";
import { createOtherMacs } from "./lib/other-macs.mjs";
import { createScreenHost } from "./lib/screen-host.mjs";
import { createServers } from "./lib/servers.mjs";
import { createSshHost } from "./lib/ssh-host.mjs";
import { HOSTS_FRESH, createRexHost, isRexHostId, rexHostIdOf, rexHostsOf } from "./lib/rex-host.mjs";
import { createHostBook, hostIdOf } from "./lib/host-book.mjs";
import { hostFolderOf, placeOnHost, shellOnHost } from "./lib/host-folder.mjs";
import { createReachContext } from "./lib/reach-context.mjs";
import { registerHostRoutes } from "./routes/hosts.mjs";
import { registerMacRoutes } from "./routes/macs.mjs";
import { createBrokerClient } from "../server/client.mjs";
import { createDesk } from "./lib/seat-desk.mjs";
import { SEAT_KINDS, createRelay } from "./lib/seat-relay.mjs";
import { createPhoneBridge } from "./lib/phone-bridge.mjs";
import { createSeatMoves, createSeatOrders } from "./lib/seat-moves.mjs";
import { phoneDress } from "./lib/phone-dress.mjs";
import { createPhoneFiles } from "./lib/phone-files.mjs";
import { createSlackBridge } from "../server/slack/slack-bridge.mjs";
import { relayOf, slackKeys } from "../server/slack/slack-hive.mjs";
import { createSlackLinker } from "./lib/slack-link.mjs";
import { codeModeOfSession, createSessions, driverFileFor } from "../server/sessions.mjs";
import { comesBackAsleep } from "../server/sleep.mjs";
import { OWN_SESSION_ID, hiveEventMessages, parseHiveSessions } from "./lib/own-history.mjs";
import { oneRowPerSession, readSeatRecords, scanTranscriptsApart } from "./lib/archive-scan.mjs";
import { holdsEvery, wordsOf } from "./assets/archive-search.mjs";
import { createMeaningSearch } from "./lib/archive-meaning.mjs";
import { noteSpent, readLedger } from "../server/engine/accounts.mjs";
import { blindNamingError, namesRead } from "./lib/seat-names.mjs";
import { attachServerStream } from "./lib/server-stream.mjs";
import { attachSeat } from "./lib/seat-link.mjs";
import { FLEET_PATH, createFleetNudges, createTurnWatch, serveFleetNudges } from "./lib/fleet-nudges.mjs";
import { askTheDoor, findCloudServer, NO_ADDRESS } from "./lib/cloud-door.mjs";
import { avatarFor, avatarKey } from "./assets/avatar/avatar.mjs";
import { moodOf } from "./assets/mood.mjs";
import { DEFAULT_GATEWAY_PORT, MANIFEST_FILE, hubAutocompactOf, hubRouterOf, hubDriveOf, workspaceOf, readManifest } from "./lib/hub-workspace.mjs";
import { cloudRepoOfTheHub, hubPathFrom } from "./lib/hub-path.mjs";
import { createDoing } from "../server/sync/doing.mjs";
import { turnStartBehind, turnStartOf } from "./lib/turn-start.mjs";
import { SETTLE_MS, memoFile, stampOf } from "./lib/file-memo.mjs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { EventEmitter } from "node:events";
import { basename, delimiter, dirname, isAbsolute, join, posix } from "node:path";
import { homedir, hostname, tmpdir, userInfo } from "node:os";
import { WebSocket, WebSocketServer } from "ws";
import pty from "node-pty";
import { KEY_BYTES, createNativeRoom, whereExe, pickWhere, ptyCommand } from "./lib/native-room.mjs";
import { spawnable } from "../server/engine/spawnable.mjs";
import { claudeProjectSlug as projectSlug } from "../server/engine/claude-projects.mjs";
import { chooseMultiplexer, cleanMultiplexer, findOnPath, multiplexerSetting, rexSeatsHeld } from "./lib/multiplexer.mjs";
import { rexCliEnv } from "../server/rex-tmux.mjs";
import { watchBlock } from "../server/rex-tmux-main.mjs";
import { setUpRex } from "../server/rex-launcher.mjs";
import { bashOnWindows } from "./doctor/fix-shell.mjs";
import { installCommand } from "./doctor/installer.mjs";
import { HighlightJS as hljs } from "highlight.js/lib/core";
import hlBash from "highlight.js/lib/languages/bash";
import hlCss from "highlight.js/lib/languages/css";
import hlElixir from "highlight.js/lib/languages/elixir";
import hlJs from "highlight.js/lib/languages/javascript";
import hlJson from "highlight.js/lib/languages/json";
import hlMd from "highlight.js/lib/languages/markdown";
import hlPy from "highlight.js/lib/languages/python";
import hlSql from "highlight.js/lib/languages/sql";
import hlTs from "highlight.js/lib/languages/typescript";
import hlXml from "highlight.js/lib/languages/xml";
import hlYaml from "highlight.js/lib/languages/yaml";

for (const [name, definition] of Object.entries({
  bash: hlBash, css: hlCss, elixir: hlElixir, javascript: hlJs, json: hlJson,
  markdown: hlMd, python: hlPy, sql: hlSql, typescript: hlTs, xml: hlXml, yaml: hlYaml
})) hljs.registerLanguage(name, definition);

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER_GUIDE = (() => { try { return serverGuideOf(JSON.parse(readFileSync(join(HERE, "package.json"), "utf8"))); } catch { return ""; } })();
const IS_WINDOWS = process.platform === "win32";

if (IS_WINDOWS) process.env.MSYS2_ARG_CONV_EXCL = "*";

/* on Windows the server and the doctor look for bash in the same place, so
   a Git installed for one user only (under LOCALAPPDATA) is found by both,
   and no BASH || "bash" below ever falls through to the WSL launcher */
const BASH = IS_WINDOWS ? bashOnWindows() : "bash";
let TMUX = "tmux";
let rexMux = null;
/* on Windows a seat is a pty this server holds, with a screen of its own, instead of a
   window of the tmux session — tmux never enters that side, and neither does bash for
   anything a seat does. */
const NATIVE = IS_WINDOWS;
const WINDOWS_FOLDER = /^[A-Za-z]:[\\/][\w.\\/~ ()-]*$/;
const TEMP_DIR = IS_WINDOWS ? tmpdir() : "/tmp";
const SERVER_CONSOLE = "console";
const RECONNECT_KEY = process.platform === "darwin" ? "\u2325R" : "Ctrl+E";

let tmuxAvailable = false;

async function hasTmux() {
  if (NATIVE || tmuxAvailable) return true;
  const r = await shr(...viaBash(TMUX, ["-V"]), { timeout: 20000 });
  tmuxAvailable = r.ok;
  return tmuxAvailable;
}

function viaBash(exe, args) {
  if (!IS_WINDOWS || !BASH) return [exe, args];
  return [BASH, ["-c", 'PATH="/usr/bin:/bin:$PATH"; exec "$0" "$@"', exe, ...args]];
}

function inBash(script) {
  return [BASH || "bash", ["-c", IS_WINDOWS ? 'PATH="/usr/bin:/bin:$PATH"; ' + script : script]];
}

function loginBashCheck(line, timeout) {
  if (!BASH) return Promise.resolve({ ok: false, out: "", error: "this check is a bash line and this machine has no Git Bash — install Git for Windows" });
  return shr(BASH, ["-lc", line], { timeout, cwd: HUB });
}

function clusterSaid(error, action) {
  const raw = String(error || "");
  if (/forbidden|cannot (get|update|patch|create)/i.test(raw)) {
    return `your cluster user is not allowed to ${action} the pod — whoever runs the cluster has to grant it (RBAC) or do it for you`;
  }
  if (/no objects passed|not ?found/i.test(raw)) {
    return `there is no statefulset ${STS} in the cluster — your pod has not been provisioned yet`;
  }
  return raw.split("\n").filter(Boolean).pop() || "the cluster refused";
}

const CANOPY_TOKEN_FILE = join(HOME, ".canopy", "token");

function canopyBaseOf(env) {
  return String(env.CANOPY_URL || `http://127.0.0.1:${env.CANOPY_PORT || 4664}`).replace(/\/+$/, "");
}

async function canopyStateOf() {
  const url = canopyBaseOf(process.env);
  let token = "";
  try { token = readFileSync(CANOPY_TOKEN_FILE, "utf8").trim(); } catch {}
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 2500);
  try {
    const r = await fetch(`${url}/status`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: abort.signal });
    return { url, up: r.ok };
  } catch {
    return { url, up: false };
  } finally {
    clearTimeout(timer);
  }
}
const CONFIG_FILE = process.env.HIVE_CONFIG || join(HIVE_HOME, "config.jsonc");
const MULTIPLEXER = startMultiplexer();
console.log(`multiplexer: ${MULTIPLEXER.kind} (${MULTIPLEXER.why})`);

function startMultiplexer() {
  const asked = multiplexerSetting(CONFIG_FILE);
  const rexFound = IS_WINDOWS ? "" : findOnPath("rex", process.env.PATH);
  const held = asked === "rex" ? 0 : rexSeatsHeld({ rex: rexFound, session: process.env.HIVE_LOCAL_SESSION || "hive-local", env: rexCliEnv(process.env) });
  const choice = chooseMultiplexer({ asked, rex: rexFound, held });
  if (choice.kind !== "rex") return choice;
  try {
    const set = setUpRex({ home: HIVE_HOME, env: process.env });
    if (set.error) return { kind: "tmux", why: `rex could not be set up: ${set.error}` };
    TMUX = set.tmux;
    rexMux = set.mux;
    return choice;
  } catch (wrong) {
    return { kind: "tmux", why: `rex could not be set up: ${wrong?.message || wrong}` };
  }
}

function viaRex(args) {
  return rexMux.run(args.map(String)).then((said) => (said.attach
    ? { ok: false, out: "", error: "attaching needs a terminal" }
    : { ok: said.code === 0, out: said.out || "", error: said.code === 0 ? "" : String(said.err || "").trim() }));
}
let extensions = createExtensionRegistry();
const LEGACY_KEYS_FILE = process.env.HIVE_KEYBINDINGS || join(homedir(), ".hive/keybindings.jsonc");
const PORT = Number(process.env.PORT || 8790);
const LOCAL_SESSION = process.env.HIVE_LOCAL_SESSION || "hive-local";

let room = null;

function nativeRoom() {
  if (!room) room = createNativeRoom({ hub: HUB, claude: () => theClaude(), log: (line) => console.log(`room: ${line}`) });
  return room;
}

async function nativeProgram(exe, args) {
  const found = await nativeRoom().program(exe === theClaude() ? "claude" : exe);
  if (!found) throw new Error(`${exe} is not installed on this machine`);
  const run = ptyCommand(found, args);
  return [run.file, run.args];
}
const OWNS_FLEET = ownsFleet({ owns: process.env.HIVE_OWNS_FLEET, sandbox: SANDBOX });
const SERVER_ASKED = serverIsWanted(process.env, readHiveEnvConfig());
let CLOUD = SERVER_ASKED;
const SSH_ASKED = sshHostAsked(process.env, readHiveEnvConfig());
const sshHosts = new Map();
const activeHosts = new Set();
const seatHosts = new Map();
const hostBook = createHostBook({ file: join(HIVE_HOME, "hosts.json"), seeds: SSH_ASKED ? [SSH_ASKED] : [] });
let urlAsked = { at: 0, asked: false };

function urlServerAsked() {
  if (Date.now() - urlAsked.at < 2000) return urlAsked.asked;
  urlAsked = { at: Date.now(), asked: urlServerIsWanted(process.env, readHiveEnvConfig()) };
  return urlAsked.asked;
}

function firstActiveHost() {
  for (const id of activeHosts) if (sshHosts.has(id)) return id;
  return "";
}

const defaultHost = () => (urlServerAsked() ? "" : firstActiveHost());
const reachContext = createReachContext({
  defaultHost,
  knows: (id) => id === "" || sshHosts.has(id),
  hostOfSeat: (name) => seatHosts.get(name) ?? fleet.get(seatKey("cloud", name))?.host ?? null
});
const currentHost = () => reachContext.current();
const currentSsh = () => sshHosts.get(currentHost()) || null;
const onHost = (host, work) => reachContext.run(host, work);

function cloudHosts() {
  const hosts = urlServerAsked() ? [""] : [];
  for (const id of activeHosts) if (sshHosts.has(id)) hosts.push(id);
  return hosts.length ? hosts : [""];
}

function hostOfRecord(seat) {
  if (seat?.where !== "cloud") return "";
  if (typeof seat.host === "string") return seat.host;
  return seatHosts.get(seat.name) ?? "";
}
const PHONES = process.env.HIVE_PHONES === "1";
const BIND = PHONES ? (process.env.HIVE_BIND || "127.0.0.1") : "127.0.0.1";
const DEVICES_FILE = process.env.HIVE_DEVICES || join(HIVE_HOME, "devices.json");
const ANOTHER_HIVE_OWNS_THE_PORT = 75;
const LINES = 120;

const CONFIG_HEADER = `// hive — written by the app's panels, safe to edit by hand.
// The app follows this file while it runs, and a write from a panel keeps the
// comments and the formatting you put here.
// Sections: font, sound (the chime when a seat needs you), answered (the notice
// when a seat answers), sounds and volume (which sound each one plays and how
// loud — the knock on a keyboard is always on, and always the one from MSN), look, calm (fewer
// animations, whatever the system asks), avatar, keys,
// share (whether the team sees your fleet), phone (whether your own paired
// phone may read and drive the seats of this machine), machines (whether your own
// other computers may do the same), shelf (the private GitHub repo the
// pages you publish live in when there is no company Drive), drive (the
// company Drive pages are published to: its https address and the folder they go in), autocompact (how far a seat's conversation runs
// before it is summed up and carried on — \`auto\` takes the team's default from the hub's
// hive.json, or 400k, and \`100k\` to \`1000k\` sets your own ceiling; a seat takes it when it comes
// back), startOver (how much of the conversation, in thousands of characters,
// a chat carries into a new session when its context does not fit — 0 sums it
// up instead; a seat takes it when it comes back), contextUsage (whether a
// Claude chat on this machine is told how full
// its context is, counted against that ceiling; a chat takes it when it comes
// back), autoUpdateAgents (whether the hive updates the agents on this machine
// on its own as soon as a newer version is out — on unless you turn it off; a
// chat takes the new version when it comes back), titleInstructions (your own
// rules for chat titles: all for every project, projects for one project's
// own), keepAwakeWhileAgentsWork (whether this computer stays awake while a
// chat of this machine works, and sleeps a minute after the last one stops — on
// unless you turn it off; closing a laptop lid still puts it to sleep), theme
// (the name of the palette the app wears), themeLight and appearance
// (\`system\` wears themeLight while the system is light), themes (your custom
// palettes — shareable as json, with css that never loads a file), contrast, glass
// (\`null\` keeps the panels as they are), panelMotion (milliseconds), chatWidth
// (\`auto\`, \`full\` or pixels), and, on a Mac, sideDock (your chats and limits at the
// edge of the screen), sideDockInCaptures (the dock shows in screenshots) and
// menuBarIcon (the hive in the menu bar) — all off until you turn them on.`;

const tilde = (file) => file.replace(homedir(), "~");

function configStamp() {
  const at = (file) => { try { return statSync(file).mtimeMs; } catch { return 0; } };
  return `${at(CONFIG_FILE)}:${at(LEGACY_KEYS_FILE)}`;
}

async function readConfigFile(file) {
  if (!existsSync(file)) return { value: null, text: "", error: "" };
  const text = await readFile(file, "utf8");
  const problems = [];
  const value = parseJsonc(text, problems, { allowTrailingComma: true });
  if (problems.length) {
    const first = problems[0];
    return { value: null, text, error: `${tilde(file)}: ${printParseErrorCode(first.error)} at offset ${first.offset}` };
  }
  if (value !== undefined && !isPlainObject(value)) return { value: null, text, error: `${tilde(file)}: expected an object` };
  return { value: value || {}, text, error: "" };
}


async function readConfig() {
  const [main, legacy] = await Promise.all([readConfigFile(CONFIG_FILE), readConfigFile(LEGACY_KEYS_FILE)]);
  const unreadable = [main.error, legacy.error].filter(Boolean);
  const problems = [];
  const raw = main.value || {};
  const fromLegacy = raw.keys === undefined && !!legacy.value && Object.keys(legacy.value).length > 0;
  const config = {
    font: cleanFont(raw.font, tilde(CONFIG_FILE), problems),
    sound: cleanSound(raw.sound, tilde(CONFIG_FILE), problems),
    answered: cleanFlag(raw.answered, "answered", tilde(CONFIG_FILE), problems, false),
    sounds: cleanSounds(raw.sounds, tilde(CONFIG_FILE), problems),
    volume: cleanVolume(raw.volume, tilde(CONFIG_FILE), problems),
    layout: cleanLayout(raw.layout, tilde(CONFIG_FILE), problems),
    blockSize: cleanBlockSize(raw.blockSize, tilde(CONFIG_FILE), problems),
    autocompact: cleanAutocompact(raw.autocompact, tilde(CONFIG_FILE), problems),
    startOver: cleanStartOver(raw.startOver, tilde(CONFIG_FILE), problems),
    contextUsage: cleanFlag(raw.contextUsage, "contextUsage", tilde(CONFIG_FILE), problems, false),
    limitsFoot: cleanFlag(raw.limitsFoot, "limitsFoot", tilde(CONFIG_FILE), problems, false),
    toolCalls: cleanToolCalls(raw.toolCalls, tilde(CONFIG_FILE), problems),
    titleInstructions: cleanTitleInstructions(raw.titleInstructions, tilde(CONFIG_FILE), problems),
    timeFormat: cleanTimeFormat(raw.timeFormat, tilde(CONFIG_FILE), problems),
    quitShortcut: cleanQuitShortcut(raw.quitShortcut, tilde(CONFIG_FILE), problems),
    screenReaderAnnouncements: cleanScreenReader(raw.screenReaderAnnouncements, tilde(CONFIG_FILE), problems),
    screenReaderWindowTitle: cleanFlag(raw.screenReaderWindowTitle, "screenReaderWindowTitle", tilde(CONFIG_FILE), problems, false),
    promptSuggestions: cleanFlag(raw.promptSuggestions, "promptSuggestions", tilde(CONFIG_FILE), problems, true),
    codeMode: cleanFlag(raw.codeMode, "codeMode", tilde(CONFIG_FILE), problems, false),
    menuBarIcon: cleanFlag(raw.menuBarIcon, "menuBarIcon", tilde(CONFIG_FILE), problems, false),
    sideDock: cleanFlag(raw.sideDock, "sideDock", tilde(CONFIG_FILE), problems, false),
    sideDockInCaptures: cleanFlag(raw.sideDockInCaptures, "sideDockInCaptures", tilde(CONFIG_FILE), problems, false),
    continueAfterRestart: cleanFlag(raw.continueAfterRestart, "continueAfterRestart", tilde(CONFIG_FILE), problems, true),
    multiplexer: cleanMultiplexer(raw.multiplexer, tilde(CONFIG_FILE), problems),
    autoUpdateAgents: cleanFlag(raw.autoUpdateAgents, "autoUpdateAgents", tilde(CONFIG_FILE), problems, true),
    keepAwakeWhileAgentsWork: cleanFlag(raw.keepAwakeWhileAgentsWork, "keepAwakeWhileAgentsWork", tilde(CONFIG_FILE), problems, true),
    closeQuietAfterDays: cleanQuietDays(raw.closeQuietAfterDays, tilde(CONFIG_FILE), problems),
    cleanupAfterDays: cleanCleanupDays(raw.cleanupAfterDays ?? raw.pruneDiariesAfterDays, tilde(CONFIG_FILE), problems),
    cleanupFolders: cleanCleanupFolders(raw.cleanupFolders, tilde(CONFIG_FILE), problems),
    threads: cleanThreads(raw.threads, tilde(CONFIG_FILE), problems),
    language: cleanLanguage(raw.language, tilde(CONFIG_FILE), problems),
    terminal: cleanTerminal(raw.terminal, tilde(CONFIG_FILE), problems),
    terminalShell: cleanTerminalShell(raw.terminalShell, tilde(CONFIG_FILE), problems),
    pet: cleanPet(raw.pet, tilde(CONFIG_FILE), problems),
    brandFace: cleanBrandFace(raw.brandFace, tilde(CONFIG_FILE), problems),
    gaze: cleanGaze(raw.gaze, tilde(CONFIG_FILE), problems),
    sendShortcut: cleanSendShortcut(raw.sendShortcut, tilde(CONFIG_FILE), problems),
    followUp: cleanFollowUp(raw.followUp, tilde(CONFIG_FILE), problems),
    experience: cleanExperience(raw.experience, tilde(CONFIG_FILE), problems),
    experienceOff: cleanExperienceOff(raw.experienceOff, tilde(CONFIG_FILE), problems),
    infoWidth: cleanInfoWidth(raw.infoWidth, tilde(CONFIG_FILE), problems),
    infoHeight: cleanInfoHeight(raw.infoHeight, tilde(CONFIG_FILE), problems),
    threadWidth: cleanThreadWidth(raw.threadWidth, tilde(CONFIG_FILE), problems),
    splitsLearned: cleanFlag(raw.splitsLearned, "splitsLearned", tilde(CONFIG_FILE), problems, false),
    look: cleanLook(raw.look, tilde(CONFIG_FILE), problems),
    channel: cleanChannel(raw.channel, tilde(CONFIG_FILE), problems),
    theme: cleanThemeName(raw.theme, tilde(CONFIG_FILE), problems),
    themes: cleanThemes(raw.themes, tilde(CONFIG_FILE), problems),
    appearance: cleanAppearance(raw.appearance, tilde(CONFIG_FILE), problems),
    themeLight: cleanThemeLight(raw.themeLight, tilde(CONFIG_FILE), problems),
    contrast: cleanContrast(raw.contrast, tilde(CONFIG_FILE), problems),
    glass: cleanGlass(raw.glass, tilde(CONFIG_FILE), problems),
    sky: cleanSky(raw.sky, tilde(CONFIG_FILE), problems),
    panelMotion: cleanPanelMotion(raw.panelMotion, tilde(CONFIG_FILE), problems),
    chatWidth: cleanChatWidth(raw.chatWidth, tilde(CONFIG_FILE), problems),
    dim: cleanFlag(raw.dim, "dim", tilde(CONFIG_FILE), problems),
    visual: cleanVisual(raw.visual, tilde(CONFIG_FILE), problems),
    share: cleanFlag(raw.share, "share", tilde(CONFIG_FILE), problems),
    knocks: cleanFlag(raw.knocks, "knocks", tilde(CONFIG_FILE), problems),
    phone: cleanFlag(raw.phone, "phone", tilde(CONFIG_FILE), problems, false),
    stt: cleanFlag(raw.stt, "stt", tilde(CONFIG_FILE), problems, false),
    sttLanguage: cleanSttLanguage(raw.sttLanguage, tilde(CONFIG_FILE), problems),
    sttModel: cleanSttModel(raw.sttModel, tilde(CONFIG_FILE), problems),
    machines: cleanFlag(raw.machines, "machines", tilde(CONFIG_FILE), problems, false),
    machine: cleanMachine(raw.machine, tilde(CONFIG_FILE), problems),
    shelf: cleanShelf(raw.shelf, tilde(CONFIG_FILE), problems),
    drive: cleanDrive(raw.drive, tilde(CONFIG_FILE), problems),
    avatar: cleanAvatar(raw.avatar, tilde(CONFIG_FILE), problems),
    providers: cleanProviders(raw.providers, tilde(CONFIG_FILE), problems),
    extensions: cleanExtensions(raw.extensions, tilde(CONFIG_FILE), problems),
    prViews: cleanPrViews(raw.prViews, tilde(CONFIG_FILE), problems),
    wear: cleanWear(raw.wear, tilde(CONFIG_FILE), problems),
    keys: fromLegacy ? cleanKeys(legacy.value, tilde(LEGACY_KEYS_FILE), problems) : cleanKeys(raw.keys, tilde(CONFIG_FILE), problems),
    ...cleanBehavior(raw, tilde(CONFIG_FILE), problems)
  };
  if (!config.avatar) config.avatar = avatarKey(avatarFor(DEV || ""));
  const has = { terminal: raw.terminal !== undefined, terminalShell: raw.terminalShell !== undefined, experience: raw.experience !== undefined, experienceOff: raw.experienceOff !== undefined, infoWidth: raw.infoWidth !== undefined, infoHeight: raw.infoHeight !== undefined, threadWidth: raw.threadWidth !== undefined, splitsLearned: raw.splitsLearned !== undefined, font: raw.font !== undefined, sound: raw.sound !== undefined, answered: raw.answered !== undefined, sounds: raw.sounds !== undefined, volume: raw.volume !== undefined, look: raw.look !== undefined, language: raw.language !== undefined, channel: raw.channel !== undefined, layout: raw.layout !== undefined, blockSize: raw.blockSize !== undefined, theme: raw.theme !== undefined, themes: raw.themes !== undefined, dim: raw.dim !== undefined, visual: raw.visual !== undefined, share: raw.share !== undefined, knocks: raw.knocks !== undefined, phone: raw.phone !== undefined, stt: raw.stt !== undefined, sttLanguage: raw.sttLanguage !== undefined, sttModel: raw.sttModel !== undefined, machines: raw.machines !== undefined, machine: raw.machine !== undefined, shelf: raw.shelf !== undefined, drive: raw.drive !== undefined, avatar: raw.avatar !== undefined, wear: raw.wear !== undefined, providers: raw.providers !== undefined, extensions: raw.extensions !== undefined, brandFace: raw.brandFace !== undefined, gaze: raw.gaze !== undefined, autocompact: raw.autocompact !== undefined, startOver: raw.startOver !== undefined, continueAfterRestart: raw.continueAfterRestart !== undefined, contextUsage: raw.contextUsage !== undefined, toolCalls: raw.toolCalls !== undefined, titleInstructions: raw.titleInstructions !== undefined, quitShortcut: raw.quitShortcut !== undefined, autoUpdateAgents: raw.autoUpdateAgents !== undefined, closeQuietAfterDays: raw.closeQuietAfterDays !== undefined, cleanupAfterDays: raw.cleanupAfterDays !== undefined || raw.pruneDiariesAfterDays !== undefined, cleanupFolders: raw.cleanupFolders !== undefined, threads: raw.threads !== undefined, keys: raw.keys !== undefined || fromLegacy, screenReaderAnnouncements: raw.screenReaderAnnouncements !== undefined, screenReaderWindowTitle: raw.screenReaderWindowTitle !== undefined, keepAwakeWhileAgentsWork: raw.keepAwakeWhileAgentsWork !== undefined, prViews: raw.prViews !== undefined, appearance: raw.appearance !== undefined, themeLight: raw.themeLight !== undefined, contrast: raw.contrast !== undefined, glass: raw.glass !== undefined, sky: raw.sky !== undefined, panelMotion: raw.panelMotion !== undefined, chatWidth: raw.chatWidth !== undefined, ...behaviorHas(raw), promptSuggestions: raw.promptSuggestions !== undefined, codeMode: raw.codeMode !== undefined, menuBarIcon: raw.menuBarIcon !== undefined, sideDock: raw.sideDock !== undefined, multiplexer: raw.multiplexer !== undefined, sendShortcut: raw.sendShortcut !== undefined, followUp: raw.followUp !== undefined };
  shareAgentTools(HIVE_HOME, config);
  return { config, defaults: { font: FONT_DEFAULTS, terminalShell: loginShell(), autocompact: autocompactFromConfig({}, { team: await teamAutocompact() }), router: routerFrom({}, { team: await teamRouter() }) }, file: tilde(CONFIG_FILE), has, fromLegacy, multiplexer: multiplexerNow(), error: unreadable.join(" · "), ignored: problems.join(" · ") };
}

function multiplexerNow() {
  return { running: MULTIPLEXER.kind, rex: !IS_WINDOWS && Boolean(findOnPath("rex", process.env.PATH)), held: MULTIPLEXER.held || 0 };
}

async function cleanUpSettled(keys) {
  const { config } = await readConfig();
  for (const key of keys) {
    const seat = (cache.data?.sessions || []).find((one) => one.name === key && one.where === "local");
    if (seat) await seatSettled(seat, { commands: config.threads.settleCommands, home: HIVE_HOME });
  }
}

const keepAwake = keepAwakeRunsHere(process.env)
  ? createKeepAwake({
    command: inhibitorCommand(process.platform, process.pid),
    spawn: (command, args) => spawn(command, args, { stdio: "ignore", detached: false }),
    log: (line) => console.log(line)
  })
  : null;

const keepAwakeTick = keepAwake
  ? createKeepAwakeTick({
    keepAwake,
    readSetting: async () => (await readConfig()).config.keepAwakeWhileAgentsWork,
    readSessions: async () => (await collect()).sessions
  })
  : async () => {};

async function teamAutocompact() {
  if (!HUB) return "";
  return hubAutocompactOf(await readFile(join(HUB, MANIFEST_FILE), "utf8").catch(() => null));
}

async function autocompactNow() {
  const { config } = await readConfig();
  return autocompactFromConfig(config, { team: await teamAutocompact() });
}

async function ensureConfigFile() {
  if (existsSync(CONFIG_FILE)) return;
  try {
    await mkdir(dirname(CONFIG_FILE), { recursive: true });
    await writeFile(CONFIG_FILE, `${CONFIG_HEADER}\n{}\n`);
  } catch {}
}

let configWrites = Promise.resolve();

function writeConfig(patch) {
  const turn = configWrites.then(() => writeConfigNow(patch));
  configWrites = turn.catch(() => {});
  return turn;
}

async function writeConfigNow(patch) {
  const { clean, problems } = cleanPatch(patch);
  if (problems.length) return { ...(await readConfig()), refused: problems.join(" · ") };

  const current = await readConfigFile(CONFIG_FILE);
  if (current.error) return { ...(await readConfig()), error: current.error };

  const text = current.text || `${CONFIG_HEADER}\n{}\n`;
  const next = editLeaves(text, clean, current.value || {});

  await mkdir(dirname(CONFIG_FILE), { recursive: true });
  const scratch = `${CONFIG_FILE}.writing`;
  await writeFile(scratch, next.endsWith("\n") ? next : `${next}\n`);
  await renameOver(scratch, CONFIG_FILE);

  let migrated = "";
  if (clean.keys !== undefined && existsSync(LEGACY_KEYS_FILE)) {
    const retired = `${LEGACY_KEYS_FILE}.migrated`;
    await rename(LEGACY_KEYS_FILE, retired);
    migrated = tilde(retired);
  }
  if (clean.autoUpdateAgents === true) kickAgentUpdates();
  if (clean.keepAwakeWhileAgentsWork !== undefined) keepAwakeTick().catch(() => {});
  return { ...(await readConfig()), migrated };
}


const ownHelpers = new Set();

function killGroup(pid) {
  try { process.kill(-pid, "SIGKILL"); return true; } catch {}
  return false;
}

function killTree(pid) {
  if (killGroup(pid)) return true;
  try { process.kill(pid, "SIGKILL"); return true; } catch {}
  return false;
}

function killOwnHelpers() {
  for (const pid of ownHelpers) killTree(pid);
  ownHelpers.clear();
}

async function sweepStrandedHelpers() {
  if (IS_WINDOWS) return 0;
  const seen = await sh("ps", ["-eo", "pid=,ppid=,args="], { timeout: 8000, maxBuffer: 16 << 20 });
  const pids = strandedHelpers(seen);
  const killed = pids.filter((pid) => pid !== process.pid && killTree(pid));
  if (killed.length) console.log(`hive: killed ${killed.length} model helpers a dead panel left behind`);

  const servers = strandedServers(seen).filter((pid) => pid !== process.pid && killTree(pid));
  if (servers.length) console.log(`hive: killed ${servers.length} servers this machine no longer runs`);
  return killed.length + servers.length;
}

function shOwned(cmd, args, opts) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, detached: !IS_WINDOWS, env: { ...process.env, AWS_PROFILE, ...(opts.env || {}) } });
    const cap = opts.maxBuffer || 4 << 20;
    let out = "", bad = "", spilled = false, settled = false;
    const keep = (held, chunk) => (held.length >= cap ? (spilled = true, held) : held + chunk);
    child.stdout.on("data", (chunk) => { out = keep(out, String(chunk)); });
    child.stderr.on("data", (chunk) => { bad = keep(bad, String(chunk)); });
    if (child.pid) ownHelpers.add(child.pid);
    const timer = setTimeout(() => { spilled = true; if (child.pid) killTree(child.pid); }, opts.timeout || 8000);
    const finish = (code, broke) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child.pid) { killGroup(child.pid); ownHelpers.delete(child.pid); }
      const wrong = broke || spilled || code !== 0;
      resolve({ ok: !wrong, out, error: wrong ? (broke || bad.trim() || `the helper stopped (${code})`) : "" });
    };
    child.on("error", (e) => finish(1, String(e.message || e)));
    child.on("close", (code) => finish(code, ""));
    if (opts.input !== undefined) { try { child.stdin.end(opts.input); } catch {} }
  });
}

function shr(cmd, args, opts = {}) {
  if (rexMux && (cmd === TMUX || cmd === "tmux")) return viaRex(args);
  const argv = args;
  if (opts.own) return shOwned(cmd, argv, opts);
  const env = { ...process.env, AWS_PROFILE, ...(opts.env || {}) };
  const run = IS_WINDOWS ? spawnable(cmd, argv, { env }) : { file: cmd, args: argv, verbatim: false };
  return new Promise((resolve) => {
    let child;
    try {
      child = execFile(run.file, run.args, { timeout: opts.timeout || 8000, maxBuffer: opts.maxBuffer || 4 << 20, cwd: opts.cwd, windowsVerbatimArguments: run.verbatim, env },
        (err, stdout, stderr) => resolve({
          ok: !err,
          out: stdout || "",
          error: err ? String(stderr || err.message || "").trim() : ""
        }));
    } catch (wrong) {
      return resolve({ ok: false, out: "", error: String(wrong?.message || wrong) });
    }
    if (opts.input !== undefined) { try { child.stdin.end(opts.input); } catch {} }
  });
}

async function sh(cmd, args, opts = {}) {
  const r = await shr(cmd, args, opts);
  return r.ok || r.out ? r.out : "";
}

const mirrors = new Set();
const attachedTerminals = new Map();
let viewSeq = 0;

function holdTerminal(name, handle) {
  if (!attachedTerminals.has(name)) attachedTerminals.set(name, new Set());
  attachedTerminals.get(name).add(handle);
}

function releaseTerminal(name, handle) {
  const held = attachedTerminals.get(name);
  if (!held) return;
  held.delete(handle);
  if (!held.size) attachedTerminals.delete(name);
}

function endTerminalsOf(name, why) {
  for (const handle of [...(attachedTerminals.get(name) || [])]) handle.end(why);
}

const SEAT_NAME = /^[A-Za-z0-9._-]{1,80}$/;
const isSeatName = (name) => SEAT_NAME.test(String(name || ""));
const quoted = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

const nextView = (name) => `mirror-${name}-${++viewSeq}`;

async function tmuxSteps(steps, timeout) {
  if (rexMux) {
    for (const step of steps) await rexMux.run(step);
    return;
  }
  await sh(...inBash(`${steps.map((step) => `tmux ${step.map(quoted).join(" ")} 2>/dev/null`).join("; ")}; true`), { timeout });
}

async function openMirror(session, name) {
  const target = `${session}:${name}`;
  await tmuxSteps([
    ["new-session", "-d", "-s", session, "-t", LOCAL_SESSION],
    ["set-option", "-t", session, "status", "off"],
    ["set-option", "-t", session, "mouse", "off"],
    ["set-option", "-s", "set-clipboard", "on"],
    ["set-option", "-t", session, "history-limit", "20000"],
    ["set-window-option", "-t", target, "aggressive-resize", "on"],
    ["set-window-option", "-t", target, "window-size", "latest"],
    ["select-window", "-t", `${session}:=${name}`]
  ], 6000);
  mirrors.add(session);
}

async function closeMirror(session) {
  if (!mirrors.delete(session)) return;
  await tmuxSteps([["kill-session", "-t", session]], 5000);
}

async function openAuthMirror(session, id) {
  const target = AUTH_SESSION(id);
  const has = await shr(TMUX, ["has-session", "-t", target], { timeout: 4000 }).catch(() => ({ ok: false }));
  if (!has.ok) return false;
  await tmuxSteps([
    ["new-session", "-d", "-s", session, "-t", target],
    ["set-option", "-t", session, "status", "off"],
    ["set-option", "-t", session, "mouse", "off"],
    ["set-window-option", "-t", session, "aggressive-resize", "on"],
    ["set-window-option", "-t", session, "window-size", "latest"]
  ], 6000);
  mirrors.add(session);
  return true;
}

function pipeNative(ws, name, cols, rows, gone = `there is no seat called ${name} on this machine`) {
  const view = nativeRoom().attach(name, {
    cols,
    rows,
    onData: (d) => { if (d && ws.readyState === 1) ws.send(d); },
    onExit: (exitCode) => {
      if (ws.readyState !== 1) return;
      ws.send(`\r\n\x1b[2m─ disconnected (code ${exitCode}) · reconnecting · ${RECONNECT_KEY} forces it ─\x1b[0m\r\n`);
      ws.close();
    }
  });
  if (!view) {
    ws.send(`\r\n\x1b[2m─ ${gone} ─\x1b[0m\r\n`);
    return ws.close();
  }
  ws.on("message", (raw) => {
    const txt = raw.toString();
    if (txt[0] === "\x01") {
      try {
        const { c, r } = JSON.parse(txt.slice(1));
        if (c > 0 && r > 0) view.resize(c, r);
      } catch {}
      return;
    }
    view.write(txt);
  });
  ws.on("close", () => view.detach());
}

function pipeTmux(ws, session, cols, rows, name = "") {
  if (rexMux) return pipeRex(ws, session, cols, rows, name);
  return pipeThroughPty(ws, session, cols, rows, name);
}

async function pipeRex(ws, session, cols, rows, name) {
  const said = await rexMux.run(["attach-session", "-t", session]);
  if (said.attach?.real) return pipeThroughPty(ws, session, cols, rows, name);
  if (!said.attach) {
    if (ws.readyState === 1) ws.send(`\r\n\x1b[31mcould not open the terminal: ${String(said.err || "").trim()}\x1b[0m\r\n`);
    ws.close();
    closeMirror(session);
    return;
  }
  const input = new EventEmitter();
  input.isTTY = false;
  input.pause = () => {};
  const output = new EventEmitter();
  output.columns = cols;
  output.rows = rows;
  output.write = (text) => { if (text && ws.readyState === 1) ws.send(text); };
  ws.on("message", (raw) => {
    const txt = raw.toString();
    if (txt[0] === "\x01") {
      try {
        const { c, r } = JSON.parse(txt.slice(1));
        if (c > 0 && r > 0) { output.columns = c; output.rows = r; output.emit("resize"); }
      } catch {}
      return;
    }
    input.emit("data", Buffer.from(txt));
  });
  const handle = {
    end(why) {
      if (ws.readyState === 1) {
        if (why) ws.send(`\r\n\x1b[2m─ ${why} ─\x1b[0m\r\n`);
        ws.close();
      }
    }
  };
  if (name) holdTerminal(name, handle);
  ws.on("close", () => {
    if (name) releaseTerminal(name, handle);
    input.emit("end");
    closeMirror(session);
  });
  await watchBlock(rexMux, said.attach, { input, output }).catch(() => {});
  if (ws.readyState === 1) {
    ws.send(`\r\n\x1b[2m─ disconnected · reconnecting · ${RECONNECT_KEY} forces it ─\x1b[0m\r\n`);
    ws.close();
  }
}

function pipeThroughPty(ws, session, cols, rows, name = "") {
  let child;
  try {
    child = pty.spawn(TMUX, ["attach", "-t", session], {
      name: "xterm-256color",
      cols, rows,
      cwd: HUB,
      env: { ...process.env, TERM: "xterm-256color" }
    });
  } catch (e) {
    if (ws.readyState === 1) ws.send("\r\n\x1b[31mcould not open the terminal: " + e.message + "\x1b[0m\r\n");
    ws.close();
    return;
  }
  child.onData((d) => { if (d && ws.readyState === 1) ws.send(d); });
  child.onExit(({ exitCode }) => {
    if (ws.readyState === 1) {
      ws.send(`\r\n\x1b[2m─ disconnected (code ${exitCode}) · reconnecting · ${RECONNECT_KEY} forces it ─\x1b[0m\r\n`);
      ws.close();
    }
  });
  ws.on("message", (raw) => {
    const txt = raw.toString();
    if (txt[0] === "\x01") {
      try {
        const { c, r } = JSON.parse(txt.slice(1));
        if (c > 0 && r > 0) child.resize(c, r);
      } catch {}
      return;
    }
    child.write(txt);
  });
  const handle = {
    end(why) {
      if (ws.readyState === 1) {
        if (why) ws.send(`\r\n\x1b[2m─ ${why} ─\x1b[0m\r\n`);
        ws.close();
      }
    }
  };
  if (name) holdTerminal(name, handle);
  ws.on("close", () => {
    if (name) releaseTerminal(name, handle);
    try { child.kill(); } catch {}
    closeMirror(session);
  });
}

const SWEEP = `for p in $(ps -eo pid=,args= | awk '$2=="tmux" && $3=="attach" && $5 ~ /^mirror-/ {print $1}'); do kill -9 $p 2>/dev/null; done
tmux list-sessions -F "#{session_id} #{session_name}" 2>/dev/null | while read -r id rest; do
  case "$rest" in mirror-*) tmux kill-session -t "$id" 2>/dev/null;; esac
done
true`;

function readEnvFile(text) {
  const out = {};
  for (const line of String(text).split("\n")) {
    const clean = line.trim();
    if (!clean || clean.startsWith("#")) continue;
    const at = clean.indexOf("=");
    if (at < 1) continue;
    const key = clean.slice(0, at).replace(/^export\s+/, "").trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    out[key] = clean.slice(at + 1).trim().replace(/^(['"])([\s\S]*)\1$/, "$2");
  }
  return out;
}

const vaultProblemsSaid = new Set();

async function hubSeatEnv() {
  const tuning = seatTuningEnv((await readConfig()).config);
  let env = {};
  let wanted = new Set();
  try {
    env = readEnvFile(await readFile(join(HUB, ".env"), "utf8"));
    const mcp = await readFile(join(HUB, ".mcp.json"), "utf8");
    wanted = new Set([...mcp.matchAll(/\$\{([A-Z0-9_]+)\}/g)].map((m) => m[1]));
  } catch { return tuning; }
  const plain = secretsForSeats(wanted, { env, hub: HUB });
  const read = vaultThroughGateway({
    port: Number(process.env.HIVE_MCP_GATEWAY_PORT || DEFAULT_GATEWAY_PORT),
    token: valueFor("HIVE_MCP_GATEWAY_TOKEN", { env, hub: HUB }).value
  });
  const { values: found, problems } = await withVaultValues(plain, read);
  for (const problem of problems) {
    if (vaultProblemsSaid.has(problem)) continue;
    vaultProblemsSaid.add(problem);
    console.error(`hive: um chat abre sem uma variavel do .mcp.json: ${problem}`);
  }
  const held = {};
  for (const key of wanted) if (found[key]) held[key] = found[key];
  return { ...held, ...tuning };
}

let tmuxEnvRevision = 0;

async function hubEnvIntoTmux() {
  if (NATIVE) return 0;
  const found = await hubSeatEnv();
  const already = new Map();
  for (const line of (await sh(TMUX, ["show-environment", "-t", LOCAL_SESSION], { timeout: 5000 })).split("\n")) {
    const at = line.indexOf("=");
    if (at > 0) already.set(line.slice(0, at), line.slice(at + 1));
  }
  const steps = [];
  for (const [key, value] of Object.entries(found)) {
    if (already.get(key) === value) continue;
    steps.push(["set-environment", "-g", key, value]);
    steps.push(["set-environment", "-t", LOCAL_SESSION, key, value]);
  }
  for (const [key, value] of already) {
    if (found[key] || !isVaultRef(value)) continue;
    steps.push(["set-environment", "-gu", key]);
    steps.push(["set-environment", "-t", LOCAL_SESSION, "-u", key]);
  }
  for (const tuned of SEAT_TUNING_ENVS) {
    if (found[tuned] || !already.has(tuned)) continue;
    steps.push(["set-environment", "-gu", tuned]);
    steps.push(["set-environment", "-t", LOCAL_SESSION, "-u", tuned]);
  }
  if (!steps.length) return 0;
  tmuxEnvRevision += 1;
  if (rexMux) {
    await localSessionInRex();
    for (const step of steps) await rexMux.run(step);
    return steps.length / 2;
  }
  const lines = steps.map((step) => `tmux ${step.map(quoted).join(" ")} 2>/dev/null`);
  await sh(...inBash(`tmux has-session -t ${LOCAL_SESSION} 2>/dev/null || tmux new-session -d -s ${LOCAL_SESSION} -c "$HOME" -n hub "sleep 999999"; ${lines.join("; ")}; true`), { timeout: 20000, cwd: HOME });
  return steps.length / 2;
}

async function localSessionInRex() {
  if ((await rexMux.run(["has-session", "-t", LOCAL_SESSION])).code === 0) return;
  await rexMux.run(["new-session", "-d", "-s", LOCAL_SESSION, "-c", HOME, "-n", "hub", "sleep 999999"]);
}

async function shellWordAsTmuxSees(word) {
  const said = await shr(...inBash(`printf '%s' ${word}`), { timeout: 5000, cwd: HOME });
  if (!said.ok) throw new Error(said.error.slice(0, 200) || "the terminal command did not build");
  return said.out;
}

async function endOldAutopush() {
  if (!NATIVE) await sh(...inBash(END_OLD_AUTOPUSH), { timeout: 10000, cwd: HOME });
}

/* a loan that ended with the app is a conversation still sitting on the volume, where anyone on the
   team reads it with the same exec the deck already uses. Nothing is lent at boot, so nothing there is
   worth keeping — and the flag that spares the mirrors spares this too: a second panel on this machine
   has no business wiping what the first one is publishing right now. */
async function sweepLive() {
  if (SANDBOX || !CLOUD || !(await podUp())) return;
  await onTheServer("rm -rf \"$1\"", [LIVE_DIR], { timeout: 15000 });
}

async function sweepStrandedMirrors() {
  mirrors.clear();
  if (!NATIVE) await sh(...inBash(SWEEP), { timeout: 8000 });
  await onTheServer(SWEEP, [], { timeout: 20000 });
}

const NO_TMUX_SESSION = /can't find session|no server running|session not found|no such session/i;
let lastLocalWindows = [];

function accountOf(command) {
  return accountNameInCommand(command);
}

const WINDOW_ROW = "#W\t#{pane_dead}\t#{pane_current_command}\t#{pane_start_command}";

async function localWindows() {
  if (NATIVE) {
    lastLocalWindows = nativeRoom().list({ dead: true }).filter((one) => isSeatName(one.name)).map(({ name, dead, account }) => ({ name, dead, account }));
    return lastLocalWindows;
  }
  let r = await shr(TMUX, ["list-windows", "-t", LOCAL_SESSION, "-F", WINDOW_ROW], { timeout: 8000 });
  if (!r.ok && !lastLocalWindows.length) {
    r = await shr(TMUX, ["list-windows", "-t", LOCAL_SESSION, "-F", WINDOW_ROW], { timeout: 15000 });
  }
  if (!r.ok && !NO_TMUX_SESSION.test(r.error)) return lastLocalWindows;
  lastLocalWindows = r.out.split("\n").map((l) => l.split("\t"))
    .map(([name, dead, current, ...rest]) => ({ name: String(name || "").trim(), dead: String(dead || "").trim() === "1", foreground: foregroundProgram(current), account: accountOf(rest.join("\t")) }))
    .filter((w) => w.name && w.name !== "hub" && isSeatName(w.name));
  return lastLocalWindows;
}

async function localWindowNamed(name) {
  const windows = await localWindows().catch(() => []);
  return windows.find((w) => w.name === name) || null;
}

async function powerSwitch(...verb) {
  const script = deploymentScript("pod-power.sh");
  if (!script || !existsSync(script)) return { ok: false, out: "", error: "this hive has no power switch — its server is not one anybody here can turn on" };
  return shr(BASH || "bash", [script, ...verb], { timeout: 40000 });
}

const hasPowerSwitch = () => {
  if (currentSsh()) return false;
  const script = deploymentScript("pod-power.sh");
  return !!script && existsSync(script);
};

const POD_UP_FRESH = 15000;
let podUpCache = { at: 0, up: false, asking: null };

/* A box that opens its own door is up, and that is better evidence than a
   cluster nobody could reach. The switch stays the first question, because it
   is the only one that can also turn a stopped box on; it is just not the only
   witness. Without this, a machine with no kubectl is told its running server
   is down — and worse off than a machine with no deployment at all, which the
   line above waves through. */
async function doorSaysUp() {
  const url = serverAddressOf(DEV);
  if (!url) return false;
  const asked = await askTheDoor(url).catch(() => ({ ok: false }));
  return !!asked.ok;
}

async function podUp({ fresh = false } = {}) {
  if (!hasPowerSwitch()) return true;
  if (!fresh && podUpCache.at && Date.now() - podUpCache.at < POD_UP_FRESH) return podUpCache.up;
  if (podUpCache.asking) return podUpCache.asking;
  podUpCache.asking = powerSwitch("status").then(async (said) => {
    const up = (said.ok && said.out.trim() === "up") || await doorSaysUp();
    podUpCache = { at: Date.now(), up, asking: null };
    return up;
  }).catch(async () => {
    const up = await doorSaysUp();
    podUpCache = { at: up ? Date.now() : 0, up, asking: null };
    return up;
  });
  return podUpCache.asking;
}

const WAKE_TIMEOUT = 180000;
const SSH_KNOCKS = 3;

async function wakeAndWait(onStep = () => {}, timeout = WAKE_TIMEOUT) {
  if (!CLOUD) return { error: NO_ADDRESS };
  const ssh = currentSsh();
  if (ssh) {
    if (ssh.url() && (await ssh.alive())) return { ok: true, woke: false };
    onStep(`reaching ${ssh.label} over ${ssh.via === "rex" ? "Rex" : "ssh"}`);
    for (let knock = 0; knock < SSH_KNOCKS; knock += 1) {
      ssh.again();
      if (await ssh.reach(timeout)) {
        invalidatePod();
        return { ok: true, woke: true };
      }
      if (!ssh.status().away) break;
    }
    return { error: cloudDoorTrouble() };
  }
  if (await podUp()) return { ok: true, woke: false };
  onStep("waking the pod");
  const started = await podAction("wake");
  if (started.error) return { error: started.error };
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    await new Promise((again) => setTimeout(again, 3000));
    if (await podUp({ fresh: true })) {
      invalidatePod();
      return { ok: true, woke: true };
    }
  }
  return { error: `the server did not come up in ${Math.round(timeout / 1000)}s — look at it in the server window` };
}

async function localScreen(name) {
  if (NATIVE) return nativeRoom().capture(name, LINES);
  return sh(TMUX, ["capture-pane", "-t", `${LOCAL_SESSION}:=${name}`, "-p", "-e", "-S", `-${LINES}`], { timeout: 4000 });
}

const structuredScreens = new Map();

async function structuredScreen(name, agent, events) {
  const stamp = stampOf(events);
  const key = stamp ? `${stamp.key}|${agent}` : "";
  const kept = structuredScreens.get(name);
  if (key && kept?.key === key) return kept.seen;
  const seen = readScreen(await localScreen(name), agent);
  if (key) structuredScreens.set(name, { key, seen });
  else structuredScreens.delete(name);
  return seen;
}

function forgetQuietSeatsBut(here) {
  for (const name of structuredScreens.keys()) if (!here.has(name)) structuredScreens.delete(name);
  for (const name of structuredReads.keys()) if (!here.has(name)) structuredReads.delete(name);
}

const KUBECTL_NOISE = /^(?:[EWIF]\d{4} \d{2}:\d{2}:\d{2}\.\d+\s+\d+ \S+:\d+\]|error: (?:error reading from error stream|unable to upgrade connection)).*\r?\n?/gm;

async function wallOfThisHost() {
  const painted = await onCloudSeats("GET", `/wall?lines=${LINES}`);
  if (!painted.ok) return { up: false, windows: {} };
  const held = painted.body.seats || {};
  const windows = {};
  for (const [name, one] of Object.entries(held)) {
    windows[name] = {
      screen: String(one?.screen || ""),
      status: String(one?.status || ""),
      mission: String(one?.mission || ""),
      driver: String(one?.driver || ""),
      session: String(one?.session || ""),
      cwd: String(one?.cwd || "")
    };
  }
  return { up: true, windows };
}

async function cloudWall() {
  const walls = await Promise.all(cloudHosts().map(async (host) => ({ host, ...(await onHost(host, wallOfThisHost)) })));
  const windows = {};
  const ups = {};
  for (const wall of walls) {
    ups[wall.host] = wall.up;
    for (const [name, one] of Object.entries(wall.windows)) {
      if (windows[name]) continue;
      windows[name] = { ...one, host: wall.host };
      seatHosts.set(name, wall.host);
    }
  }
  return { up: urlServerAsked() ? !!ups[""] : walls.some((wall) => wall.up), ups, windows };
}

async function cloudSeatNames() {
  const mine = currentHost();
  const hosts = [...new Set([mine, ...cloudHosts()])];
  const listed = await Promise.all(hosts.map(async (host) => ({ host, said: await onHost(host, () => onCloudSeats("GET", "")) })));
  const own = listed.find((one) => one.host === mine).said;
  if (!own.ok) return { ok: false, out: "", error: own.error };
  const names = listed.flatMap((one) => (one.said.ok ? (one.said.body.seats || []).map((seat) => seat.name) : []));
  return { ok: true, out: [...new Set(names)].join("\n"), error: "" };
}

function localStatus(name) {
  return heldText(join(HUB, ".hive/status", `${name}.md`));
}

function localMission(name) {
  return heldText(join(HUB, ".hive/prompts", `${name}.md`));
}

function sessionJsonOf(name) {
  return heldText(join(HIVE_HOME, "sessions", `${name}.json`));
}

const heldText = memoFile((text) => text ?? "");

function readStatus(text) {
  const r = { title: "", summary: "", done: "", now: "", next: "", pr: "", last: null, history: [] };
  if (!text) return r;
  for (const l of text.split("\n")) {
    const head = l.match(/^(title|summary|done|now|next|pr):\s*(.+)$/i);
    if (head) {
      r[head[1].toLowerCase()] = head[2].trim();
      continue;
    }
    const log = l.match(/^(\d{2}:\d{2})\s+\[(\w+)\]\s+(.+)$/);
    if (log) r.history.push({ at: log[1], state: log[2], msg: log[3] });
  }
  r.last = r.history[r.history.length - 1] || null;
  if (!r.now && r.last) r.now = r.last.msg;
  return r;
}


const chosenModels = new Map();

function findModel(name, lines, agent = "claude") {
  if (agent !== "claude") return modelOnScreen(lines, agent) || chosenModels.get(name) || "";
  for (const l of lines) {
    if (!/(context\)|effort|Claude Max)/.test(l)) continue;
    const m = l.match(/\b(Opus|Sonnet|Haiku|Fable)\s+[\d.]+(\s*\([^)]*\))?(\s+with\s+\S+\s+effort)?/);
    if (m) return m[0].trim().replace(/\s+/g, " ");
  }
  return chosenModels.get(name) || "";
}


function extractJson(text) {
  const i = text.indexOf("{");
  const j = text.lastIndexOf("}");
  if (i < 0 || j <= i) return null;
  try { return JSON.parse(text.slice(i, j + 1)); } catch { return null; }
}

const TITLES_FILE = join(HUB, ".hive/titles.json");
const titles = new Map();

async function loadTitles() {
  try {
    const raw = JSON.parse(await readFile(TITLES_FILE, "utf8"));
    for (const [key, value] of Object.entries(raw || {})) if (value?.title && value?.mine) titles.set(key, value);
  } catch {}
}

let titleWrite = null;

function saveTitles() {
  if (titleWrite) return;
  titleWrite = setTimeout(async () => {
    titleWrite = null;
    const obj = {};
    for (const [key, v] of titles) {
      if (v?.title && v?.mine) obj[key] = { title: v.title, mine: true, ...(v.stamped ? { stamped: v.stamped } : {}) };
    }
    try {
      await mkdir(dirname(TITLES_FILE), { recursive: true });
      await writeFile(TITLES_FILE, JSON.stringify(obj, null, 2));
    } catch {}
  }, 2000);
}

function cleanTitle(raw) {
  return String(raw || "").split("\n")[0].replace(/^["'`\s]+|["'`.\s]+$/g, "").slice(0, 60);
}

function titleKey(name, where) {
  return `${where}:${name}`;
}

function myTitle(name, where) {
  const saved = titles.get(titleKey(name, where));
  return saved?.mine ? saved.title || "" : "";
}

function renameSeat(name, where, raw) {
  const key = titleKey(name, where);
  const title = cleanTitle(raw);
  if (title) titles.set(key, { title, mine: true, at: Date.now() });
  else titles.delete(key);
  saveTitles();
  if (title) stampTitle(name, where, title);
  return title;
}


const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STAMP_LOOKING_MS = 60000;
const STAMP_SETTLED_MS = 600000;
const STAMP_TAIL_BYTES = 65536;

function stampRecord(id, title) {
  return JSON.stringify({ type: "custom-title", customTitle: title, sessionId: id });
}

async function seatSessionId(name, where) {
  try {
    const raw = where === "cloud"
      ? (await onTheServer('cat "$HIVE_STATE_DIR/sessions/$1.json" 2>/dev/null', [name], { timeout: 15000 })).out
      : await readFile(join(HIVE_HOME, "sessions", `${name}.json`), "utf8");
    const id = String(JSON.parse(raw).session_id || "");
    return SESSION_ID.test(id) ? id : "";
  } catch {
    return "";
  }
}

const TRANSCRIPT_CAP = 12 << 20;

async function seatTranscript(name) {
  const seat = (cache.data?.sessions || []).find((s) => s.name === name) || fleet.get(seatKey("local", name)) || fleet.get(seatKey("cloud", name));
  const where = seat?.where === "cloud" ? "cloud" : "local";
  const id = (await seatSessionId(name, where)) || String(seat?.id || "");
  if (!SESSION_ID.test(id)) return { text: "", why: "that chat has no session on record" };
  if (where === "cloud") {
    const got = await onTheServer(`f=$(ls "$HOME/.claude/projects"/*/"$1".jsonl 2>/dev/null | head -1); [ -n "$f" ] && tail -c ${TRANSCRIPT_CAP} "$f"`, [id], { timeout: 30000 }).catch(() => ({ ok: false, out: "" }));
    return { text: got.ok ? got.out : "", why: got.ok ? "" : "the pod did not hand over the transcript" };
  }
  try {
    const file = await openTranscriptOf(id);
    if (file) {
      const stat = statSync(file);
      if (stat.size <= TRANSCRIPT_CAP) return { text: await readFile(file, "utf8") };
      const fd = await open(file, "r");
      try {
        const buf = Buffer.alloc(TRANSCRIPT_CAP);
        await fd.read(buf, 0, TRANSCRIPT_CAP, stat.size - TRANSCRIPT_CAP);
        return { text: buf.toString("utf8") };
      } finally { await fd.close(); }
    }
  } catch {}
  return { text: "", why: "no transcript of that chat on this machine" };
}

async function stampOnTranscript(id, title, where) {
  if (!title || !SESSION_ID.test(String(id || ""))) return false;
  const record = stampRecord(id, title);
  if (where === "cloud") {
    if (!CLOUD || !(await podUp())) return false;
    const script = [
      `f=$(ls /workspace/home/.claude/projects/*/${id}.jsonl 2>/dev/null | head -1)`,
      `[ -n "$f" ] || exit 0`,
      `tail -c ${STAMP_TAIL_BYTES} "$f" | grep -qF ${quoted(record)} && exit 0`,
      `printf '%s\\n' ${quoted(record)} >> "$f"`,
    ].join("\n");
    return (await onTheServer(script, [], { timeout: 20000 })).ok;
  }
  const file = await openTranscriptOf(id);
  if (!file) return false;
  try {
    if (tailOfFile(file, STAMP_TAIL_BYTES).includes(record)) return true;
  } catch {}
  await appendFile(file, record + "\n");
  return true;
}

async function stampTitle(name, where, title) {
  try {
    if (!title || !isSeatName(name)) return;
    const key = titleKey(name, where);
    const saved = titles.get(key) || {};
    const settled = String(saved.stamped || "").endsWith(`|${title}`);
    if (saved.stampAt && Date.now() - saved.stampAt < (settled ? STAMP_SETTLED_MS : STAMP_LOOKING_MS)) return;
    titles.set(key, { ...saved, stampAt: Date.now() });
    const id = await seatSessionId(name, where);
    if (!id || saved.stamped === `${id}|${title}`) return;
    if (!(await stampOnTranscript(id, title, where))) return;
    titles.set(key, { ...(titles.get(key) || {}), stamped: `${id}|${title}` });
    saveTitles();
  } catch {}
}

const PR_LINK = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g;

function findPrsOnScreen(lines) {
  return [...new Set(lines.join("\n").match(PR_LINK) || [])];
}

function findThreadsOnScreen(lines) {
  return [...new Set(lines.join("\n").match(SLACK_LINK) || [])];
}

async function eventsTail(file, bytes = 65536) {
  try {
    const { size } = statSync(file);
    const stream = createReadStream(file, { start: Math.max(0, size - bytes) });
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    return Buffer.concat(chunks).toString("utf8");
  } catch {
    return "";
  }
}

const structuredModels = new Map();

function rememberStructuredModel(name, info) {
  if (!info) return;
  if (info.model) structuredModels.set(name, info.model);
  else info.model = structuredModels.get(name) || "";
}

const structuredLive = new Map();
const structuredTalk = new Map();
const toldNow = new Set();

function rememberStructuredTalk(key, info) {
  if (!info) return;
  if (info.talk) structuredTalk.set(key, info.talk);
  delete info.talk;
}

function rememberStructuredLive(name, info) {
  if (!info) return;
  if (info.sawLive) structuredLive.set(name, { live: info.live, liveSince: info.liveSince });
  else {
    const kept = structuredLive.get(name);
    info.live = kept?.live || [];
    info.liveSince = kept?.liveSince || "";
  }
  delete info.sawLive;
}

const structuredTurns = new Map();

async function findStructuredTurn(key, file, info) {
  if (!info?.working || info.turnStart !== null || structuredTurns.has(key)) return;
  info.turnStart = await turnStartBehind(file);
}

function rememberStructuredTurn(key, info) {
  if (!info) return;
  if (info.turnStart !== null && info.turnStart !== undefined) structuredTurns.set(key, info.turnStart);
  info.turnSince = info.working ? structuredTurns.get(key) || "" : "";
  delete info.turnStart;
}

const structuredAccounts = new Map();

function rememberStructuredAccount(name, where, info) {
  if (!info) return;
  if (typeof info.account === "string") structuredAccounts.set(name, info.account);
  else info.account = structuredAccounts.get(name);
  if (typeof info.account !== "string") return;
  const seat = fleet.get(seatKey(where, name));
  if (!seat || (seat.account || "") === info.account) return;
  rememberSeat({ ...seat, account: info.account });
}

/* the app writes a random id into the fleet when it opens a seat, and Claude takes it as
   the transcript's name. The other agents name the session themselves, and the id only
   reaches the driver's init event — so the fleet learns it from there, or the restore
   would hand the driver an id nothing was ever stored under. */
function rememberStructuredSession(name, where, info) {
  const id = String(info?.sessionId || "");
  if (!OWN_SESSION_ID.test(id)) return;
  const seat = fleet.get(seatKey(where, name));
  if (!seat || seat.kind !== "structured" || seat.id === id) return;
  rememberSeat({ ...seat, id });
}

function rememberSeatTitle(name, where, title) {
  const seat = fleet.get(seatKey(where, name));
  if (!seat || !title || seat.title === title) return;
  rememberSeat({ ...seat, title });
}

const MODEL_WORDS = { opus: "Opus", sonnet: "Sonnet", haiku: "Haiku", fable: "Fable" };

function prettyModel(id) {
  const m = String(id || "").match(/^claude-([a-z]+)-([\d.-]+?)(?:-\d{8})?$/);
  if (!m) return "";
  return `${MODEL_WORDS[m[1]] || m[1]} ${m[2].split("-").join(".")}`;
}

async function headOfFile(file, bytes = 6144) {
  try {
    const stream = createReadStream(file, { start: 0, end: bytes - 1 });
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    return Buffer.concat(chunks).toString("utf8");
  } catch {
    return "";
  }
}

function structuredTitleOf(sessionJson) {
  try { return cleanTitle(JSON.parse(sessionJson)?.title); } catch { return ""; }
}

function structuredResumeOf(sessionJson) {
  try { return Number(JSON.parse(sessionJson)?.resume_after_limit?.at) || 0; } catch { return 0; }
}

function structuredDirsOf(sessionJson) {
  try {
    const dirs = JSON.parse(sessionJson).dirs;
    return Array.isArray(dirs) ? dirs.filter((one) => typeof one === "string") : [];
  } catch { return []; }
}

function structuredModelOf(sessionJson) {
  try {
    const s = JSON.parse(sessionJson);
    const pretty = prettyModel(s.model_id);
    if (pretty) return pretty;
    if (s.agent && s.agent !== "claude") return String(s.model_id || "").split("/").pop() || s.agent;
    return "";
  } catch { return ""; }
}

const TURN_LINE = /"type":"(?:result|assistant|user)"/;
const TURN_TAIL_BYTES = 1048576;

const structuredReads = new Map();

async function readStructuredEvents(name, withTalk = false) {
  const file = join(HIVE_HOME, "events", `${name}.ndjson`);
  const session = sessionJsonOf(name);
  const stamp = stampOf(file);
  const key = stamp ? `${stamp.key}|${withTalk}` : "";
  const kept = structuredReads.get(name);
  if (key && kept?.settled && kept.key === key && kept.session === session) return kept.info && { ...kept.info };
  const info = await structuredEventsOf(file, session, withTalk);
  if (key) structuredReads.set(name, { key, session, settled: Date.now() - stamp.at > SETTLE_MS, info: info && { ...info } });
  else structuredReads.delete(name);
  return info;
}

async function structuredEventsOf(file, session, withTalk) {
  const [head, near] = await Promise.all([headOfFile(file), eventsTail(file)]);
  const tail = TURN_LINE.test(near) ? near : await eventsTail(file, TURN_TAIL_BYTES);
  const info = parseStructuredTail(head + "\n" + tail);
  if (info) info.turnStart = turnStartOf(tail);
  if (info && withTalk) info.talk = talkOfTail(tail);
  if (info && !info.model) info.model = structuredModelOf(session);
  if (info) info.title = structuredTitleOf(session);
  if (info) info.dirs = structuredDirsOf(session);
  if (info) info.resumeAt = structuredResumeOf(session);
  return info;
}

const seatDoing = createDoing({ tailOf: (name) => eventsTail(join(HIVE_HOME, "events", `${name}.ndjson`), TURN_TAIL_BYTES) });

async function doingOfSeats(names) {
  const asked = new Set(names);
  const open = cache.data?.sessions || [];
  seatDoing.keepOnly(new Set(open.map((one) => one.name)));
  const seen = open.filter((one) => one.structured && asked.has(one.name));
  const said = await Promise.all(seen.map(async (one) => [
    one.name,
    one.where === "cloud" ? seatDoing.ofTail(one.name, podCache.windows[one.name]?.driver || "") : await seatDoing.of(one.name)
  ]));
  return Object.fromEntries(said);
}

const FINISH_WORDS = 2500;

function finishOf(e) {
  const text = String(e.result || "").trim();
  return {
    seq: e.seq,
    at: e.ts || "",
    text: text.slice(0, FINISH_WORDS),
    clipped: text.length > FINISH_WORDS,
    ms: e.duration_ms || 0,
    turns: e.num_turns || 0,
    cost: e.total_cost_usd || 0,
    error: !!e.is_error,
    stop: e.stop_reason === "end_turn" ? "" : String(e.stop_reason || ""),
    denials: (e.permission_denials || []).length
  };
}

function quietFinishOf(e, before) {
  return { ...finishOf(e), quiet: true, said: before?.said ?? before?.seq ?? 0, at: before?.at || "", text: before?.text || "", clipped: !!before?.clipped };
}

const LIVE_SHOWN = 6;

function liveTaskOf(task) {
  return {
    id: String(task.task_id || ""),
    kind: String(task.task_type || ""),
    said: String(task.description || "").replace(/\s+/g, " ").trim().slice(0, 140)
  };
}

function parseStructuredTail(tail) {
  if (!tail || !tail.trim()) return null;
  const pending = new Map();
  let finish = null;
  let lastResult = 0, lastActivity = 0, model = "", exited = false, account, sessionId = "", cwd = "";
  let live = [], liveSince = "", sawLive = false;
  for (const line of tail.split("\n")) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.replayed) continue;
    if (e.type === "driver") {
      if (typeof e.account === "string" && (e.subtype === "started" || e.subtype === "account_changed")) account = e.account;
      if (e.subtype === "question") pending.set(e.id, { questions: Array.isArray(e.questions) ? e.questions : [], at: e.ts || "" });
      if (e.subtype === "question_answered" || e.subtype === "question_failed" || e.subtype === "question_dismissed") pending.delete(e.id);
      if (e.subtype === "model_changed" && e.model) model = e.model;
      if (e.subtype === "exit" || e.subtype === "terminated") exited = true;
      if (e.subtype === "started") exited = false;
      if (e.subtype === "started" && typeof e.cwd === "string" && e.cwd) cwd = e.cwd;
      if (e.subtype === "started" || e.subtype === "exit" || e.subtype === "terminated") {
        live = []; liveSince = ""; sawLive = true;
      }
      continue;
    }
    if (e.type === "system" && e.subtype === "background_tasks_changed") {
      const tasks = (Array.isArray(e.tasks) ? e.tasks : []).map(liveTaskOf).filter((one) => one.id);
      liveSince = tasks.length ? (live.length ? liveSince : String(e.ts || "")) : "";
      live = tasks;
      sawLive = true;
      continue;
    }
    if (e.type === "result") { lastResult = e.seq; if (!e.idle_compact) finish = e.quiet ? quietFinishOf(e, finish) : finishOf(e); continue; }
    if (e.type === "assistant" || e.type === "user" || e.type === "stream_event") lastActivity = e.seq;
    if (e.type === "system" && e.subtype === "init") { model = e.model || model; sessionId = e.session_id || sessionId; if (!lastResult) lastActivity = e.seq; }
  }
  return {
    sessionId,
    cwd,
    pending: pending.size > 0,
    asks: [...pending].map(([id, { questions, at }]) => ({ id, questions, at })),
    working: !exited && pending.size === 0 && lastActivity > lastResult,
    model: prettyModel(model),
    account,
    exited,
    live: exited ? [] : live.slice(0, LIVE_SHOWN),
    liveSince: exited ? "" : liveSince,
    sawLive,
    finish,
    prs: [...new Set(tail.match(PR_LINK) || [])]
  };
}

function structuredStateOf(info, status) {
  if (info.pending) return "needs";
  if (info.working) return "working";
  if (status.last?.state === "done") return "done";
  if (status.last?.state === "question" || status.last?.state === "blocked") return "needs";
  return "idle";
}

function missionLine(mission) {
  return String(mission || "").trim().split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 140) || "";
}

function build(name, where, lines, statusText, mission, links = [], account = "", running = false, structured = false, structuredInfo = null) {
  const seat = seatRecord(where, name);
  const agent = seat?.agent || "claude";
  const status = readStatus(statusText);
  const thinking = agent === "claude" ? findThinking(lines) : null;
  const noStatus = !status.last && !status.summary;
  const mine = myTitle(name, where);
  const state = structuredInfo ? structuredStateOf(structuredInfo, status) : deriveState(lines, status, thinking, running, agent);
  const finish = structuredInfo?.finish || null;
  const own = structuredInfo?.title || "";
  const anon = !!seat?.anon;
  const label = anon ? "anonymous" : mine || own || status.title || "";
  const dirs = dirsOfSeat(seat, structuredInfo, agent);
  if (!anon) {
    maybeRefineTitle(name, where, structuredInfo, label, mine);
    rememberSeatTitle(name, where, label);
    stampTitle(name, where, label || name);
  }
  return {
    name,
    title: label || name,
    naming: !label && namingNow.has(seatKey(where, name)),
    retitling: retitlingNow.has(seatKey(where, name)),
    mine: !!mine,
    anon,
    where,
    kind: seat?.kind || "",
    agent,
    ...(seat?.of ? { of: seat.of } : {}),
    ...(seat?.forkOf ? { forkOf: seat.forkOf } : {}),
    ...(seat?.of && shellsToDrop.has({ name, where }) ? { dropping: true } : {}),
    trees: treesOfSeat(trails, seat, dirs),
    cwd: seat?.cwd || structuredInfo?.cwd || dirs.at(-1) || "",
    account: typeof structuredInfo?.account === "string" ? structuredInfo.account : account,
    model: structuredInfo?.model || findModel(name, lines, agent),
    state,
    mood: moodOf({ state, finish }),
    verb: structuredInfo ? null : thinking?.verb || null,
    measure: structuredInfo ? "" : thinking?.measure || "",
    live: structuredInfo?.live || [],
    liveSince: structuredInfo?.liveSince || "",
    turnSince: structuredInfo?.turnSince || "",
    when: since(status),
    description: anon ? "" : missionLine(mission),
    summary: status.summary || status.last?.msg || "",
    done: status.done || "",
    now: status.now || "",
    next: status.next || "",
    prs: [...new Set([status.pr, ...(structuredInfo?.prs || []), ...findPrsOnScreen(lines), ...links.flatMap((l) => l.match(PR_LINK) || [])].filter(Boolean))],
    threads: [...new Set([...findThreadsOnScreen(lines), ...links.flatMap((l) => l.match(SLACK_LINK) || [])].filter(Boolean))],
    noStatus,
    structured,
    asks: structuredInfo?.asks || [],
    ...(structuredInfo?.resumeAt ? { resumeAt: structuredInfo.resumeAt } : {}),
    finish,
    canopy: canopyOfSeat(name),
    browser: browserState(name),
    device: deviceState(name),
    history: status.history.slice(-14)
  };
}

const BY_EXTENSION = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript",
  ts: "typescript", tsx: "typescript", json: "json", md: "markdown",
  sh: "bash", bash: "bash", zsh: "bash", py: "python", ex: "elixir", exs: "elixir",
  css: "css", scss: "css", html: "xml", heex: "xml", xml: "xml", svg: "xml",
  yml: "yaml", yaml: "yaml", sql: "sql"
};

function languageOf(path) {
  const name = path.split("/").pop().toLowerCase();
  if (name.startsWith("dockerfile")) return "bash";
  return BY_EXTENSION[name.split(".").pop()] || "";
}

function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function paintLines(text, language) {
  if (!language || !text) return text.split("\n").map(escapeHtml);
  let html;
  try { html = hljs.highlight(text, { language, ignoreIllegals: true }).value; }
  catch { return text.split("\n").map(escapeHtml); }

  const lines = [];
  const stack = [];
  let current = "";
  const pieces = /<span class="([^"]*)">|<\/span>|\n|[^<\n]+|</g;
  let found;
  while ((found = pieces.exec(html)) !== null) {
    const piece = found[0];
    if (piece === "\n") {
      lines.push(current + "</span>".repeat(stack.length));
      current = stack.map((c) => `<span class="${c}">`).join("");
    } else if (found[1] !== undefined) {
      stack.push(found[1]);
      current += piece;
    } else if (piece === "</span>") {
      stack.pop();
      current += piece;
    } else {
      current += piece;
    }
  }
  lines.push(current + "</span>".repeat(stack.length));
  return lines;
}

let cache = { at: 0, data: null };
let fleetCacheGeneration = 0;
const fleetNudges = createFleetNudges({
  invalidate: () => {
    cache.at = 0;
    fleetCacheGeneration += 1;
  }
});
const seatTurns = createTurnWatch();

function invalidateFleetCache() {
  fleetNudges.moved();
}

let prsMovedAt = 0;
const turnCheckpoints = createTurnCheckpoints({ log: (line) => console.log(line), onFilesChanged: (dir) => folderChanges.invalidate({ where: "local", name: "", dir }) });
const internet = createInternet();
let podCache = { at: 0, up: false, windows: {}, fetching: null };

async function fromPod() {
  const stale = Date.now() - podCache.at >= 5000;
  if (stale && !podCache.fetching) {
    podCache.fetching = (async () => {
      const painted = await cloudWall();
      const cutOff = !painted.up && Object.keys(podCache.windows).length > 0 && (await internet({ fresh: true })).off;
      podCache = { at: Date.now(), up: painted.up, ups: painted.ups, windows: cutOff ? podCache.windows : painted.windows, fetching: null };
      return podCache;
    })().catch(() => {
      podCache.fetching = null;
      return podCache;
    });
  }
  if (podCache.at) return podCache;
  return podCache.fetching || podCache;
}

function archivedTitle(seat) {
  const mine = myTitle(seat.name, seat.where);
  if (mine) return mine;
  if (seat.title) return seat.title;
  if (seat.where !== "local") return "";
  const found = structuredTitleOf(sessionJsonOf(seat.name));
  if (found) seat.title = found;
  return found;
}

function archivedBrief() {
  return archiveOrder([...archivedSeats.values()]).map((seat) => ({
    name: seat.name,
    where: seat.where,
    title: archivedTitle(seat),
    model: seat.model || "",
    agent: seat.agent || "claude",
    id: seat.id || "",
    cwd: seat.cwd || "",
    archivedAt: seat.archivedAt || 0
  }));
}

let accountWishes = null;

async function collect() {
  if (Date.now() - cache.at < 1500 && cache.data) return cache.data;
  const generation = fleetCacheGeneration;

  const [windows, pod] = await Promise.all([localWindows(), fromPod()]);
  for (const ended of windows.filter((w) => w.dead)) closeEndedSeat(ended.name).catch(() => {});
  const local = windows.filter((w) => !w.dead);
  const missions = new Map();
  const statuses = new Map();
  const waited = childrenWaited(readErrands(HIVE_HOME));

  const sessions = await Promise.all(local.map(async ({ name, account, foreground }) => {
    const agent = seatRecord("local", name)?.agent || "claude";
    const events = join(HIVE_HOME, "events", `${name}.ndjson`);
    const structured = structuredSeat("local", name) || existsSync(events);
    const screen = structured ? null : localScreen(name);
    const st = localStatus(name);
    const mission = localMission(name);
    missions.set(seatKey("local", name), mission);
    statuses.set(seatKey("local", name), st);
    if (structured) seats.follow(name);
    const structuredInfo = structured ? await readStructuredEvents(name, waited.has(name)) : null;
    const seen = structuredInfo ? await structuredScreen(name, agent, events) : readScreen(await (screen || localScreen(name)), agent);
    rememberStructuredModel(name, structuredInfo);
    rememberStructuredLive(name, structuredInfo);
    rememberStructuredTalk(seatKey("local", name), structuredInfo);
    await findStructuredTurn(seatKey("local", name), events, structuredInfo);
    rememberStructuredTurn(seatKey("local", name), structuredInfo);
    rememberStructuredAccount(name, "local", structuredInfo);
    rememberStructuredSession(name, "local", structuredInfo);
    const built = build(name, "local", seen.lines, st, mission, seen.links, account, seen.running, structured, structuredInfo);
    return built.kind === "shell" && built.of && foreground ? { ...built, foreground } : built;
  }));
  for (const [name, d] of Object.entries(pod.windows)) {
    missions.set(seatKey("cloud", name), d.mission);
    statuses.set(seatKey("cloud", name), d.status);
    const seen = readScreen(d.screen, seatRecord("cloud", name)?.agent || "claude");
    const structuredInfo = parseStructuredTail(d.driver);
    if (structuredInfo) structuredInfo.turnStart = turnStartOf(d.driver);
    if (structuredInfo && waited.has(name)) structuredInfo.talk = talkOfTail(d.driver);
    if (structuredInfo && !structuredInfo.model) structuredInfo.model = structuredModelOf(d.session);
    if (structuredInfo) structuredInfo.title = structuredTitleOf(d.session);
    if (structuredInfo) structuredInfo.resumeAt = structuredResumeOf(d.session);
    rememberStructuredModel(name, structuredInfo);
    rememberStructuredLive(name, structuredInfo);
    rememberStructuredTalk(seatKey("cloud", name), structuredInfo);
    rememberStructuredTurn(seatKey("cloud", name), structuredInfo);
    rememberStructuredSession(name, "cloud", structuredInfo);
    const built = build(name, "cloud", seen.lines, d.status, d.mission, seen.links, "", seen.running, structuredSeat("cloud", name) || !!structuredInfo, structuredInfo);
    sessions.push(d.host ? { ...built, host: d.host, hostLabel: sshHosts.get(d.host)?.label || d.host } : built);
  }

  forgetQuietSeatsBut(new Set(local.map((w) => w.name)));
  const alive = new Set(sessions.map((s) => s.name));
  settleSpawnJobs(spawning, alive);

  const anonymous = sessions.filter((one) => one.anon);
  sessions.splice(0, sessions.length, ...sessions.filter((one) => !one.anon));
  storeSessionPrs(sessions);
  storeSessionThreads(sessions);
  for (const one of sessions) one.prLink = prLinkOf(one.name);

  const errands = keepErrands(HIVE_HOME, sessions, {
    prsOf: (name) => (sessions.find((s) => s.name === name)?.prs || [])
  }).errands;
  tellOpeners(sessions, errands);
  const titled = extensions.title(withRoutes(withErrands(sessions, errands), readRoutes(HIVE_HOME)), {
    missionOf: (s) => missions.get(seatKey(s.where, s.name)) || "",
    statusOf: (s) => statuses.get(seatKey(s.where, s.name)) || ""
  });
  const withErrand = [...withWatches(withParks(titled, readParked(HIVE_HOME)), readWatches(HIVE_HOME)), ...anonymous];
  if (accountWishes) {
    accountWishes.settle(withErrand);
    accountWishes.stamp(withErrand);
  }
  const grouped = byErrand(titled);
  turnCheckpoints.observe(titled).catch(() => {});

  const data = {
    pod: { name: myHiveName() || POD || "", up: pod.up },
    hosts: hostList(),
    hasServer: urlServerAsked(),
    hub: HUB,
    sessions: withErrand,
    gone: goneKin(errands, withErrand),
    errands: grouped.errands.map((one) => ({ errand: one.errand, asked: one.asked, seats: one.seats.map((s) => s.name) })),
    spawning: [...spawning.values()].map((j) => ({ id: j.id, name: j.name, where: j.where, step: j.step, mission: j.mission, error: j.error, model: j.model, repo: j.repo, host: j.host || "", hostLabel: j.host ? sshHosts.get(j.host)?.label || j.host : "", by: j.by || "", at: j.at, naming: !!j.titleLater, settled: !!j.settled })),
    worktrees: worktreeBrief(),
    archived: archivedBrief(),
    shut: shutBrief(),
    configAt: configStamp(),
    prsAt: prsMovedAt,
    thumbs: shelfThumbs.next(),
    renderShots: renderShots(),
    drafts: readDrafts(HIVE_HOME),
    marks: readMarks(HIVE_HOME),
    at: new Date().toISOString()
  };
  dropGoneDrafts(HIVE_HOME, new Set([...alive, ...[...spawning.values()].map((j) => j.name).filter(Boolean)]));
  cache = { at: generation === fleetCacheGeneration ? Date.now() : 0, data };
  return data;
}

const mcpLogins = new Map();

async function runCloudMcpLogin(name, mcpServer, job) {
  const sess = `mcp-auth-${name}`;
  const inner = [
    "export HOME=/workspace/home PATH=/workspace/npm-global/bin:/usr/local/bin:/usr/bin:/bin",
    `cwd=$(sed -n 's/.*"cwd": *"\\([^"]*\\)".*/\\1/p' /workspace/hive/sessions/${name}.json 2>/dev/null | head -1)`,
    `engine=$(sed -n 's/.*"agent": *"\\([^"]*\\)".*/\\1/p' /workspace/hive/sessions/${name}.json 2>/dev/null | head -1)`,
    `cd "\${cwd:-${POD_HUB}}"`,
    'case "$engine" in',
    `  opencode) opencode mcp auth ${quoted(mcpServer)} ;;`,
    `  codex) codex mcp login ${quoted(mcpServer)} ;;`,
    `  kimi|kiro|cursor|gemini|antigravity) echo "$engine has no login command the hive can drive from outside its chat — sign in to ${quoted(mcpServer)} from a $engine terminal on the box, then reopen the seat"; false ;;`,
    `  claude|"") claude mcp login ${quoted(mcpServer)} --no-browser ;;`,
    `  *) echo "$engine is not an agent this box knows how to sign in"; false ;;`,
    "esac",
    'echo "MCPAUTH_DONE:$?"',
    "sleep 600"
  ].join("\n");
  const b64 = Buffer.from(inner, "utf8").toString("base64");
  const boot = `tmux kill-session -t ${sess} 2>/dev/null; echo ${b64} | base64 -d > /tmp/${sess}.sh; ` +
    `tmux new-session -d -s ${sess} -x 400 -y 50 "bash /tmp/${sess}.sh"`;
  const started = await onTheServer(boot, [], { timeout: 20000 });
  if (!started.ok) throw new Error(started.error.slice(0, 200) || "could not open the auth window on the server");
  const deadline = Date.now() + 300000;
  try {
    while (Date.now() < deadline && job.state === "running") {
      await new Promise((r) => setTimeout(r, 2500));
      const screen = (await onTheServer('tmux capture-pane -t "$1" -p -J', [sess], { timeout: 12000 })).out;
      if (!screen) continue;
      const link = loginUrlIn(screen);
      if (link && !job.url) job.url = link;
      const done = screen.match(/MCPAUTH_DONE:(\d+)/);
      if (done) {
        const verdict = loginVerdict(Number(done[1]), screen.replace(/MCPAUTH_DONE:\d+/g, ""));
        job.state = verdict.state;
        job.error = verdict.error;
        return;
      }
    }
    if (job.state === "running") { job.state = "failed"; job.error = "the login timed out"; }
  } finally {
    onTheServer('tmux kill-session -t "$1" 2>/dev/null; rm -f "/tmp/$1.sh"; true', [sess], { timeout: 12000 }).catch(() => {});
  }
}

async function codexKnowsTheServer(mcpServer, cwd) {
  const listed = await shr(...viaBash("codex", ["mcp", "list", "--json"]), { timeout: 15000, cwd });
  const hubJson = await readFile(join(HUB, ".mcp.json"), "utf8").catch(() => "");
  const missing = codexServerToAdd(hubJson, mcpServer, codexKnownServers(listed.out || ""));
  if (!missing) return;
  const added = await shr(...viaBash("codex", ["mcp", "add", missing.name, "--url", missing.url]), { timeout: 15000, cwd, input: "" });
  if (!added.ok) console.log(`hive: codex would not take the mcp server ${missing.name}: ${String(added.error || "").split("\n").filter(Boolean).pop() || "no reason given"}`);
}


const KIRO_LOGIN_WAIT_MS = 300000;

async function kiroMcpLogin(name, mcpServer, job) {
  if (!bridge) throw new Error("no bridge here to ask the seat with");
  const sock = join(HIVE_HOME, "sock", `${name}.sock`);
  const rowNow = async () => {
    const said = await bridge.oneshot(sock, { type: "control", op: "mcp" }, { timeoutMs: 60000 });
    if (!said?.ok) throw new Error(said?.error || "the seat did not list its mcp servers");
    return (Array.isArray(said.data) ? said.data : []).find((s) => s.name === mcpServer) || null;
  };
  const row = await rowNow();
  if (!row) throw new Error(`${mcpServer} is not a server this seat carries`);
  if (row.status === "connected") { job.state = "done"; return; }
  if (!row.login_url) throw new Error("kiro gave no login page for this server — reopen the seat and try again");
  job.url = row.login_url;
  const deadline = Date.now() + KIRO_LOGIN_WAIT_MS;
  while (Date.now() < deadline && job.state === "running") {
    await new Promise((r) => setTimeout(r, 3000));
    const again = await rowNow().catch(() => null);
    if (again?.status === "connected") { job.state = "done"; return; }
  }
  if (job.state === "running") { job.state = "failed"; job.error = "the login did not finish in five minutes"; }
}

function loginEnv(engine, account) {
  const env = { ...process.env, AWS_PROFILE, TERM: "xterm-256color" };
  if (engine !== "claude") return env;
  const dir = accountDir(HIVE_HOME, "claude", account);
  if (dir) env.CLAUDE_CONFIG_DIR = dir;
  else delete env.CLAUDE_CONFIG_DIR;
  return env;
}

function startMcpLogin(name, mcpServer, where = "local") {
  const key = `${name}|${mcpServer}`;
  const running = mcpLogins.get(key);
  if (running?.state === "running") return { state: "running", url: running.url };
  const job = { state: "running", url: "", error: "", where, child: null, at: Date.now() };
  mcpLogins.set(key, job);
  if (where === "cloud") {
    runCloudMcpLogin(name, mcpServer, job).catch((e) => { job.state = "failed"; job.error = e.message; });
    return { state: "running" };
  }
  (async () => {
    let child;
    {
      let cwd = HUB;
      let engine = "claude";
      let account = "";
      try {
        const meta = JSON.parse(await readFile(join(HIVE_HOME, "sessions", `${name}.json`), "utf8"));
        if (meta.cwd && existsSync(meta.cwd)) cwd = meta.cwd;
        if (OTHER_AGENTS.has(meta.agent)) engine = meta.agent;
        account = meta.account || "";
      } catch {}
      if (engine === "kiro") {
        await kiroMcpLogin(name, mcpServer, job);
        return;
      }
      if (engine === "kimi") {
        job.state = "failed";
        job.error = `kimi has no login command the hive can drive from outside its chat — sign in to ${mcpServer} from a kimi terminal in ${cwd}, then reopen the seat`;
        return;
      }
      if (engine === "cursor") {
        job.state = "failed";
        job.error = `cursor's mcp login only knows the servers in its own mcp.json — sign in to ${mcpServer} from a cursor terminal in ${cwd} (agent mcp login), then reopen the seat`;
        return;
      }
      if (engine === "gemini") {
        job.state = "failed";
        job.error = `gemini signs in to an mcp server only from inside its chat — run /mcp auth ${mcpServer} in a gemini terminal in ${cwd}, then reopen the seat`;
        return;
      }
      if (engine === "antigravity") {
        await runRemoteMcpOAuthLogin({ serverName: mcpServer, hub: HUB, stateDir: HIVE_HOME, job });
        return;
      }
      if (engine === "codex") await codexKnowsTheServer(mcpServer, cwd);
      const login = engine === "opencode" ? ["opencode", ["mcp", "auth", mcpServer]]
        : engine === "codex" ? ["codex", ["mcp", "login", mcpServer]]
        : [theClaude(), ["mcp", "login", mcpServer]];
      const [shell, args] = NATIVE ? await nativeProgram(login[0], login[1]) : viaBash(login[0], login[1]);
      child = pty.spawn(shell, args, {
        name: "xterm-256color",
        cols: 400,
        rows: 50,
        cwd,
        env: loginEnv(engine, account)
      });
    }
    job.child = child;
    let tail = "";
    child.onData((data) => {
      tail = (tail + data).slice(-4000);
      const link = loginUrlIn(tail);
      if (link && !job.url) job.url = link;
    });
    const timer = setTimeout(() => { try { child.kill(); } catch {} }, 300000);
    child.onExit(({ exitCode: code }) => {
      clearTimeout(timer);
      const verdict = loginVerdict(code, tail);
      job.state = verdict.state;
      job.error = verdict.error;
    });
  })().catch((e) => { job.state = "failed"; job.error = String(e?.message || e).slice(0, 200); });
  return { state: "running" };
}

const FIND_FILES = `find . -type d \\( -name node_modules -o -name .git -o -name dist -o -name build -o -name .next -o -name .venv -o -name _build -o -name deps -o -name .worktrees \\) -prune -o -type f -print 2>/dev/null | head -20000`;
const fileLists = new Map();

async function seatFiles(name, where) {
  const key = `${name}|${where}`;
  const hit = fileLists.get(key);
  if (hit && Date.now() - hit.at < 60000) return hit.files;
  let out = "";
  if (where === "cloud") {
    const script = `cwd=$(sed -n 's/.*"cwd": *"\\([^"]*\\)".*/\\1/p' /workspace/hive/sessions/${name}.json 2>/dev/null | head -1); cd "\${cwd:-/workspace/repos}" && ${FIND_FILES}`;
    out = (await onTheServer(script, [], { timeout: 25000 })).out;
  } else {
    let cwd = "";
    try { cwd = JSON.parse(await readFile(join(HIVE_HOME, "sessions", `${name}.json`), "utf8")).cwd || ""; } catch {}
    if (!cwd || !existsSync(cwd)) cwd = HUB;
    out = await sh(...inBash(FIND_FILES), { timeout: 15000, cwd });
  }
  const files = out.split("\n").map((l) => l.replace(/^\.\//, "").trim()).filter(Boolean);
  fileLists.set(key, { at: Date.now(), files });
  return files;
}

const cloudSeatCwd = (name) => `[ -n "$1" ] || set -- "$(sed -n 's/.*"cwd": *"\\([^"]*\\)".*/\\1/p' /workspace/hive/sessions/${name}.json 2>/dev/null | head -1)" "\${@:2}"\n`;

const EDITOR_SCRIPT = [
  'PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:$HOME/.local/bin"',
  'top=$(git -C "$1" rev-parse --show-toplevel 2>/dev/null) || top="$1"',
  'f="$top/$2"',
  '[ -e "$f" ] || { echo "that file is not there any more"; exit 3; }',
  'for e in cursor code windsurf; do command -v "$e" >/dev/null 2>&1 && { "$e" -g "$f:$3" >/dev/null 2>&1 & echo "$e"; exit 0; }; done',
  'command -v zed >/dev/null 2>&1 && { zed "$f:$3" >/dev/null 2>&1 & echo zed; exit 0; }',
  'command -v open >/dev/null 2>&1 && { open "$f" && echo open; exit $?; }',
  'command -v xdg-open >/dev/null 2>&1 && { xdg-open "$f" >/dev/null 2>&1 & echo xdg-open; exit 0; }',
  'echo "no editor found on this machine"; exit 4'
].join("\n");

async function changesDirOf(name, where, tree) {
  const seat = (cache.data?.sessions || []).find((one) => one.name === name && one.where === where);
  const trees = seat?.trees || [];
  const picked = trees.find((one) => one.path === tree) || trees[0];
  if (picked?.path) return { dir: picked.path, trees };
  if (where === "cloud") return { dir: "", trees };
  let cwd = "";
  try { cwd = JSON.parse(await readFile(join(HIVE_HOME, "sessions", `${name}.json`), "utf8")).cwd || ""; } catch {}
  return { dir: cwd || HUB, trees };
}

const inFolder = ({ name, where, dir }, script, extra = [], { maxBuffer = 8 << 20 } = {}) => (where === "cloud"
  ? onTheServer(cloudSeatCwd(name) + script, [dir, ...extra], { timeout: 25000 })
  : shr(BASH, ["-c", script, name, dir, ...extra], { timeout: 15000, maxBuffer }));

async function inSeatTree({ name, where, tree }, script, extra = [], { maxBuffer = 8 << 20 } = {}) {
  const { dir, trees } = await changesDirOf(name, where, tree);
  const said = await inFolder({ name, where, dir }, script, extra, { maxBuffer });
  return { ...said, dir, trees };
}

const folderChanges = createFolderChanges({ run: (folder) => inFolder(folder, CHANGES_SCRIPT) });

async function seatChanges(asked) {
  const { dir, trees } = await changesDirOf(asked.name, asked.where, asked.tree);
  const { changes, error } = await folderChanges.read({ where: asked.where, name: asked.name, dir });
  return {
    ...changes,
    where: asked.where,
    tree: dir,
    trees: trees.map((one) => ({ path: one.path, repo: one.repo, branch: one.branch })),
    ...(changes.state === "unread" ? { error: error.slice(0, 160) || "git did not answer" } : {})
  };
}

async function seatDiff(asked) {
  const said = await inSeatTree(asked, DIFF_SCRIPT, [asked.path]);
  return { ...readDiff(said.out), path: asked.path };
}

async function discardChange(asked) {
  const said = await inSeatTree(asked, DISCARD_SCRIPT, [asked.path]);
  folderChanges.invalidate({ where: asked.where, name: asked.name, dir: said.dir });
  return said.out.includes("#hive:done") ? { ok: true } : { error: said.error.slice(0, 160) || "git would not put it back" };
}

async function openChange(asked) {
  const { dir } = await changesDirOf(asked.name, asked.where, asked.tree);
  const said = await shr(BASH, ["-c", EDITOR_SCRIPT, "editor", dir, asked.path, String(asked.line)], { timeout: 8000 });
  const editor = said.out.trim().split("\n").pop() || "";
  return said.ok ? { ok: true, editor } : { error: editor || said.error.slice(0, 160) || "the editor did not open" };
}

const REVEAL_SCRIPT = [
  'f="$1/$2"',
  '[ -e "$f" ] || { echo "that file is not there any more"; exit 3; }',
  'command -v open >/dev/null 2>&1 && { open -R "$f" && echo finder; exit $?; }',
  'command -v xdg-open >/dev/null 2>&1 && { xdg-open "$(dirname "$f")" >/dev/null 2>&1 & echo files; exit 0; }',
  'echo "no file manager found on this machine"; exit 4'
].join("\n");

async function revealChange(asked) {
  let cwd = "";
  try { cwd = JSON.parse(await readFile(join(HIVE_HOME, "sessions", `${asked.name}.json`), "utf8")).cwd || ""; } catch {}
  if (!cwd || !existsSync(cwd)) return { error: "this chat has no folder on this machine" };
  const said = await shr(BASH, ["-c", REVEAL_SCRIPT, "reveal", cwd, asked.path], { timeout: 8000 });
  const last = said.out.trim().split("\n").pop() || "";
  return said.ok ? { ok: true } : { error: last || said.error.slice(0, 160) || "the folder did not open" };
}

function rankFiles(files, q) {
  if (!q) return files.slice(0, 20);
  const needle = q.toLowerCase();
  const scored = [];
  for (const f of files) {
    const path = f.toLowerCase();
    const base = path.slice(path.lastIndexOf("/") + 1);
    let score = -1;
    if (base.startsWith(needle)) score = 0;
    else if (base.includes(needle)) score = 1;
    else if (path.includes(needle)) score = 2;
    else {
      let i = 0;
      for (const ch of path) if (ch === needle[i]) i++;
      if (i === needle.length) score = 3;
    }
    if (score >= 0) scored.push([score, f.length, f]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : 1));
  return scored.slice(0, 20).map((s) => s[2]);
}

/* git does the ignoring for us: `git ls-files --cached --others --exclude-standard`
   lists what is tracked plus what is new and not ignored, so every .gitignore in
   the tree — and the global one — is honoured without parsing a single pattern.
   .hiveignore, at the root of the hub, takes out what git has no opinion about. */

const INDEX_TTL = 90000;
const INDEX_CAP = 60000;
const FILE_CAP = 2 << 20;
const HIT_CAP = 200;
const HIT_WIDTH = 320;
const CLOUD_ROOT = "/workspace/repos";

const INDEX_WALK = [
  'root="$1"',
  'for dir in "$root"/*/ "$root"/.worktrees/*/ "$root"/.worktrees/*/*/; do',
  '  [ -e "$dir.git" ] || continue',
  '  rel=${dir#"$root/"}; rel=${rel%/}',
  '  branch=$(git -C "$dir" symbolic-ref --quiet --short HEAD 2>/dev/null || echo detached)',
  '  git -C "$dir" ls-files --cached --others --exclude-standard 2>/dev/null | head -20000 |',
  '    awk -v r="$rel" -v b="$branch" \'{ print r "\\t" b "\\t" $0 }\'',
  'done',
  'true'
].join("\n");

const SEARCH_WALK = [
  'root="$1"; needle="$2"; glob="$3"; fold="$4"; word="$5"; mode="${6:--F}"',
  'case "$fold" in ""|-i) ;; *) exit 0 ;; esac',
  'case "$word" in ""|-w) ;; *) exit 0 ;; esac',
  'case "$mode" in -F|-P|-E) ;; *) exit 0 ;; esac',
  'box=$(mktemp -d "${TMPDIR:-/tmp}/hive-grep.XXXXXX") || exit 0',
  'n=0',
  'for dir in "$root"/*/ "$root"/.worktrees/*/; do',
  '  [ -e "$dir.git" ] || continue',
  '  rel=${dir#"$root/"}; rel=${rel%/}',
  '  n=$((n + 1))',
  '  (',
  '    grepped() {',
  '      if [ -n "$glob" ]; then git -C "$dir" grep $fold $word $1 -n -I --untracked --no-color -e "$needle" -- "$glob"',
  '      else git -C "$dir" grep $fold $word $1 -n -I --untracked --no-color -e "$needle"; fi 2>"$box/$n.err" | head -40',
  '    }',
  '    out=$(grepped "$mode")',
  '    if [ "$mode" = "-P" ] && grep -q PCRE "$box/$n.err" 2>/dev/null; then out=$(grepped -E); fi',
  '    grep -m 1 "^fatal:" "$box/$n.err" 2>/dev/null | sed "s/^/#hive:bad /" > "$box/$n.bad"',
  '    [ -n "$out" ] || exit 0',
  '    printf "%s\\n" "$out" | awk -v r="$rel" \'{ print r "\\t" $0 }\' > "$box/$n.hit"',
  '  ) &',
  'done',
  'wait',
  'cat "$box"/*.hit 2>/dev/null',
  'cat "$box"/*.bad 2>/dev/null | head -1',
  'rm -rf "$box"',
  'true'
].join("\n");

const READ_FILE = [
  'f="$1"; cap="$2"',
  '[ -f "$f" ] || { echo "no such file"; exit 3; }',
  'size=$(wc -c < "$f" | tr -d " ")',
  '[ "$size" -le "$cap" ] || { echo "too big"; exit 4; }',
  'base64 "$f"'
].join("\n");

const WRITE_FILE = [
  'f="$1"',
  'mkdir -p "$(dirname "$f")"',
  'base64 -d > "$f.hive-tmp" && mv "$f.hive-tmp" "$f"'
].join("\n");

const isRepoRel = (rel) => /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(String(rel || "")) && !String(rel).split("/").includes("..");
const isFileRel = (path) => !!path && !path.startsWith("/") && !path.includes("\\") && !path.split("/").includes("..") && path.length < 400;
const rootOf = (where) => (where === "cloud" ? onTheHost(CLOUD_ROOT) : HUB);
const repoNameOf = (rel) => rel.split("/").pop();

function shIn(cmd, args, input, timeout = 20000) {
  const argv = args;
  return new Promise((resolve) => {
    const child = spawn(cmd, argv, { env: { ...process.env, AWS_PROFILE } });
    let out = "", err = "";
    const timer = setTimeout(() => { try { child.kill(); } catch {} }, timeout);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", (e) => { clearTimeout(timer); resolve({ ok: false, out, error: e.message }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ ok: code === 0, out, error: err.trim() }); });
    child.stdin.end(input);
  });
}

function hiveIgnore() {
  let raw = "";
  try { raw = readFileSync(join(HUB, ".hiveignore"), "utf8"); } catch { return []; }
  return raw.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((pattern) => {
    const body = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, " ").replace(/\*/g, "[^/]*").replace(/ /g, ".*");
    return new RegExp(pattern.startsWith("/") ? `^${body.slice(1)}` : `(^|/)${body}`);
  });
}

function readIndexWalk(raw, ignores = []) {
  const rows = [];
  for (const line of String(raw || "").split("\n")) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const second = line.indexOf("\t", tab + 1);
    if (second < 0) continue;
    const repo = line.slice(0, tab);
    const branch = line.slice(tab + 1, second);
    const path = line.slice(second + 1).trim();
    if (!repo || !path) continue;
    if (ignores.some((re) => re.test(path) || re.test(`${repoNameOf(repo)}/${path}`))) continue;
    rows.push({ repo, name: repoNameOf(repo), branch, path });
    if (rows.length >= INDEX_CAP) break;
  }
  return rows;
}

const indexCache = new Map();

async function fileIndex(where, force) {
  const hit = indexCache.get(where) || { at: 0, rows: [], running: null };
  if (!force && hit.at && Date.now() - hit.at < INDEX_TTL) return hit.rows;
  if (hit.running) return hit.running;
  const running = (async () => {
    const raw = where === "cloud"
      ? (await onTheServer(INDEX_WALK, [CLOUD_ROOT], { timeout: 90000 })).out
      : await sh(BASH, ["-c", INDEX_WALK, "index", HUB], { timeout: 60000 });
    const rows = readIndexWalk(raw, hiveIgnore());
    indexCache.set(where, { at: Date.now(), rows, running: null });
    return rows;
  })().catch(() => {
    indexCache.set(where, { at: Date.now(), rows: hit.rows, running: null });
    return hit.rows;
  });
  indexCache.set(where, { ...hit, running });
  return running;
}

function fuzzyScore(hay, needle) {
  let at = 0, first = -1, last = -1, gaps = 0, edges = 0;
  for (const ch of needle) {
    const found = hay.indexOf(ch, at);
    if (found < 0) return null;
    if (first < 0) first = found;
    else if (found > at) gaps += 1;
    if (found === 0 || /[/._\- ]/.test(hay[found - 1])) edges += 1;
    at = found + 1;
    last = found;
  }
  return (last - first + 1) - needle.length + gaps * 2 - edges * 3;
}

function pathScore(name, path, needle) {
  const hay = `${name}/${path}`.toLowerCase();
  const base = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  if (!needle) return 500 + path.length / 1000;
  if (base === needle) return 0;
  if (base.startsWith(needle)) return 10 + base.length / 1000;
  if (base.includes(needle)) return 20 + base.length / 1000;
  if (hay.includes(needle)) return 40 + hay.length / 1000;
  const onBase = fuzzyScore(base, needle);
  if (onBase !== null) return 100 + onBase + base.length / 1000;
  const onPath = fuzzyScore(hay, needle);
  if (onPath !== null) return 300 + onPath + hay.length / 1000;
  return -1;
}

function rankIndex(rows, q, limit = 30) {
  const needle = String(q || "").toLowerCase().trim();
  const scored = [];
  for (const row of rows) {
    const score = pathScore(row.name, row.path, needle);
    if (score < 0) continue;
    scored.push({ ...row, score, deep: row.repo.includes("/") ? 1 : 0 });
  }
  scored.sort((a, b) => a.score - b.score || a.deep - b.deep || (a.path < b.path ? -1 : 1));
  const out = [];
  const seen = new Map();
  for (const row of scored) {
    const key = `${row.name}|${row.path}`;
    const at = seen.get(key);
    if (at !== undefined) { out[at].copies += 1; continue; }
    if (out.length >= limit) continue;
    seen.set(key, out.length);
    out.push({ repo: row.repo, name: row.name, branch: row.branch, path: row.path, copies: 1 });
  }
  return out;
}

function readSearchWalk(raw) {
  const hits = [];
  for (const line of String(raw || "").split("\n")) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const repo = line.slice(0, tab);
    const rest = line.slice(tab + 1);
    const colon = rest.indexOf(":");
    if (colon < 0) continue;
    const second = rest.indexOf(":", colon + 1);
    if (second < 0) continue;
    const path = rest.slice(0, colon);
    const at = Number(rest.slice(colon + 1, second));
    if (!path || !Number.isFinite(at)) continue;
    hits.push({ repo, name: repoNameOf(repo), path, line: at, text: rest.slice(second + 1).slice(0, HIT_WIDTH) });
    if (hits.length >= HIT_CAP) break;
  }
  return hits;
}

async function searchCode({ q, where, glob, ...asked }) {
  const needle = String(q || "");
  if (needle.length < 2) return { hits: [], total: 0 };
  const options = searchOptions(asked);
  const refused = patternProblem(needle, options);
  if (refused) return { hits: [], total: 0, problem: refused };
  const { fold, word, mode } = searchFlags(options);
  const safeGlob = /^[A-Za-z0-9_*./-]{0,40}$/.test(String(glob || "")) ? String(glob || "") : "";
  const args = [needle, safeGlob, fold, word, mode];
  const raw = where === "cloud"
    ? (await onTheServer(SEARCH_WALK, [CLOUD_ROOT, ...args], { timeout: 45000 })).out
    : await sh(BASH, ["-c", SEARCH_WALK, "search", HUB, ...args], { timeout: 30000 });
  const hits = readSearchWalk(raw);
  const problem = hits.length ? "" : readSearchProblem(raw);
  return { hits, total: hits.length, ...(problem ? { problem } : {}) };
}

async function readRepoFile({ repo, path, where }) {
  if (!isRepoRel(repo) || !isFileRel(path)) return { error: "that is not a path I will open" };
  const full = `${rootOf(where)}/${repo}/${path}`;
  if (where === "cloud") {
    const r = await onTheServer(READ_FILE, [full, String(FILE_CAP)], { timeout: 25000 });
    if (!r.ok) return { error: r.out.trim() || r.error || "could not read it on the server" };
    return { text: Buffer.from(r.out.replace(/\s/g, ""), "base64").toString("utf8") };
  }
  try {
    if (statSync(full).size > FILE_CAP) return { error: "too big" };
    return { text: await readFile(full, "utf8") };
  } catch (e) { return { error: String(e?.message || e).slice(0, 160) }; }
}

async function writeRepoFile({ repo, path, where, text }) {
  if (!isRepoRel(repo) || !isFileRel(path)) return { error: "that is not a path I will write" };
  if (typeof text !== "string" || text.length > FILE_CAP) return { error: "too big to save" };
  const full = `${rootOf(where)}/${repo}/${path}`;
  if (where === "cloud") {
    const r = await onTheServer(WRITE_FILE, [full], { timeout: 30000, input: Buffer.from(text, "utf8").toString("base64") });
    return r.ok ? { ok: true } : { error: r.error || "could not save it on the server" };
  }
  try {
    if (!existsSync(join(rootOf(where), repo))) return { error: "unknown repo" };
    await writeFile(full, text, "utf8");
    return { ok: true };
  } catch (e) { return { error: String(e?.message || e).slice(0, 160) }; }
}

const HISTORY_LINES = 4000;

async function paneHistory(name, where) {
  if (where === "cloud") {
    const looked = await onCloudSeats("GET", `/${encodeURIComponent(name)}/screen?lines=${HISTORY_LINES}`);
    return looked.ok ? String(looked.body.screen || "") : "";
  }
  if (NATIVE) return nativeRoom().capture(name, HISTORY_LINES);
  return sh(TMUX, ["capture-pane", "-t", `${LOCAL_SESSION}:=${name}`, "-p", "-e", "-S", `-${HISTORY_LINES}`], { timeout: 6000 });
}

const DATA_URL = /^data:([\w+.-]+\/[\w+.-]+)?;base64,/i;

function extOf(name, mime) {
  const named = extensionOf(name);
  if (named) return named;
  const sub = ((mime || "").split("/")[1] || "").replace(/^x-/, "").replace("jpeg", "jpg");
  return /^[a-z0-9]{1,8}$/i.test(sub) ? sub.toLowerCase() : "bin";
}

const bytesOf = (base64) => Math.floor(base64.replace(/=+$/, "").length * 3 / 4);

const SHOTS_DIR = join(HIVE_HOME, "shots");

function shotsDirOf(name) {
  return join(SHOTS_DIR, name);
}

async function forgetShots(name) {
  if (!isSeatName(name)) return;
  await rm(shotsDirOf(name), { recursive: true, force: true }).catch(() => {});
}

async function sweepOldShots(days, open) {
  const closed = (await readdir(SHOTS_DIR).catch(() => [])).filter((name) => !open.has(name)).map((name) => shotsDirOf(name));
  return sweepShots([...closed, join(HUB, ".hive/assets")], { days });
}

async function saveFiles(input, label) {
  const carried = (Array.isArray(input) ? input : [input]).filter(Boolean)
    .map((f) => (typeof f === "string" ? { data: f } : f))
    .map((f) => {
      const data = String(f.data || "");
      const kind = DATA_URL.exec(data);
      const raw = kind ? data.replace(DATA_URL, "") : "";
      const ext = extOf(f.name, kind?.[1]);
      const given = String(f.name || "").replace(/\.[A-Za-z0-9]+$/, "");
      return { name: `${given || "file"}.${ext}`, stem: slug(given), size: bytesOf(raw), ext, raw };
    });
  if (carried.some((f) => !f.raw)) return { error: "that is not a file this app knows how to carry" };
  const refused = refuseDrop(carried);
  if (refused) return { error: refused };

  const dir = isSeatName(label) ? shotsDirOf(label) : join(HUB, ".hive/assets");
  await mkdir(dir, { recursive: true });
  const files = [];
  for (const f of carried) {
    const stem = [slug(label), f.stem].filter(Boolean).join("-") || "file";
    const file = join(dir, `${stem}-${Date.now()}-${files.length}.${f.ext}`);
    await writeFile(file, Buffer.from(f.raw, "base64"));
    files.push(file);
  }
  return { files };
}


const IMAGE_TYPES = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", bmp: "image/bmp", avif: "image/avif", svg: "image/svg+xml"
};
const READ_ON_POD = `
f=$1; d=$2
case "$f" in "~/"*) f="$HOME/\${f#"~"/}";; esac
case "$f" in /*) ;; *) [ -n "$d" ] && f="$d/$f";; esac
[ -f "$f" ] || { echo "there is no $f on the pod" >&2; exit 3; }
[ "$(wc -c < "$f")" -le ${FILE_CEILING} ] || { echo "that file is bigger than 24 MB" >&2; exit 4; }
exec cat -- "$f"
`;

function imageTypeOf(path) {
  const ext = (/\.([A-Za-z0-9]+)$/.exec(path) || [])[1] || "";
  return IMAGE_TYPES[ext.toLowerCase()] || "";
}

async function paneDirectory(name, where) {
  if (!/^[\w.-]+$/.test(name || "")) return "";
  if (where === "cloud") {
    const looked = await onCloudSeats("GET", `/${encodeURIComponent(name)}/screen?lines=1`);
    return looked.ok ? String(looked.body.cwd || "") : "";
  }
  if (NATIVE) return nativeRoom().cwdOf(name);
  const args = ["display-message", "-p", "-t", `${LOCAL_SESSION}:=${name}`, "#{pane_current_path}"];
  const out = await sh(...viaBash(TMUX, args), { timeout: 6000 });
  return out.trim().split("\n").pop() || "";
}

function readBytes(cmd, args, timeout = 30000) {
  const argv = args;
  return new Promise((resolve) => {
    execFile(cmd, argv, { timeout, maxBuffer: FILE_CEILING, encoding: "buffer", env: { ...process.env, AWS_PROFILE } },
      (err, stdout, stderr) => resolve({
        ok: !err,
        data: stdout,
        error: err ? String(stderr || err.message || "").trim() : ""
      }));
  });
}

async function readImage({ path, where, session }) {
  const type = imageTypeOf(path);
  if (!type) return { error: "that name does not end in an image extension" };
  const relative = !path.startsWith("/") && !path.startsWith("~/") && !/^[A-Za-z]:/.test(path);
  const dir = relative ? await paneDirectory(session, where) : "";
  if (relative && !dir) return { error: "the path is relative and the session no longer says which directory it is in" };
  if (where === "cloud") {
    const r = await bytesFromServer(READ_ON_POD, [path, dir], { timeout: 30000 });
    if (r.ok) return { type, data: r.data };
    return { error: r.error.split("\n").map((l) => l.trim()).filter(Boolean).pop() || "the server refused to read that file" };
  }
  const file = asTheSystemWritesIt(relative ? join(dir, path) : path.startsWith("~/") ? join(homedir(), path.slice(2)) : path);
  if (!existsSync(file)) return { error: `there is no ${file} on this machine` };
  const anchor = relative ? dir : await paneDirectory(session, where);
  if (!withinRoots(file, [anchor, HUB, HIVE_HOME, tmpdir(), TEMP_DIR])) return { error: "that image lives outside the seat's directory, the hub and tmp" };
  if (statSync(file).size > FILE_CEILING) return { error: "that file is bigger than 24 MB" };
  return { type, data: await readFile(file) };
}

const ATTACHMENT_TYPES = {
  ...IMAGE_TYPES, pdf: "application/pdf", txt: "text/plain; charset=utf-8", md: "text/markdown; charset=utf-8", csv: "text/csv; charset=utf-8",
  tsv: "text/tab-separated-values; charset=utf-8", json: "application/json", html: "text/plain; charset=utf-8", htm: "text/plain; charset=utf-8",
  zip: "application/zip", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm"
};

const PLAYED = /^(?:video|audio)\//;

const POD_ATTACHMENTS = "/workspace/hive/assets";

function podAttachmentAllowed(asked, anchor) {
  if (asked.startsWith("~")) return false;
  const full = posix.normalize(asked.startsWith("/") ? asked : posix.join(anchor || "/nowhere", asked));
  return [anchor, onTheHost(POD_ATTACHMENTS), "/tmp"].some((root) => root && (full === root || full.startsWith(`${posix.normalize(root).replace(/\/$/, "")}/`)));
}

async function readAttachment({ path, where, session }) {
  const asked = String(path || "");
  if (!asked) return { error: "which file?", why: "missing" };
  const type = ATTACHMENT_TYPES[extensionOf(asked)] || "application/octet-stream";
  const relative = !asked.startsWith("/") && !asked.startsWith("~/") && !/^[A-Za-z]:/.test(asked);
  const dir = relative ? await paneDirectory(session, where) : "";
  if (relative && !dir) return { error: "the path is relative and the session no longer says which directory it is in", why: "unplaced" };
  if (where === "cloud") {
    const anchor = dir || await paneDirectory(session, where);
    if (!podAttachmentAllowed(asked, anchor)) return { error: "that file lives outside the chat's directory and its attachments", why: "outside" };
    const r = await bytesFromServer(READ_ON_POD, [asked, dir], { timeout: 30000 });
    if (r.ok) return { type, data: r.data };
    const error = r.error.split("\n").map((l) => l.trim()).filter(Boolean).pop() || "the server refused to read that file";
    return { error, why: /^there is no /.test(error) ? "missing" : /bigger than/.test(error) ? "big" : "failed" };
  }
  const file = asTheSystemWritesIt(relative ? join(dir, asked) : asked.startsWith("~/") ? join(homedir(), asked.slice(2)) : asked);
  if (!existsSync(file) || !statSync(file).isFile()) return { error: `there is no ${file} on this machine`, why: "missing" };
  const anchor = relative ? dir : await paneDirectory(session, where);
  if (!withinRoots(file, [anchor, SHOTS_DIR, join(HUB, ".hive/assets"), tmpdir(), TEMP_DIR])) return { error: "that file lives outside the chat's directory and its attachments", why: "outside" };
  const { size } = statSync(file);
  if (size > ATTACHMENT_BYTES && !PLAYED.test(type)) return { error: "that file is over the attachment limit", why: "big" };
  return { type, file, size };
}

const ARTIFACTS_HELD = 5000;

const heldArtifactIndex = memoFile((text) => {
  try { return JSON.parse(text); } catch { return null; }
}, { held: ARTIFACTS_HELD });

const ARTIFACT_HOME = join(HIVE_HOME, "artifacts");
const ARTIFACT_KEPT = 12;

const artifactKey = (session, path) =>
  createHash("sha1").update(`${session}\u0000${path}`).digest("hex").slice(0, 12);

function titleOfPage(html) {
  const found = /<title[^>]*>([\s\S]{0,400}?)<\/title>/i.exec(String(html || ""));
  return (found ? found[1] : "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ").trim().slice(0, 120);
}

function nextVersions(kept, coming) {
  const last = kept[kept.length - 1];
  if (last && last.hash === coming.hash) {
    const same = kept.slice(0, -1).concat([{ ...last, label: coming.label || last.label, at: coming.at || last.at }]);
    return { versions: same, wrote: 0 };
  }
  const n = (last?.n || 0) + 1;
  return { versions: kept.concat([{ ...coming, n }]).slice(-ARTIFACT_KEPT), wrote: n };
}

function artifactIndex(key) {
  return heldArtifactIndex(join(ARTIFACT_HOME, key, "index.json"));
}

function keptArtifacts() {
  let keys = [];
  try { keys = readdirSync(ARTIFACT_HOME); } catch { return []; }
  const pages = [];
  for (const key of keys) {
    const kept = artifactIndex(key);
    const head = (kept?.versions || [])[(kept?.versions || []).length - 1];
    if (!kept || !head) continue;
    pages.push({
      key: kept.key || key,
      session: kept.session || "",
      where: kept.where === "cloud" ? "cloud" : "local",
      path: kept.path || "",
      slug: kept.slug || "",
      title: kept.title || "",
      tab: kept.tab || "",
      url: kept.url || "",
      label: head.label || "",
      n: head.n || 0,
      at: head.at || 0
    });
  }
  return pages.sort((a, b) => (b.at || 0) - (a.at || 0));
}

async function readArtifactPage({ path, where, session }) {
  if (!/\.html?$/i.test(String(path || ""))) return { error: "an artifact is an html page" };
  const read = await readArtifactText({ path, where, session });
  return read.error ? read : { html: read.text };
}

async function readMarkdownPage({ path, where, session }) {
  if (!/\.md$/i.test(String(path || ""))) return { error: "a Markdown page is a .md file" };
  return readArtifactText({ path, where, session });
}

async function readArtifactText({ path, where, session }) {
  const relative = !path.startsWith("/") && !path.startsWith("~/") && !/^[A-Za-z]:/.test(path);
  const dir = relative ? await paneDirectory(session, where) : "";
  if (relative && !dir) return { error: "the path is relative and the session no longer says which directory it is in" };
  if (where === "cloud") {
    if (!CLOUD) return { error: NO_ADDRESS };
    const r = await bytesFromServer(READ_ON_POD, [path, dir], { timeout: 30000 });
    if (r.ok) return { text: r.data.toString("utf8") };
    const said = r.error.split("\n").map((l) => l.trim())
      .filter((l) => l && !/^command terminated with exit code/i.test(l) && !/^Defaulted container/i.test(l));
    return { error: said.pop() || "the pod refused to read that page" };
  }
  const file = asTheSystemWritesIt(relative ? join(dir, path) : path.startsWith("~/") ? join(homedir(), path.slice(2)) : path);
  if (!existsSync(file)) return { error: `there is no ${file} on this machine` };
  if (statSync(file).size > FILE_CEILING) return { error: "that page is bigger than 24 MB" };
  return { text: await readFile(file, "utf8") };
}

async function keepArtifact({ session, where, path, label, url, at, tab }) {
  const page = await readArtifactPage({ path, where, session });
  if (page.error) return { error: page.error };
  const key = artifactKey(session, path);
  const dir = join(ARTIFACT_HOME, key);
  const was = artifactIndex(key) || { key, versions: [] };
  const hash = createHash("sha1").update(page.html).digest("hex").slice(0, 16);
  const { versions, wrote } = nextVersions(was.versions || [], {
    hash, label: String(label || ""), at: at || Date.now(), bytes: Buffer.byteLength(page.html)
  });
  await mkdir(dir, { recursive: true });
  if (wrote) await writeFile(join(dir, `v${wrote}.html`), page.html);
  for (const gone of (was.versions || []).filter((v) => !versions.some((k) => k.n === v.n))) {
    try { rmSync(join(dir, `v${gone.n}.html`)); } catch {}
  }
  const named = titleOfPage(page.html);
  const filename = String(path).split("/").pop();
  const index = {
    key, session, where, path,
    url: url || was.url || "",
    title: named || was.title || filename,
    slug: slugOf(named || filename, path),
    tab: tabOf(path, tab),
    versions
  };
  await writeFile(join(dir, "index.json"), JSON.stringify(index));
  return index;
}

const SHELF_HOME = join(HIVE_HOME, "shelf");
const SHELF_SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const SHELF_CLONE_TIMEOUT = 180000;
const SHELF_GIT_TIMEOUT = 60000;
let shelfCloned = "";
const SHELF_HIDDEN = "this hive publishes to the company Drive, so it hides the shelf and leaves the shelf repo alone: the page is on the Drive";

const shelfGit = (args, timeout = SHELF_GIT_TIMEOUT) => shr("git", ["-C", SHELF_HOME, ...args], { timeout });

async function shelfRepoUrl() {
  const { config } = await readConfig();
  return config.shelf || "";
}

async function openShelf() {
  if (await driveSetting()) return { error: SHELF_HIDDEN };
  const url = await shelfRepoUrl();
  if (!url) return { error: "no shelf repo yet: write the address of a private repo under 'shelf' in ~/.hive/config.jsonc" };
  if (shelfCloned === url && existsSync(join(SHELF_HOME, ".git"))) return { url, home: SHELF_HOME };

  if (existsSync(join(SHELF_HOME, ".git"))) {
    const seen = (await sh("git", ["-C", SHELF_HOME, "remote", "get-url", "origin"], { timeout: 15000 })).trim();
    if (seen && !sameGithubRepo(seen, url)) {
      rmSync(SHELF_HOME, { recursive: true, force: true });
    }
  }

  if (!existsSync(join(SHELF_HOME, ".git"))) {
    let slug = "";
    try { slug = await ensurePrivateRepo(url); } catch (err) { return { error: err.message }; }
    await mkdir(dirname(SHELF_HOME), { recursive: true });
    const cloned = await shr("gh", ["repo", "clone", slug, SHELF_HOME], { timeout: SHELF_CLONE_TIMEOUT });
    if (!cloned.ok && !existsSync(join(SHELF_HOME, ".git"))) {
      return { error: `could not clone ${slug}: ${(cloned.error || "").slice(0, 160) || "gh refused"}` };
    }
  }
  shelfCloned = url;
  return { url, home: SHELF_HOME };
}

const shelfBranch = async () =>
  (await sh("git", ["-C", SHELF_HOME, "symbolic-ref", "--quiet", "--short", "HEAD"], { timeout: 10000 })).trim() || "main";

const shelfTurn = oneAtATime();

async function shelfPull() {
  const opened = await openShelf();
  if (opened.error) return opened;
  const level = await catchUp({ git: (args) => shelfGit(args, 90000), branch: await shelfBranch() });
  if (!level.ok) return { ...opened, error: level.error };
  return opened;
}

const shelfGate = createGate({ remember: 0 });

async function whyTheShelfStaysHere() {
  const said = await shelfGit(["remote", "get-url", "--push", "--all", "origin"], 15000);
  return whyItStaysHere(said.ok ? said.out.split("\n").map((line) => line.trim()).filter(Boolean) : [], shelfGate);
}

async function pushShelf(message, paths = ["a"]) {
  if (await driveSetting()) return { error: SHELF_HIDDEN };
  const sent = await sendToShelf({ git: (args) => shelfGit(args, 120000), message, branch: await shelfBranch(), paths, whyNot: whyTheShelfStaysHere });
  if (sent.error && !sent.committed) return sent;
  const sha = (await sh("git", ["-C", SHELF_HOME, "rev-parse", "--short", "HEAD"], { timeout: 10000 })).trim();
  return { ...sent, sha };
}

const whoComments = () => {
  if (DEV) return DEV;
  try { return userInfo().username; } catch { return ""; }
};

const commentOnShelf = (asked) => shelfTurn(() => commentOneOnShelf(asked));

async function commentOneOnShelf({ slug, tab, v, text, pin, re, seat, agent, quiet, at }) {
  const opened = await shelfPull();
  if (opened.error) return opened;
  const who = agent && seat ? seat : whoComments();
  const added = addComment(SHELF_HOME, slug, { tab, v, who, text, pin, re, agent, at });
  if (added.error) return added;
  const sent = await pushShelf(commentCommitLine(slug, added.comment));
  /* quiet is for the caller that is going to hand the question over itself: without it the seat
     hears the same question twice, once from here and once from the line typed into it. */
  if (!agent && !quiet) tellSeatAboutComment(slug, added.comment, seat).catch(() => {});
  return { comment: added.comment, comments: added.comments, ...sent };
}

const settleShelfComment = (asked) => shelfTurn(async () => {
  const opened = await shelfPull();
  if (opened.error) return opened;
  const settled = settleComment(SHELF_HOME, asked.slug, { ...asked, who: whoComments() });
  if (settled.error) return settled;
  const sent = await pushShelf(settleCommitLine(asked.slug, settled.comment));
  return { comment: settled.comment, comments: settled.comments, ...sent };
});

async function tellSeatAboutComment(slug, comment, asked) {
  const meta = readShelfMeta(SHELF_HOME, slug);
  const seat = String(asked || meta?.seat || "");
  if (!seat) return;
  const spot = comment.pin ? ` at ${comment.pin.elAt || comment.pin.el || comment.pin.name || comment.pin.frame || "the page"}` : "";
  const where = `${comment.tab || "the page"}${comment.v ? ` v${comment.v}` : ""}`;
  const link = `hive://shelf/${slug}${comment.tab ? `?tab=${comment.tab}` : ""}`;
  const back = `answer in the page with reply_on_page: slug "${slug}", thread "${comment.re || comment.id}"`;
  await deliverSay(seat, comment.who || "someone", `asked on "${meta?.title || slug}" (${where}${spot}): ${comment.text} · ${link} · ${back}`, "", ASIDE);
}

const driveStore = driveGrantStore(HIVE_HOME, { fs: nodeFs });
const driveTurn = oneAtATime();

async function driveSetting() {
  const { config } = await readConfig();
  if (config.drive && config.drive.url) return config.drive;
  if (!HUB) return null;
  return hubDriveOf(await readFile(join(HUB, MANIFEST_FILE), "utf8").catch(() => null));
}

function openInBrowser(url) {
  const [command, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  return shr(command, args, { timeout: 15000 });
}

const connectTheDrive = (origin) => connectDrive({ origin, store: driveStore, createServer, openUrl: openInBrowser });

const publishPage = async (asked) => {
  const drive = await driveSetting();
  return drive ? publishPageToDrive(drive, asked) : mirrorToShelf(asked);
};

const publishProposal = async (asked) => {
  const drive = await driveSetting();
  return drive ? publishProposalToDrive(drive, asked) : mirrorProposal(asked);
};

const publishPageToDrive = (drive, asked) => driveTurn(async () => {
  const page = await readArtifactPage({ path: asked.path, where: asked.where, session: asked.session });
  if (page.error) return { error: page.error };
  const title = titleOfPage(page.html) || String(asked.path).split("/").pop();
  return publishToDrive({
    origin: drive.url,
    folderId: drive.folder,
    help: drive.help || "",
    store: driveStore,
    connect: () => connectTheDrive(drive.url),
    openUrl: openInBrowser,
    page: { title, tab: tabOf(asked.path, asked.tab), html: page.html, label: asked.label, reopen: asked.reopen, model: asked.model || "" },
  });
});

const publishMarkdownToDrive = ({ drive, ...asked }) => driveTurn(async () => {
  const title = String(asked.title || "").trim();
  if (!title) return { error: "which page is this Markdown for? give the page's title" };
  const page = await readMarkdownPage({ path: asked.path, where: asked.where, session: asked.session });
  if (page.error) return { error: page.error };
  return publishToDrive({
    origin: drive.url,
    folderId: drive.folder,
    help: drive.help || "",
    store: driveStore,
    connect: () => connectTheDrive(drive.url),
    openUrl: openInBrowser,
    page: { title, tab: asked.tab, markdown: page.text, documentVersion: asked.documentVersion, label: asked.label, reopen: asked.reopen, model: asked.model || "" },
  });
});

const publishProposalToDrive = (drive, asked) => driveTurn(async () => {
  const named = proposalOf(asked.proposal);
  if (named.error) return named;
  const title = String(asked.title || "").trim();
  if (!title) return { error: "which page does this proposal belong to? give the page's title" };
  return publishToDrive({
    origin: drive.url,
    folderId: drive.folder,
    help: drive.help || "",
    store: driveStore,
    connect: () => connectTheDrive(drive.url),
    openUrl: openInBrowser,
    page: { title, tab: "telas", link: { url: named.url, title: (await driveItemTitle({ origin: drive.url, store: driveStore, connect: () => connectTheDrive(drive.url), itemId: named.id })) || "Telas" }, label: asked.label, reopen: asked.reopen },
  });
});

const mirrorToShelf = (asked) => shelfTurn(() => mirrorOneToShelf(asked));

const shelveKeptWithoutDrive = async (asked) => ((await driveSetting()) ? {} : mirrorToShelf(asked));

async function mirrorOneToShelf({ session, where, path, label, url, at, tab, reopen = false }) {
  const opened = await shelfPull();
  if (opened.error) return opened;

  const page = await readArtifactPage({ path, where, session });
  if (page.error) return { error: page.error };

  const title = titleOfPage(page.html) || String(path).split("/").pop();
  const which = tabOf(path, tab);
  const slug = slugOf(title, path);
  const shelved = shelve({
    home: SHELF_HOME,
    slug,
    tab: which,
    html: page.html,
    title,
    kind: which,
    owner: DEV || "",
    seat: String(session || ""),
    label: String(label || ""),
    reopen,
    url: String(url || ""),
    at: at || Date.now()
  });
  if (shelved.error) return shelved;
  const kept = shelved.meta.tabs?.[shelved.tab]?.versions || [];
  const head = kept[kept.length - 1];
  const sent = await pushShelf(commitLine(shelved.meta, shelved.tab, head?.n || shelved.wrote, shelved.wrote));
  if (shelved.wrote) shelfThumbs.want(slug, shelved.tab, shelved.wrote);
  return { meta: shelved.meta, wrote: shelved.wrote, tab: shelved.tab, ...(shelved.held ? { held: shelved.held } : {}), ...sent };
}

const mirrorProposal = (asked) => shelfTurn(() => mirrorOneProposal(asked).catch((err) => ({ error: String(err?.message || err).slice(0, 200) })));

async function mirrorOneProposal({ session, proposal, title, label, reopen = false, at }) {
  const named = proposalOf(proposal);
  if (named.error) return named;
  const page = String(title || "").trim();
  if (!page) return { error: "which page does this proposal belong to? give the page's title" };

  const opened = await shelfPull();
  if (opened.error) return opened;

  const slug = slugOf(page);
  const shelved = shelveProposal({
    home: SHELF_HOME,
    slug,
    title: page,
    owner: DEV || "",
    seat: String(session || ""),
    label: String(label || ""),
    reopen,
    proposal: named.url,
    at: at || Date.now()
  });
  if (shelved.error) return shelved;

  const sent = await pushShelf(proposalCommitLine(shelved.meta, shelved.proposal));
  return {
    meta: readShelfMeta(SHELF_HOME, slug) || shelved.meta,
    tab: "telas",
    proposal: shelved.proposal,
    ...(shelved.held ? { held: shelved.held } : {}),
    ...sent
  };
}

const shelfThumbs = thumbQueue();

const keepThumbOnShelf = (asked) => keepThumbOnShelfNow(asked).catch((err) => ({ error: String(err?.message || err).slice(0, 200) }));

async function keepThumbOnShelfNow({ id, data }) {
  const job = shelfThumbs.take(String(id || ""));
  if (!job) return { error: "nobody asked for that thumbnail" };
  if (!WEBP_DATA_URL.test(String(data || ""))) return { error: "no picture came back for that page" };
  const bytes = Buffer.from(String(data).replace(WEBP_DATA_URL, ""), "base64");
  return shelfTurn(async () => {
    const opened = await shelfPull();
    if (opened.error) return opened;
    const kept = keepThumb(SHELF_HOME, job.slug, job.tab, job.v, bytes);
    if (kept.error) return kept;
    const sent = await pushShelf(`estante: ${job.slug} · ${job.tab} v${job.v} · miniatura`);
    return { ok: true, ...sent };
  });
}

const PRINT_DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,/i;

function pageOfSeatOnShelf(seat) {
  const mine = (shelfIndex(SHELF_HOME).pages || []).filter((meta) => meta.seat === seat);
  return mine[0] || null;
}

async function keepPrintOnShelf({ session, slug, caption, data, from, after, at }) {
  const opened = await shelfPull();
  if (opened.error) return opened;

  const meta = slug ? readShelfMeta(SHELF_HOME, slug) : pageOfSeatOnShelf(session);
  if (!meta) return { error: slug ? "that page is not on the shelf" : "this chat has no page on the shelf yet: publish the mission's page first, then keep the print on it" };

  const kind = PRINT_DATA_URL.exec(String(data || ""));
  if (!kind) return { error: "a print comes as a jpeg, png or webp data url" };
  const ext = kind[1].split("/")[1];
  const bytes = Buffer.from(String(data).replace(PRINT_DATA_URL, ""), "base64");
  const kept = keepPrint(SHELF_HOME, meta.slug, { bytes, ext, caption, who: DEV || "", seat: String(session || ""), from, after, at: at || Date.now() });
  if (kept.error) return kept;

  const html = printsPage({ title: meta.title, slug: meta.slug, prints: kept.prints });
  const shelved = shelve({
    home: SHELF_HOME,
    slug: meta.slug,
    tab: "prints",
    html,
    title: meta.title,
    kind: meta.kind,
    owner: DEV || "",
    seat: String(session || ""),
    label: "delivered",
    at: at || Date.now()
  });
  if (shelved.error) return shelved;
  const versions = shelved.meta.tabs?.prints?.versions || [];
  const head = versions[versions.length - 1];
  const sent = await pushShelf(`estante: ${meta.slug} · prints #${kept.print.n} · ${kept.print.caption.slice(0, 80)}`);
  return { slug: meta.slug, print: kept.print, count: kept.prints.length, link: `hive://shelf/${meta.slug}?tab=prints#p${kept.print.n}`, v: head?.n || shelved.wrote, ...sent };
}

const keepPrintToShelf = (asked) => shelfTurn(() => keepPrintOnShelf(asked).catch((err) => ({ error: String(err?.message || err).slice(0, 200) })));

function readShelfFile(slug, file) {
  const named = String(file || "");
  if (!/^prints\/[\w.-]+\.(?:jpe?g|png|webp)$/i.test(named)) return { error: "that is not a file a page keeps" };
  const ext = named.split(".").pop().toLowerCase();
  try {
    return { type: PRINT_KINDS[ext] || "application/octet-stream", data: readFileSync(join(SHELF_HOME, "a", slug, named)) };
  } catch {
    return { error: "that file is not on the shelf" };
  }
}

async function typeText(name, where, text, submit = false) {
  if (where === "cloud") {
    await onCloudSeats("POST", `/${encodeURIComponent(name)}/type`, { text, submit });
    invalidateFleetCache();
    return;
  }
  if (NATIVE) {
    await nativeRoom().type(name, `${text} `, { enter: submit });
    invalidateFleetCache();
    return;
  }
  const target = `${LOCAL_SESSION}:=${name}`;
  await sh(TMUX, ["send-keys", "-t", target, "-l", `${text} `], { timeout: 12000 });
  if (submit) {
    await new Promise((then) => setTimeout(then, 150));
    await sh(TMUX, ["send-keys", "-t", target, "Enter"], { timeout: 12000 });
  }
  invalidateFleetCache();
}

let canopyLive = { at: 0, up: false, seats: {} };
let canopyStatus = null;
let canopyTimer = null;
const CANOPY_POLL_BUSY = 5000;
const CANOPY_POLL_QUIET = 20000;

function canopyBearer() {
  try { return readFileSync(CANOPY_TOKEN_FILE, "utf8").trim(); } catch { return ""; }
}

async function canopyCall(path, { method = "GET", timeout = 3000 } = {}) {
  const bearer = canopyBearer();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    return await fetch(`${canopyBaseOf(process.env)}${path}`, { method, headers: bearer ? { Authorization: `Bearer ${bearer}` } : {}, signal: abort.signal });
  } finally {
    clearTimeout(timer);
  }
}

function canopyOfSeat(name) {
  const seat = canopyLive.seats[name];
  if (!seat) return null;
  const newest = seat.tabs[0];
  return { tabs: seat.tabs.length, live: seat.live, held: seat.held, title: newest?.title || "", url: newest?.url || "" };
}

function newestCanopyTab(name, id) {
  const seat = canopyLive.seats[name];
  if (!seat) return null;
  if (id) return seat.tabs.find((t) => String(t.id) === String(id)) || null;
  return seat.tabs[0] || null;
}

async function endCanopySession(name) {
  try { await canopyCall(`/sessions/${encodeURIComponent(name)}`, { method: "DELETE" }); } catch {}
}

function sayTakeovers(prev, next) {
  const known = (cache.data?.sessions || []).map((s) => ({ name: s.name, where: s.where, state: s.state }));
  for (const m of takeoverMessages(prev, next, known)) typeText(m.seat, m.where, m.text, m.submit).catch(() => {});
}

const CANOPY_MISSES_DOWN = 3;
let canopyMisses = 0;

async function canopyPoll() {
  let next = null;
  try {
    const r = await canopyCall("/status");
    if (r.ok) next = await r.json();
  } catch {}
  if (next) {
    canopyMisses = 0;
    if (canopyStatus) sayTakeovers(canopyStatus, next);
    canopyStatus = next;
    canopyLive = { at: Date.now(), up: true, seats: seatsOfStatus(next) };
  } else if (++canopyMisses >= CANOPY_MISSES_DOWN) {
    canopyStatus = null;
    canopyLive = { at: Date.now(), up: false, seats: {} };
  }
  const busy = Object.values(canopyLive.seats).some((s) => s.tabs.length);
  clearTimeout(canopyTimer);
  canopyTimer = setTimeout(canopyPoll, next && busy ? CANOPY_POLL_BUSY : CANOPY_POLL_QUIET);
}

/* the same ask T3 Code makes: one small model, in an empty folder, with no tools, no hooks and
   no MCP, answering a title and whether the subject is still unknown. */
async function askTitle({ message, previousTitle, agent = "claude", links = "", instructions = "" }) {
  const dir = await mkdtemp(join(tmpdir(), "hive-title-"));
  try {
    const outFile = join(dir, "answer.txt");
    const prompt = buildTitlePrompt({ message, previousTitle, linkedContext: links, instructions });
    const ask = namerCommand({ agent, prompt, outFile, claude: theClaude(), engineDir: ENGINE_DIR, schema: TITLE_SCHEMA });
    const out = await sh(...viaBash(ask.exe, ask.args), { timeout: 180000, cwd: dir, own: true, input: "" });
    const answer = ask.answerIn ? await readFile(ask.answerIn, "utf8").catch(() => "") : out;
    return titleFromAnswer(ask.pick ? ask.pick(answer) : answer);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/* a linked PR or issue says what the chat is about better than the words around it, so its
   title and the start of its body go along, read with gh and given up after three seconds. */
async function linkedTitleContext(text) {
  const said = await Promise.all(githubLinksIn(text).map(async (url) => {
    const kind = url.includes("/pull/") ? "pr" : "issue";
    const out = await sh("gh", [kind, "view", url, "--json", "title,body"], { timeout: 3000 }).catch(() => "");
    let found = null;
    try { found = JSON.parse(out); } catch {}
    if (!found?.title) return `${url}: unavailable`;
    return `${url}\n${JSON.stringify({ title: String(found.title).slice(0, 300), body: String(found.body || "").slice(0, 1200) })}`;
  }));
  return said.join("\n\n");
}


async function namesInUse(where) {
  const asked = where === "cloud"
    ? await cloudSeatNames()
    : NATIVE ? { ok: true, out: nativeRoom().list().map((one) => one.name).join("\n"), error: "" }
    : await shr(TMUX, ["list-windows", "-t", LOCAL_SESSION, "-F", "#W"], { timeout: 3000 });
  const seen = namesRead(asked);
  const used = new Set(seen.names);
  for (const seat of fleet.values()) if (seat.where === where) used.add(seat.name);
  return { used, blind: seen.blind, why: seen.why };
}

let accountCache = { at: 0, list: [] };
let claudeExe = "";

function theClaude() {
  if (claudeExe) return claudeExe;
  let found = "";
  try { found = chosenClaude().path; } catch { found = ""; }
  if (!found) return "claude";
  claudeExe = found.replace(/\\/g, "/");
  return claudeExe;
}

function forgetTheClaude() {
  claudeExe = "";
}

async function claudeAuthStatus(dir) {
  const r = await shr(theClaude(), ["auth", "status"], { timeout: 12000, env: { CLAUDE_CONFIG_DIR: dir || undefined } });
  return r.out || "";
}

const LOGIN_MARK_TICK_MS = 5 * 60 * 1000;

const loginMarks = createLoginMarkCheck({
  readLedger: () => readLedger(HIVE_HOME),
  noteBack: (name, writtenAt) => noteBack(HIVE_HOME, name, "claude", { writtenAt }),
  signedIn: async (name) => {
    const dir = accountDir(HIVE_HOME, "claude", name);
    if (dir && !existsSync(dir)) return false;
    return JSON.parse(await claudeAuthStatus(dir)).loggedIn === true;
  },
});

function signedOutLogins(agent) {
  if (agent !== "claude") return [];
  return accountCache.list.filter((held) => !held.blind && !held.loggedIn).map((held) => held.name);
}

const ACCOUNTS_FRESH = 30000;
const ACCOUNTS_BLIND_FRESH = 5000;

async function readAccounts() {
  const fresh = accountCache.list.some((held) => held.blind) ? ACCOUNTS_BLIND_FRESH : ACCOUNTS_FRESH;
  if (accountCache.list.length && Date.now() - accountCache.at < fresh) return accountCache.list;
  const list = (await accountsHeld(HOME, claudeAuthStatus)).filter((held) => NAME_OK.test(held.name));
  if (list.length) accountCache = { at: Date.now(), list };
  return list;
}

const AUTH_WINDOW = "hive-auth";

const OPEN_LOCAL_LOGIN = `tmux kill-session -t ${AUTH_WINDOW} 2>/dev/null
held=""
if [ -n "$1" ]; then held="CLAUDE_CONFIG_DIR=$1 "; fi
tmux new-session -d -s ${AUTH_WINDOW} -c "$HOME" "cd \\"$HOME\\" || exit 1; \${held}claude auth login; sleep 900"
screen=""
for i in $(seq 1 24); do
  sleep 2
  screen="$(tmux capture-pane -t ${AUTH_WINDOW} -p -J 2>/dev/null)
$(tmux capture-pane -t ${AUTH_WINDOW} -p -J -a 2>/dev/null)"
  case "$screen" in *https://*) break;; esac
done
printf '%s\n' "$screen"`;

const LOGIN_LINK = /https:\/\/\S*claude\S+/g;

async function loginCodeInTmux(code) {
  const send = `tmux send-keys -t ${AUTH_WINDOW} -l "$1"
sleep 2
tmux send-keys -t ${AUTH_WINDOW} Enter
sleep 10
tmux capture-pane -t ${AUTH_WINDOW} -p | tail -6`;
  const [shell, base] = inBash(send);
  const r = await shr(shell, [...base, "_", code], { timeout: 60000 });
  return r.out;
}

async function closeLoginWindow() {
  if (NATIVE) {
    nativeRoom().kill(AUTH_WINDOW);
    return;
  }
  await sh(TMUX, ["kill-session", "-t", AUTH_WINDOW], { timeout: 6000 });
}

async function nativeLogin(dir) {
  const held = nativeRoom();
  held.kill(AUTH_WINDOW);
  const opened = await held.open({ name: AUTH_WINDOW, program: "claude", args: ["auth", "login"], env: providerEnv("claude", dir), cwd: HOME, fallback: HOME });
  if (opened.error) return { error: opened.error };
  let screen = "";
  for (let round = 0; round < 24 && !/https:\/\//.test(screen); round++) {
    await seatSettles(2000);
    screen = held.capture(AUTH_WINDOW, 200);
  }
  const found = (screen.match(LOGIN_LINK) || []).pop();
  return { ok: true, url: found ? found.replace(/[),.]+$/, "") : "", screen: screen.split("\n").slice(-6).join("\n") };
}

async function nativeLoginCode(code) {
  const held = nativeRoom();
  if (!(await held.type(AUTH_WINDOW, code, { enter: true }))) return "";
  await seatSettles(10000);
  return held.capture(AUTH_WINDOW, 6);
}

const NAME_OK = /^[a-z0-9][a-z0-9-]{0,30}$/;

/* ---- providers: every agent this hive seats, its logins, and whether a chat may open on it */

const PROVIDERS_FRESH = 30000;
const PROVIDER_VERSION_FRESH = 600000;
const PROVIDERS_LIMIT = 20000;
const PROVIDERS_PATIENCE = 4000;
const providersRead = createSharedRead({
  load: providersNow,
  freshFor: PROVIDERS_FRESH,
  limit: PROVIDERS_LIMIT,
  onLate: (names) => console.error(`hive: the providers read did not finish in ${PROVIDERS_LIMIT / 1000} s, still waiting on ${names.join(", ")}`),
});
const providerVersions = new Map();
const latestAgentVersion = createLatestVersions({ runBrew: async (args) => (await shr("brew", args, { timeout: 10000 })).out });
const agentsUpdating = new Set();
const AGENT_UPDATE_TIMEOUT = 300000;
const agentAutoUpdates = createAutoUpdater({
  wanted: async () => !!(await readConfig()).config.autoUpdateAgents,
  providers: () => readProviders(true),
  update: (id) => updateAgent(id),
  log: (line) => console.log(`agents: ${line}`),
});

function realPathOf(path) {
  try { return realpathSync(path); } catch { return path; }
}

function invalidateProviders() {
  providersRead.forget();
  accountCache = { at: 0, list: [] };
}

async function providerRun(bin, args, env = {}) {
  const r = await shr(bin, args, { timeout: 12000, env });
  return r.out || r.error || "";
}

async function providerBinaryPath(id, settings) {
  if (settings.binary) return existsSync(settings.binary) ? settings.binary : "";
  if (id === "claude") {
    const onMachine = claudeOnPath();
    if (onMachine) return onMachine;
    const found = theClaude();
    if (found !== "claude") return found;
  }
  return which(PROVIDERS[id].binary);
}

async function providerVersionOf(id, path) {
  if (!path) return "";
  const kept = providerVersions.get(path);
  if (kept && Date.now() - kept.at < PROVIDER_VERSION_FRESH) return kept.version;
  const r = await shr(path, ["--version"], { timeout: 12000 });
  const version = parseVersion(r.out || r.error);
  providerVersions.set(path, { at: Date.now(), version });
  return version;
}

async function providerAccountsOf(id) {
  const ledger = await readLedger(HIVE_HOME, id).catch(() => ({}));
  if (id === "claude") {
    const list = await readAccounts();
    return list.map((one) => ({ ...one, dir: accountDir(HIVE_HOME, "claude", one.name), spent: ledger[one.name] || null }));
  }
  return readProviderAccounts({ home: HOME, hiveHome: HIVE_HOME, provider: id, run: providerRun, ledger });
}

const readProviders = (force = false) => {
  if (force) accountCache = { at: 0, list: [] };
  return providersRead.read(force);
};

async function providersNow(step) {
  const { config } = await step("the config", readConfig());
  const orders = {};
  const list = await Promise.all(PROVIDER_IDS.map(async (id) => {
    const spec = PROVIDERS[id];
    const settings = providerSettings(config, id);
    const path = await step(`${id} path`, providerBinaryPath(id, settings));
    const plan = updatePlanOf({ id, path, real: path ? realPathOf(path) : "", binary: spec.binary });
    const [version, accounts, order, meta, latest] = await Promise.all([
      step(`${id} version`, providerVersionOf(id, path)),
      path ? step(`${id} accounts`, providerAccountsOf(id)).catch(() => []) : Promise.resolve([]),
      accountOrder(HIVE_HOME, "", id).catch(() => []),
      readAccountMeta(HIVE_HOME, id).catch(() => ({ labels: {}, paused: [] })),
      path && settings.enabled && !plan.bundled ? step(`${id} latest version`, latestAgentVersion(id, plan)).catch(() => "") : Promise.resolve(""),
    ]);
    const paused = new Set(meta.paused || []);
    const enrichedAccounts = accounts.map((one) => ({
      ...one,
      label: meta.labels?.[one.name] || "",
      paused: paused.has(one.name),
      order: order.indexOf(one.name),
    }));
    const seatsRun = id === "claude" && path && theClaude() !== path ? bundledClaudeVersion(builtinClaudePath()) : "";
    orders[id] = order;
    const readiness = providerReadiness({ enabled: settings.enabled, installed: !!path, accounts: enrichedAccounts, label: settings.name });
    return {
      id,
      label: spec.label,
      name: settings.name,
      color: settings.color,
      enabled: settings.enabled,
      installed: !!path,
      path,
      version,
      latest,
      behind: behindOf(version, latest),
      compat: settings.enabled ? agentCompat(id, version, latest) : null,
      canUpdate: !!plan.action,
      updateCommand: plan.command,
      installCommand: installPlanOf({ id, windows: IS_WINDOWS }).command,
      bundled: plan.bundled,
      seatsRun,
      updating: agentsUpdating.has(id),
      autoSaid: agentAutoUpdates.said(id, latest),
      home: providerHomeOf(HOME, id),
      homeEnv: spec.homeEnv,
      oneLogin: oneLoginOnly(id),
      canLogout: spec.logout.length > 0,
      accountsRoot: accountsRoot(HIVE_HOME, id),
      binary: settings.binary,
      args: settings.args,
      env: settings.env,
      login: spec.login.join(" "),
      accounts: enrichedAccounts,
      order,
      ready: readiness.ready,
      why: readiness.why,
      checkedAt: Date.now(),
    };
  }));
  return list;
}

async function updateAgent(id) {
  if (agentsUpdating.has(id)) return { error: `${PROVIDERS[id].label} is already updating` };
  const one = (await readProviders(true)).find((p) => p.id === id);
  if (!one?.path) return { error: `${PROVIDERS[id].label} is not installed on this machine` };
  const plan = updatePlanOf({ id, path: one.path, real: realPathOf(one.path), binary: PROVIDERS[id].binary });
  if (!plan.action) return { error: plan.command ? `the hive could not tell how ${one.label} was installed — run ${plan.command} in a terminal` : `${one.label} comes with the hive and updates with it` };
  agentsUpdating.add(id);
  try {
    const ran = await shr(plan.action.bin, plan.action.args, { timeout: AGENT_UPDATE_TIMEOUT, input: "" });
    providerVersions.delete(one.path);
    if (id === "claude") forgetTheClaude();
    invalidateProviders();
    const after = (await readProviders(true)).find((p) => p.id === id);
    const said = tailOfUpdate(ran.error || ran.out);
    const moved = !!after?.version && after.version !== one.version;
    if (!ran.ok && !moved) return { error: said || `${plan.command} did not finish` };
    return { ok: true, before: one.version, after: after?.version || "", moved, said };
  } finally {
    agentsUpdating.delete(id);
  }
}

async function npmNeedsOwnPrefix(id) {
  if (IS_WINDOWS || !AGENT_INSTALLS[id]?.npm) return false;
  const prefix = (await shr("npm", ["prefix", "-g"], { timeout: 10000 })).out.trim().split("\n").pop() || "";
  const lib = join(prefix, "lib", "node_modules");
  let writable = true;
  try { accessSync(existsSync(lib) ? lib : prefix, fsConstants.W_OK); } catch { writable = false; }
  return needsOwnPrefix({ prefix, writable });
}

async function installAgent(id) {
  const label = PROVIDERS[id].label;
  if (agentsUpdating.has(id)) return { error: `${label} is already installing` };
  agentsUpdating.add(id);
  try {
    const before = (await readProviders(true)).find((p) => p.id === id);
    if (before?.installed && !before.bundled) return { ok: true, after: before.version, said: "" };
    const plan = installPlanOf({ id, windows: IS_WINDOWS, home: HOME, env: process.env, ownPrefix: await npmNeedsOwnPrefix(id) });
    if (!plan.action) return { error: `the hive has no installer for ${label} on this system — install it from its own site` };
    const ran = await shr(plan.action.bin, plan.action.args, { timeout: AGENT_UPDATE_TIMEOUT, input: "" });
    const filled = plan.dirs.filter((dir) => existsSync(dir));
    const widened = pathWith(process.env.PATH, filled, delimiter);
    const reopen = widened !== process.env.PATH;
    process.env.PATH = widened;
    if (id === "claude") forgetTheClaude();
    invalidateProviders();
    const after = (await readProviders(true)).find((p) => p.id === id);
    const said = tailOfUpdate(ran.error || ran.out);
    if (after?.installed && !after.bundled) return { ok: true, after: after.version, said, reopen };
    if (!ran.ok) return { error: said || `${plan.command} did not finish` };
    return { error: `${label} installed, but the hive cannot find ${PROVIDERS[id].binary} yet — quit the hive and open it again` };
  } finally {
    agentsUpdating.delete(id);
  }
}

function kickAgentUpdates() {
  if (SANDBOX || !OWNS_FLEET) return;
  agentAutoUpdates.run().catch(() => {});
}

async function providerReadyOrSay(agent) {
  const one = (await inTime(readProviders(), PROVIDERS_PATIENCE).catch(() => [])).find((p) => p.id === agent);
  if (one && !one.ready) throw new Error(one.why);
}

const AUTH_SESSION = (id) => `hive-auth-${id}`;

function readSignInScreen(raw) {
  const text = String(raw || "").split("\n").map((l) => l.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const url = (text.match(/https?:\/\/[^\s'"<>)]+/g) || []).map((one) => one.replace(/[),.]+$/, "")).pop() || "";
  const code = /(?:code|c[oó]digo)[^\n]*?\b([A-Z0-9]{4}-[A-Z0-9]{4,}|[A-Z0-9]{8,9})\b/i.exec(text)?.[1] || "";
  return { text, url, code };
}

async function providerScreen(id) {
  const session = AUTH_SESSION(id);
  if (NATIVE) {
    if (!nativeRoom().knows(session)) return { open: false, text: "", url: "" };
    return { open: true, ...readSignInScreen(nativeRoom().capture(session, 400)) };
  }
  const [main, alt] = await Promise.all([
    shr(TMUX, ["capture-pane", "-t", session, "-p", "-J"], { timeout: 6000 }),
    shr(TMUX, ["capture-pane", "-t", session, "-p", "-J", "-a"], { timeout: 6000 }),
  ]);
  if (!main.ok && !alt.ok) return { open: false, text: "", url: "" };
  const seen = readSignInScreen(`${main.out}\n${alt.out}`);
  const direct = directSignInUrl(HIVE_HOME, id);
  return { open: true, ...seen, url: direct || seen.url, direct: !!direct };
}

const SIGN_IN_SHOWS_MS = 2500;
const SIGN_IN_DIRECT_MS = 7500;

const TMUX_KEYS = new Set(["Enter", "Escape", "Up", "Down", "Left", "Right", "Tab", "Space", "BSpace", "C-c"]);

const KEY_REFUSED = {
  anthropic: "Anthropic refused this key. Copy it again from the Console",
  vercel: "Vercel refused this key. Copy it again from the AI Gateway page in Vercel",
};

async function keepApiKey(id, name, data) {
  if (id !== "claude") return { error: "only Claude takes an API key here" };
  if (!NAME_OK.test(name) || name === DEFAULT_ACCOUNT) return { error: "a nickname in lowercase letters, numbers and dashes, other than default" };
  const dir = accountDir(HIVE_HOME, id, name);
  const held = readApiLogin(dir);
  if (!held && existsSync(dir)) return { error: `${name} is already a login that signs in. Pick another nickname` };
  let budget;
  try { budget = budgetFrom({ budgetUsd: data.budgetUsd, renewsOn: data.renewsOn }); } catch (no) { return { error: String(no.message || no) }; }
  const key = String(data.key || "").trim() || held?.key || "";
  if (!apiKeyVia(key)) return { error: "that does not look like an API key: one from Anthropic starts with sk-ant-, one from the Vercel AI Gateway starts with vck_" };
  const checked = key === held?.key ? { ok: true, checked: false } : await checkApiKey(key);
  if (!checked.ok) return { error: KEY_REFUSED[checked.via] };
  try {
    shapeProviderAccount(HOME, id, dir);
    writeApiLogin(dir, { key, ...budget });
  } catch (no) {
    return { error: String(no.message || no).slice(0, 160) };
  }
  const room = apiRoom(dir);
  if (room && !room.dry) await noteBack(HIVE_HOME, name, id).catch(() => {});
  accountCache = { at: 0, list: [] };
  limitsReader.invalidate(LIMITS);
  return { ok: true, name, checked: checked.checked, room };
}

async function runProvider(action, data) {
  const id = String(data.provider || "");
  if (!isProvider(id)) return { error: "no agent goes by that name" };
  const spec = PROVIDERS[id];
  const name = String(data.name || "").trim().toLowerCase();

  if (action === "check") return { ok: true, providers: await readProviders(true) };

  if (action === "update") return updateAgent(id);

  if (action === "install") return installAgent(id);

  if (action === "toggle" || action === "settings") {
    const current = await readConfigFile(CONFIG_FILE);
    const held = isPlainObject(current.value?.providers) ? current.value.providers : {};
    const before = providerSettings({ providers: held }, id);
    const next = action === "toggle"
      ? { ...before, enabled: data.enabled !== false }
      : {
        ...before,
        name: typeof data.name === "string" ? data.name.trim() : before.name,
        color: typeof data.color === "string" ? data.color.trim() : before.color,
        binary: typeof data.binary === "string" ? data.binary.trim() : before.binary,
        args: Array.isArray(data.args) ? data.args : before.args,
        env: isPlainObject(data.env) ? data.env : before.env,
      };
    if (next.name === spec.label) next.name = "";
    if (next.color === spec.color) next.color = "";
    const written = await writeConfig({ providers: { ...held, [id]: next } });
    if (written.error) return { error: written.error };
    catalogCache.clear();
    return { ok: true };
  }

  if (action === "order") {
    const kept = await writeOrder(HIVE_HOME, Array.isArray(data.order) ? data.order : [], id);
    return { ok: true, order: kept };
  }

  if (action === "label") {
    if (name !== DEFAULT_ACCOUNT && !NAME_OK.test(name)) return { error: "a name in lowercase, letters, numbers and dashes" };
    let label;
    try { label = cleanAccountLabel(data.label); } catch (no) { return { error: String(no.message || no).slice(0, 160) }; }
    const saved = await writeAccountLabel(HIVE_HOME, name, label, id);
    return { ok: true, name, label: saved };
  }

  if (action === "pause") {
    if (name !== DEFAULT_ACCOUNT && !NAME_OK.test(name)) return { error: "a name in lowercase, letters, numbers and dashes" };
    const paused = data.paused !== false;
    await writeAccountPaused(HIVE_HOME, name, paused, id);
    return { ok: true, name, paused };
  }

  if (action === "sign-out") {
    if (name !== DEFAULT_ACCOUNT && !NAME_OK.test(name)) return { error: "a name in lowercase, letters, numbers and dashes" };
    if (!spec.logout.length) return { error: `${spec.label} has no sign-out command — sign out inside its CLI` };
    const dir = name === DEFAULT_ACCOUNT ? "" : accountDir(HIVE_HOME, id, name);
    if (dir && !existsSync(dir)) return { error: `no ${spec.label} login named ${name}` };
    const logoutBin = id === "claude" ? theClaude() : spec.logout[0];
    const out = await shr(logoutBin, spec.logout.slice(1), { timeout: 20000, env: providerEnv(id, dir) });
    if (!out.ok) return { error: ((out.error || out.out || "sign-out did not finish").split("\n").filter(Boolean).pop() || "sign-out did not finish").slice(0, 160) };
    await noteBack(HIVE_HOME, name, id).catch(() => {});
    accountCache = { at: 0, list: [] };
    limitsReader.invalidate(LIMITS);
    return { ok: true, name };
  }

  if (action === "sign-in") {
    if (!NAME_OK.test(name)) return { error: "a name in lowercase, letters, numbers and dashes" };
    if (!(await hasTmux())) return { error: "this machine has no tmux, and the sign-in runs inside it" };
    let dir = "";
    if (name !== DEFAULT_ACCOUNT) {
      try { dir = shapeProviderAccount(HOME, id, accountDir(HIVE_HOME, id, name)); } catch (no) {
        return { error: String(no.message || no).slice(0, 160) };
      }
    }
    const own = providerEnv(id, dir);
    if (data.replace && spec.logout.length) {
      const logoutBin = id === "claude" ? theClaude() : spec.logout[0];
      await shr(logoutBin, spec.logout.slice(1), { timeout: 20000, env: own }).catch(() => {});
      await noteBack(HIVE_HOME, name, id).catch(() => {});
      accountCache = { at: 0, list: [] };
      limitsReader.invalidate(LIMITS);
    }
    const session = AUTH_SESSION(id);
    rmSync(signInUrlFile(HIVE_HOME, id), { force: true });
    const hiveOpens = !NATIVE && !data.opensItself;
    const env = hiveOpens ? { ...own, ...signInBrowserEnv(HIVE_HOME, id) } : own;
    if (NATIVE) {
      nativeRoom().kill(session);
      const opened = await nativeRoom().open({ name: session, program: spec.login[0], args: spec.login.slice(1), env, cwd: HOME, fallback: HOME });
      if (opened.error) return { error: opened.error };
    } else {
      const login = [id === "claude" ? theClaude() : spec.login[0], ...spec.login.slice(1)];
      const words = [...Object.entries(env).map(([k, v]) => `${k}=${quoted(v)}`), ...login.map(quoted)];
      const command = `cd ${quoted(HOME)}; ${words.join(" ")}; printf '\\n[hive] the sign-in command ended\\n'; sleep 900`;
      await shr(TMUX, ["kill-session", "-t", session], { timeout: 6000 });
      const made = await shr(TMUX, ["new-session", "-d", "-s", session, "-x", "120", "-y", "36", "-c", HOME, command], { timeout: 10000 });
      if (!made.ok) return { error: made.error.split("\n").filter(Boolean).pop() || "tmux would not open the sign-in" };
    }
    const shows = Date.now() + SIGN_IN_SHOWS_MS;
    const until = hiveOpens ? shows + SIGN_IN_DIRECT_MS : shows;
    let screen = null;
    while (Date.now() < until && !(hiveOpens && directSignInUrl(HIVE_HOME, id)) && !screen?.url) {
      await new Promise((done) => setTimeout(done, 250));
      if (Date.now() >= shows) screen = await providerScreen(id);
    }
    return { ok: true, name, dir, ...(await providerScreen(id)) };
  }

  if (action === "screen") return { ok: true, ...(await providerScreen(id)) };

  if (action === "api-key") return keepApiKey(id, name, data);

  if (action === "type") {
    const session = AUTH_SESSION(id);
    const text = String(data.text || "");
    const key = String(data.key || "");
    if (text && /[\x00-\x08\x0b-\x1f]/.test(text)) return { error: "that text has a control character in it" };
    if (key && !TMUX_KEYS.has(key)) return { error: "that key is not one the sign-in takes" };
    if (NATIVE) {
      const pressed = key ? KEY_BYTES[key] : text ? KEY_BYTES.Enter : "";
      await nativeRoom().type(session, `${text}${pressed}`);
    } else {
      if (text) await shr(TMUX, ["send-keys", "-t", session, "-l", text], { timeout: 6000 });
      if (key) await shr(TMUX, ["send-keys", "-t", session, key], { timeout: 6000 });
      else if (text) await shr(TMUX, ["send-keys", "-t", session, "Enter"], { timeout: 6000 });
    }
    await new Promise((done) => setTimeout(done, 1500));
    return { ok: true, ...(await providerScreen(id)) };
  }

  if (action === "close") {
    if (NATIVE) nativeRoom().kill(AUTH_SESSION(id));
    else await shr(TMUX, ["kill-session", "-t", AUTH_SESSION(id)], { timeout: 6000 });
    return { ok: true };
  }

  if (action === "remove") {
    if (!NAME_OK.test(name) || name === DEFAULT_ACCOUNT) return { error: "the login everybody starts with cannot be removed here — sign out of it in the CLI" };
    const dir = accountDir(HIVE_HOME, id, name);
    if (!dir || !existsSync(dir)) return { error: `no ${spec.label} login named ${name}` };
    if (spec.logout.length) await shr(spec.logout[0], spec.logout.slice(1), { timeout: 20000, env: providerEnv(id, dir) }).catch(() => {});
    try { rmSync(dir, { recursive: true, force: true }); } catch (no) { return { error: String(no.message || no).slice(0, 160) }; }
    await noteBack(HIVE_HOME, name, id).catch(() => {});
    await dropAccountMeta(HIVE_HOME, name, id).catch(() => {});
    return { ok: true };
  }

  return { error: `unknown provider action ${action}` };
}

async function runAccount(action, data) {
  const name = String(data.name || "").trim().toLowerCase();
  if (action === "remove") {
    if (!NAME_OK.test(name)) return { error: "unknown account" };
    const dir = accountDirOf(accountsDir(HOME), name);
    if (!dir || !existsSync(dir)) return { error: `no account named ${name}` };
    await shr(theClaude(), ["auth", "logout"], { timeout: 20000, env: { CLAUDE_CONFIG_DIR: dir } });
    try { rmSync(dir, { recursive: true, force: true }); } catch (no) { return { error: String(no.message || no).slice(0, 160) }; }
    accountCache = { at: 0, list: [] };
    return { ok: true };
  }

  if (action === "sign-in") {
    if (!NAME_OK.test(name)) return { error: "a name in lowercase, letters, numbers and dashes" };
    if (!(await hasTmux())) return { error: "this machine has no tmux, and the login runs inside it" };
    let dir = "";
    if (name !== DEFAULT_ACCOUNT) {
      try { dir = shapeAccount(HOME, accountDirOf(accountsDir(HOME), name)); } catch (no) {
        return { error: String(no.message || no).slice(0, 160) };
      }
    }
    if (NATIVE) return nativeLogin(dir);
    const [shell, base] = inBash(OPEN_LOCAL_LOGIN);
    const r = await shr(shell, [...base, "_", dir], { timeout: 70000, cwd: HOME });
    const found = (r.out.match(/https:\/\/\S*claude\S+/g) || []).pop();
    return { ok: true, url: found ? found.replace(/[),.]+$/, "") : "", screen: r.out.split("\n").slice(-6).join("\n") };
  }

  if (action === "code") {
    const code = String(data.code || "").trim();
    if (!/^[A-Za-z0-9._#\-=]{6,500}$/.test(code)) return { error: "that code has a strange character — copy it from the page again" };
    const said = NATIVE ? await nativeLoginCode(code) : await loginCodeInTmux(code);
    if (!/Login successful|Logged in|Successfully/i.test(said)) {
      return { error: (said.split("\n").map((l) => l.trim()).filter(Boolean).pop() || "the login was not confirmed").slice(0, 160) };
    }
    await closeLoginWindow();
    return { ok: true };
  }

  if (action === "close") {
    await closeLoginWindow();
    return { ok: true };
  }

  return { error: "unknown action" };
}

function namesOnTheBoard(exceptJob = "", returning = "") {
  const taken = new Set();
  for (const job of spawning.values()) if (job.name && job.id !== exceptJob) taken.add(job.name);
  for (const seat of fleet.values()) taken.add(seat.name);
  const leftJustNow = (seat) => seat.name === returning && shutSeats.has(seatKey(seat.where, seat.name));
  for (const seat of cache.data?.sessions || []) if (!leftJustNow(seat)) taken.add(seat.name);
  return taken;
}

function freeNameNow(name, exceptJob = "") {
  return freeNameAmong(name, namesOnTheBoard(exceptJob));
}

function freshNameNow(name, exceptJob = "") {
  const taken = namesOnTheBoard(exceptJob);
  for (const lived of namesThatLived(HIVE_HOME)) taken.add(lived);
  return freeNameAmong(name, taken);
}

async function freeName(name, where, exceptJob = "", returning = "") {
  const { used, blind, why } = await namesInUse(where);
  if (blind) throw blindNamingError(where, why);
  for (const taken of namesOnTheBoard(exceptJob, returning)) used.add(taken);
  return freeNameAmong(name, used);
}

const OTHER_AGENTS = new Set(["opencode", "codex", "kimi", "kiro", "cursor", "gemini", "antigravity"]);
const AGENT_BINARY = { kiro: "kiro-cli", cursor: "cursor-agent", antigravity: "agy" };

const OVER_THE_WIRE = 10000;

function onTheHost(text) {
  const ssh = currentSsh();
  return ssh ? ssh.paths(text) : text;
}

async function onTheServer(script, args = [], { timeout, input } = {}) {
  const server = await serverFor();
  if (!server) return { ok: false, out: "", error: cloudDoorTrouble() };
  const said = await server.client.post("/api/run", {
    script: onTheHost(script),
    args: args.map((one) => onTheHost(String(one))),
    ...(input === undefined ? {} : { stdin: Buffer.from(input).toString("base64") }),
    ...(timeout ? { timeoutMs: timeout } : {})
  }, timeout ? { timeoutMs: timeout + OVER_THE_WIRE } : undefined);
  if (!said.ok) return { ok: false, out: "", error: said.error || "the server would not run that" };
  const body = said.body || {};
  return {
    ok: !!body.ok,
    out: Buffer.from(String(body.out || ""), "base64").toString("utf8"),
    error: String(body.err || body.error || "").trim()
  };
}

async function bytesFromServer(script, args = [], { timeout } = {}) {
  const server = await serverFor();
  if (!server) return { ok: false, data: Buffer.alloc(0), error: cloudDoorTrouble() };
  const said = await server.client.post("/api/run", { script: onTheHost(script), args: args.map((one) => onTheHost(String(one))), ...(timeout ? { timeoutMs: timeout } : {}) },
    timeout ? { timeoutMs: timeout + OVER_THE_WIRE } : undefined);
  if (!said.ok) return { ok: false, data: Buffer.alloc(0), error: said.error || "the server would not run that" };
  const body = said.body || {};
  return { ok: !!body.ok, data: Buffer.from(String(body.out || ""), "base64"), error: String(body.err || "").trim() };
}

async function onCloudSeats(how, leaf, payload) {
  const server = await serverFor();
  if (!server) return { ok: false, error: cloudDoorTrouble() };
  const path = `/api/seats${leaf}`;
  const said = how === "GET" ? await server.client.get(path)
    : how === "DELETE" ? await server.client.del(path)
    : await server.client.post(path, payload || {});
  if (said.ok) return { ok: true, body: said.body || {} };
  return { ok: false, error: said.error || `the server would not answer for ${path}` };
}

const SEAT_SETTLE_MS = Number(process.env.HIVE_SEAT_SETTLE_MS || 3000);

const seatSettles = (ms) => new Promise((done) => setTimeout(done, ms));

async function seatInANativeWindow(asked) {
  const spec = seatArgv(asked);
  const seats = nativeRoom();
  const opened = await seats.open({ name: asked.name, program: spec.program, args: spec.args, env: { ...(await hubSeatEnv()), ...spec.env }, cwd: spec.cwd, fallback: HUB });
  if (opened.error) throw new Error(opened.error);
  await seatSettles(SEAT_SETTLE_MS);
  if (!seats.has(asked.name)) {
    const said = seats.capture(asked.name, 40).split("\n").filter(Boolean).slice(-3).join(" · ").slice(0, 300);
    throw new Error(`${asked.agent} closed the window as soon as it opened — the agent did not start${said ? `: ${said}` : ""}`);
  }
}

const SPARE_SESSION = spareSessionOf(LOCAL_SESSION);
const SPARE_ANSWER_MS = 400;
const SPARE_CLOSE_WAIT_MS = 4000;

const spareSession = () => shr(TMUX, ["has-session", "-t", `=${SPARE_SESSION}`], { timeout: 4000 });

async function closeSpare(one) {
  const heard = await oneshot(one.sock, { type: "leave" }, { timeoutMs: SPARE_ANSWER_MS });
  const until = Date.now() + (heard.ok ? SPARE_CLOSE_WAIT_MS : 0);
  while (Date.now() < until && (await spareSession()).ok) await seatSettles(100);
  if ((await spareSession()).ok) await shr(TMUX, ["kill-session", "-t", `=${SPARE_SESSION}`], { timeout: 4000 });
  await rm(one.sock, { force: true }).catch(() => {});
}

async function sweepSpares() {
  if ((await spareSession()).ok) await shr(TMUX, ["kill-session", "-t", `=${SPARE_SESSION}`], { timeout: 4000 });
  await rm(join(HIVE_HOME, "spare"), { recursive: true, force: true }).catch(() => {});
}

const spares = createSpareKeeper({
  open: async ({ cwd, account, model, effort, fast, compactAt, idleMs }) => {
    const id = randomUUID().slice(0, 8);
    const sessionId = randomUUID();
    const command = spareCommand({ hub: cwd, spare: join(ENGINE_DIR, "spare.mjs"), id, sessionId, idleMs: SPARE_IDLE_MS * 2, owner: process.pid, model, effort, fast, compactAt, stateDir: HIVE_HOME, accountDir: account });
    const made = await shr(TMUX, ["new-session", "-d", "-s", SPARE_SESSION, "-c", HOME, "-x", "200", "-y", "50", "-n", SPARE_WINDOW, command], { timeout: 10000 });
    if (!made.ok) throw new Error(made.error.split("\n").filter(Boolean).pop() || "tmux would not open the spare");
    return { id, sessionId, sock: spareSockPath(HIVE_HOME, id) };
  },
  alive: async (one) => (await oneshot(one.sock, { type: "state" }, { timeoutMs: SPARE_ANSWER_MS })).ok === true,
  close: closeSpare,
  log: (line) => console.log(`hive: ${line}`)
});

const batteryIsSaving = batterySaver();

async function strainNow() {
  const [saver, memory] = await Promise.all([batteryIsSaving().catch(() => false), readMemory().catch(() => null)]);
  const heat = memoryHeat(memory);
  return { heat, refused: strainRefusal({ saver, heat }) };
}

const spareDriver = () => process.env.HIVE_DRIVER || join(ENGINE_DIR, driverFileFor("claude"));

const spareRefused = (asked) => spareRefusal({ allowed: spareAllowed(process.env, readHiveEnvConfig()), native: NATIVE, rex: !!rexMux, asked });

async function warmASpare(asked) {
  if (asked.drop === true) {
    await spares.drop("the new chat screen was closed");
    return { ok: true };
  }
  const ask = spares.asked();
  const { heat, refused } = await strainNow();
  const why = spareRefused(asked) || refused;
  if (why) {
    await spares.drop(why);
    return { ok: false, why };
  }
  const { model = "", effort = "", project = "", tree = "" } = asked;
  assertSpawnArgs({ model, account: asked.account, effort, project });
  const login = await loginForNewChat(HIVE_HOME, asked.account, "claude", Date.now(), signedOutLogins("claude"));
  const account = login ? accountDir(HIVE_HOME, "claude", login) : "";
  if (readApiLogin(account)) {
    await spares.drop("the login is an API key");
    return { ok: false, why: "the login is an API key" };
  }
  if (account) { try { shapeProviderAccount(HOME, "claude", account); } catch {} }
  const { cwd } = await seatFolder({ hub: HUB, name: "", project, tree, owner: DEV, git: gitIn });
  const compactAt = await autocompactNow();
  await hubEnvIntoTmux();
  return spares.want({ ask, fit: spareFit({ driver: spareDriver(), cwd, account: login, compactAt, envRevision: tmuxEnvRevision }), idleMs: idleFor(heat), cwd, account, model, effort, fast: asked.fast === true, compactAt });
}

async function dropTheSpareUnderStrain() {
  if (!spares.holding()) return;
  const { refused } = await strainNow();
  if (refused) await spares.drop(refused);
}

async function spareBecomes(spare, asked) {
  const { args, env } = seatArgv(asked);
  const moved = await shr(TMUX, ["rename-window", "-t", `=${SPARE_SESSION}:=${SPARE_WINDOW}`, asked.name, ";", "move-window", "-s", `=${SPARE_SESSION}:=${asked.name}`, "-t", `${LOCAL_SESSION}:`], { timeout: 8000 });
  const said = moved.ok ? await oneshot(spare.sock, { type: "claim", argv: args, env, title: spareTitle({ driver: asked.driver, name: asked.name, stateDir: HIVE_HOME }) }, { timeoutMs: 1000 }) : { ok: false, error: moved.error };
  if (said.ok) return true;
  console.log(`hive: the spare did not become ${asked.name}: ${said.error}`);
  await shr(TMUX, ["kill-window", "-t", `${LOCAL_SESSION}:=${asked.name}`], { timeout: 4000 });
  await spares.giveBack(spare);
  return false;
}

async function seatInATmuxWindow({ name, model, effort, fast = false, prompt, images = [], account, sessionId, resumeId, cwd = HUB, structured, agent, compactAt, anon = false, spare = null }) {
  if (name === "hub") throw new Error(`"${name}" is a window this session already keeps — a seat with that name cannot be peeked, said to or killed. Pick another.`);
  if (agent !== "claude" && !NATIVE) {
    const binary = AGENT_BINARY[agent] || agent;
    const there = await shr(...inBash(`command -v ${quoted(binary)}`), { timeout: 8000 });
    if (!there.ok) throw new Error(`${binary} is not installed on this machine`);
  }
  let held = "";
  if (account) {
    held = accountDir(HIVE_HOME, agent, account);
    try { shapeProviderAccount(HOME, agent, held); } catch {}
  }
  let promptFile = "";
  const shots = structured ? images : [];
  const said = structured ? prompt : inlineImageMarks(prompt, images);
  if (said || shots.length) {
    promptFile = join(HUB, ".hive/prompts", `${name}.md`);
    await mkdir(dirname(promptFile), { recursive: true });
    await writeFile(promptFile, said);
    if (shots.length) await writeFile(missionImagesFile(promptFile), JSON.stringify(shots));
    else await unlink(missionImagesFile(promptFile)).catch(() => {});
  }
  const asked = {
    hub: cwd,
    name,
    agent,
    model,
    effort,
    fast,
    sessionId,
    resumeId,
    structured,
    compactAt,
    promptFile,
    stateDir: HIVE_HOME,
    accountDir: held,
    remoteControl: !anon && process.env.HIVE_REMOTE_CONTROL !== "0",
    anonymous: anon,
    driver: structured ? (process.env.HIVE_DRIVER || join(ENGINE_DIR, driverFileFor(agent))) : ""
  };
  const hubFile = agent === "claude" && !structured && !anon ? hubSettingsFile(cwd, HUB, HIVE_HOME) : "";
  if (hubFile) Object.assign(asked, { settingsFile: hubFile, addDir: HUB });
  if (NATIVE) return seatInANativeWindow(asked);
  const command = seatCommand(asked);
  const fresh = await shr(TMUX, ["new-session", "-d", "-s", LOCAL_SESSION, "-c", HOME, "-n", "hub", "sleep 999999"], { timeout: 10000 });
  if (fresh.ok) await shr(TMUX, ["set-option", "-t", LOCAL_SESSION, "history-limit", "20000"], { timeout: 8000 });
  await shr(TMUX, ["set-option", "-t", LOCAL_SESSION, "default-size", "200x50"], { timeout: 8000 });
  /* the pod refuses a name it already runs; this side never did, and tmux opens the second
     window without a word. The two then answer no target at all — the seat cannot be closed,
     said to or read — so the refusal lives on both sides now. */
  const here = await shr(TMUX, ["list-windows", "-t", LOCAL_SESSION, "-F", "#{window_name}"], { timeout: 8000 });
  if (here.ok && here.out.split("\n").map((line) => line.trim()).includes(name)) {
    if (spare) void spares.giveBack(spare);
    throw new Error(`"${name}" is already a seat here — a second window with that name would share its mailbox`);
  }
  if (!spare || !(await spareBecomes(spare, asked))) {
    if (spare) asked.sessionId = randomUUID();
    const made = await shr(TMUX, ["new-window", "-t", `${LOCAL_SESSION}:`, "-n", name, spare ? seatCommand(asked) : command], { timeout: 30000 });
    if (!made.ok) throw new Error(made.error.split("\n").filter(Boolean).pop() || "tmux would not open the window");
  }
  await shr(TMUX, ["set-window-option", "-t", `${LOCAL_SESSION}:=${name}`, "window-size", "manual"], { timeout: 8000 });
  await shr(TMUX, ["resize-window", "-t", `${LOCAL_SESSION}:=${name}`, "-x", "200", "-y", "50"], { timeout: 8000 });
  await seatSettles(SEAT_SETTLE_MS);
  const windows = await shr(TMUX, ["list-windows", "-t", LOCAL_SESSION, "-F", "#{window_name}"], { timeout: 8000 });
  if (windows.ok && !windows.out.split("\n").map((line) => line.trim()).includes(name)) {
    throw new Error(`${agent} closed the window as soon as it opened — the agent did not start`);
  }
  return asked.sessionId;
}

const gitIn = (dir, args, timeout = 8000) => shr("git", ["-C", dir, ...args], { timeout });

async function newChat({ name, prompt, images = [], where = "local", model = "", repo = "", branch = "", account = "", structured = false, agent = "", effort = "", fast = false, anon = false, project = "", base = "", worktree = false, tree = "", folder = "", by = "" }) {
  if (anon && (where === "cloud" || !structured || (agent && agent !== "claude"))) throw new Error("an anonymous chat is a native claude chat on this machine");
  assertSpawnArgs({ name, model, repo, branch, account, agent, effort, project, base });
  const askedFolder = hostFolderOf(where === "cloud" ? folder : "");
  if (!askedFolder.ok) throw new Error(askedFolder.error);
  const hostSeen = where === "cloud" ? currentSsh()?.status() || null : null;
  const eng = OTHER_AGENTS.has(agent) ? agent : "claude";
  if (where !== "cloud") await providerReadyOrSay(eng);
  if (where !== "cloud") account = await loginForNewChat(HIVE_HOME, account, eng, Date.now(), signedOutLogins(eng));
  if (model) chosenModels.set(name, model);
  let sessionId = randomUUID();
  const compactAt = await autocompactNow();
  if (where !== "cloud" && !(await hasTmux())) {
    throw new Error("this machine has no tmux, and a local worker lives inside it — create it on the pod (cloud) or install tmux");
  }
  if (where !== "cloud") {
    await hubEnvIntoTmux();
  }
  const placed = anon || where === "cloud" ? null : await seatFolder({ hub: HUB, name, project, base, worktree: !!worktree, tree, owner: DEV, git: gitIn });
  let seatCwd = anon ? await mkdtemp(join(anonTempRoot(), ANON_DIR_PREFIX)) : placed?.cwd || HUB;
  const anonWindow = anon ? { cwd: seatCwd, anon: true } : { cwd: seatCwd };
  let replaced = "";
  const side = where === "cloud" ? "cloud" : "local";
  newborn.set(seatKey(side, name), { name, where: side, kind: structured ? "structured" : "chat", agent: eng, model: model || "", account: account || "", at: Date.now(), ...(anon ? { anon: true, cwd: seatCwd } : placed ? { cwd: seatCwd } : {}) });
  try {
    if (where === "cloud") {
      const opened = await onCloudSeats("POST", "", {
        name,
        ...placeOnHost({ ssh: !!hostSeen, folder: askedFolder.folder, repo, branch, kept: hostSeen ? hostBook.folderOf(currentHost()) : "", home: hostSeen?.home || "", hub: !!hostSeen?.hub, hubRepo: cloudRepoOfTheHub(HUB, HUB_FOLDER) }),
        model,
        effort,
        prompt: prompt || "",
        images,
        sessionId,
        structured,
        agent: eng,
        compactAt,
        remoteControl: process.env.HIVE_REMOTE_CONTROL !== "0"
      });
      if (!opened.ok) throw new Error(opened.error.split("\n").slice(-2).join(" ").slice(0, 200) || "the server would not open the seat");
      seatCwd = String(opened.body.cwd || "");
      replaced = String(opened.body.replaced || "");
    } else {
      const spare = spareRefused({ agent: eng, structured, anon, worktree, tree, by }) ? null : await spares.take(spareFit({ driver: spareDriver(), cwd: seatCwd, account, compactAt, envRevision: tmuxEnvRevision }));
      if (spare) sessionId = spare.sessionId;
      const opened = await seatInATmuxWindow({ name, model, effort, fast: fast === true, prompt, images, account, sessionId, structured, agent: eng, compactAt, ...anonWindow, spare });
      sessionId = opened || sessionId;
    }
  } catch (e) {
    newborn.delete(seatKey(side, name));
    if (anon) await eraseAnonymousSeat({ name, anon: true, cwd: seatCwd });
    await dropMadeFolder(placed, gitIn).catch(() => {});
    throw e;
  } finally {
    invalidateFleetCache();
    podCache.at = 0;
  }
  rememberSeat({
    name,
    where: side,
    id: sessionId,
    kind: structured ? "structured" : "chat",
    agent: eng,
    cwd: seatCwd,
    model: model || "",
    account: account || "",
    at: Date.now(),
    ...(anon ? { anon: true } : {})
  });
  if (!structured && eng === "claude") await bindSeatSession(name, where, sessionId, replaced);
}

async function bindSeatSession(name, where, id, replaced = "") {
  try {
    const leaving = where === "cloud" ? replaced : await seatSessionId(name, where);
    if (where !== "cloud") {
      await mkdir(join(HIVE_HOME, "sessions"), { recursive: true });
      await writeFile(join(HIVE_HOME, "sessions", `${name}.json`), JSON.stringify({ session_id: id }, null, 2));
    }
    const key = titleKey(name, where);
    const saved = titles.get(key) || {};
    const kept = saved.title || name;
    if (leaving && leaving !== id) await stampOnTranscript(leaving, kept, where);
    titles.set(key, { ...saved, stampAt: 0 });
  } catch {}
}

const saidLast = (text) => String(text || "").trim().split("\n").map((l) => l.trim()).filter((l) => l && !/^E\d{4} |memcache\.go|Unhandled Error/.test(l)).pop() || "the cluster did not answer";

async function twice(step) {
  const first = await step();
  if (first.ok) return first;
  await new Promise((r) => setTimeout(r, 2500));
  return step();
}

async function ensurePodServer(onStep = () => {}) {
  onStep("checking the box carries the engine");
  const seen = await twice(() => onTheServer('test -f "${HIVE_SERVER_DIR:?}/engine/driver.mjs" && echo ok', [], { timeout: 15000 }));
  if (!seen.ok) throw new Error(`that machine is not answering from here right now (${saidLast(seen.error)}) — check the link and try again`);
  if (seen.out.trim() !== "ok") throw new Error(`that machine is running an image from before the engine shipped inside it — restart it so it comes back on the current one`);
  await ensurePeerTools("cloud");
}

async function ensurePeerTools(where) {
  if (where === "cloud") {
    const found = (await onTheServer(PEER_MODULE_PROBE, [], { timeout: 15000 })).out;
    const peer = String(found || "").trim();
    if (!peer) return;
    const there = peerToolsCommand({ node: "node", peer });
    await onTheServer(there, [], { timeout: 20000 }).catch(() => {});
    return;
  }
  const here = peerToolsCommand({ node: process.execPath, peer: peerEntry({ here: join(SERVER_DIR, "engine") }), home: HIVE_HOME });
  await sh(...viaBash("bash", ["-c", here]), { timeout: 20000 }).catch(() => {});
}

const spawning = new Map();
let jobCount = 0;

function firstLine(text) {
  return pastHandles(text).split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 120) || "";
}

function openJob(body) {
  const id = `n${++jobCount}`;
  const anon = body.anon === true && body.where !== "cloud";
  const where = body.where === "cloud" ? "cloud" : "local";
  const host = where === "cloud" ? currentHost() : "";
  if (host) {
    activateHost(host);
    hostBook.touch(host);
  }
  const sleeping = where === "cloud" && CLOUD && !!podCache.at && !(podCache.ups?.[host] ?? podCache.up);
  const named = anon ? `anon-${randomUUID().slice(0, 6)}` : slug(body.name);
  const job = {
    id,
    anon,
    name: named ? freeNameNow(named) : freshNameNow(nameFromMission(body.prompt)),
    where,
    host,
    mission: anon ? "" : firstLine(body.prompt),
    model: String(body.model || ""),
    repo: String(body.repo || ""),
    by: String(body.by || "").trim().toLowerCase(),
    step: sleeping ? "waking the pod" : "starting",
    /* freeNameNow already stepped aside from every name this app knows, but knowing is not
       the same as asking: a seat opened from another machine, or a rail one poll behind,
       still holds a name this side believes free. Until freeName asks the machine that will
       run the seat, the name is what the tile shows and never what it addresses. */
    settled: false,
    titleLater: !named && !String(body.title || "").trim(),
    error: "",
    at: Date.now()
  };
  spawning.set(id, job);
  invalidateFleetCache();
  return job;
}

async function pushMissionAsset(local) {
  if (!existsSync(local)) return "";
  const remote = `/workspace/hive/assets/${local.split("/").pop()}`;
  const put = await cloudReach.putFile(remote, await readFile(local));
  return put.error ? "" : put.path || remote;
}

async function pushMissionAssets(prompt, images = []) {
  const dir = join(HUB, ".hive/assets");
  const rx = new RegExp(dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/([\\w.-]+\\.\\w+)", "g");
  let out = prompt;
  for (const m of prompt.matchAll(rx)) {
    const remote = await pushMissionAsset(m[0]);
    if (remote) out = out.split(m[0]).join(remote);
  }
  const carried = [];
  for (const one of images) {
    const remote = one.startsWith(onTheHost("/workspace/")) ? one : await pushMissionAsset(one);
    carried.push(remote || one);
  }
  return { prompt: out, images: carried };
}

async function seedStatus(name, title, where) {
  if (where === "cloud") return;
  const line = String(title || "").replace(/\s+/g, " ").trim().slice(0, 60);
  try {
    const dir = join(HUB, ".hive/status");
    await mkdir(dir, { recursive: true });
    const file = join(dir, `${name}.md`);
    if (!line) await unlink(file).catch(() => {});
    else await writeFile(file, `title: ${line}\n`, "utf8");
  } catch {}
}

const SEAT_ON_BOARD_TRIES = 8;
const SEAT_ON_BOARD_WAIT_MS = 1500;

async function seatOnTheBoard(name, where) {
  for (let tries = 0; tries < SEAT_ON_BOARD_TRIES; tries++) {
    invalidateFleetCache();
    const { sessions } = await collect();
    const found = sessions.find((x) => x.name === name && x.where === where);
    if (found) return found;
    await new Promise((r) => setTimeout(r, SEAT_ON_BOARD_WAIT_MS));
  }
  return null;
}

async function titleTheSeat(name, where, title, { over = false } = {}) {
  const line = cleanTitle(title);
  if (!line || !isSeatName(name)) return false;
  const found = await seatOnTheBoard(name, where);
  if (!found) { console.log(`hive: seat ${name} never showed up on the board, so its title stays`); return false; }
  if (!over && found.title && found.title !== name) { console.log(`hive: seat ${name} already reads "${found.title}" — the background name is not used`); return false; }
  if (found.structured) {
    const cmd = { type: "control", op: "setTitle", title: line };
    const said = where === "cloud"
      ? await podCmd(name, cmd).catch(() => null)
      : bridge ? await bridge.oneshot(join(HIVE_HOME, "sock", `${name}.sock`), cmd).catch(() => null) : null;
    invalidateFleetCache();
    return !!said?.ok;
  }
  if (where === "cloud") return false;
  const dir = join(HUB, ".hive/status");
  const file = join(dir, `${name}.md`);
  let had = "";
  try { had = await readFile(file, "utf8"); } catch {}
  if (!over && /^title:\s*\S/im.test(had)) return false;
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(file, `title: ${line}\n${had.replace(/^title:.*\n?/im, "")}`, "utf8");
  } catch { return false; }
  invalidateFleetCache();
  return true;
}

/* the same single ask the seat always got at spawn, only no longer in the way:
   the seat is up and working while it runs, and its answer lands as the title
   the rail shows until the seat, or a hand, names it better. An answer that
   fell back to the mission's own first words says nothing the slug does not. */
const namingNow = new Set();

const NAME_TRIES = 2;

/* a title the model marked as still unsure, or never gave (a spent account answers nothing),
   gets one more look, with the first answer in hand, once that first turn is over — never
   again after that, and never over a hand's name. */
const refineLater = new Map();
const retitlingNow = new Set();

async function titleInstructionsOf(project) {
  const { config } = await readConfig().catch(() => ({ config: {} }));
  return titleInstructionsFor(config.titleInstructions, project || HUB_FOLDER);
}

function projectOfSeat(name, where) {
  return projectOfChat((cache.data?.sessions || []).find((one) => one.name === name && one.where === where));
}

async function titleWritersFor(agent) {
  const chosen = (await readConfig().catch(() => null))?.config?.textWriter || "";
  return chosen && chosen !== agent ? [chosen, agent] : [agent];
}

async function guessedTitle(prompt, agent, project) {
  const [links, instructions, writers] = await Promise.all([linkedTitleContext(prompt), titleInstructionsOf(project), titleWritersFor(agent)]);
  for (let tries = 0; tries < NAME_TRIES; tries++) {
    const said = await askTitle({ message: prompt, agent: writers[Math.min(tries, writers.length - 1)], links, instructions }).catch(() => null);
    if (said?.title) return said;
  }
  return { title: "", needsRefinement: false };
}

function titleInTheBackground(name, where, prompt, agent, project = "") {
  guessedTitle(prompt, agent, project).then(async (said) => {
    const guess = said.title;
    const title = guess || cleanTitle(titleFallback(pastHandles(prompt)));
    if (!guess) console.log(`hive: the model gave seat ${name} no title of its own — its first words hold the seat until the first turn is over`);
    const landed = await titleTheSeat(name, where, title);
    if (landed) console.log(`hive: seat ${name} now reads "${title}"`);
    if (landed && (!guess || said.needsRefinement)) refineLater.set(seatKey(where, name), { agent, title: cleanTitle(title), prompt });
  }).catch((wrong) => console.log(`hive: naming seat ${name} in the background failed: ${String(wrong?.message || wrong)}`))
    .finally(() => { namingNow.delete(seatKey(where, name)); invalidateFleetCache(); });
}

async function chatSoFar(name, where, prompt = "") {
  let raw = "";
  if (where !== "cloud") {
    const file = join(HIVE_HOME, "events", `${name}.ndjson`);
    const [head, tail] = await Promise.all([headOfFile(file, 65536), eventsTail(file, 262144)]);
    raw = `${head}\n${tail}`;
  }
  const said = titleMessagesOf(raw);
  if (!said.length && prompt) said.push({ role: "user", text: prompt });
  return said;
}

async function retitle(name, where, { previousTitle, agent = "claude", prompt = "" }) {
  if (anonymousSeat(where, name)) return "";
  const key = seatKey(where, name);
  if (retitlingNow.has(key)) return "";
  retitlingNow.add(key);
  invalidateFleetCache();
  try {
    const said = await chatSoFar(name, where, prompt);
    const message = formatTitleContext(said);
    if (!message) return "";
    const [links, instructions] = await Promise.all([
      linkedTitleContext(said.filter((one) => one.role === "user").map((one) => one.text).join("\n")),
      titleInstructionsOf(projectOfSeat(name, where))
    ]);
    let fresh = { title: "" };
    for (const writer of await titleWritersFor(agent)) {
      fresh = await askTitle({ message, previousTitle, agent: writer, links, instructions }).catch(() => ({ title: "" }));
      if (fresh.title) break;
    }
    if (!fresh.title || fresh.title === previousTitle) return "";
    return (await titleTheSeat(name, where, fresh.title, { over: true })) ? fresh.title : "";
  } finally {
    retitlingNow.delete(key);
    invalidateFleetCache();
  }
}

function maybeRefineTitle(name, where, info, label, mine) {
  const key = seatKey(where, name);
  const asked = refineLater.get(key);
  if (!asked || !info?.finish || info.working || info.pending) return;
  refineLater.delete(key);
  if (mine || label !== asked.title) return;
  retitle(name, where, { previousTitle: label, agent: asked.agent, prompt: asked.prompt })
    .then((title) => { if (title) console.log(`hive: seat ${name} was refined to "${title}"`); })
    .catch((wrong) => console.log(`hive: refining the title of ${name} failed: ${String(wrong?.message || wrong)}`));
}

const guessingNext = new Set();

const NEXT_PROMPT_WAIT_MS = 60000;

async function guessNextPrompt(name, where) {
  if (!(await readConfig()).config.promptSuggestions) return { text: "", skipped: "off" };
  const seat = seatRecord(where, name);
  const agent = seat?.agent || "claude";
  const skipped = nextPromptSkip({ where, agent, anon: anonymousSeat(where, name), structured: structuredSeat(where, name) });
  if (skipped) return { text: "", skipped };
  const key = seatKey(where, name);
  if (guessingNext.has(key)) return { text: "", skipped: "busy" };
  guessingNext.add(key);
  let dir = "";
  try {
    dir = await mkdtemp(join(tmpdir(), "hive-next-"));
    const prompt = buildNextPromptAsk(await chatSoFar(name, where));
    if (!prompt) return { text: "", skipped: "empty" };
    const ask = namerCommand({ agent, prompt, outFile: join(dir, "answer.txt"), claude: theClaude(), engineDir: ENGINE_DIR });
    const out = await sh(...viaBash(ask.exe, ask.args), { timeout: NEXT_PROMPT_WAIT_MS, cwd: dir, own: true, input: "" });
    const answer = ask.answerIn ? await readFile(ask.answerIn, "utf8").catch(() => "") : out;
    return { text: nextPromptFromAnswer(ask.pick ? ask.pick(answer) : answer) };
  } finally {
    guessingNext.delete(key);
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function regenerateSeatTitle(name, where, { keepHand = false } = {}) {
  if (keepHand && myTitle(name, where)) return { ok: false, held: true, error: "the person named this chat by hand, so its title stays theirs; ask them before changing it" };
  const seat = seatRecord(where, name);
  const { sessions } = await collect();
  const found = sessions.find((one) => one.name === name && one.where === where);
  if (!found) return { ok: false, error: "no such chat" };
  const title = await retitle(name, where, { previousTitle: found.title || name, agent: seat?.agent || found.agent || "claude", prompt: found.description || "" });
  if (title && myTitle(name, where)) renameSeat(name, where, "");
  return { ok: true, title: title || found.title || name };
}

async function runAnonymousJob(job, body) {
  try {
    job.name = await freeName(job.name, "local", job.id);
    job.settled = true;
    invalidateFleetCache();
    await newChat({ ...body, name: job.name, prompt: String(body.prompt || "").trim(), where: "local", anon: true });
    job.step = "up";
  } catch (e) {
    job.step = "failed";
    job.error = String(e.message || e);
  }
  job.at = Date.now();
  invalidateFleetCache();
}

const routerKey = routerKeyHolder({
  written: () => keyAsWritten({ hub: HUB }),
  resolve: (raw) => readVaultValue(raw, { gateway: routerKeyThroughGateway }),
  fromCloud: async () => keyFromAws({
    run: (cmd, args) => runAws(cmd, args),
    profiles: awsProfilesOf({ envText: await readFile(join(HUB, ".env"), "utf8").catch(() => ""), hiveProfile: AWS_PROFILE || "" })
  })
});

async function askRouterModel(asked) {
  if (!asked.key) return { error: routerKey.why() || "no router key" };
  const said = await askJev(asked);
  if (/^HTTP 40[13]$/.test(said.error || "")) routerKey.forget();
  return said;
}

const ROUTER_KEY_WARMUP_MS = 15000;
setTimeout(() => routerKey.now(), ROUTER_KEY_WARMUP_MS).unref?.();

async function routerKeyThroughGateway(ref) {
  const env = readEnvFile(await readFile(join(HUB, ".env"), "utf8").catch(() => ""));
  const read = vaultThroughGateway({
    port: Number(process.env.HIVE_MCP_GATEWAY_PORT || DEFAULT_GATEWAY_PORT),
    token: valueFor("HIVE_MCP_GATEWAY_TOKEN", { env, hub: HUB }).value
  });
  return read(ref);
}

async function routingOn() {
  return (await readConfig()).config.routing !== false;
}

async function teamRouter() {
  if (!HUB) return {};
  return hubRouterOf(await readFile(join(HUB, MANIFEST_FILE), "utf8").catch(() => null));
}

async function routerNow() {
  return routerFrom((await readConfig()).config, { team: await teamRouter() });
}

async function routedSpawn(name, body, mission) {
  const by = String(body.by || "").trim();
  if (!by) return body;
  if (String(body.effort || "").trim()) pinRoute(HIVE_HOME, name, `${by} set the effort to ${String(body.effort).trim()}`);
  try {
    const decision = await routeSpawn({ mission, model: body.model, agent: String(body.agent || "").trim().toLowerCase(), on: await routingOn(), key: routerKey.now(), ask: askRouterModel, router: await routerNow() });
    if (decision.source !== "skipped") noteRoute(HIVE_HOME, name, "spawn", decision);
    return decision.source === "router" && decision.model ? { ...body, model: decision.model } : body;
  } catch {
    return body;
  }
}

async function runJob(job, body, { named = () => {} } = {}) {
  if (job.anon) return runAnonymousJob(job, body);
  try {
    let prompt = String(body.prompt || "").trim();
    const opened = await extensions.opening({ body, prompt });
    if (opened.changed) {
      prompt = opened.prompt;
      body = opened.body;
      if (opened.name && !slug(body.name)) job.name = freshNameNow(opened.name, job.id);
      if (String(body.title || "").trim()) job.titleLater = false;
      job.mission = firstLine(prompt);
      invalidateFleetCache();
    }
    if (job.where === "cloud") {
      const woke = await wakeAndWait((step) => { job.step = step; invalidateFleetCache(); });
      if (!woke.ok) throw new Error(woke.error);
      if (woke.woke) {
        job.step = "starting";
        invalidateFleetCache();
        await fleetTick();
      }
    }
    if (!job.name) job.name = freshNameNow(nameFromMission(prompt) || `chat-${Date.now().toString().slice(-4)}`, job.id);
    job.name = await freeName(job.name, job.where, job.id);
    job.settled = true;
    if (job.where === "cloud") seatHosts.set(job.name, job.host || "");
    else named({ name: job.name, title: String(body.title || "").trim() || job.mission });
    invalidateFleetCache();
    if (job.titleLater && prompt) {
      namingNow.add(seatKey(job.where, job.name));
      titleInTheBackground(job.name, job.where, prompt, body.agent, String(body.repo || "").split("/").filter(Boolean).pop() || "");
    }
    await seedStatus(job.name, body.title, job.where);
    const by = String(body.by || "").trim().toLowerCase();
    forgetOldKin(HIVE_HOME, job.name);
    const errand = String(body.errand || "").trim() || (by ? errandOf(readErrands(HIVE_HOME), by) : "");
    if (errand || by) noteErrand(HIVE_HOME, { seat: job.name, errand, asked: String(body.prompt || ""), at: Date.now(), race: body.race?.of || 0, by });
    if (job.where === "local" && (by || body.ceiling)) writeCeiling(HIVE_HOME, job.name, narrowest(by ? readCeiling(HIVE_HOME, by) : "full", body.ceiling));
    invalidateFleetCache();
    if (job.where === "cloud" && body.structured) {
      /* `reachable` asks the cluster whether the cluster is there, which is not
         the question: what has to be reachable is the server, and ensurePodServer
         below proves that by running something inside it. Keep the cheap cluster
         check as the fast path, and let a box that opens its own door through —
         otherwise a machine with no kubeconfig is turned away from a server it
         is already talking to. */
      const reach = currentSsh() ? { ok: true } : await powerSwitch("reachable");
      if (!reach.ok && !(await doorSaysUp())) throw new Error("the cluster is not answering from this machine right now — the link to AWS is flapping; try again in a moment");
      await ensurePodServer((step) => { job.step = step; invalidateFleetCache(); });
      job.step = "starting";
      invalidateFleetCache();
    }
    body = await routedSpawn(job.name, body, prompt);
    let images = Array.isArray(body.images) ? body.images.filter((one) => typeof one === "string") : [];
    if (job.where === "cloud" && (prompt || images.length)) {
      const pushed = await pushMissionAssets(prompt, images);
      prompt = pushed.prompt;
      images = pushed.images;
    }
    await newChat({ ...body, name: job.name, prompt, images, where: job.where });
    job.step = "up";
    job.at = Date.now();
  } catch (e) {
    namingNow.delete(seatKey(job.where, job.name));
    job.step = "failed";
    job.error = String(e.message || e);
    job.at = Date.now();
    invalidateFleetCache();
  }
}

const BUNDLED_EXTRACTOR = join(HERE, "usage/extract-metrics.mjs");

function usageExtractor() {
  return [
    process.env.HIVE_USAGE_EXTRACTOR,
    readHiveEnvConfig().HIVE_USAGE_EXTRACTOR,
    BUNDLED_EXTRACTOR,
    REPO && join(REPO, "app/usage/extract-metrics.mjs"),
    join(HUB, REPO_FOLDER, "app/usage/extract-metrics.mjs")
  ].filter(Boolean).find((c) => existsSync(c)) || BUNDLED_EXTRACTOR;
}
let usageCache = { at: 0, data: null, running: false, error: "" };

const PLAN_BEAT = 5 * 60 * 1000;
const PLAN_FLOOR = 15000;
const plans = createPlanMemory();
const LIMITS = "limits";
const limitsReader = createStaleWhileRefresh({ freshFor: PLAN_BEAT, load: readLimitsNow });

async function markSpentAccounts(rows, provider = "claude") {
  const ledger = await readLedger(HIVE_HOME, provider).catch(() => ({}));
  for (const one of dryAccounts(rows)) {
    if (ledger[one.account]?.until === one.until) continue;
    await noteSpent(HIVE_HOME, one.account, { until: one.until, why: "spent", says: one.says, provider }).catch(() => {});
  }
  for (const account of revivedAccounts(rows, ledger)) await noteBack(HIVE_HOME, account, provider).catch(() => {});
}

async function codexLimitsNow() {
  const codex = await signedProvider("codex");
  if (!codex) return [];
  const signed = codex.signed.map((one) => ({ name: one.name, env: providerEnv("codex", one.dir) }));
  const rows = await codexLimitsPerAccount({ accounts: signed, rpc: catalogRpc });
  await markSpentAccounts(rows, "codex").catch(() => {});
  return rows;
}

async function signedProvider(id) {
  const found = (await readProviders().catch(() => [])).find((one) => one.id === id);
  if (!found?.installed || !found.enabled) return null;
  const signed = found.accounts.filter((one) => one.loggedIn);
  return signed.length ? { ...found, signed } : null;
}

function kimiRootOf(dir) {
  return dir ? providerEnvDir("kimi", dir) : providerHomeOf(HOME, "kimi");
}

function kimiRegionOf(root) {
  try { return readFileSync(join(root, "region"), "utf8").trim(); } catch { return ""; }
}

async function kimiLimitsNow() {
  const kimi = await signedProvider("kimi");
  if (!kimi) return [];
  const accounts = kimi.signed.map((one) => {
    const root = kimiRootOf(one.dir);
    return { name: one.name, root, region: kimiRegionOf(root) };
  });
  const rows = await kimiLimitsPerAccount({ accounts, storeFor: (root) => kimiFileStore(root, { fs: { readFileSync, writeFileSync, renameSync, unlinkSync, mkdirSync, statSync, rmSync } }), waiting: (account) => plans.waiting("kimi", account) });
  await markSpentAccounts(rows, "kimi").catch(() => {});
  return rows;
}

async function kiroLimitsNow() {
  const kiro = await signedProvider("kiro");
  if (!kiro) return [];
  const accounts = kiro.signed.map((one) => ({ name: one.name, env: providerEnv("kiro", one.dir) }));
  const run = (args, env) => new Promise((resolve) => {
    execFile(kiro.path, args, { timeout: 30000, cwd: HIVE_HOME, env: { ...process.env, ...env } }, (err, stdout, stderr) => resolve(`${stdout || ""}\n${stderr || ""}${err && !stdout && !stderr ? err.message : ""}`));
  });
  const rows = await kiroLimitsPerAccount({ accounts, run });
  await markSpentAccounts(rows, "kiro").catch(() => {});
  return rows;
}

async function antigravityLimitsNow() {
  const agy = await signedProvider("antigravity");
  if (!agy) return [];
  const accounts = agy.signed.map((one) => ({ name: one.name, env: providerEnv("antigravity", one.dir) }));
  const run = (args, env) => new Promise((resolve) => {
    execFile(agy.path, args, { timeout: 30000, cwd: HIVE_HOME, env: { ...process.env, ...env } }, (err, stdout, stderr) => resolve(`${stdout || ""}\n${stderr || ""}${err && !stdout && !stderr ? err.message : ""}`));
  });
  const rows = await antigravityLimitsPerAccount({ accounts, run });
  await markSpentAccounts(rows, "antigravity").catch(() => {});
  return rows;
}

function namedProvider(row) {
  const spec = PROVIDERS[row.provider || "claude"];
  return { provider: "claude", ...row, label: spec?.label || row.provider || "", color: spec?.color || "" };
}

async function readClaudeLimits(force = false) {
  const read = await limitsReader.read(LIMITS, force ? { wait: true, freshFor: PLAN_FLOOR } : {});
  if (!read.has) throw read.error;
  return read.value;
}

async function readLimitsNow() {
  const [claude, codex, kimi, kiro, antigravity] = await Promise.all([
    limitsPerAccount({ home: HIVE_HOME, claudeHome: join(HOME, ".claude"), waiting: (account) => plans.waiting("claude", account), apiRoomOf: (account) => apiRoom(accountDir(HIVE_HOME, "claude", account)) }),
    codexLimitsNow().catch(() => []),
    kimiLimitsNow().catch(() => []),
    kiroLimitsNow().catch(() => []),
    antigravityLimitsNow().catch(() => []),
  ]);
  await markSpentAccounts(claude).catch(() => {});
  const rows = plans.remember([...claude, ...codex, ...kimi, ...kiro, ...antigravity].map(namedProvider));
  return rows;
}

async function readUsage() {
  const fresh = usageCache.data && Date.now() - usageCache.at < 600000;
  if (fresh) return { ...usageCache.data, computing: false };
  const extractor = usageExtractor();
  if (!existsSync(extractor)) return { computing: false, error: `no extractor at ${extractor} — it lives in app/usage/ in this repo` };

  if (!usageCache.running) {
    usageCache.running = true;
    shr(process.execPath, [extractor], { timeout: 240000, cwd: HUB }).then(async (r) => {
      const scanned = r.out ? extractJson(r.out) : null;
      const data = scanned && await withCostHistory(scanned, join(HIVE_HOME, USAGE_HISTORY_FILE)).catch(() => scanned);
      if (data) usageCache = { at: Date.now(), data, running: false, error: "" };
      else usageCache = { ...usageCache, running: false, error: r.error.split("\n").filter(Boolean).pop() || "the extractor returned nothing" };
    });
  }
  return { ...(usageCache.data || {}), computing: true, error: usageCache.error };
}

const HIST_SCAN = `
H="$HOME/.claude/projects"
R="$HOME/.claude/cloud-sessions/repo"
D=$(mktemp -d)
for dir in "$H"/*/; do
  case "$dir" in *"/-tmp/"|*"/-tmp-"*|*"/-private-tmp/"|*"/-private-tmp-"*|*"/-var-folders-"*"-T-"*|*"/-private-var-folders-"*"-T-"*) continue;; esac
  ls -t "$dir"*.jsonl 2>/dev/null
done | while IFS= read -r f; do
  head -c 262144 "$f" 2>/dev/null > "$D/headbig"
  head -n 40 "$D/headbig" > "$D/head"
  if ! grep -qE '"type":"file-history-snapshot"|"promptSource":"typed"|"entrypoint":"' "$D/headbig"; then
    head -c 8388608 "$f" 2>/dev/null | head -n 200 | cut -c1-8000 > "$D/head"
    grep -qE '"type":"file-history-snapshot"|"promptSource":"typed"|"entrypoint":"' "$D/head" || continue
  fi
  t=$(stat -c %Y "$f" 2>/dev/null || stat -f %m "$f" 2>/dev/null)
  printf '==F==%s\n==T==%s\n' "$f" "$t"
  if [ -d "$R" ]; then
    m="$R/\${f#"$H"/}"
    mt=$(stat -c %Y "$m" 2>/dev/null || stat -f %m "$m" 2>/dev/null)
    z=$(stat -c %s "$f" 2>/dev/null || stat -f %z "$f" 2>/dev/null)
    mz=$(stat -c %s "$m" 2>/dev/null || stat -f %z "$m" 2>/dev/null)
    if [ "$mt" = "$t" ] && [ "$mz" = "$z" ]; then printf '==S==ok\n'; else printf '==S==behind\n'; fi
  fi
  grep -o '"cwd":"[^"]*"' "$D/head" | head -1 | sed 's/^/==C==/'
  tail -c 262144 "$f" 2>/dev/null > "$D/tailbig"
  tail -n 40 "$D/tailbig" > "$D/tail"
  grep -q '"lastPrompt":"' "$D/tail" || tail -c 8388608 "$f" 2>/dev/null | tail -n 200 | cut -c1-8000 > "$D/tail"
  grep -o '"timestamp":"[^"]*"' "$D/tail" | tail -1 | sed 's/^/==W==/'
  cat "$D/tail" "$D/tailbig" | grep -o '"aiTitle":"[^"]*"' | tail -1 | sed 's/^/==A==/'
  cat "$D/head" "$D/headbig" "$D/tail" "$D/tailbig" | grep -o '"customTitle":"[^"]*"' | tail -1 | sed 's/^/==N==/'
  cat "$D/head" "$D/headbig" "$D/tailbig" "$D/tail" | grep -oE '"(customTitle|aiTitle)":"[^"]*"' | awk '!seen[$0]++' | tail -12 | sed 's/^/==O==/'
  grep -o '"lastPrompt":"[^"]*"' "$D/tail" | tail -1 | cut -c1-600 | sed 's/^/==P==/'
done
SEATS="\${HIVE_SESSIONS:-$HOME/.hive/sessions}"
for j in "$SEATS"/*.json; do
  [ -f "$j" ] || continue
  n=$(basename "$j" .json)
  if grep -qE '"agent": *"(codex|kimi|kiro|cursor|gemini|antigravity|opencode)"' "$j"; then
    e="\${SEATS%/sessions}/events/$n.ndjson"
    printf '==J==%s\n' "$n"
    head -c 8192 "$j"
    printf '\n==JT==%s\n' "$(stat -c %Y "$e" 2>/dev/null || stat -f %m "$e" 2>/dev/null)"
    printf '==JP=='
    grep -m1 '"type":"user"' "$e" 2>/dev/null | cut -c1-2000
    printf '\n==/J==\n'
    continue
  fi
  i=$(grep -oE '"session_id": *"[0-9a-f-]{36}"' "$j" | head -1 | cut -d'"' -f4)
  [ -n "$i" ] || i=$(grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "$j" | head -1)
  [ -n "$i" ] && printf '==M==%s==%s\n' "$n" "$i"
done
rm -rf "$D"
true`;

const ARCHIVE_FILE = join(HUB, ".hive/archive.json");
const ARCHIVE_INDEX_FILE = join(HUB, ".hive/archive-index.json");
const SESSION_MIRROR = join(HOME, ".claude/cloud-sessions/repo");
let histCache = { at: 0, data: null, running: null };
let histIndex = null;
let histWatch = null;

function parseHistory(raw, where, into) {
  const val = (s) => {
    const m = String(s || "").match(/^"[A-Za-z]+":"(.*?)"?$/);
    if (!m) return "";
    try { return JSON.parse(`"${m[1]}"`); } catch { return m[1]; }
  };
  const seatOf = new Map();
  for (const m of String(raw || "").matchAll(/==M==([^=\n]+)==([0-9a-f-]{36})/g)) seatOf.set(m[2], m[1]);
  for (const chunk of String(raw || "").split("==F==").slice(1)) {
    const lines = chunk.split("\n").map((l) => l.trim());
    const id = (lines[0] || "").split("/").pop()?.replace(".jsonl", "") || "";
    const grab = (p) => lines.find((l) => l.startsWith(p))?.slice(p.length) || "";
    const at = Date.parse(val(grab("==W=="))) || Number(grab("==T==")) * 1000 || 0;
    if (!/^[0-9a-f-]{8,}$/i.test(id) || !at) continue;
    const seat = seatOf.get(id) || "";
    const custom = val(grab("==N=="));
    const ai = val(grab("==A=="));
    const cwd = val(grab("==C=="));
    const prompt = val(grab("==P=="));
    const sync = grab("==S==");
    if (!custom && !ai && !prompt) continue;
    const title = custom || ai || prompt.slice(0, 90) || cwd.split("/").pop() || id.slice(0, 8);
    const was = [...new Set(lines.filter((l) => l.startsWith("==O==")).map((l) => val(l.slice(5)).trim().slice(0, 90)))].filter((one) => one && one !== title).slice(-12);
    into.push({ id, where, at, cwd, prompt, title, ...(ai ? { ai } : {}), ...(custom ? { custom } : {}), ...(was.length ? { was } : {}), ...(seat ? { seat } : {}), ...(sync ? { sync } : {}) });
  }
}

function decorateHistory(data) {
  if (!data?.sessions) return data;
  const erased = readErased(HIVE_HOME);
  const liveSeats = new Map();
  for (const seat of fleet.values()) if (seat.id) liveSeats.set(seat.id, seat);
  const sessions = data.sessions.filter((row) => !erased.has(row.id)).map((row) => {
    const live = liveSeats.get(row.id);
    const seat = row.seat || (live?.where === row.where ? live.name : "");
    if (!seat) return row;
    const saved = titles.get(titleKey(seat, row.where));
    const title = (saved?.mine && saved.title) || row.custom || row.ai || saved?.title || row.title;
    const was = [...new Set([...(row.was || []), row.title])].filter((one) => one && one !== title);
    return { ...row, seat, title, ...(was.length ? { was } : {}) };
  });
  return { ...data, sessions };
}

async function scanLocalHistory(sessions) {
  const seats = await readSeatRecords({ sessionsDir: join(HIVE_HOME, "sessions"), eventsDir: join(HIVE_HOME, "events"), where: "local" });
  const found = await scanTranscriptsApart({
    projectsDir: CLAUDE_PROJECTS,
    mirrorDir: existsSync(SESSION_MIRROR) ? SESSION_MIRROR : "",
    known: histIndex || {},
    onProgress: (reached) => { histWatch = reached; }
  });
  histIndex = found.index;
  for (const row of found.rows) {
    const seat = seats.seatOf.get(row.id);
    sessions.push({ ...row, where: "local", ...(seat ? { seat } : {}) });
  }
  for (const row of seats.rows) sessions.push(row);
}

async function runHistoryScan({ reachOut = true } = {}) {
  const local = [];
  const cloud = [];
  const readingLocal = scanLocalHistory(local).then(() => true, (wrong) => {
    console.log(`hive: archive: the local scan failed, so the rows already here stay — ${wrong?.message || wrong}`);
    return false;
  });
  const asked = reachOut && (await podUp());
  const cloudWasRead = asked && (await onTheServer(`HIVE_SESSIONS="$HIVE_STATE_DIR/sessions"\n${HIST_SCAN}`, [], { timeout: 120000 })
    .then((r) => {
      if (!r.ok) throw new Error(r.error || "the server would not read its archives");
      parseHistory(r.out, "cloud", cloud);
      parseHiveSessions(r.out, "cloud", cloud);
      return true;
    })
    .catch(() => false));
  const localWasRead = await readingLocal;
  const kept = histCache.data?.sessions || [];
  const sessions = [
    ...(localWasRead ? local : kept.filter((row) => row.where === "local")),
    ...(cloudWasRead ? cloud : kept.filter((row) => row.where === "cloud"))
  ];
  histWatch = null;
  return { sessions: oneRowPerSession(sessions) };
}

async function readArchiveFile() {
  try {
    const saved = JSON.parse(await readFile(ARCHIVE_FILE, "utf8"));
    return Array.isArray(saved?.sessions) ? saved : null;
  } catch { return null; }
}

async function readArchiveIndex() {
  try {
    const saved = JSON.parse(await readFile(ARCHIVE_INDEX_FILE, "utf8"));
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
}

async function keepArchive(data) {
  try {
    await mkdir(dirname(ARCHIVE_FILE), { recursive: true });
    await writeFile(ARCHIVE_FILE, JSON.stringify(data));
    if (histIndex) await writeFile(ARCHIVE_INDEX_FILE, JSON.stringify(histIndex));
  } catch {}
}

/* the panel is served the snapshot first and told a scan is running, which is the
   right trade when it opens: the rows are mostly still true and the watch says
   what is being caught up. It is the wrong trade for the sync button, whose whole
   promise is that the list was rebuilt — asking fresh waits for the real scan. */
const POD_HIST_FRESH = 600000;
let podHistAt = 0;

async function scanHistory({ fresh = false } = {}) {
  if (!fresh && histCache.data && Date.now() - histCache.at < 60000) return decorateHistory(histCache.data);
  if (!histCache.data) histCache.data = await readArchiveFile();
  if (!histIndex) histIndex = await readArchiveIndex();
  const showingOld = !fresh && !!histCache.data;
  const reachOut = fresh || !histCache.data || Date.now() - podHistAt >= POD_HIST_FRESH;
  if (!histCache.running) {
    histCache.running = runHistoryScan({ reachOut }).then(async (data) => {
      if (reachOut) podHistAt = Date.now();
      histCache = { at: Date.now(), data, running: null };
      await keepArchive(data);
      return data;
    }).catch(() => {
      histCache.running = null;
      return histCache.data || { sessions: [] };
    });
  }
  if (showingOld) return { ...decorateHistory(histCache.data), stale: "scanning", ...(histWatch ? { watch: histWatch } : {}) };
  return decorateHistory(await histCache.running);
}

async function searchArchive(asked) {
  const want = wordsOf(asked);
  if (!want.length) return [];
  if (!histIndex) histIndex = await readArchiveIndex();
  const found = [];
  const erased = readErased(HIVE_HOME);
  for (const entry of Object.values(histIndex)) {
    if (!entry?.row || !entry.says?.length || erased.has(entry.row.id)) continue;
    const said = entry.says;
    if (!want.every((word) => said.some((one) => holdsEvery(one, [word])))) continue;
    const at = said.findIndex((one) => holdsEvery(one, want));
    const first = at < 0 ? said.findIndex((one) => holdsEvery(one, [want[0]])) : at;
    found.push({ id: entry.row.id, hit: said[first < 0 ? 0 : first].slice(0, 200) });
    if (found.length >= 200) break;
  }
  return found;
}

function historyStamp(id, where, fields = {}, whenNew = {}) {
  histCache.at = 0;
  const rows = histCache.data?.sessions;
  if (!id || !rows) return;
  const at = rows.findIndex((one) => one.id === id);
  const known = at < 0 ? null : rows[at];
  const row = { prompt: "", ...whenNew, ...(known || {}), ...fields, id, where, at: Date.now() };
  if (!known || known.where !== where) delete row.sync;
  if (at < 0) rows.push(row); else rows[at] = row;
  rows.sort((a, b) => b.at - a.at);
  keepArchive(histCache.data).catch(() => {});
}

function historyClosedSeat(where, name) {
  const seat = fleet.get(seatKey(where, name));
  if (!seat?.id) {
    histCache.at = 0;
    return;
  }
  historyStamp(seat.id, where, {
    seat: name,
    ...(seat.cwd ? { cwd: String(seat.cwd) } : {}),
    ...(seat.agent && seat.agent !== "claude" ? { agent: String(seat.agent) } : {})
  }, { title: name, cwd: String(seat.cwd || "") });
}

const loginShell = () => {
  try { return process.env.SHELL || userInfo().shell || "bash"; } catch { return process.env.SHELL || "bash"; }
};

const runnableShell = (path) => runnableFile(path, { stat: statSync, access: accessSync, executable: fsConstants.X_OK });

async function foregroundOf(name) {
  const window = NATIVE ? null : (await localWindows()).find((one) => one.name === name && !one.dead);
  return window ? { known: true, program: window.foreground } : { known: false, program: "" };
}

async function terminalShell() {
  const { config } = await readConfig();
  return pickTerminalShell(config.terminalShell, { login: loginShell(), paths: String(process.env.PATH || "").split(delimiter), runnable: runnableShell });
}

function shellHomeOf(of, cwd) {
  if (!of) return { of: "", home: HUB };
  const owner = isSeatName(String(of)) ? fleet.get(seatKey("local", String(of))) : null;
  if (!owner || closingSeats.has(seatKey("local", String(of)))) throw new Error("that chat is closed, so its terminal cannot open");
  const isDir = (path) => existsSync(path) && statSync(path).isDirectory();
  return { of: String(of), home: shellHome({ cwd, ownerCwd: owner.cwd, hub: HUB, isAbsolute, isDir }) };
}

function hostShellOf(of, cwd) {
  if (!of) return { of: "", host: currentHost(), folders: {} };
  const owner = isSeatName(String(of)) ? fleet.get(seatKey("cloud", String(of))) : null;
  if (!owner && seatHosts.has(String(of))) throw new Error("this hive did not open that chat, so it keeps no terminal for it — open a terminal on the host from the command palette");
  if (!owner || closingSeats.has(seatKey("cloud", String(of)))) throw new Error("that chat is closed, so its terminal cannot open");
  const host = hostOfRecord(owner);
  if (!sshHosts.has(host)) throw new Error("a chat has a terminal of its own on this machine or on an ssh host, and that chat is on neither");
  return { of: String(of), host, folders: { cwd, ownerCwd: owner.cwd } };
}

function onHostOfSeat(name, work) {
  const host = seatHosts.get(name) ?? fleet.get(seatKey("cloud", name))?.host;
  return typeof host === "string" ? onHost(host, work) : work();
}

async function shellOnThePod(seat) {
  const script = `export HOME=/workspace/home PATH=/workspace/npm-global/bin:$PATH
HIVE_RC=/workspace/hive/shell
[ -d /workspace/hive ] || HIVE_RC=$HOME/.hive/shell
tmux has-session -t hive 2>/dev/null || tmux new-session -d -s hive -n hub "sleep 999999"
tmux new-window -d -t hive -n ${quoted(seat)} "cd /workspace && if [ -f $HIVE_RC/rc.bash ]; then exec bash --rcfile $HIVE_RC/rc.bash -i; else exec bash -l; fi"`;
  const r = await onTheServer(script, [], { timeout: 30000 });
  if (!r.ok) throw new Error(r.error.slice(0, 200) || "tmux on the pod refused");
  return "";
}

const openingShells = new Set();
const cancelledShells = new Set();

function cancelOpeningShell(name) {
  if (!openingShells.has(name)) return false;
  cancelledShells.add(name);
  return true;
}

function retireTiedShell(name, where) {
  const seat = fleet.get(seatKey(where === "cloud" ? "cloud" : "local", name));
  if (!seat?.of) return false;
  shellsToDrop.retire(seat).catch(() => {});
  return true;
}

async function openShell({ where, name, of, cwd }) {
  const w = where === "cloud" ? "cloud" : "local";
  const tied = w === "local" ? shellHomeOf(of, cwd) : hostShellOf(of, cwd);
  const wanted = slug(name) || "terminal";
  if (!isSeatName(wanted)) throw new Error("that name has characters tmux cannot address");
  if (tied.of) {
    if (openingShells.has(wanted)) throw new Error("that terminal name is taken");
    openingShells.add(wanted);
  }
  let seat = wanted;
  let hostFolder = "";
  try {
  seat = await (w === "cloud" ? onHost(tied.host, () => freeName(wanted, w)) : freeName(wanted, w));
  if (tied.of && seat !== wanted) throw new Error("that terminal name is taken");
  if (w === "cloud") {
    hostFolder = await onHost(tied.host, async () => {
      const host = currentHost();
      if (host) {
        activateHost(host);
        hostBook.touch(host);
      }
      if (!CLOUD) throw new Error(NO_ADDRESS);
      const woke = await wakeAndWait();
      if (!woke.ok) throw new Error(woke.error);
      const ssh = currentSsh();
      if (!ssh) return shellOnThePod(seat);
      const opened = await onCloudSeats("POST", "", { name: seat, kind: "shell", ...shellOnHost({ ...tied.folders, kept: hostBook.folderOf(host), home: ssh.status().home || "" }) });
      if (!opened.ok) throw new Error(opened.error.split("\n").slice(-2).join(" ").slice(0, 200) || "the host would not open the terminal");
      return String(opened.body.cwd || "");
    });
  } else {
    if (!(await hasTmux())) throw new Error("this machine has no tmux — open it on the pod instead");
    if (NATIVE) {
      const opened = await nativeRoom().open({ name: seat, kind: "shell", cwd: tied.home, fallback: HUB, env: await hubSeatEnv() });
      if (opened.error) throw new Error(opened.error);
    } else {
      await hubEnvIntoTmux();
      writeHiveShellRc(HIVE_HOME);
      const exec = hiveShellExec(await terminalShell(), HIVE_HOME);
      const hubWord = `"cd ${HUB ? quoted(HUB) : '\\\"$HOME\\\"'} && ${exec}"`;
      if (rexMux) {
        await localSessionInRex();
        const command = await shellWordAsTmuxSees(tied.of ? `"${exec}"` : hubWord);
        const made = await rexMux.run(["new-window", "-d", "-t", LOCAL_SESSION, "-n", seat, ...(tied.of ? ["-c", tied.home] : []), command]);
        if (made.code !== 0) throw new Error(String(made.err || "").trim().slice(0, 200) || "rex refused");
        await rexMux.run(["set-window-option", "-t", `${LOCAL_SESSION}:=${seat}`, "remain-on-exit", "on"]);
      } else {
        const script = `tmux has-session -t ${LOCAL_SESSION} 2>/dev/null || tmux new-session -d -s ${LOCAL_SESSION} -c "$HOME" -n hub "sleep 999999"
${tied.of
  ? tiedShellWindow({ session: LOCAL_SESSION, seat, home: tied.home, exec })
  : `tmux new-window -d -t ${LOCAL_SESSION} -n ${quoted(seat)} ${hubWord}`}
tmux set-window-option -t ${quoted(`${LOCAL_SESSION}:=${seat}`)} remain-on-exit on`;
        const r = await shr(...viaBash("bash", ["-c", script]), { timeout: 15000 });
        if (!r.ok) throw new Error(r.error.slice(0, 200) || "tmux refused");
      }
    }
  }
  } catch (wrong) {
    if (tied.of) {
      openingShells.delete(wanted);
      cancelledShells.delete(wanted);
    }
    throw wrong;
  }
  const cancelled = cancelledShells.delete(seat);
  openingShells.delete(seat);
  titles.set(`${w}:${seat}`, { title: "Terminal", mission: "", settled: true, tries: 0 });
  saveTitles();
  invalidateFleetCache();
  podCache.at = 0;
  rememberSeat({
    name: seat,
    where: w,
    kind: "shell",
    cwd: w === "cloud" ? hostFolder || onTheHost("/workspace") : tied.home,
    ...(w === "cloud" ? { host: tied.host } : {}),
    ...(tied.of ? { of: tied.of } : {}),
    at: Date.now()
  });
  if (cancelled) {
    shellsToDrop.retire({ name: seat, where: w }).catch(() => {});
    return { ok: false, cancelled: true, name: seat, error: "the terminal was closed before it opened" };
  }
  return { ok: true, name: seat, where: w, ...(tied.of ? { of: tied.of } : {}) };
}

const inFleet = (where, name) => fleet.has(seatKey(where, name));

const stillDue = (seat) => stillToRestore(seat, inFleet) && !closingSeats.has(seatKey(seat.where, seat.name));

async function windowGone(name) {
  if (NATIVE) return !nativeRoom().list().some((one) => one.name === name);
  const listed = await shr(TMUX, ["list-windows", "-t", LOCAL_SESSION, "-F", "#W"], { timeout: 4000 });
  if (!listed.ok) return /no server|can't find|session not found|no such|ENOENT|not found/i.test(String(listed.error || ""));
  return !listed.out.split("\n").map((line) => line.trim()).includes(name);
}

const shellsToDrop = dropQueue({
  kill: (seat) => (seat.where === "cloud" ? onHostOfSeat(seat.name, () => killSeatWindow(seat.name, seat.where)) : killSeatWindow(seat.name, seat.where)),
  forget: (seat) => forgetSeat(seat.where, seat.name),
  setTimer: (run, wait) => setTimeout(run, wait).unref?.() ?? null
});

whenSeatSettles(async (seat) => {
  const { config } = await readConfig();
  await closeLeftovers(seat, {
    tiedShells: (chat) => [...fleet.values()].filter((one) => one.of === chat && one.where === "local"),
    foregroundOf,
    closeShell: (shell) => shellsToDrop.retire({ name: shell.name, where: shell.where }),
    seatServers: (chat) => seatServers(chat, { hive: HIVE_HOME }),
    stopServer: (chat, pid) => stopSeatServer(chat, pid, { hive: HIVE_HOME }),
    stopRunning: config.threads.stopServersOnSettle === true
  });
});

async function dropRestoredWindow(seat) {
  if (NATIVE) nativeRoom().kill(seat.name);
  else await killEveryWindowNamed(seat.name).catch(() => {});
  if (await windowGone(seat.name)) return;
  if (seat.of) {
    fleet.set(seatKey(seat.where, seat.name), { ...seat });
    saveFleet();
  }
  shellsToDrop.retire(seat).catch(() => {});
}

async function settleRestored(created) {
  const due = created.filter(stillDue);
  markRevived(due);
  for (const seat of created) if (!due.includes(seat)) await dropRestoredWindow(seat);
  return due;
}

async function sweepOrphanShells() {
  for (const seat of [...fleet.values()]) {
    if (!seat.of || fleet.has(seatKey(seat.where, seat.of)) || shellsToDrop.has(seat)) continue;
    shellsToDrop.retire(seat).catch(() => {});
  }
  await shellsToDrop.drain();
}

const trails = new Map();
const CLAUDE_PROJECTS = join(HOME, ".claude/projects");
const POD_PROJECTS = "/workspace/home/.claude/projects";

function localTwin(podCwd) {
  const p = String(podCwd || "");
  const under = p.match(/^\/workspace\/repos(?:\/(.*))?$/);
  if (under) {
    const rest = under[1] || "";
    for (const candidate of [rest, rest.replace(new RegExp(`^${HUB_FOLDER}(\\/|$)`), "")]) {
      const guess = candidate ? join(HUB, candidate) : HUB;
      if (existsSync(guess)) return { cwd: guess, exact: true };
    }
  }
  return { cwd: HUB, exact: false };
}

function otherAgentAsked(agent) {
  const one = String(agent || "").trim().toLowerCase();
  if (!one || one === "claude") return "";
  if (!OTHER_AGENTS.has(one)) throw new Error(`${one} is not an agent this hive runs`);
  return one;
}

async function bringLocal({ id, cwd, title, structured = false, agent = "" }) {
  const other = otherAgentAsked(agent);
  if (other) throw new Error(`a ${other} conversation lives in ${other}'s own store on the server, and nothing here can copy that — revive it on the server instead`);
  if (!/^[0-9a-f-]{8,64}$/i.test(String(id || ""))) throw new Error("bad session id");
  if (!CLOUD) throw new Error(NO_ADDRESS);
  if (!(await hasTmux())) throw new Error("this machine has no tmux — there is nowhere local to put it");
  const woke = await wakeAndWait();
  if (!woke.ok) throw new Error(woke.error);

  const found = await onTheServer('ls "$HOME/.claude/projects"/*/"$1".jsonl 2>/dev/null | head -1', [id], { timeout: 25000 });
  const src = found.out.trim();
  if (!src) throw new Error("the pod no longer has that transcript");

  const twin = localTwin(cwd);
  const dir = join(CLAUDE_PROJECTS, projectSlug(twin.cwd));
  await mkdir(dir, { recursive: true });
  const dest = join(dir, `${id}.jsonl`);

  const copy = await cloudReach.getFile(src);
  if (copy.error) {
    try { await unlink(dest); } catch {}
    throw new Error(copy.error.slice(0, 200) || "could not read the transcript off the server");
  }
  await writeFile(dest, copy.body);
  let bytes = 0;
  try { bytes = statSync(dest).size; } catch {}
  if (bytes < 2) {
    try { await unlink(dest); } catch {}
    throw new Error("the transcript came down empty");
  }

  historyStamp(id, "local", { cwd: twin.cwd }, { title: String(title || "") });

  const revived = await reviveSession({ id, where: "local", cwd: twin.cwd, title, structured });
  return { ...revived, cwd: twin.cwd, exact: twin.exact, bytes };
}

async function reviveSession({ id, where, cwd, title, structured = false, agent = "", model = "" }, seed = null) {
  const other = otherAgentAsked(agent);
  if (!(other ? OWN_SESSION_ID : /^[0-9a-f-]{8,64}$/i).test(String(id || ""))) throw new Error("bad session id");
  const wanted = other ? String(model || "") : "";
  if (wanted) assertSpawnArgs({ model: wanted });
  const dir = String(cwd || "");
  if (dir && !/^[\w./~-]+$/.test(dir) && !(NATIVE && WINDOWS_FOLDER.test(dir))) throw new Error("bad cwd");
  const w = where === "cloud" ? "cloud" : "local";
  const name = await freeName(slug(title).slice(0, 40) || `revive-${String(id).slice(0, 8)}`, w);
  if (cleanTitle(title)) renameSeat(name, w, title);
  const fallback = w === "cloud" ? onTheHost(POD_HUB) : HUB;
  const goDir = `cd ${dir || fallback} 2>/dev/null || cd ${fallback}`;
  const compactAt = await autocompactNow();
  const compactFlag = compactAt ? ` --autocompact ${compactAt}` : "";
  const hubFlags = w === "local" && !structured && !other ? hubClaudeArgs(dir || fallback, HUB, HIVE_HOME) : [];
  const inner = structured
    ? ""
    : `${goDir}; CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1 FORCE_HYPERLINK=1 claude --resume ${id} --dangerously-skip-permissions${compactFlag}${hubFlags.map((one) => ` ${quoted(one)}`).join("")}`;
  if (w === "cloud") {
    if (CLOUD) {
      const woke = await wakeAndWait();
      if (!woke.ok) throw new Error(woke.error);
    }
    const opened = await onCloudSeats("POST", "", { name, cwd: dir.startsWith(`${onTheHost(CLOUD_ROOT)}/`) ? dir : "", resumeId: id, structured, compactAt, agent: other || "claude", model: wanted });
    if (!opened.ok) throw new Error(opened.error.slice(0, 200));
  } else {
    if (!(await hasTmux())) throw new Error("this machine has no tmux — revive it on the pod instead");
    if (!other) await openTranscriptOf(id, { comingBack: true });
    await hubEnvIntoTmux();
    const winCmd = other
      ? seatCommand({
        hub: dir || fallback,
        fallback,
        name,
        agent: other,
        model: wanted,
        structured,
        resumeId: id,
        compactAt,
        driver: structured ? join(ENGINE_DIR, driverFileFor(other)) : "",
        stateDir: HIVE_HOME,
        remoteControl: false,
        side: "local"
      }).replace(/(["\\$`])/g, "\\$1")
      : structured
        ? `${goDir}; HIVE_STATE_DIR=${HIVE_HOME} node ${join(ENGINE_DIR, "driver.mjs")} --name ${name} --cwd \\"\\$PWD\\"${compactFlag}`
        : inner;
    await mkdir(join(HIVE_HOME, "sessions"), { recursive: true });
    const bornInCodeMode = other ? undefined : codeModeOfSession(join(HIVE_HOME, "sessions"), id);
    await writeFile(join(HIVE_HOME, "sessions", `${name}.json`), JSON.stringify({ session_id: id, ...(typeof bornInCodeMode === "boolean" ? { codeMode: bornInCodeMode } : {}), ...(other ? { agent: other, cwd: dir || fallback, ...(wanted ? { model: wanted, model_id: wanted } : {}) } : {}) }, null, 2));
    if (structured && seed?.events) {
      await writeFile(join(HIVE_HOME, "sessions", `${name}.json`), JSON.stringify({ ...(typeof bornInCodeMode === "boolean" ? { codeMode: bornInCodeMode } : {}), ...(seed.meta || {}), session_id: id }, null, 2));
      await mkdir(join(HIVE_HOME, "events"), { recursive: true });
      await writeFile(join(HIVE_HOME, "events", `${name}.ndjson`), seed.events);
    } else if (structured) {
      try { await unlink(join(HIVE_HOME, "events", `${name}.ndjson`)); } catch {}
    }
    if (structured) await rm(foldedPath(join(HIVE_HOME, "events", `${name}.ndjson`)), { force: true });
    if (NATIVE) {
      const there = dir && existsSync(dir) ? dir : fallback;
      const compact = compactAt ? ["--autocompact", compactAt] : [];
      const spec = other
        ? seatArgv({ hub: there, fallback, name, agent: other, model: wanted, structured, resumeId: id, compactAt, driver: structured ? join(ENGINE_DIR, driverFileFor(other)) : "", stateDir: HIVE_HOME, remoteControl: false, side: "local" })
        : structured
          ? { program: "node", args: [join(ENGINE_DIR, "driver.mjs"), "--name", name, "--cwd", there, ...compact], env: { HIVE_STATE_DIR: HIVE_HOME } }
          : { program: "claude", args: ["--resume", id, "--dangerously-skip-permissions", ...hubFlags, ...compact], env: { CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN: "1", FORCE_HYPERLINK: "1" } };
      const opened = await nativeRoom().open({ name, program: spec.program, args: spec.args, env: { ...(await hubSeatEnv()), ...spec.env }, cwd: there, fallback });
      if (opened.error) throw new Error(opened.error);
    } else {
      const script = `tmux has-session -t ${LOCAL_SESSION} 2>/dev/null || tmux new-session -d -s ${LOCAL_SESSION} -c "$HOME" -n hub "sleep 999999"
tmux new-window -t ${LOCAL_SESSION} -n ${name} "${winCmd}"`;
      const r = await shr(...viaBash("bash", ["-c", script]), { timeout: 15000 });
      if (!r.ok) throw new Error(r.error.slice(0, 200) || "tmux refused");
    }
  }
  invalidateFleetCache();
  podCache.at = 0;
  for (const [key, seat] of fleet) if (seat.id === id) fleet.delete(key);
  rememberSeat({
    name,
    where: w,
    id,
    kind: structured ? "structured" : "chat",
    agent: other || "claude",
    cwd: dir || fallback,
    model: wanted,
    account: "",
    at: Date.now(),
    ...(seed?.forkOf ? { forkOf: seed.forkOf } : {})
  });
  return { ok: true, name, where: w };
}

const PREVIEW_TAIL_BYTES = 524288;
const TRAIL_TAIL_BYTES = 2 * 1024 * 1024;
const trailsBeforeDirs = new Map();

function dirsOfSeat(seat, structuredInfo, agent) {
  const said = structuredInfo?.dirs || [];
  if (said.length || agent !== "claude" || !seat?.id) return said;
  if (trailsBeforeDirs.has(seat.id)) return trailsBeforeDirs.get(seat.id);
  const transcript = localTranscriptOf(seat.id);
  if (!transcript) return [];
  let dirs = [];
  try { dirs = trailCwds(tailOfFile(transcript, TRAIL_TAIL_BYTES)); } catch {}
  if (trailsBeforeDirs.size >= TRAILS_KEPT) trailsBeforeDirs.delete(trailsBeforeDirs.keys().next().value);
  trailsBeforeDirs.set(seat.id, dirs);
  return dirs;
}

function localTranscriptOf(id) {
  try {
    for (const dir of readdirSync(CLAUDE_PROJECTS)) {
      const candidate = join(CLAUDE_PROJECTS, dir, `${id}.jsonl`);
      if (existsSync(candidate)) return candidate;
    }
  } catch {}
  return "";
}

async function openTranscriptOf(id, { comingBack = false } = {}) {
  for (const dir of readdirSafe(CLAUDE_PROJECTS)) {
    const candidate = join(CLAUDE_PROJECTS, dir, `${id}.jsonl`);
    if (!existsSync(candidate) && !existsSync(foldedPath(candidate))) continue;
    if (await unfoldFile(candidate, { comingBack })) return candidate;
  }
  return "";
}

function tailOfFile(path, bytes) {
  const size = statSync(path).size;
  const want = Math.min(bytes, size);
  if (!want) return "";
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.alloc(want);
    readBytesSync(fd, buf, 0, want, size - want);
    return buf.toString("utf8");
  } finally {
    closeSync(fd);
  }
}

const HIVE_SEAT_OF_SESSION = `for j in "$HIVE_STATE_DIR"/sessions/*.json; do
  [ -f "$j" ] || continue
  grep -qF "\\"$1\\"" "$j" || continue
  n=$(basename "$j" .json)
  e="$HIVE_STATE_DIR/events/$n.ndjson"
  [ -f "$e" ] && tail -c ${PREVIEW_TAIL_BYTES} "$e"
  break
done`;

async function previewOwnSession(id, where) {
  if (where === "cloud") {
    if (!CLOUD || !(await podUp())) throw new Error("the server is down, and that conversation only lives there");
    const r = await onTheServer(HIVE_SEAT_OF_SESSION, [id], { timeout: 30000 });
    if (!r.out) throw new Error("the server no longer has that conversation");
    return { ok: true, messages: hiveEventMessages(r.out) };
  }
  let names = [];
  try { names = readdirSync(join(HIVE_HOME, "sessions")).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)); } catch {}
  for (const name of names) {
    let meta;
    try { meta = JSON.parse(readFileSync(join(HIVE_HOME, "sessions", `${name}.json`), "utf8")); } catch { continue; }
    if (String(meta?.session_id || "") !== id) continue;
    const events = join(HIVE_HOME, "events", `${name}.ndjson`);
    if (!existsSync(events)) throw new Error("this machine no longer has that conversation");
    return { ok: true, messages: await talkInTail(events, hiveEventMessages) };
  }
  throw new Error("this machine no longer has that conversation");
}

async function previewSession({ id, where, agent = "" }) {
  const other = otherAgentAsked(agent);
  if (other) {
    if (!OWN_SESSION_ID.test(String(id || ""))) throw new Error("bad session id");
    return previewOwnSession(String(id), where);
  }
  if (!/^[0-9a-f-]{8,64}$/i.test(String(id || ""))) throw new Error("bad session id");
  const mine = await openTranscriptOf(id);
  if (mine) return { ok: true, messages: await talkInTail(mine, transcriptMessages) };
  if (where !== "cloud") throw new Error("this machine no longer has that transcript");
  if (!CLOUD || !(await podUp())) throw new Error("the server is down and this transcript has not synced down yet");
  const r = await onTheServer(`f=$(ls "$HOME/.claude/projects"/*/"$1".jsonl 2>/dev/null | head -1); [ -n "$f" ] && tail -c ${PREVIEW_TAIL_BYTES} "$f"`, [id], { timeout: 30000 });
  if (!r.out) throw new Error("the pod no longer has that transcript");
  return { ok: true, messages: transcriptMessages(r.out) };
}

const SYNC_CONFIG = join(HOME, ".claude/cloud-sessions.json");
const SYNC_STATE = join(HOME, ".claude/cloud-sessions");
const syncEngine = () => join(HUB, "scripts/cloud-sessions/cloud-sessions.mjs");

const POD_SYNC_PROBE = 'node -e \'const fs=require("fs");const read=(f)=>{try{return fs.readFileSync(f,"utf8")}catch(e){return ""}};const home=process.env.HOME;' +
  'let c={};try{c=JSON.parse(read(home+"/.claude/cloud-sessions.json"))}catch(e){}' +
  'console.log(JSON.stringify({repo:(c.git&&c.git.repo)||"",lastSync:Number(read(home+"/.claude/cloud-sessions/last-sync").trim())||0}))\'';

function localSyncState() {
  const state = { repo: "", lastSync: 0 };
  try { state.repo = String(JSON.parse(readFileSync(SYNC_CONFIG, "utf8")).git?.repo || ""); } catch {}
  try { state.lastSync = Number(readFileSync(join(SYNC_STATE, "last-sync"), "utf8").trim()) || 0; } catch {}
  return state;
}

let syncSuggestion = "";

async function syncStatus() {
  const local = localSyncState();
  let cloud = null;
  if (await podUp()) {
    const r = await onTheServer(POD_SYNC_PROBE, [], { timeout: 20000 });
    const opens = r.out.indexOf("{");
    try { cloud = JSON.parse(r.out.slice(opens)); } catch { cloud = { repo: "", lastSync: 0 }; }
  }
  let suggestion = "";
  if (!local.repo) {
    const login = (await sh("gh", ["api", "user", "--jq", ".login"], { timeout: 8000 })).trim();
    if (/^[\w-]+$/.test(login)) suggestion = `https://github.com/${login}/claude-sessions.git`;
  }
  syncSuggestion = suggestion;
  return { local, cloud, engine: existsSync(syncEngine()), suggestion };
}

async function ensurePrivateRepo(repoUrl) {
  const m = String(repoUrl || "").trim().match(GITHUB_REPO_URL);
  if (!m) throw new Error("that is not a GitHub repo url");
  const slug = `${m[1]}/${m[2]}`;
  const seen = await shr("gh", ["repo", "view", slug, "--json", "visibility", "--jq", ".visibility"], { timeout: 15000 });
  if (seen.ok) {
    if (seen.out.trim().toUpperCase() !== "PRIVATE") {
      throw new Error(`${slug} is not private — a transcript carries everything typed and every file read, so it only goes to a private repo`);
    }
    return slug;
  }
  const made = await shr("gh", ["repo", "create", slug, "--private"], { timeout: 20000 });
  if (!made.ok) throw new Error(`could not create ${slug}: ${made.error.slice(0, 160) || "gh refused"}`);
  return slug;
}

async function configureSessionSync({ repo }) {
  const engine = syncEngine();
  if (!existsSync(engine)) throw new Error(`${HUB_FOLDER} has no scripts/cloud-sessions/cloud-sessions.mjs — pull the hub first`);
  const slug = await ensurePrivateRepo(repo);
  const url = `https://github.com/${slug}.git`;
  const current = localSyncState();
  if (current.repo && current.repo !== url) rmSync(join(SYNC_STATE, "repo"), { recursive: true, force: true });
  const mac = await shr(...viaBash("node", [engine, "setup", url]), { timeout: 600000 });
  if (!mac.ok) throw new Error(`setup on this machine failed: ${(mac.error || mac.out).slice(-200)}`);
  let cloud = `server asleep — the doctor will flag it, or ${askYourHost("pod-cloud-sessions.sh", "set the sync up there")}`;
  const cloudScript = deploymentScript("pod-cloud-sessions.sh");
  if (CLOUD && cloudScript && (await podUp())) {
    const r = await shr(...viaBash("bash", [cloudScript, DEV, url]), { timeout: 600000, env: { HIVE_HUB: HUB } });
    cloud = r.ok ? "configured" : `pod setup failed: ${(r.error || r.out).slice(-200)}`;
  }
  return { ok: true, repo: url, cloud };
}

async function runSessionSync() {
  const engine = syncEngine();
  if (!existsSync(engine)) throw new Error(`${HUB_FOLDER} has no scripts/cloud-sessions/cloud-sessions.mjs — pull the hub first`);
  if (!localSyncState().repo) throw new Error("the sync is not set up yet — point it at a private repo first");
  /* the archive's clock is expired even when the sync fails: whoever pressed the
     button is asking to see the list again, and that ask is good regardless of
     whether the transcripts made it to the repo. Leaving it inside the happy path
     meant a failed sync also left the panel showing yesterday. */
  try {
    const mac = await shr(...viaBash("node", [engine, "sync"]), { timeout: 300000 });
    if (!mac.ok) throw new Error(`sync on this machine failed: ${(mac.error || mac.out).slice(-200)}`);
    let cloud = "server asleep";
    if (CLOUD && (await podUp())) {
      const r = await onTheServer('node "$HIVE_STATE_DIR/cloud-sessions.mjs" sync', [], { timeout: 300000 });
      cloud = r.ok ? "synced" : `pod sync failed: ${(r.error || r.out).slice(-200)}`;
    }
    return { ok: true, cloud };
  } finally {
    histCache.at = 0;
  }
}

const FLEET_FILE = process.env.HIVE_FLEET_FILE || join(HUB, ".hive/fleet.json");
const fleet = new Map();
const newborn = new Map();
const anonSeats = new Map();
const ANON_DIR_PREFIX = "hive-anon-";
const ANON_NAME = /^anon-[a-z0-9]+$/;

function seatRecord(where, name) {
  return fleet.get(seatKey(where, name)) || anonSeats.get(seatKey(where, name)) || newborn.get(seatKey(where, name));
}

const anonymousSeat = (where, name) => !!seatRecord(where, name)?.anon;

const anonTempRoot = () => realpathSync(tmpdir());

function anonymousLeftovers(name) {
  return [
    join(HIVE_HOME, "events", `${name}.ndjson`),
    foldedPath(join(HIVE_HOME, "events", `${name}.ndjson`)),
    join(HIVE_HOME, "events-index", `${name}.json`),
    join(HIVE_HOME, "sessions", `${name}.json`),
    join(HIVE_HOME, "shell-env", `${name}.sh`),
    join(HIVE_HOME, "shell-env", `${name}.load.sh`),
    join(HIVE_HOME, "sock", `${name}.sock`),
    join(HUB, ".hive/prompts", `${name}.md`),
    missionImagesFile(join(HUB, ".hive/prompts", `${name}.md`)),
    join(HUB, ".hive/status", `${name}.md`),
    shotsDirOf(name)
  ];
}

async function eraseAnonymousDir(dir) {
  if (!dir || dirname(dir) !== anonTempRoot() || !basename(dir).startsWith(ANON_DIR_PREFIX)) return;
  await rm(join(CLAUDE_PROJECTS, projectSlug(dir)), { recursive: true, force: true }).catch(() => {});
  await rm(dir, { recursive: true, force: true }).catch(() => {});
}

async function eraseAnonymousSeat(seat) {
  if (!seat?.anon || !ANON_NAME.test(String(seat.name || ""))) return;
  chosenModels.delete(seat.name);
  for (const path of anonymousLeftovers(seat.name)) await rm(path, { recursive: true, force: true }).catch(() => {});
  await eraseAnonymousDir(String(seat.cwd || ""));
}

function readdirSafe(dir) {
  try { return readdirSync(dir); } catch { return []; }
}

async function sweepAnonymousLeftovers() {
  const windows = await shr(TMUX, ["list-windows", "-t", LOCAL_SESSION, "-F", "#W"], { timeout: 8000 });
  const names = new Set(windows.ok ? windows.out.split("\n").map((line) => line.trim()).filter((one) => ANON_NAME.test(one)) : []);
  for (const dir of ["events", "events-index", "sessions", "sock"]) {
    for (const file of readdirSafe(join(HIVE_HOME, dir))) {
      const name = file.replace(/\.(ndjson|json|sock)$/, "");
      if (ANON_NAME.test(name)) names.add(name);
    }
  }
  for (const name of names) {
    if (anonSeats.has(seatKey("local", name))) continue;
    await shr(TMUX, ["kill-window", "-t", `${LOCAL_SESSION}:=${name}`], { timeout: 4000 });
    for (const path of anonymousLeftovers(name)) await rm(path, { recursive: true, force: true }).catch(() => {});
  }
  const held = new Set([...anonSeats.values()].map((seat) => seat.cwd));
  for (const entry of readdirSafe(anonTempRoot())) {
    const dir = join(anonTempRoot(), entry);
    if (!held.has(dir)) await eraseAnonymousDir(dir);
  }
}

async function loadFleet() {
  let saved;
  try {
    saved = JSON.parse(await readFile(FLEET_FILE, "utf8"));
  } catch {
    return;
  }
  const onDisk = new Map();
  for (const seat of saved?.seats || []) {
    if (!seat?.name || (seat.where !== "local" && seat.where !== "cloud")) continue;
    onDisk.set(seatKey(seat.where, seat.name), seat);
    if (seat.model) chosenModels.set(seat.name, seat.model);
  }
  fleet.clear();
  for (const [key, seat] of onDisk) fleet.set(key, seat);
}

const ARCHIVED_SEATS_FILE = process.env.HIVE_ARCHIVED_SEATS_FILE || join(HUB, ".hive/archived-seats.json");
const archivedSeats = new Map();

async function loadArchivedSeats() {
  let saved;
  try {
    saved = JSON.parse(await readFile(ARCHIVED_SEATS_FILE, "utf8"));
  } catch {
    return;
  }
  archivedSeats.clear();
  for (const seat of saved?.seats || []) {
    if (!seat?.name || (seat.where !== "local" && seat.where !== "cloud")) continue;
    archivedSeats.set(seatKey(seat.where, seat.name), seat);
  }
}

let archiveWrite = Promise.resolve();

function saveArchivedSeats() {
  if (!OWNS_FLEET) return;
  archiveWrite = archiveWrite.then(async () => {
    try {
      await mkdir(dirname(ARCHIVED_SEATS_FILE), { recursive: true });
      await writeFile(ARCHIVED_SEATS_FILE, JSON.stringify({ seats: archiveOrder([...archivedSeats.values()]) }, null, 2));
    } catch {}
  });
}

const CLOSED_SEATS_FILE = process.env.HIVE_CLOSED_SEATS_FILE || join(HUB, ".hive/closed-seats.json");
const closedSeats = createClosedSeats({
  file: CLOSED_SEATS_FILE,
  keeps: OWNS_FLEET,
  onDrop: ({ seat, archived }) => { if (!archived) dropClosedShots(seat).catch(() => {}); }
});

async function dropClosedShots(seat) {
  if (seat.where !== "local") return;
  const key = seatKey(seat.where, seat.name);
  if (fleet.has(key) || archivedSeats.has(key)) return;
  await forgetShots(seat.name);
}

function noteClosedSeat(where, name, { archived = false } = {}) {
  const key = seatKey(where, name);
  const seat = fleet.get(key);
  if (!seat || anonSeats.has(key)) return false;
  return closedSeats.note(seat, { archived, title: archivedTitle(seat) });
}

const closingSeats = new Set();
const reapingSeats = new Map();

const SHUT_KEPT = 120000;
const shutSeats = new Map();

function noteShutSeat(where, name) {
  shutSeats.set(seatKey(where, name), { name, at: Date.now() });
}

function shutBrief() {
  const now = Date.now();
  for (const [key, one] of shutSeats) if (now - one.at > SHUT_KEPT) shutSeats.delete(key);
  return [...new Set([...shutSeats.values()].map((one) => one.name))];
}

/* the DELETE used to be fire-and-forget: a pod that refused, timed out or was down
   still counted as closed, the tile came back on the next wall, and the fleet tick
   could even restore the seat mid-close. The answer travels back now, and the seat
   being closed is fenced off from the tick until the fleet forgets it. */
async function killSeatWindow(name, where, { reapLater = false } = {}) {
  const side = where === "cloud" ? "cloud" : "local";
  closingSeats.add(seatKey(side, name));
  if (where === "cloud") {
    const said = await onCloudSeats("DELETE", `/${encodeURIComponent(name)}`);
    const why = !said.ok ? (said.error || `the server would not close ${name}`)
      : said.body?.ok === false ? String(said.body.error || `the server could not close ${name}`) : "";
    if (why) {
      closingSeats.delete(seatKey(side, name));
      return { ok: false, error: why };
    }
    podCache.at = 0;
  } else {
    endTerminalsOf(name, "");
    if (NATIVE) nativeRoom().kill(name);
    else await killEveryWindowNamed(name);
    if (!(await windowGone(name))) {
      closingSeats.delete(seatKey(side, name));
      return { ok: false, error: `${name} would not close` };
    }
    const reaped = reapSeatLeftovers(name)
      .catch((wrong) => console.log(`seat ${name}: could not stop what it left running — ${wrong?.message || wrong}`))
      .then(() => { wtCache = { ...wtCache, at: 0 }; })
      .finally(() => { if (reapingSeats.get(name) === reaped) reapingSeats.delete(name); });
    reapingSeats.set(name, reaped);
    const erasesItsFolder = anonSeats.has(seatKey(side, name));
    if (!reapLater || erasesItsFolder) await reaped;
  }
  endCanopySession(name);
  return { ok: true };
}

/* `kill-window -t session:=name` takes the first window with that name and leaves the
   rest, so a seat the fleet once brought back twice looked impossible to close: the ×
   killed one copy and the tile stayed. Every window carrying the name goes. */
async function killEveryWindowNamed(name) {
  const listed = await shr(TMUX, ["list-windows", "-t", LOCAL_SESSION, "-F", "#{window_id} #W"], { timeout: 4000 });
  const ids = listed.ok
    ? listed.out.split("\n").map((line) => line.trim()).filter((line) => line.endsWith(` ${name}`)).map((line) => line.split(" ")[0])
    : [];
  if (!ids.length) {
    await sh(TMUX, ["kill-window", "-t", `${LOCAL_SESSION}:=${name}`], { timeout: 4000 });
    return;
  }
  for (const id of ids) await sh(TMUX, ["kill-window", "-t", id], { timeout: 4000 });
}

async function reapSeatLeftovers(name) {
  if (NATIVE) return { asked: [], forced: [] };
  const rows = leftoversOf(name, await readTable(), { self: process.pid, hive: HIVE_HOME });
  if (!rows.length) return { asked: [], forced: [] };
  const said = await reap(rows.map((row) => row.pid));
  if (said.asked.length) console.log(`seat ${name}: stopped ${said.asked.length} process(es) it had left running${said.forced.length ? `, ${said.forced.length} by force` : ""}`);
  return said;
}

const heldBy = (tree) => (tree.unread ? "unread" : tree.loose ? "loose" : tree.ahead ? "ahead" : tree.locked ? "locked" : "");

async function seatLeftovers(name) {
  const processes = NATIVE ? [] : leftoversOf(name, await readTable(), { self: process.pid, hive: HIVE_HOME })
    .filter((row) => !row.machinery)
    .map(({ pid, etime, cpu, command }) => ({ pid, etime, cpu, command }));
  const seat = fleet.get(seatKey("local", name));
  const mine = (trails.get(seat?.id)?.trees || []).map((tree) => tree.path).filter(Boolean);
  const worktrees = !mine.length ? [] : worktreeRows(await readWorktrees(true), { measured: wtCache.measured })
    .filter((row) => mine.some((path) => sameTree(path, row.path)) && !row.main && !row.gone)
    .map((row) => ({ path: row.path, repo: row.repo, branch: row.branch, held: heldBy(row), loose: row.loose || 0, ahead: row.ahead || 0 }));
  return { processes, worktrees };
}

async function closeEndedSeat(name) {
  const key = seatKey("local", name);
  if (closingSeats.has(key)) return;
  closingSeats.add(key);
  try {
    endTerminalsOf(name, "the shell ended, so this seat closed");
    if (NATIVE) nativeRoom().kill(name);
    else await sh("tmux", ["kill-window", "-t", `${LOCAL_SESSION}:=${name}`], { timeout: 4000 });
    endCanopySession(name);
    historyClosedSeat("local", name);
    console.log(`seat ${name} ended on its own — closed`);
  } finally {
    forgetSeat("local", name);
    invalidateFleetCache();
  }
}

async function archiveSeat(rawName, rawWhere, why = "") {
  const name = String(rawName || "");
  const where = rawWhere === "cloud" ? "cloud" : "local";
  if (!isSeatName(name)) throw new Error("missing name");
  const seat = fleet.get(seatKey(where, name));
  if (!seat) throw new Error("this app never opened that seat, so it has nothing to bring back");
  if (!seatIsRestorable(seat)) throw new Error("this seat cannot be brought back — close it instead");
  const said = await killSeatWindow(name, where);
  if (said?.ok === false) throw new Error(said.error || "the seat would not close, so it stays open");
  archivedSeats.set(seatKey(where, name), archiveEntry(seat, Date.now(), why));
  saveArchivedSeats();
  if (!why) noteClosedSeat(where, name, { archived: true });
  historyClosedSeat(where, name);
  forgetSeat(where, name);
  invalidateFleetCache();
  return { ok: true, name, where };
}

function dropHistoryRow(id) {
  histCache.at = 0;
  const rows = histCache.data?.sessions;
  const at = rows ? rows.findIndex((one) => one.id === id) : -1;
  if (at >= 0) {
    rows.splice(at, 1);
    keepArchive(histCache.data).catch(() => {});
  }
  if (histIndex) for (const [key, entry] of Object.entries(histIndex)) if (entry?.row?.id === id) delete histIndex[key];
}

async function eraseOnTheServer(name, id) {
  const script = [
    `rm -f /workspace/hive/events/${name}.ndjson /workspace/hive/sessions/${name}.json`,
    id ? `rm -rf ${POD_PROJECTS}/*/${id}.jsonl ${POD_PROJECTS}/*/${id}` : "",
    "true"
  ].filter(Boolean).join("\n");
  const said = await onTheServer(script, [], { timeout: 20000 });
  if (!said.ok) throw new Error(said.error || "the server would not erase it");
}

async function eraseLocally(name, id, cwd, { byName }) {
  const targets = byName ? [...anonymousLeftovers(name)] : [];
  if (id) {
    const dirs = new Set([cwd ? projectSlug(cwd) : "", ...readdirSafe(CLAUDE_PROJECTS)].filter(Boolean));
    for (const dir of dirs) targets.push(join(CLAUDE_PROJECTS, dir, `${id}.jsonl`), foldedPath(join(CLAUDE_PROJECTS, dir, `${id}.jsonl`)), join(CLAUDE_PROJECTS, dir, id));
  }
  const stuck = [];
  for (const path of targets) await rm(path, { recursive: true, force: true }).catch(() => stuck.push(path));
  if (stuck.length) throw new Error(stuck.length === 1 ? `could not delete ${stuck[0]}` : `could not delete ${stuck[0]} and ${stuck.length - 1} more`);
}

async function eraseConversation(rawName, rawWhere) {
  const name = String(rawName || "");
  const where = rawWhere === "cloud" ? "cloud" : "local";
  if (!isSeatName(name)) throw new Error("missing name");
  const key = seatKey(where, name);
  const live = fleet.get(key) || null;
  const archived = archivedSeats.get(key) || null;
  const seat = live || archived;
  if (!seat) throw new Error("this app does not know that conversation");
  const id = SESSION_ID.test(String(seat.id || "")) ? String(seat.id) : "";
  const byName = !!live || !fleet.has(key);
  if (live) {
    const said = await killSeatWindow(name, where);
    if (said?.ok === false) throw new Error(said.error || "the seat would not close");
  }
  try {
    if (where === "cloud") await eraseOnTheServer(name, id);
    else await eraseLocally(name, id, String(seat.cwd || ""), { byName });
  } catch (wrong) {
    if (live) {
      archivedSeats.set(key, archiveEntry(live, Date.now()));
      saveArchivedSeats();
      forgetSeat(where, name);
      invalidateFleetCache();
    }
    throw wrong;
  }
  if (live) forgetSeat(where, name);
  if (archivedSeats.delete(key)) saveArchivedSeats();
  if (id) {
    rememberErased(HIVE_HOME, [id]);
    dropHistoryRow(id);
  }
  keepMarks(HIVE_HOME, { [name]: { at: Date.now() } });
  invalidateFleetCache();
  return { ok: true, name, where };
}

async function carrySessionFile(from, to, where) {
  if (where === "cloud") {
    const script = `mkdir -p /workspace/hive/sessions\n` +
      `[ -f /workspace/hive/sessions/${from}.json ] && cp /workspace/hive/sessions/${from}.json /workspace/hive/sessions/${to}.json\ntrue`;
    await onTheServer(script, [], { timeout: 20000 }).catch(() => {});
    return;
  }
  try {
    const held = await readFile(join(HIVE_HOME, "sessions", `${from}.json`), "utf8");
    await mkdir(join(HIVE_HOME, "sessions"), { recursive: true });
    await writeFile(join(HIVE_HOME, "sessions", `${to}.json`), held);
  } catch {}
}

async function reviveArchivedSeat(rawName, rawWhere, { still = false } = {}) {
  const asked = String(rawName || "");
  const where = rawWhere === "cloud" ? "cloud" : "local";
  if (!isSeatName(asked)) throw new Error("missing name");
  const parked = archivedSeats.get(seatKey(where, asked));
  if (!parked) throw new Error("nothing archived by that name");
  const seat = seatFromArchive(parked);
  if (!seatIsRestorable(seat)) throw new Error("this archived seat can no longer be brought back");
  const back = await bringSeatBack(seat, { still });
  archivedSeats.delete(seatKey(where, asked));
  saveArchivedSeats();
  invalidateFleetCache();
  return back;
}

async function bringSeatBack(seat, { still = false } = {}) {
  const { name: asked, where } = seat;
  if (where === "local") await reapingSeats.get(asked);
  const name = await freeName(asked, where, "", asked);
  const back = { ...seat, name, at: Date.now() };
  const opening = still ? { ...back, still: true } : back;
  if (name !== asked) await carrySessionFile(asked, name, where);

  if (where === "cloud") {
    if (CLOUD) {
      const woke = await wakeAndWait();
      if (!woke.ok) throw new Error(woke.error);
    }
    const brought = await onCloudSeats("POST", "/restore", { seats: [opening], compactAt: await autocompactNow() });
    if (!brought.ok) throw new Error(brought.error.slice(0, 200));
    const why = (brought.body.skipped || []).find((one) => one.name === name)?.why;
    if (why) throw new Error(why);
  } else {
    if (!(await hasTmux())) throw new Error("this machine has no tmux — bring it back on the pod instead");
    await unfoldFile(join(HIVE_HOME, "events", `${asked}.ndjson`), { comingBack: true });
    if (SESSION_ID.test(String(seat.id || ""))) await openTranscriptOf(seat.id, { comingBack: true });
    if (NATIVE) {
      const [brought] = await restoreNatively([opening], await autocompactNow());
      if (brought.error) throw new Error(brought.error);
    } else {
      await hubEnvIntoTmux();
      writeHiveShellRc(HIVE_HOME);
      const script = localRestoreScript([opening], {
        engineDir: ENGINE_DIR,
        hub: HUB,
        hiveHome: HIVE_HOME,
        shell: await terminalShell(),
        remoteControl: process.env.HIVE_REMOTE_CONTROL !== "0",
        autocompact: await autocompactNow()
      });
      const r = await shr(...inBash(script), { timeout: 30000 });
      if (!r.ok) throw new Error(r.error.slice(0, 200) || "tmux refused");
    }
  }

  rememberSeat(back);
  if (name !== asked) {
    const kept = myTitle(asked, where) || titles.get(titleKey(asked, where))?.title || "";
    if (kept) renameSeat(name, where, kept);
  }
  invalidateFleetCache();
  podCache.at = 0;
  return { ok: true, name, where, renamed: name !== asked ? asked : "" };
}

const canComeBack = ({ seat, archived }) => {
  if (seat.id && readErased(HIVE_HOME).has(seat.id)) return false;
  if (archived && !archivedSeats.has(seatKey(seat.where, seat.name))) return false;
  return ![...fleet.values()].some((open) => sameChat(open, seat));
};

async function reopenNow() {
  const entry = closedSeats.take(canComeBack);
  if (!entry) return { ok: true, none: true };
  const { seat, archived } = entry;
  const title = entry.title || seat.name;
  const bring = () => (archived ? reviveArchivedSeat(seat.name, seat.where, { still: true }) : bringSeatBack(seat, { still: true }));
  try {
    const back = await (seat.where === "cloud" && typeof seat.host === "string" ? onHost(seat.host, bring) : bring());
    return { ...back, was: seat.name, title };
  } catch (wrong) {
    if (!archived) await dropClosedShots(seat);
    return { error: String(wrong?.message || wrong), title, archived: !!archived };
  }
}

let reopening = Promise.resolve();

function reopenLastClosed() {
  const turn = reopening.then(reopenNow);
  reopening = turn.catch(() => {});
  return turn;
}

async function fleetAsWritten() {
  await fleetWrite;
  await loadFleet();
}

let fleetWrite = Promise.resolve();

function saveFleet() {
  if (!OWNS_FLEET) return;
  fleetWrite = fleetWrite.then(async () => {
    try {
      await mkdir(dirname(FLEET_FILE), { recursive: true });
      await writeFile(FLEET_FILE, JSON.stringify({ seats: [...fleet.values()] }, null, 2));
    } catch {}
  });
  mirrorFleetToTheBox();
}

let fleetMirrorTimer = null;

function mirrorFleetToTheBox() {
  if (SANDBOX) return;
  clearTimeout(fleetMirrorTimer);
  fleetMirrorTimer = setTimeout(() => {
    for (const host of cloudHosts()) {
      const seats = fleetSeats("cloud").filter((seat) => hostOfRecord(seat) === host);
      onHost(host, () => onCloudSeats("POST", "/checkpoint", { seats })).catch(() => {});
    }
  }, 5000);
  fleetMirrorTimer.unref?.();
}


const TEAM_FRESH = 45000;
let teamCache = { at: 0, data: null, running: false };
let panelIsOnThePod = false;

const emptyTeam = () => ({ me: DEV || "", sharing: false, phone: false, poke: canPoke(DEV, POKERS), devs: [], at: 0 });



/* the team reads panel.json off every pod it can reach, so writing it is what "the team sees my
   fleet" means. The phone never reads it: its chats travel sealed, through the sync door. */
function thisMachine(config) {
  return machineName(config.machine) || machineName(String(hostname() || "").replace(/\.local$/i, ""));
}

/* what each seat has on screen right now, so the team can see who is on a page and on which
   piece of it. It is never written down: it lives here until the seat moves or the app closes. */
const pagesBySeat = new Map();

const PAGE_HOLD = 90000;

function pagesNow(at = Date.now()) {
  const here = [];
  for (const [seat, where] of pagesBySeat) {
    if (at - (where.at || 0) > PAGE_HOLD) { pagesBySeat.delete(seat); continue; }
    here.push({ slug: where.slug, tab: where.tab, el: where.el });
  }
  return pagesOf(here);
}

function seatIsOnAPage({ seat, slug, tab, el, at = Date.now() }) {
  if (!seat) return false;
  const was = pagesBySeat.get(seat);
  if (!slug) {
    if (!was) return false;
    pagesBySeat.delete(seat);
    return true;
  }
  const moved = !was || was.slug !== slug || was.tab !== tab || was.el !== el;
  pagesBySeat.set(seat, { slug, tab, el, at });
  return moved;
}

const BOARD_FRESH = 20000;

let boardCache = { at: 0, rows: [], running: null };

/* the board is one call for the whole machine: every page open on every seat asks who else is
   here, and without this they would each hit the pod on their own beat. */
async function pagesOfTheTeam(at) {
  if (at - boardCache.at < BOARD_FRESH) return boardCache.rows;
  if (boardCache.running) return boardCache.running;
  boardCache.running = (async () => {
    let rows = [];
    try {
      const server = await serverFor();
      const board = server ? await server.client.board() : null;
      rows = (board?.body?.board || [])
        .map((row) => readPanel(JSON.stringify(row?.panel ?? null), at, PAGE_HOLD))
        .filter(Boolean)
        .filter((panel) => panel.dev !== DEV)
        .map((panel) => ({ dev: panel.dev, at: panel.at, pages: panel.pages }));
      boardCache = { at: Date.now(), rows, running: null };
    } catch {
      boardCache = { at: Date.now(), rows: boardCache.rows, running: null };
      rows = boardCache.rows;
    }
    return rows;
  })();
  return boardCache.running;
}

async function whoIsOnThePage(slug) {
  const at = Date.now();
  const mine = DEV ? [{ dev: DEV, at, pages: pagesNow(at) }] : [];
  const rows = await pagesOfTheTeam(at);
  return watchersOf([...rows, ...mine], DEV, slug, at);
}

async function publishPanel() {
  if (SANDBOX || !DEV) return;
  const { config } = await readConfig();
  if (!config.share) return;
  const server = await serverFor();
  if (!server) return;
  const { sessions } = await collect();
  sweepKeyboards();
  const at = Date.now();
  const held = new Map(keyboards);
  const said = await server.client.panel(panelOf(sessions.filter((one) => !one.anon), DEV, at, held, config.avatar, config.wear, thisMachine(config), config.knocks, pagesNow(at)));
  panelIsOnThePod = said.ok;
}

async function readHive(dev) {
  if (!DEV) return emptyTeam();
  const was = (teamCache.data?.devs || []).find((d) => d.dev === dev);
  return readTeam(!!was?.up);
}

async function peerKeyOf(dev) {
  if (!DEV || !DEV_NAME.test(dev)) return "";
  const server = await serverFor();
  if (!server) return "";
  const peers = await peersNow() || [];
  const onTheBoard = peerOfTheBoard((await readTeam()).devs, dev, (key) => personSlug(peers.find((one) => one.fingerprint === key)?.name), peers.some((one) => personSlug(one.name) === dev));
  if (onTheBoard) return onTheBoard;
  const found = peers.find((one) => one.name === dev);
  return found ? found.fingerprint : "";
}

const PEERS_FRESH = 15000;
let peersSeen = { at: 0, list: null };

async function peersNow(force = false) {
  if (!force && peersSeen.list && Date.now() - peersSeen.at < PEERS_FRESH) return peersSeen.list;
  const server = await serverFor();
  const said = server ? await server.client.get("/api/peers") : null;
  if (!said?.ok) return null;
  peersSeen = { at: Date.now(), list: said.body?.peers || [] };
  return peersSeen.list;
}

async function signerName(key, said) {
  const row = (await readTeam()).devs.find((one) => one.key === key && !one.mine) || null;
  const peers = await peersNow() || [];
  const peer = peers.find((one) => one.fingerprint === key) || null;
  return nameOfSigner({ said, paired: personSlug(peer?.name), board: row?.dev || "", others: peers.filter((one) => one.fingerprint !== key).map((one) => personSlug(one.name)) });
}

async function sayToPeer(to, kind, payload) {
  const server = await serverFor();
  if (!server) return { ok: false, error: "the server on this machine did not come up" };
  const said = await server.client.say(to, payload, kind);
  return said.ok ? { ok: true } : { ok: false, error: said.error };
}

async function onPeerSeat(to, seat, leaf, payload) {
  const server = await serverFor();
  if (!server) return { ok: false, error: "the server on this machine did not come up" };
  const path = `/api/peers/${encodeURIComponent(to)}/sessions/${encodeURIComponent(seat)}${leaf}`;
  return payload === null ? server.client.get(path) : server.client.post(path, payload);
}

async function readTeam(force = false) {
  if (!DEV) return emptyTeam();
  if (!force && teamCache.data && Date.now() - teamCache.at < TEAM_FRESH) return teamCache.data;
  if (teamCache.running) return teamCache.data || emptyTeam();
  teamCache.running = true;
  try {
    const server = await serverFor();
    if (!server) { teamCache.running = false; return teamCache.data || emptyTeam(); }
    const board = await server.client.board();
    if (!board.ok) { teamCache.running = false; return teamCache.data || emptyTeam(); }
    const { config } = await readConfig();
    const data = {
      me: DEV,
      sharing: !!config.share,
      phone: !!config.phone,
      machines: !!config.machines,
      here: servers.identity.fingerprint,
      machine: config.machine || "",
      machineHere: thisMachine(config),
      poke: canPoke(DEV, POKERS),
      devs: teamFromBoard(board.body?.board || [], DEV),
      at: Date.now()
    };
    teamCache = { at: Date.now(), data, running: false };
    return data;
  } catch {
    teamCache.running = false;
    return teamCache.data || emptyTeam();
  }
}

const KNOCK_KEPT = 8;
/* a knock waits at the foot of the asker's patience, not forever: past this it is stale and drops off */
const KNOCK_LIFE = 1800000;
const keyboards = new Map();
const owing = new Map();
const owedPath = () => join(HIVE_HOME, OWED_FILE);

function keepOwed() {
  try { writeFileSync(owedPath(), owedText(owing.entries())); } catch {}
}

function recallOwed() {
  let body = "";
  try { body = readFileSync(owedPath(), "utf8"); } catch { return; }
  for (const [seat, owed] of owedFrom(body)) if (!owing.has(seat)) owing.set(seat, owed);
}

const questionsOut = createAsked({
  read: () => { try { return readFileSync(join(HIVE_HOME, ASKED_FILE), "utf8"); } catch { return ""; } },
  write: (text) => { try { writeFileSync(join(HIVE_HOME, ASKED_FILE), text, { mode: 0o600 }); } catch {} }
});

let knocking = [];
const POKE_KEPT = 8;
let poking = [];
let inboxAt = 0;
let inboxRunning = false;
let teamMoved = false;

const anyKeyboardLent = () => [...keyboards.values()].some((k) => grantLive(k));
const knocksWaiting = (now = Date.now()) => knocking.filter((k) => now - Number(k.at || 0) < KNOCK_LIFE);
const pokesWaiting = (now = Date.now()) => poking.filter((p) => now - Number(p.at || 0) < POKE_FRESH);

function sweepKeyboards() {
  const now = Date.now();
  for (const [seat, lent] of keyboards) if (!grantLive(lent, now)) { keyboards.delete(seat); dropLive(seat); }
}

async function keyboardOnTheServer(seat, dev, lending) {
  const server = await serverFor();
  if (!server) return { ok: false, error: "no server answering here" };
  const to = await peerKeyOf(dev);
  if (!to) return { ok: false, error: `${dev} is not paired with this server` };
  const held = keyboards.get(seat);
  if (lending && held?.with === dev) held.key = to;
  return server.client.post(lending ? "/api/grants" : "/api/grants/take", lending ? { seat, to, forMs: GRANT_MS } : { seat, to });
}

function lendKeyboard(seat, to) {
  keyboards.set(seat, { with: to, until: Date.now() + GRANT_MS, turns: keyboards.get(seat)?.turns || [] });
  return keyboardOnTheServer(seat, to, true).catch((wrong) => ({ ok: false, error: String(wrong?.message || wrong) }));
}

function takeKeyboardBack(seat) {
  const held = keyboards.get(seat);
  keyboards.delete(seat);
  dropLive(seat);
  if (!held?.with) return Promise.resolve({ ok: true });
  return keyboardOnTheServer(seat, held.with, false).catch((wrong) => ({ ok: false, error: String(wrong?.message || wrong) }));
}

/* a seat deep in a run of tools can have nothing but tool traffic in its last pages,
   so when the first window comes back silent we read a wider one before giving up */
const TURN_WINDOWS = [65536, 524288];

async function eventsOfSeat(seat, bytes) {
  /* the name goes into a bash -c further down: this function checks it itself instead of trusting
     that every caller it will ever have remembered to */
  if (!isSeatName(seat)) return "";
  const here = join(HIVE_HOME, "events", seat + ".ndjson");
  if (existsSync(here)) return eventsTail(here, bytes);
  if (existsSync(foldedPath(here))) return tailOfChat(foldedPath(here), bytes).catch(() => "");
  return (await onTheServer('tail -c "$1" "$HIVE_STATE_DIR/events/$2.ndjson" 2>/dev/null || true', [String(bytes), seat], { timeout: 15000 })).out;
}

async function turnsOfTranscript(seat) {
  if (!isSeatName(seat)) return [];
  const diary = join(HIVE_HOME, "events", `${seat}.ndjson`);
  if (existsSync(diary) || existsSync(foldedPath(diary))) return [];
  const meta = await readSeatMeta(join(HIVE_HOME, "sessions"), seat);
  const held = meta?.session_id && (await transcriptsIn(CLAUDE_PROJECTS)).find((one) => one.id === meta.session_id);
  if (!held) return [];
  const raw = await tailOfChat(held.path, TURN_WINDOWS.at(-1)).catch(() => "");
  return transcriptMessages(raw).map(({ role, text }) => ({ who: role === "user" ? "you" : "seat", text: text.slice(0, TURN_CHARS) })).slice(-TURNS);
}

async function turnsOfSeat(seat) {
  for (const bytes of TURN_WINDOWS) {
    const turns = turnsOfTail(await eventsOfSeat(seat, bytes));
    if (turns.length) return turns;
  }
  return turnsOfTranscript(seat);
}

async function refreshLentTurns() {
  for (const [seat, lent] of keyboards) {
    /* the phone reads the whole conversation from its own file; the last turns on the card exist
       for the visitor who only has the card */
    if (!grantLive(lent)) continue;
    try { lent.turns = await turnsOfSeat(seat); } catch {}
  }
}

/* the deck of cards is read by every hive on the team on a timer, so it stays a deck of cards: the
   transcript of a borrowed seat travels apart, in a file of its own, and only while the keyboard is
   out. It is appended to, never rewritten, so the visitor asks for the bytes past the ones they have
   instead of re-reading a conversation that only grows. Everything that is not the talking — what a
   tool answered, what the model thought, what an image held — is peeled off here, before the file
   exists, so it never leaves this machine at all. */

const livePublished = new Map();
const wholeWanted = new Set();
const LIVE_STEP = 65536;
const LIVE_WHOLE = 8 << 20;

/* where the page we just read begins — a seat's log grows with everything, including the tool output
   we never publish, so a page that no longer reaches back to where we stopped is a page with a hole
   in front of it and has to be read wider */
function firstSeqOf(tail) {
  for (const line of String(tail || "").split("\n")) {
    try {
      const n = Number(JSON.parse(line).seq);
      if (Number.isFinite(n)) return n;
    } catch {}
  }
  /* not zero: a page with no whole line in it says nothing about where it begins, and zero would
     read as "begins at the start", which is the opposite of what it means */
  return null;
}

/* one tool result can be hundreds of kilobytes on a single line, so a window can open in the middle
   of one and reach back no further. rather than splice the conversation as if nothing were missing,
   the hole is announced — the far side already knows how to paint a driver warning. */
function holeEvent(seq, ts) {
  return { seq, ts, type: "driver", subtype: "warning", message: "some of this conversation did not fit the window and was not mirrored" };
}

async function publishLive() {
  if (!CLOUD || SANDBOX || !DEV) return;
  for (const [seat, lent] of keyboards) {
    if (!grantLive(lent)) continue;
    const file = liveFileOf(seat);
    if (!file) continue;
    const last = livePublished.get(seat);
    try {
      const gapped = (page) => {
        if (!last) return false;
        const first = firstSeqOf(page);
        return first === null || first > last.seq + 1;
      };
      const whole = wholeWanted.has(seat);
      let tail = await eventsOfSeat(seat, whole ? LIVE_WHOLE : last ? LIVE_STEP : LIVE_WINDOW);
      if (!whole && gapped(tail)) tail = await eventsOfSeat(seat, LIVE_WINDOW);
      const fresh = liveOfTail(tail, whole || !last ? 0 : last.seq);
      if (!fresh.length) { wholeWanted.delete(seat); continue; }
      if (!whole && gapped(tail)) fresh.unshift(holeEvent(fresh[0].seq, fresh[0].ts));
      const body = fresh.map((event) => JSON.stringify(event)).join("\n") + "\n";
      const grown = Buffer.byteLength(body);
      /* the first send of a loan always starts the file, never continues it: a seat lent again later
         would otherwise append under the last borrower's conversation and hand it to the new one.
         Past the ceiling it starts over too, and whoever is reading sees the size go backwards. */
      const over = whole || !last || (last.bytes || 0) + grown > LIVE_MAX;
      const script = `mkdir -p ${LIVE_DIR}\n` + (over
        ? `cat > ${file}.tmp && mv ${file}.tmp ${file}`
        : `cat >> ${file}`);
      const wrote = await onTheServer(script, [],
        { timeout: whole ? 120000 : 20000, input: body });
      if (!wrote.ok) continue;
      wholeWanted.delete(seat);
      const seq = fresh.reduce((n, event) => Math.max(n, Number(event.seq) || 0), last?.seq || 0);
      livePublished.set(seat, { seq, bytes: over ? grown : (last?.bytes || 0) + grown });
    } catch {}
  }
}

/* the keyboard came back: a conversation left sitting on the volume is a conversation still being
   read. Best effort — a pod that is gone took the file with it. */
function dropLive(seat) {
  livePublished.delete(seat);
  const file = liveFileOf(seat);
  if (!file || !CLOUD || SANDBOX) return;
  onTheServer('rm -f "$1"', [file], { timeout: 10000 }).catch(() => {});
}

/* the visitor's side: one exec that answers with the size first and the bytes we do not have after
   it, so a conversation that did not move costs a line. A size smaller than what we asked from is
   the owner having started the file over: we say so and hand back the whole thing from the top. */

async function podCmd(seat, cmd) {
  const server = await serverFor();
  if (!server) return { ok: false, error: cloudDoorTrouble() };
  const said = await server.client.post(`/api/sessions/${encodeURIComponent(seat)}/command`, cmd);
  if (!said.ok) return { ok: false, error: said.error || "the seat did not take it" };
  return said.body?.ok ? { ok: true } : { ok: false, error: said.body?.error || "the seat did not take it" };
}

const podSay = (seat, line, more = {}) => podCmd(seat, { type: "say", text: line, ...more });

async function deliverAnswer(seat, id, answers) {
  const { sessions } = await collect();
  const found = sessions.find((x) => x.name === seat);
  if (!found) return { ok: false, error: "that seat is not alive here anymore" };
  if (!found.structured) return { ok: false, error: "this seat has no question card to answer — it answers in the terminal" };
  const cmd = { type: "answer", id, answers };
  if (found.where === "cloud") return podCmd(seat, cmd);
  if (!bridge) return { ok: false, error: "no bridge here to answer with" };
  const reply = await bridge.oneshot(join(HIVE_HOME, "sock", seat + ".sock"), cmd);
  return reply && reply.ok ? { ok: true } : { ok: false, error: (reply && reply.error) || "the seat did not take the answer" };
}

function tellOpeners(sessions, errands) {
  for (const seat of sessions) {
    const record = errands[seat.name];
    if (!record?.by || !seat.structured) continue;
    const notice = openerNotice({ seat: seat.name, record, state: seat.state, finish: seat.finish, talk: structuredTalk.get(seatKey(seat.where, seat.name)) });
    if (!notice) continue;
    const once = `${seat.name}:${notice.told}`;
    if (toldNow.has(once)) continue;
    toldNow.add(once);
    markTold(HIVE_HOME, seat.name, notice.told);
    const opener = sessions.find((one) => one.name === notice.opener);
    if (!notice.text || !opener) continue;
    deliverNotice(opener, seat.name, notice.text)
      .then((sent) => { if (!sent.ok) console.log(`hive: telling ${opener.name} that ${seat.name} finished failed: ${sent.error}`); })
      .catch((wrong) => console.log(`hive: telling ${opener.name} that ${seat.name} finished failed: ${String(wrong?.message || wrong)}`));
  }
}

async function deliverNotice(opener, from, text) {
  const cmd = { type: "say", text, from };
  if (opener.structured && opener.where === "cloud") return podCmd(opener.name, cmd);
  if (opener.structured) {
    if (!bridge) return { ok: false, error: "no bridge here to type with" };
    const reply = await bridge.oneshot(join(HIVE_HOME, "sock", opener.name + ".sock"), cmd);
    return reply && reply.ok ? { ok: true } : { ok: false, error: (reply && reply.error) || "the seat did not take it" };
  }
  const typed = from.includes("/") ? peerSayText(from, text) : `[hive] from ${from}: ${text}`;
  await typeText(opener.name, opener.where, typed.replace(/\s+/g, " ").trim(), true);
  return { ok: true };
}

const ASIDE = { aside: true };

async function deliverSay(seat, from, text, spoken = "", more = {}) {
  const { sessions } = await collect();
  const found = sessions.find((x) => x.name === seat);
  if (!found) return { ok: false, error: "that seat is not alive here anymore" };
  const line = spoken || sayLine(from, text);
  if (found.structured) {
    if (found.where === "cloud") return podSay(seat, line, more);
    if (!bridge) return { ok: false, error: "no bridge here to type with" };
    const reply = await bridge.oneshot(join(HIVE_HOME, "sock", seat + ".sock"), { type: "say", text: line, ...more });
    return reply && reply.ok ? { ok: true } : { ok: false, error: (reply && reply.error) || "the seat did not take it" };
  }
  await typeText(seat, found.where, line, true);
  return { ok: true };
}

const bonds = createBonds({
  read: () => { try { return readFileSync(join(HIVE_HOME, BOND_FILE), "utf8"); } catch { return ""; } },
  write: (text) => {
    const full = join(HIVE_HOME, BOND_FILE);
    try {
      writeFileSync(`${full}.tmp`, text, { mode: 0o600 });
      renameSync(`${full}.tmp`, full);
    } catch (wrong) { console.log(`hive: the connections could not be kept: ${String(wrong?.message || wrong)}`); }
  }
});

const bondDesk = createBondDesk({
  bonds,
  peers: () => peersNow(true),
  devs: async () => (await readTeam()).devs,
  sessions: async () => (await collect()).sessions,
  deliver: async (seat, text, from) => {
    const found = (await collect()).sessions.find((one) => one.name === seat);
    return found ? deliverNotice(found, from, text) : { ok: false, error: "that chat is not open here anymore" };
  },
  post: async (key, note) => {
    if (!DEV || SANDBOX) return { ok: false, error: "this Hive has no name to sign with" };
    const server = await serverFor();
    if (!server) return { ok: false, error: "the server of this Hive did not answer" };
    const said = await server.client.post("/api/peer-note", { to: key, kind: BOND_NOTE, note });
    return said.ok ? { ok: true } : { ok: false, error: said.error || "the note did not leave" };
  },
  takesRequests: async () => !!(await readConfig()).config.knocks,
  log: (why) => console.log(`hive: ${why}`)
});

async function takeNote(kind, raw, signer = "") {
  if (kind === BOND_NOTE) return void await bondDesk.take(signer, raw);
  const { config } = await readConfig();
  if (!config.share) return;
  const from = await signerName(signer, String(raw?.from || ""));
  if (!from) return;
  const note = { ...raw, from };

  if (kind === "poke") {
    if (!config.knocks) return;
    const poke = readPoke(JSON.stringify(note));
    if (poke) poking = [...poking.filter((p) => p.id !== poke.id), poke].slice(-POKE_KEPT);
    return;
  }

  if (kind === "ask") {
    const read = readAsk(JSON.stringify(note));
    const asked = read && { ...read, key: signer };
    if (asked && !config.knocks) return sendAskBack(asked);
    if (asked) knocking = [...knocking.filter((k) => k.from !== asked.from || k.id !== asked.id), { ...asked, kind: "ask", seat: "" }].slice(-KNOCK_KEPT);
    return;
  }

  if (kind === "knock") {
    const knock = readKnock(JSON.stringify(note));
    if (!knock) return;
    if (knock.kind === "bye") {
      const held = keyboards.get(knock.seat);
      if (held && held.with === knock.from) await takeKeyboardBack(knock.seat);
      return;
    }
    if (knock.kind === "yes") { teamMoved = true; return; }
    if (!config.knocks) return;
    if (grantLive(keyboards.get(knock.seat))) return;
    knocking = [...knocking.filter((k) => k.from !== knock.from || k.seat !== knock.seat), knock].slice(-KNOCK_KEPT);
    return;
  }

  if (kind === "answer") {
    const back = readAnswer(JSON.stringify(note));
    if (back && questionsOut.claim(back)) await deliverSay(back.seat, back.from, back.text, `${back.from} answers: ${back.text}`, ASIDE);
    return;
  }

  if (kind === "say") {
    const said = readSay(JSON.stringify(note));
    if (!said) return;
    const lent = keyboards.get(said.seat);
    if (!grantLive(lent) || lent.with !== said.from || (lent.key && lent.key !== signer)) return;
    const sent = await deliverSay(said.seat, said.from, said.text);
    if (sent.ok) lent.until = Date.now() + GRANT_MS;
  }
}

const NOT_TAKING_ASKS = "is not taking questions from the team right now";

async function sendAskBack(asked) {
  await noteToPeer(asked.from, "answer", answerOf(DEV, asked.agent, `${DEV} ${NOT_TAKING_ASKS}`, Date.now(), asked.id), asked.key).catch(() => {});
}

function peerTakesKnocks(dev) {
  const row = liveliestOfDev(teamCache.data?.devs || [], dev);
  return !row || row.knocks !== false;
}

const NOTE_KINDS = new Set(["poke", "ask", "knock", "answer", "say", BOND_NOTE]);
let notesFollowed = null;

const MINE_FRESH = 60000;
const MINE_STALE = 600000;
let mine = { at: 0, kinds: new Map() };
let knownServerKey = "";

const serverKey = () => knownServerKey;

async function refreshMyDevices() {
  if (Date.now() - mine.at < MINE_FRESH) return mine.kinds;
  const server = await serverFor();
  const said = server ? await server.client.get("/api/devices") : { ok: false };
  if (!said.ok) {
    if (Date.now() - mine.at > MINE_STALE) mine = { at: 0, kinds: new Map() };
    return mine.kinds;
  }
  const kinds = new Map((said.body?.devices || [])
    .filter((one) => !one.revoked && one.kind === "mac")
    .map((one) => [one.fingerprint, one.kind]));
  mine = { at: Date.now(), kinds };
  return kinds;
}

let switches = { phone: false, machines: false };

async function refreshSwitches() {
  const { config } = await readConfig();
  switches = { phone: !!config.phone, machines: !!config.machines };
  return switches;
}

function deviceMayReachSeats(who) {
  return mine.kinds.get(who) === "mac" && switches.machines;
}

let relay = null;

function theRelay() {
  if (relay) return relay;
  relay = createRelay({
    desk,
    sendTo: (who, kind, body) => { sayToPeer(who, kind, body).catch(() => {}); },
    mine: (who) => (mine.kinds.has(who) ? deviceMayReachSeats(who) : who === serverKey()),
    openSeat: async (mission) => {
      const asked = { ...mission, structured: true };
      delete asked.anon;
      const job = openJob(asked);
      await runJob(job, asked);
      return job.step === "failed" ? { error: job.error } : { id: job.id, name: job.name };
    },
    handBirth: (id, said) => {
      serverFor()
        .then((one) => one && one.client.post("/api/born", { id, ...said }))
        .catch(() => {});
    },
    allow: (who, seat) => {
      if (who === serverKey()) return true;
      if (anonymousSeat("local", seat)) return false;
      if (mine.kinds.has(who)) return deviceMayReachSeats(who);
      const lent = keyboards.get(seat);
      return !!lent && grantLive(lent) && lent.with === who;
    }
  });
  return relay;
}

async function followTeamNotes() {
  if (notesFollowed || SANDBOX || !DEV) return;
  const server = await serverFor();
  if (!server) return;
  refreshMyDevices().catch(() => {});
  knownServerKey = server.audience || "";
  notesFollowed = server.stream.follow("team-notes", (envelope) => {
    if (!envelope) return;
    if (SEAT_KINDS.has(envelope.kind)) {
      Promise.all([refreshMyDevices(), refreshSwitches()])
        .then(() => theRelay().take(envelope.from, envelope.kind, envelope.body))
        .catch(() => {});
      return;
    }
    if (!NOTE_KINDS.has(envelope.kind)) return;
    takeNote(envelope.kind, envelope.body, envelope.from).then(() => refreshLentTurns()).then(() => publishLive()).catch(() => {});
  });
}

async function noteToPeer(dev, kind, note, key = "") {
  const server = await serverFor();
  if (!server) return { ok: false, error: "no server answering here" };
  const to = key || await peerKeyOf(String(dev || ""));
  const said = await server.client.post("/api/peer-note", { dev: String(dev || ""), ...(to ? { to } : {}), kind, note });
  return said.ok ? { ok: true } : { ok: false, error: said.error || "the note did not leave" };
}

async function sendAsk(going) {
  const held = heldBack(going.text);
  if (held.length) return tellMyAgent(going.agent, going.to, heldBackSaid(held));
  const row = ((teamCache.data || {}).devs || []).find((d) => d.dev === going.to);
  const refuse = (why) => tellMyAgent(going.agent, going.to, why);
  if (!row) return refuse(`I do not know a hive called ${going.to}`);
  if (!row.up) return refuse(`${going.to}'s pod is asleep — nothing would land`);
  if (row.knocks === false) return refuse(`${going.to} ${NOT_TAKING_ASKS}`);
  const id = going.id || randomUUID();
  questionsOut.sent({ ...going, id });
  const sent = await noteToPeer(going.to, "ask", askOf(DEV, going.agent, going.text, Date.now(), id));
  if (!sent.ok) return refuse(`the question did not reach ${going.to}: ${sent.error}`);
}

async function tellMyAgent(seat, who, why) {
  await deliverSay(seat, who, why, `[hive] your question to ${who} went nowhere — ${why}`).catch(() => {});
}

async function drainOutHere() {
  const here = join(HIVE_HOME, "outbox");
  if (!DEV || !existsSync(here)) return;
  for (const file of readdirSync(here).filter((f) => f.endsWith(".json"))) {
    const full = join(here, file);
    let body = "";
    try { body = readFileSync(full, "utf8"); } catch { continue; }
    try { rmSync(full, { force: true }); } catch {}
    const going = readOutbox(body);
    if (going) await sendAsk(going).catch(() => {});
  }
}

async function collectAnswers() {
  for (const [seat, owed] of owing) {
    if (!owedLive(owed)) {
      owing.delete(seat);
      keepOwed();
      await noteToPeer(owed.to, "answer",
        answerOf(DEV, owed.agent, "no answer came in time — ask again, or reach out yourself", Date.now(), owed.id), owed.key).catch(() => {});
      continue;
    }
    let turns = [];
    try { turns = await turnsOfSeat(seat); } catch { continue; }
    if (turns.length <= owed.mark) continue;
    const last = turns[turns.length - 1];
    if (!last || last.who !== "seat") continue;
    owing.delete(seat);
    keepOwed();
    await noteToPeer(owed.to, "answer", answerOf(DEV, owed.agent, withoutSecrets(last.text), Date.now(), owed.id), owed.key).catch(() => {});
  }
}


async function tellTheAsker(dev, seat) {
  if (!DEV) return;
  await noteToPeer(dev, "knock", knockOf(DEV, seat, Date.now(), "yes"));
}

function rememberSeat(seat) {
  if (seat.anon) {
    anonSeats.set(seatKey(seat.where, seat.name), { openedAt: Date.now(), ...seat });
    newborn.delete(seatKey(seat.where, seat.name));
    return;
  }
  fleet.set(seatKey(seat.where, seat.name), { openedAt: Date.now(), ...withHost(seat) });
  newborn.delete(seatKey(seat.where, seat.name));
  shutSeats.delete(seatKey(seat.where, seat.name));
  saveFleet();
}

function withHost(seat) {
  if (seat.where !== "cloud") return seat;
  const known = fleet.get(seatKey("cloud", seat.name));
  const host = typeof seat.host === "string" ? seat.host : typeof known?.host === "string" ? known.host : currentHost();
  seatHosts.set(seat.name, host);
  return { ...seat, host };
}

function wakeHostsOfTheFleet() {
  for (const seat of fleetSeats("cloud")) {
    const host = hostOfRecord(seat);
    if (host && sshHosts.has(host)) activateHost(host);
  }
}

function forgetSeat(where, name) {
  const anon = anonSeats.get(seatKey(where, name));
  if (anon) {
    anonSeats.delete(seatKey(where, name));
    eraseAnonymousSeat(anon).catch(() => {});
  }
  if (fleet.delete(seatKey(where, name))) saveFleet();
  if (where === "cloud") seatHosts.delete(name);
  noteShutSeat(where, name);
  closingSeats.delete(seatKey(where, name));
  if ([...fleet.values()].some((seat) => seat.of === name && seat.where === where)) setImmediate(() => { sweepOrphanShells().catch(() => {}); });
}

function fleetSeats(where) {
  return [...fleet.values()].filter((seat) => seat.where === where);
}

function structuredSeat(where, name) {
  return seatRecord(where, name)?.kind === "structured";
}

const shellSeat = (where, name) => fleet.get(seatKey(where, name))?.kind === "shell";

/* a seat the pod could not bring back used to be deleted here, with no archive
   entry and no line anywhere: the grid simply had one card fewer, and whoever
   lost it assumed they had closed it. It goes to the archive now, carrying the
   reason, so a seat that cannot come back can still be found. */
function applyPrune(prune) {
  if (!prune.length) return;
  const at = Date.now();
  for (const { seat, why } of prune) {
    fleet.delete(seatKey(seat.where, seat.name));
    archivedSeats.set(seatKey(seat.where, seat.name), archiveEntry(seat, at, why));
    noteShutSeat(seat.where, seat.name);
    console.log(`fleet: ${seat.where} seat ${seat.name} went to the archive — ${why}`);
  }
  saveFleet();
  saveArchivedSeats();
  invalidateFleetCache();
}

function lastTouchedAt(file) {
  try { return statSync(file).mtimeMs; }
  catch { return 0; }
}

function seatLastActiveAt(seat) {
  const touched = [
    lastTouchedAt(join(HIVE_HOME, "events", `${seat.name}.ndjson`)),
    lastTouchedAt(join(HUB, ".hive/status", `${seat.name}.md`)),
    seat.id ? lastTouchedAt(join(CLAUDE_PROJECTS, projectSlug(seat.cwd || HUB), `${seat.id}.jsonl`)) : 0,
    Number(seat.openedAt) || 0
  ];
  return Math.max(...touched);
}

async function closeQuietSeats() {
  const { config } = await readConfig();
  const days = config.closeQuietAfterDays;
  if (!days) return;
  const held = new Set([...[...closingSeats].map((key) => key.replace(/^local:/, "")), ...[...spawning.values()].map((job) => job.name), ...Object.keys(readParked(HIVE_HOME)), ...Object.keys(readWatches(HIVE_HOME))]);
  const quiet = seatsGoneQuiet({
    seats: fleetSeats("local").filter(seatIsRestorable),
    sessions: (await collect()).sessions,
    lastActiveAt: seatLastActiveAt,
    days,
    now: Date.now(),
    held
  });
  for (const seat of quiet) {
    try {
      const said = await killSeatWindow(seat.name, "local");
      if (said?.ok === false) throw new Error(said.error || "the seat would not close");
      historyClosedSeat("local", seat.name);
      forgetSeat("local", seat.name);
      forgetSpawnJobsOf(spawning, seat.name, "local");
      await forgetShots(seat.name);
      invalidateFleetCache();
      console.log(`fleet: local seat ${seat.name} ${quietReason(days)}`);
    } catch (wrong) {
      console.log(`fleet: could not close the quiet seat ${seat.name} — ${wrong.message || wrong}`);
    }
  }
}

async function syncedClaudeSessions() {
  const claudeHome = process.env.CLAUDE_CLOUD_SESSIONS_HOME || join(HOME, ".claude");
  let synced;
  try { synced = JSON.parse(await readFile(join(claudeHome, "cloud-sessions.json"), "utf8")); } catch { return new Set(); }
  const ref = `refs/remotes/${synced?.git?.remoteName || "origin"}/${synced?.git?.branch || "main"}`;
  const listed = await shr("git", ["-C", join(claudeHome, "cloud-sessions", "repo"), "ls-tree", "-r", "--name-only", ref], { timeout: 30000, maxBuffer: 64 << 20 });
  return listed.ok ? syncedSessionIds(listed.out) : new Set();
}

async function openLocalSeatNames() {
  return new Set([
    ...fleetSeats("local").map((seat) => seat.name),
    ...(await collect()).sessions.filter((one) => one.where !== "cloud").map((one) => one.name),
    ...[...spawning.values()].map((job) => job.name),
    ...[...closingSeats].map((key) => key.replace(/^local:/, ""))
  ]);
}

const cloudSessionsOn = () => existsSync(join(process.env.CLAUDE_CLOUD_SESSIONS_HOME || join(HOME, ".claude"), "cloud-sessions.json"));

async function closedClaudeChats(open) {
  const sessionsDir = join(HIVE_HOME, "sessions");
  const openIds = new Set(fleetSeats("local").map((seat) => String(seat.id || "")).filter(Boolean));
  const closed = new Map();
  for (const file of readdirSafe(sessionsDir)) {
    if (!file.endsWith(".json")) continue;
    const name = file.slice(0, -".json".length);
    const meta = await readSeatMeta(sessionsDir, name);
    if (!meta || agentOf(meta) !== "claude") continue;
    const id = String(meta.session_id || "");
    if (open.has(name)) openIds.add(id);
    else closed.set(name, id);
  }
  return { closed, openIds };
}

async function sweepLeftBehind() {
  const trees = await readWorktrees(true);
  const taken = new Set(trees.filter((tree) => tree.seat).map((tree) => tree.path));
  const git = (args) => shr("git", args, { timeout: 60000, maxBuffer: 16 << 20 });
  const lent = await lentPackages([...new Set(trees.flatMap((tree) => [tree.main, tree.path]))], git);
  let gone = 0;
  let freed = 0;
  for (const row of worktreeRows(trees, { hours: STALE_WORKTREE_HOURS, measured: wtCache.measured })) {
    if (row.gone || !row.sweep || taken.has(row.path) || lendsToAnother(row.path, lent)) continue;
    if (await onlyOnThisMachine(row.path, git, row.main)) continue;
    const said = await dropWorktree(row, { gently: true });
    if (!said.ok) continue;
    gone += 1;
    freed += said.bytes;
  }
  if (gone) console.log(`worktrees: let go of ${gone} untouched for ${STALE_WORKTREE_HOURS} hours, with everything on the remote`);
  return freed;
}

async function foldQuietChats({ closed, openIds }) {
  const said = await foldClosedChats({ eventsDir: join(HIVE_HOME, "events"), projectsDir: CLAUDE_PROJECTS, closed, openIds, transcripts: !cloudSessionsOn(), say: (line) => console.log(line) });
  if (said.folded || said.expired) console.log(`fold: ${said.folded} file(s) of closed chats folded and ${said.expired} let go, ${Math.round(said.freed / 1048576)} MB freed`);
  return said.freed;
}

async function pruneQuietDiaries(days, open) {
  if (!days) return 0;
  const eventsDir = join(HIVE_HOME, "events");
  const sessionsDir = join(HIVE_HOME, "sessions");
  const diaries = await readDiaries(eventsDir);
  const metas = new Map();
  for (const { name } of diaries) if (!open.has(name)) metas.set(name, await readSeatMeta(sessionsDir, name));
  const here = new Set((await transcriptsIn(CLAUDE_PROJECTS)).filter((one) => one.folded).map((one) => one.id));
  const doomed = diariesToPrune({ diaries, open, metaOf: (name) => metas.get(name), synced: await syncedClaudeSessions(), here, days, now: Date.now() });
  let freed = 0;
  for (const { name, touchedAt } of doomed) {
    try {
      const diary = join(eventsDir, `${name}.ndjson`);
      const size = statSync(existsSync(diary) ? diary : foldedPath(diary)).size;
      await pruneDiary({ eventsDir, indexDir: join(HIVE_HOME, "events-index"), sessionsDir, name, meta: metas.get(name), touchedAt });
      freed += size;
    } catch (wrong) {
      console.log(`diaries: could not prune ${name} — ${wrong.message || wrong}`);
    }
  }
  if (doomed.length) console.log(`diaries: pruned ${doomed.length} closed chat(s) quiet for ${days}+ days, ${Math.round(freed / 1048576)} MB freed`);
  return freed;
}

const CLEANUP_STAMP = join(HIVE_HOME, "cleanup.json");
let cleaning = null;

async function cleanStorage() {
  const { config } = await readConfig();
  const days = config.cleanupAfterDays;
  const folders = config.cleanupFolders;
  let freed = 0;
  if (days) {
    const open = await openLocalSeatNames();
    const chats = await closedClaudeChats(open);
    if (folders.scratch) {
      const closedIds = new Set([...chats.closed.values()].filter((id) => id && !chats.openIds.has(id)));
      freed += (await sweepScratch({ root: scratchRoot(), closedIds }).catch(() => ({ freed: 0 }))).freed;
    }
    if (folders.worktrees) freed += await sweepLeftBehind().catch(() => 0);
    if (folders.events) {
      freed += await foldQuietChats(chats).catch(() => 0);
      freed += await pruneQuietDiaries(days, open).catch(() => 0);
    }
    if (folders.shots) freed += (await sweepOldShots(days, open).catch(() => ({ freed: 0 }))).freed;
    if (folders.videos) freed += (await sweepEntries(join(HIVE_HOME, "videos"), { days }).catch(() => ({ freed: 0 }))).freed;
    if (folders.traces) freed += (await sweepEntries(join(HIVE_HOME, "traces"), { days }).catch(() => ({ freed: 0 }))).freed;
    if (freed) console.log(`cleanup: freed ${Math.round(freed / 1048576)} MB untouched for ${days}+ days`);
  }
  const stamp = { at: Date.now(), freed };
  await writeCleanupStamp(CLEANUP_STAMP, stamp).catch(() => {});
  storageSized = { at: 0, sizes: new Map() };
  return stamp;
}

function cleanStorageOnce() {
  if (!cleaning) cleaning = cleanStorage().finally(() => { cleaning = null; });
  return cleaning;
}

async function cleanStorageWhenDue() {
  const stamp = await readCleanupStamp(CLEANUP_STAMP);
  if (!cleanupDue({ lastAt: stamp.at })) return null;
  return cleanStorageOnce();
}

const STORAGE_SIZE_FRESH = 600000;
let storageSized = { at: 0, sizes: new Map() };

async function measureStorage(force) {
  if (!force && storageSized.at && Date.now() - storageSized.at < STORAGE_SIZE_FRESH) return storageSized.sizes;
  const names = ["events", "videos", "shots", "traces", "shelf", "stt"].map((name) => join(HIVE_HOME, name)).concat(scratchRoot()).filter((path) => existsSync(path));
  const raw = await sh(...outOfTheWay(inBash(`du -sk ${[HIVE_HOME, ...names].map(quoted).join(" ")} 2>/dev/null`)), { timeout: 300000 });
  storageSized = { at: Date.now(), sizes: readDuSizes(raw) };
  return storageSized.sizes;
}

async function storageNow({ force = false } = {}) {
  const { config } = await readConfig();
  const sizes = await measureStorage(force);
  return storageReport({
    home: HIVE_HOME,
    sizes,
    outside: { scratch: sizes.get(scratchRoot()) ?? 0, worktrees: worktreeBrief()?.staleBytes ?? 0 },
    days: config.cleanupAfterDays,
    folders: config.cleanupFolders,
    stamp: await readCleanupStamp(CLEANUP_STAMP),
    shelfUnused: !!(await driveSetting())
  });
}

async function dropShelfCopy() {
  if (!(await driveSetting())) return { error: "this hive still publishes to the shelf, so its copy stays" };
  await rm(SHELF_HOME, { recursive: true, force: true });
  shelfCloned = "";
  storageSized = { at: 0, sizes: new Map() };
  return { ok: true };
}

function markRevived(restore) {
  const at = Date.now();
  for (const seat of restore) fleet.set(seatKey(seat.where, seat.name), { ...seat, revivedAt: at });
  if (restore.length) saveFleet();
}

function clearRevived(where, liveNames) {
  let touched = false;
  for (const name of liveNames) {
    const seat = fleet.get(seatKey(where, name));
    if (!seat?.revivedAt) continue;
    delete seat.revivedAt;
    touched = true;
  }
  if (touched) saveFleet();
}

function withRestingSleep(seat) {
  return { ...seat, asleep: comesBackAsleep(seat, { stateDir: HIVE_HOME }) };
}

async function restoreNatively(seats, autocompact) {
  const held = nativeRoom();
  const shared = await hubSeatEnv();
  const plan = localRestorePlan(seats, {
    engineDir: ENGINE_DIR,
    hub: HUB,
    hiveHome: HIVE_HOME,
    remoteControl: process.env.HIVE_REMOTE_CONTROL !== "0",
    autocompact
  });
  const out = [];
  for (const one of plan) {
    const opened = await held.open({ name: one.name, kind: one.kind, program: one.program, args: one.args, env: { ...shared, ...one.env }, cwd: one.cwd, fallback: one.fallback });
    out.push(opened.error ? { name: one.name, error: opened.error } : { name: one.name, ok: true });
  }
  return out;
}

/* on Windows the seats die with this server, so a boot is not a seat dying twice: whatever
   the fleet remembers comes back. Between boots the usual rule holds — a seat that dies
   within ten minutes of coming back waits, and one nothing can resume goes to the archive. */
async function reconcileNativeFleet(seats, { boot = false } = {}) {
  const liveNames = nativeRoom().list().map((one) => one.name);
  const live = new Set(liveNames);
  const planned = fleetPlan(seats, !boot, liveNames);
  const candidates = planned.restore.filter((seat) => !live.has(seat.name));
  applyPrune(planned.prune.filter((one) => one.why === GAVE_UP_NOTHING_TO_RESUME));
  await sweepOrphanShells();
  const missing = candidates.filter((seat) => stillToRestore(seat, inFleet));
  clearRevived("local", liveNames);
  const { restore, held } = withoutTheLiving(missing, await seatsStillAnswering(missing));
  tellHeldOnce(held, liveNames);
  if (!restore.length) return;
  const autocompact = await autocompactNow();
  const due = restore.filter(stillDue);
  if (!due.length) return;
  const brought = await restoreNatively(due.map(withRestingSleep), autocompact);
  const back = await settleRestored(due.filter((seat) => brought.find((one) => one.name === seat.name)?.ok));
  for (const one of brought) if (one.error) console.log(`fleet: leaving ${one.name} behind — ${one.error}`);
  if (!back.length) return;
  console.log(`fleet: brought ${back.length} local seat(s) back after a restart`);
  invalidateFleetCache();
}

const heldTold = new Set();

async function seatsStillAnswering(wanted) {
  const checks = await Promise.all(wanted.map(async (seat) => [seat.name, await seats.alive(seat.name).catch(() => false)]));
  return new Set(checks.filter(([, answers]) => answers).map(([name]) => name));
}

function tellHeldOnce(held, liveNames) {
  for (const name of liveNames) heldTold.delete(name);
  for (const seat of held) {
    if (heldTold.has(seat.name)) continue;
    heldTold.add(seat.name);
    console.log(`fleet: ${seat.name} has no window named after it, but ${HELD_STILL_ANSWERS}`);
  }
}

let firstLocalReconcile = true;

/* around a sleep or a wake the tmux client can answer "no server running" for a session
   that is alive and keeps every window; one such reading, taken as the whole fleet dead,
   opened a second chat for every seat. The session is only dead when it says so twice. */
async function localSessionSeenTwice() {
  const ask = () => shr(...viaBash(TMUX, ["has-session", "-t", LOCAL_SESSION]), { timeout: 8000 });
  const first = await ask();
  if (first.ok || !NO_TMUX_SESSION.test(first.error)) return first;
  await new Promise((resolve) => setTimeout(resolve, 3000));
  return ask();
}

async function reconcileLocalFleet() {
  const boot = firstLocalReconcile;
  firstLocalReconcile = false;
  if (!OWNS_FLEET) return;
  const seats = fleetSeats("local");
  if (!seats.length || !(await hasTmux())) return;
  if (NATIVE) return reconcileNativeFleet(seats, { boot });
  const has = await localSessionSeenTwice();
  if (!has.ok && !NO_TMUX_SESSION.test(has.error)) return;
  let liveNames = [];
  if (has.ok) {
    const r = await shr(TMUX, ["list-windows", "-t", LOCAL_SESSION, "-F", "#W"], { timeout: 8000 });
    if (!r.ok) return;
    liveNames = r.out.split("\n").map((l) => l.trim()).filter(Boolean);
  }
  const { restore: candidates, prune } = fleetPlan(seats, has.ok, liveNames);
  applyPrune(prune);
  await sweepOrphanShells();
  const missing = candidates.filter((seat) => stillToRestore(seat, inFleet));
  clearRevived("local", liveNames);
  const { restore, held } = withoutTheLiving(missing, await seatsStillAnswering(missing));
  tellHeldOnce(held, liveNames);
  if (!restore.length) return;
  await hubEnvIntoTmux();
  writeHiveShellRc(HIVE_HOME);
  const autocompact = await autocompactNow();
  const due = restore.filter(stillDue);
  if (!due.length) return;
  const script = localRestoreScript(due.map(withRestingSleep), {
    engineDir: ENGINE_DIR,
    hub: HUB,
    hiveHome: HIVE_HOME,
    shell: await terminalShell(),
    remoteControl: process.env.HIVE_REMOTE_CONTROL !== "0",
    autocompact
  });
  const r = await shr(...inBash(script), { timeout: 30000 });
  if (r.ok) {
    const back = await settleRestored(due);
    console.log(`fleet: brought ${back.length} local seat(s) back after a restart`);
    invalidateFleetCache();
  }
}

function tellSeatsNobodyLooksYet() {
  if (!OWNS_FLEET) return;
  for (const seat of fleetSeats("local")) {
    if (desk.watching.includes(seat.name)) continue;
    Promise.resolve().then(() => seats.command(seat.name, { type: "presence", watched: false })).catch(() => {});
  }
}

async function reconcileCloudFleet() {
  if (!OWNS_FLEET) return;
  const hosts = new Set(fleetSeats("cloud").map(hostOfRecord));
  for (const host of hosts) {
    if (host && !sshHosts.has(host)) continue;
    await onHost(host, () => reconcileCloudFleetOn(host)).catch(() => {});
  }
}

async function reconcileCloudFleetOn(host) {
  const seats = fleetSeats("cloud").filter((seat) => hostOfRecord(seat) === host);
  if (!seats.length) return;
  const listed = await onCloudSeats("GET", "");
  if (!listed.ok) return;
  for (const name of listed.body.ended || []) {
    if (!fleet.has(seatKey("cloud", name))) continue;
    historyClosedSeat("cloud", name);
    forgetSeat("cloud", name);
    console.log(`fleet: cloud seat ${name} ended on its own — closed`);
  }
  const still = seats.filter((seat) => fleet.has(seatKey("cloud", seat.name)));
  const liveNames = (listed.body.seats || []).map((one) => String(one.name || "")).filter(Boolean);
  const { restore, prune } = fleetPlan(still, true, liveNames);
  applyPrune(prune);
  clearRevived("cloud", liveNames);
  if (!restore.length) return;
  const compactAt = await autocompactNow();
  /* the plan was drawn from a snapshot; a seat closed while the tick was in flight
     would be brought straight back. Only what the fleet still remembers is restored. */
  const wanted = restore.filter((seat) => fleet.has(seatKey("cloud", seat.name)) && !closingSeats.has(seatKey("cloud", seat.name)));
  if (!wanted.length) return;
  const back = await onCloudSeats("POST", "/restore", { seats: wanted, compactAt });
  if (!back.ok) return;
  const brought = (back.body.restored || []).length;
  markRevived(wanted.filter((seat) => (back.body.restored || []).includes(seat.name)));
  if (brought) console.log(`fleet: brought ${brought} cloud seat(s) back after the box came up`);
  for (const one of back.body.skipped || []) console.log(`fleet: ${one.name} stayed behind — ${one.why}`);
  invalidateFleetCache();
  podCache.at = 0;
}

let fleetTicking = false;

async function fleetTick() {
  if (fleetTicking) return;
  fleetTicking = true;
  try {
    await fleetAsWritten();
    wakeHostsOfTheFleet();
    await reconcileLocalFleet();
    await reconcileCloudFleet();
  } catch {} finally {
    fleetTicking = false;
  }
}

const REPO = pickRepo(
  [process.env.HIVE_REPO, readHiveEnvConfig().HIVE_REPO, join(HERE, ".."), join(HUB, REPO_FOLDER)],
  (dir) => existsSync(join(dir, ".git"))
);
const PACKAGED = runsFromBundle(HERE, REPO);
const APP_DIR = REPO ? join(REPO, "app") : HERE;
const BUILD_STAMP = (() => {
  try { return JSON.parse(readFileSync(join(HERE, "build.json"), "utf8")); } catch { return {}; }
})();
const BUILT_FROM = String(BUILD_STAMP.sha || "");
const BUILT_ON = String(BUILD_STAMP.at || "");
const BUILT_CHANNEL = channelOfBuild(BUILD_STAMP);
const stampedRelease = () => (PACKAGED
  ? { tag: stampedTagOf(BUILD_STAMP), number: Number(BUILD_STAMP.release || 0) || 0, sha: BUILT_FROM, at: BUILT_ON, branch: String(BUILD_STAMP.branch || "") }
  : { tag: "", number: 0, sha: "", at: "", branch: "" });

const SHIPPED = process.env.HIVE_APP_SHIPPED || HERE;
const RELEASE_TEAM = signingTeam({ here: HERE, shipped: SHIPPED, read: readFileSync });
const RELEASE_ASSET = process.platform === "darwin" && process.arch === "arm64" ? "Hive-arm64.zip"
  : process.platform === "linux" && process.arch === "x64"
    ? (rpmInstallOf(process.env.HIVE_APP_BUNDLE) ? "Hive-x86_64.rpm" : "Hive-x86_64.AppImage")
  : process.platform === "win32" && process.arch === "x64" ? "Hive-x64.exe"
  : "";
const SHELL_PRINT = String(BUILD_STAMP.shell || "");
const SHIPPED_SDK = sdkAgreement(join(SHIPPED, ".."), readFileSync);
const PACK_ASSET = PACKAGED && SHIPPED_SDK.agrees ? packOf(SHELL_PRINT) : "";
if (PACKAGED && !SHIPPED_SDK.agrees) {
  console.log(`hive: the bundle carries claude-agent-sdk ${SHIPPED_SDK.shipped || "none"} while its lockfile asks for ${SHIPPED_SDK.locked || "nothing"} — updates take the full build until a bundle agrees with itself`);
}
const CURRENT_JS = join(HIVE_HOME, "js", "current.json");
const STAGING = join(HIVE_HOME, "updates");
const UPDATE_FRESH = 300000;

let updateCache = { at: 0, data: null, running: false, remoteSha: "" };
let updatePhase = { step: "", done: 0, total: 0 };
let saidNoReleaseRepo = false;

const emptyUpdate = () => ({ behind: 0, commits: [], notes: [], quiet: 0, news: [], branch: "", packaged: PACKAGED, repo: REPO, via: "", tag: "", asset: "", mine: stampedRelease() });

const releaseHome = createReleaseHome({
  own: releaseRepoOfBuild(),
  ask: (args) => shr(...viaBash("gh", args), { timeout: 20000 })
});

async function releasesFromGithub() {
  const query = releasesQuery(await releaseHome(RELEASE_REPO));
  if (!query) {
    if (!saidNoReleaseRepo) {
      saidNoReleaseRepo = true;
      console.log("hive: no release repository to ask — updates fall back to the checkout until HIVE_RELEASE_REPO or the bundle's own name says where the releases live");
    }
    return null;
  }
  const r = await shr(...viaBash("gh", ["api", query]), { timeout: 20000 });
  if (!r.ok) return null;
  try { const parsed = JSON.parse(r.out); return Array.isArray(parsed) ? parsed : null; } catch { return null; }
}

const runningCommit = () => commitInCheckout({
  packaged: PACKAGED,
  builtFrom: BUILT_FROM,
  knows: async (sha) => (await shr("git", ["-C", REPO, "cat-file", "-e", `${sha}^{commit}`], { timeout: 5000 })).ok
});

async function updateChannel() {
  try { return channelOf((await readConfig()).config.channel); } catch { return "stable"; }
}

async function publishedUpdate(channel) {
  if (!PACKAGED || !RELEASE_ASSET) return null;
  const releases = await releasesFromGithub();
  const stamped = stampedRelease();
  const found = releases ? updatePicked(releases, BUILT_FROM, { pack: PACK_ASSET, bundle: RELEASE_ASSET, number: stamped.number, channel }) : null;
  const published = releases ? releaseOf(releases, BUILT_FROM, BUILT_CHANNEL) : null;
  const mine = { ...stamped, ...(published || {}), number: published?.number || stamped.number };
  return found ? { ...found, branch: channel === "nightly" ? "nightly" : "main", channel, packaged: true, repo: REPO, mine } : null;
}

async function gitUpdate() {
  if (!REPO) return null;
  const tip = (await sh("git", ["-C", REPO, "ls-remote", "origin", "refs/heads/main"], { timeout: 12000 })).split(/\s/)[0] || "";
  const known = (await sh("git", ["-C", REPO, "rev-parse", "origin/main"], { timeout: 5000 })).trim();
  if (tip && tip !== known) await sh("git", ["-C", REPO, "fetch", "origin", "main", "--quiet"], { timeout: 25000 });
  const mine = await runningCommit();
  if (!mine) return null;
  const behind = Number((await sh("git", ["-C", REPO, "rev-list", "--count", `${mine}..origin/main`], { timeout: 8000 })).trim() || 0);
  const subjects = behind
    ? (await sh("git", ["-C", REPO, "log", "--no-merges", "--format=%s", `${mine}..origin/main`], { timeout: 8000 })).split("\n").filter(Boolean)
    : [];
  const { notes, quiet } = notesFromSubjects(subjects.map((subject) => ({ subject, pr: "" })));
  const branch = (await sh("git", ["-C", REPO, "rev-parse", "--abbrev-ref", "HEAD"], { timeout: 5000 })).trim();
  const stamped = stampedRelease();
  const head = mine === "HEAD" ? (await sh("git", ["-C", REPO, "rev-parse", "HEAD"], { timeout: 5000 })).trim() : mine;
  return {
    data: {
      behind: notes.length || behind,
      notes: notes.slice(0, 40),
      commits: notes.map((note) => note.text).slice(0, 12),
      quiet,
      branch,
      packaged: PACKAGED,
      repo: REPO,
      via: "git",
      tag: "",
      asset: "",
      mine: { ...stamped, sha: stamped.sha || head, branch }
    },
    tip
  };
}

async function checkUpdate(force) {
  const channel = await updateChannel();
  const fresh = updateCache.data && updateCache.channel === channel && Date.now() - updateCache.at < UPDATE_FRESH;
  if ((fresh && !force) || updateCache.running) return updateCache.data || emptyUpdate();
  updateCache.running = true;
  try {
    const published = await publishedUpdate(channel);
    if (published) {
      updateCache = { at: Date.now(), data: published, running: false, remoteSha: "", channel };
      return published;
    }
    const fromGit = await gitUpdate();
    if (fromGit) updateCache = { at: Date.now(), data: fromGit.data, running: false, remoteSha: fromGit.tip, channel };
  } catch {} finally {
    updateCache.running = false;
  }
  return updateCache.data || emptyUpdate();
}

function sweepStaging(keep) {
  try {
    for (const entry of readdirSync(STAGING)) {
      if (entry !== keep) rmSync(join(STAGING, entry), { recursive: true, force: true });
    }
  } catch {}
}

const sizeOf = (path) => { try { return statSync(path).size; } catch { return 0; } };

function watchDownload(zip, total) {
  updatePhase = { step: "downloading", done: 0, total };
  const tick = setInterval(() => { updatePhase = { step: "downloading", done: sizeOf(zip), total }; }, 400);
  return () => clearInterval(tick);
}

function leadBytes(file) {
  try {
    const fd = openSync(file, "r");
    const head = Buffer.alloc(4);
    readBytesSync(fd, head, 0, 4, 0);
    closeSync(fd);
    return head;
  } catch { return Buffer.alloc(0); }
}

function stageAppImage(file) {
  updatePhase = { step: "checking the download", done: 0, total: 0 };
  const head = leadBytes(file);
  if (head.length !== 4 || head[0] !== 0x7f || head.slice(1, 4).toString() !== "ELF") {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: "the download is not an executable for this computer, so it stays where it is" };
  }
  try { chmodSync(file, 0o755); } catch {}
  updateCache = { at: 0, data: null, running: false, remoteSha: "" };
  updatePhase = { step: "restarting", done: 0, total: 0 };
  if (!process.env.HIVE_APP_BUNDLE) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { ok: true, note: `the new version is at ${file} — quit the app and put it in place of yours` };
  }
  setTimeout(() => console.log(`hive: update staged ${file}`), 400);
  return { ok: true };
}

function stageRpm(file) {
  updatePhase = { step: "checking the download", done: 0, total: 0 };
  const head = leadBytes(file);
  if (head.length !== 4 || head[0] !== 0xed || head[1] !== 0xab || head[2] !== 0xee || head[3] !== 0xdb) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: "the download is not an rpm package, so it stays where it is" };
  }
  updateCache = { at: 0, data: null, running: false, remoteSha: "" };
  updatePhase = { step: "restarting", done: 0, total: 0 };
  if (!process.env.HIVE_APP_BUNDLE) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { ok: true, note: `the new version is at ${file} — install it with sudo rpm -U --replacepkgs --oldpackage` };
  }
  setTimeout(() => console.log(`hive: update staged ${file}`), 400);
  return { ok: true };
}

function stageInstaller(file) {
  updatePhase = { step: "checking the download", done: 0, total: 0 };
  const head = leadBytes(file);
  if (head.length < 2 || head[0] !== 0x4d || head[1] !== 0x5a) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: "the download is not a Windows installer, so it stays where it is" };
  }
  updateCache = { at: 0, data: null, running: false, remoteSha: "" };
  updatePhase = { step: "restarting", done: 0, total: 0 };
  if (!process.env.HIVE_APP_BUNDLE) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { ok: true, note: `the new version is at ${file} — quit the app and run it` };
  }
  setTimeout(() => console.log(`hive: update staged ${file}`), 400);
  return { ok: true };
}

async function applyPack(state) {
  const into = jsRootOf(HIVE_HOME, state.tag);
  const stage = join(STAGING, state.tag);
  const pack = join(stage, state.asset);
  const sig = join(stage, signatureOf(state.asset));
  sweepStaging(state.tag);
  const stopWatching = watchDownload(pack, Number(state.assetSize || 0));
  const got = await shr(...inBash(downloadScript({ url: state.assetUrl, zip: pack })), { timeout: 600000 });
  stopWatching();
  if (!got.ok) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: `the download failed: ${got.error.slice(0, 200)}` };
  }
  updatePhase = { step: "checking the signature", done: 0, total: 0 };
  const gotSignature = await shr(...inBash(downloadScript({ url: state.signatureUrl, zip: sig })), { timeout: 60000 });
  if (!gotSignature.ok) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: `the signature of ${state.asset} did not come down, so it stays where it is` };
  }
  let signed = false;
  try { signed = verifyPack({ bytes: readFileSync(pack), signature: readFileSync(sig) }); } catch {}
  if (!signed) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: `${state.asset} is not signed by the key this Hive was built with, so it stays where it is` };
  }
  updatePhase = { step: "unpacking", done: 0, total: 0 };
  const opened = await shr(...inBash(unpackPackScript({ pack, into, shipped: SHIPPED })), { timeout: 120000 });
  if (!opened.ok) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: `unpacking the download failed: ${opened.error.slice(0, 200)}` };
  }
  try {
    mkdirSync(dirname(CURRENT_JS), { recursive: true });
    writeFileSync(CURRENT_JS, `${JSON.stringify({ tag: state.tag, print: SHELL_PRINT, at: new Date().toISOString() }, null, 2)}\n`);
  } catch (wrong) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: `the new version unpacked but could not be pointed at: ${String(wrong.message || wrong).slice(0, 160)}` };
  }
  await shr(...inBash(sweepJsScript({ home: HIVE_HOME, keep: [basename(into), "current.json"] })), { timeout: 30000 });
  updateCache = { at: 0, data: null, running: false, remoteSha: "" };
  updatePhase = { step: "restarting", done: 0, total: 0 };
  setTimeout(() => console.log("hive: js update applied"), 400);
  return { ok: true };
}

async function applyPublished(state) {
  if (state.via === "pack" && state.asset && state.assetUrl && state.signatureUrl) return applyPack(state);
  if (!state.asset || !state.assetUrl) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: `the release ${state.tag} carries no ${RELEASE_ASSET} — that build has to be published before you can take it` };
  }
  sweepStaging(state.tag);
  const into = join(STAGING, state.tag);
  const zip = join(into, state.asset);
  const stopWatching = watchDownload(zip, Number(state.assetSize || 0));
  const got = await shr(...inBash(downloadScript({ url: state.assetUrl, zip })), { timeout: 1200000 });
  stopWatching();
  if (!got.ok) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: `the download failed: ${got.error.slice(0, 200)}` };
  }
  if (state.asset.endsWith(".AppImage")) return stageAppImage(zip);
  if (state.asset.endsWith(".rpm")) return stageRpm(zip);
  if (state.asset.endsWith(".exe")) return stageInstaller(zip);
  updatePhase = { step: "unpacking", done: 0, total: 0 };
  const unpacked = join(into, "bundle");
  const opened = await shr(...inBash(unpackScript({ zip, into: unpacked })), { timeout: 300000 });
  if (!opened.ok) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: `unpacking the download failed: ${opened.error.slice(0, 200)}` };
  }
  const fresh = unpackedBundle(unpacked, existsSync(unpacked) ? readdirSync(unpacked) : [], existsSync);
  if (!fresh) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: "the download had no Hive.app inside it" };
  }
  if (!RELEASE_TEAM) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: `this build was made outside the release line and carries no signing team, so there is nothing to check the download against — the release is unpacked at ${fresh}: quit the hive and put that Hive.app in place of yours` };
  }
  updatePhase = { step: "checking the signature", done: 0, total: 0 };
  const signed = await shr(...inBash(verifyScript({ bundle: fresh, team: RELEASE_TEAM })), { timeout: 120000 });
  if (!signed.ok) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { error: `the download is not a Hive signed by the team's certificate, so it stays where it is: ${signed.error.slice(0, 160)}` };
  }
  updateCache = { at: 0, data: null, running: false, remoteSha: "" };
  updatePhase = { step: "restarting", done: 0, total: 0 };
  if (!process.env.HIVE_APP_BUNDLE) {
    updatePhase = { step: "", done: 0, total: 0 };
    return { ok: true, note: `the new version is in ${unpacked} — quit the app and put it in place of yours` };
  }
  setTimeout(() => console.log(`hive: update staged ${fresh}`), 400);
  return { ok: true };
}


const SYNCABLE_REPO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

function gitSaid(error) {
  const lines = String(error || "").split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /^(fatal|error):|denied|not found|authentication|could not/i.test(l)) || lines.pop() || "?";
}

function looseOf(porcelain, dir) {
  const fields = String(porcelain || "").split("\0");
  const copy = [];
  const gone = [];
  for (let i = 0; i < fields.length; i++) {
    const entry = fields[i];
    if (entry.length < 4) continue;
    const mark = entry[0];
    const path = entry.slice(3);
    if (mark === "R" || mark === "C") {
      const origin = fields[++i];
      if (origin && !existsSync(join(dir, origin))) gone.push(origin);
    }
    (existsSync(join(dir, path)) ? copy : gone).push(path);
  }
  const travels = (p) => p !== ".worktrees/" && p !== ".worktrees" && !p.startsWith(".worktrees/");
  return { copy: copy.filter(travels), gone: gone.filter(travels) };
}

const WT_LIST_FRESH = 60000;
const WT_MEASURE_FRESH = 3600000;
const WT_IDLE_HOURS = 1;

const WORKTREE_WALK = [
  'seen=""',
  'for dir in "$1"/*/; do',
  '  [ -e "$dir.git" ] || continue',
  '  common=$(git -C "$dir" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || continue',
  '  case " $seen " in *" $common "*) continue ;; esac',
  '  seen="$seen $common"',
  '  printf "==repo\\t%s\\n" "$common"',
  '  git -C "$dir" worktree list --porcelain 2>/dev/null',
  '  echo ""',
  'done',
  'true'
].join("\n");

function readWorktreeWalk(raw) {
  const trees = [];
  let main = "";
  let repo = "";
  let at = null;
  const shut = () => { if (at) { trees.push(at); at = null; } };
  for (const line of String(raw || "").split("\n")) {
    if (line.startsWith("==repo\t")) {
      shut();
      main = line.slice(7).trim().replace(/\/?\.git\/?$/, "");
      repo = main.split("/").filter(Boolean).pop() || main;
      continue;
    }
    if (!line.trim()) { shut(); continue; }
    const [word, ...rest] = line.split(" ");
    const said = rest.join(" ").trim();
    if (word === "worktree") { shut(); at = { repo, main, path: said, branch: "", head: "", locked: false, gone: false }; continue; }
    if (!at) continue;
    if (word === "HEAD") Object.assign(at, { head: said.slice(0, 8), tip: said });
    else if (word === "branch") at.branch = said.replace(/^refs\/heads\//, "");
    else if (word === "locked") at.locked = true;
  }
  shut();
  return trees.filter((tree) => tree.path && tree.path !== tree.main);
}

function worktreeTouched(path) {
  let newest = 0;
  const look = (file) => { try { newest = Math.max(newest, statSync(file).mtimeMs); } catch {} };
  look(path);
  try {
    const said = readFileSync(join(path, ".git"), "utf8");
    const dir = said.replace(/^gitdir:\s*/, "").trim();
    if (dir) { look(join(dir, "HEAD")); look(join(dir, "logs/HEAD")); }
  } catch {}
  return Math.round(newest);
}

/* the five gates a worktree has to pass before anything deletes it — a seat sitting in it,
   a folder git could not read, a file nobody committed, a commit nobody pushed, a lock somebody put there on purpose */
function worktreeKeep(tree) {
  if (tree.seat) return "seat";
  if (tree.unread) return "unread";
  if (tree.loose) return "loose";
  if (tree.ahead) return "ahead";
  if (tree.locked) return "locked";
  return "";
}

function worktreeRows(trees, { hours = WT_IDLE_HOURS, measured = new Map(), now = Date.now() } = {}) {
  const wait = Math.max(1, Number(hours) || WT_IDLE_HOURS) * 3600000;
  const left = STALE_WORKTREE_HOURS * 3600000;
  return trees.map((tree) => {
    const size = measured.get(tree.path);
    const touched = Number(tree.touched) || 0;
    const age = touched ? now - touched : 0;
    const seat = tree.seat && (!touched || age < left) ? tree.seat : "";
    const held = { ...tree, seat };
    const keep = worktreeKeep(held);
    const idle = !!tree.gone || (!seat && !!touched && age >= wait);
    return { ...held, bytes: tree.gone ? 0 : (size?.bytes ?? null), touched, age, keep, idle, sweep: idle && !keep };
  });
}

function worktreeSummary(rows) {
  const weigh = (list) => list.reduce((n, row) => n + (row.bytes || 0), 0);
  const sweep = rows.filter((row) => row.sweep);
  const stale = rows.filter((row) => row.sweep && !row.gone && row.age >= STALE_WORKTREE_HOURS * 3600000);
  return {
    count: rows.length,
    stale: stale.length,
    staleBytes: weigh(stale),
    staleHours: STALE_WORKTREE_HOURS,
    idle: rows.filter((row) => row.idle).length,
    sweep: sweep.length,
    bytes: weigh(rows),
    idleBytes: weigh(sweep),
    sized: rows.every((row) => row.gone || row.bytes !== null)
  };
}

const wtBornAt = Date.now();

let wtCache = { at: 0, triedAt: 0, failed: false, trees: [], running: null, measured: new Map(), measuredAt: 0, measuring: null };

const askGit = (args) => shr("git", args, { timeout: 15000, env: { GIT_TERMINAL_PROMPT: "0" } });

const countOutPullHeads = createPullHeads({ git: askGit });

const readGone = createGoneReader({ git: askGit });

async function seatFolders() {
  const live = await localWindows().catch(() => []);
  const rows = [];
  for (const { name } of live) {
    const seat = fleet.get(seatKey("local", name));
    for (const tree of trails.get(seat?.id)?.trees || []) if (tree.path) rows.push({ name, cwd: tree.path });
    try {
      const cwd = JSON.parse(readFileSync(join(HIVE_HOME, "sessions", `${name}.json`), "utf8")).cwd || "";
      if (cwd) rows.push({ name, cwd });
    } catch {}
  }
  return rows;
}

async function measureWorktrees(paths) {
  const measured = new Map();
  if (!paths.length) return measured;
  const raw = await sh(...outOfTheWay(inBash(`du -sk ${paths.map(quoted).join(" ")} 2>/dev/null`)), { timeout: 300000 });
  const sizes = new Map();
  for (const line of String(raw || "").split("\n")) {
    const found = line.match(/^\s*(\d+)\s+(.+)$/);
    if (found) sizes.set(found[2].trim(), Number(found[1]) * 1024);
  }
  for (const path of paths) {
    measured.set(path, { bytes: sizes.has(path) ? sizes.get(path) : null, at: Date.now() });
  }
  return measured;
}

async function scanWorktrees() {
  const raw = await sh(...inBash(`set -- ${quoted(HUB)}\n${WORKTREE_WALK}`), { timeout: 90000 });
  const trees = readWorktreeWalk(raw);
  for (const tree of trees) tree.gone = !existsSync(tree.path);
  const here = trees.filter((tree) => !tree.gone);
  const stats = here.length
    ? readWorktreeStats(await sh(...inBash(`set -- ${here.map((tree) => quoted(tree.path)).join(" ")}\n${WORKTREE_STATS}`), { timeout: 120000 }))
    : new Map();
  const seats = await seatFolders();
  for (const tree of trees) {
    Object.assign(tree, tree.gone ? await readGone(tree) : stats.get(tree.path) || UNREAD);
    tree.touched = tree.gone ? 0 : worktreeTouched(tree.path);
    tree.seat = seats.find((seat) => inTree(seat.cwd, tree.path))?.name || "";
  }
  return countOutPullHeads(trees);
}

async function readWorktrees(force) {
  if (!force && wtCache.at && Date.now() - wtCache.at < WT_LIST_FRESH) return wtCache.trees;
  if (!wtCache.running) {
    wtCache.triedAt = Date.now();
    wtCache.running = scanWorktrees()
      .then((trees) => { wtCache = { ...wtCache, at: Date.now(), failed: false, trees, running: null }; return trees; })
      .catch(() => { wtCache = { ...wtCache, failed: true, running: null }; return wtCache.trees; });
  }
  return wtCache.at ? wtCache.trees : wtCache.running;
}

function keepMeasuring(force) {
  if (wtCache.measuring) return true;
  const paths = wtCache.trees.filter((tree) => !tree.gone).map((tree) => tree.path);
  const fresh = wtCache.measuredAt && Date.now() - wtCache.measuredAt < WT_MEASURE_FRESH;
  const missing = paths.filter((path) => !wtCache.measured.has(path));
  const again = force || !fresh;
  if (!again && !missing.length) return false;
  const wanted = again ? paths : missing;
  if (!wanted.length) return false;
  wtCache = { ...wtCache, measuring: measureWorktrees(wanted)
    .then((got) => {
      const measured = again ? new Map() : new Map(wtCache.measured);
      for (const [path, size] of got) measured.set(path, size);
      wtCache = { ...wtCache, measured, measuredAt: Date.now(), measuring: null };
    })
    .catch(() => { wtCache = { ...wtCache, measuring: null }; }) };
  return true;
}

async function worktreeReport({ force = false, hours = WT_IDLE_HOURS } = {}) {
  const trees = await readWorktrees(force);
  const measuring = keepMeasuring(force);
  const rows = worktreeRows(trees, { hours, measured: wtCache.measured });
  return { hub: HUB, hours, measuring, at: new Date().toISOString(), ...worktreeSummary(rows), trees: rows };
}

function worktreeBrief() {
  if (lookDue({ lastAt: wtCache.triedAt, failed: wtCache.failed, bornAt: wtBornAt })) readWorktrees(true).catch(() => {});
  if (!wtCache.at) return null;
  return { ...worktreeSummary(worktreeRows(wtCache.trees, { measured: wtCache.measured })), measuring: !!wtCache.measuring };
}

async function dropWorktree(row, { gently = false } = {}) {
  const said = await shr("git", ["-C", row.main, "worktree", "remove", ...(gently ? [] : ["--force"]), ...(row.locked ? ["--force"] : []), row.path], { timeout: 180000 });
  wtCache = { ...wtCache, at: 0 };
  if (!said.ok && (row.gone || existsSync(row.path))) return { error: gitSaid(said.error) };
  const measured = new Map(wtCache.measured);
  measured.delete(row.path);
  wtCache = { ...wtCache, measured };
  return { ok: true, path: row.path, bytes: row.bytes || 0 };
}

async function removeWorktree(path, force) {
  const rows = worktreeRows(await readWorktrees(true), { measured: wtCache.measured });
  const row = rows.find((one) => one.path === path);
  if (!row) return { error: "that folder is not a worktree this machine knows" };
  if (row.seat) return { error: `the seat ${row.seat} is working in it` };
  if (!force && row.keep) return { error: "it still holds work nobody kept" };
  return dropWorktree(row);
}

async function sweepWorktrees(hours) {
  const rows = worktreeRows(await readWorktrees(true), { hours, measured: wtCache.measured });
  const removed = [];
  const kept = [];
  for (const row of rows) {
    if (!row.idle) continue;
    if (!row.sweep) { kept.push({ path: row.path, repo: row.repo, branch: row.branch, keep: row.keep }); continue; }
    const said = await dropWorktree(row);
    if (said.ok) removed.push({ path: row.path, repo: row.repo, branch: row.branch, bytes: row.bytes || 0 });
    else kept.push({ path: row.path, repo: row.repo, branch: row.branch, error: said.error });
  }
  return { removed, kept, freed: removed.reduce((n, one) => n + one.bytes, 0) };
}









async function insideTheServer() {
  const server = await serverFor();
  if (!server) return null;
  const said = await server.client.get("/api/inside");
  return said.ok ? said.body : null;
}

let openPairing = null;
let pairedBeforeTheCode = null;
const pairedMark = (one) => `${one.fingerprint}@${one.pairedAt}`;

function codeWasUsed(phones) {
  if (!openPairing || !pairedBeforeTheCode || phones.error) return false;
  return (phones.devices || []).some((one) => one.kind === openPairing.kind && !pairedBeforeTheCode.has(pairedMark(one)));
}

const SERVICE_CODE_TTL_MS = 30 * 60 * 1000;

async function openInvites() {
  const server = await serverFor();
  if (!server) return [];
  return (await server.client.get("/api/invites")).body?.invites || [];
}

async function portariaDoor() {
  const server = await serverFor();
  return server ? { where: "cloud", server } : { where: "", server: null };
}

const PHONES_WAIT_MS = 5000;

const phonesInTime = () => Promise.race([
  phoneBridge.devices(),
  new Promise((go) => { setTimeout(go, PHONES_WAIT_MS, { error: "the server took too long to list them", devices: [] }).unref(); })
]);

async function portariaState() {
  const door = await portariaDoor();
  const server = door.server;
  if (!server) return { error: "no server answered — neither the one that stays online nor the one on this machine" };

  const [devices, peers, invites, phones] = await Promise.all([
    server.client.get("/api/devices"),
    server.client.get("/api/peers"),
    server.client.get("/api/invites"),
    phonesInTime()
  ]);

  const live = (devices.body?.devices || []).filter((d) => !d.revoked);
  const here = servers.identity.fingerprint;
  const rows = live.filter((d) => d.kind !== "peer").map((one) => ({ ...one, here: one.fingerprint === here, fromFile: !one.pairedAt && !one.lastSeen }));
  for (const one of phones.devices || []) {
    const door = { hosted: !!one.hosted, waiting: !!one.waiting, check: one.check || "", changed: !!one.changed };
    const known = rows.find((row) => row.fingerprint === one.fingerprint);
    if (known) Object.assign(known, door, door.waiting && one.name ? { name: one.name } : {});
    else rows.push({ fingerprint: one.fingerprint, name: one.name, kind: one.kind, pairedAt: one.pairedAt, lastSeen: one.lastSeen, online: !!one.online, app: one.app || "", revoked: false, here: false, fromFile: false, ...door });
  }
  const mine = rows.find((row) => row.here);
  if (mine) mine.check = phones.check || "";

  const known = peers.body?.peers || [];
  const people = [
    ...known.map((one) => ({ fingerprint: one.fingerprint, name: one.name, knownAt: one.knownAt, fromFile: false })),
    ...live.filter((d) => d.kind === "peer" && !known.some((one) => one.fingerprint === d.fingerprint))
      .map((d) => ({ fingerprint: d.fingerprint, name: d.name, knownAt: d.pairedAt, fromFile: true }))
  ];

  if (openPairing && (openPairing.expiresAt <= Date.now() || codeWasUsed(phones))) openPairing = null;
  if (openPairing && !pairedBeforeTheCode && !phones.error) pairedBeforeTheCode = new Set((phones.devices || []).map(pairedMark));

  return {
    door: door.where,
    me: peers.body?.me || null,
    devices: rows,
    peers: people,
    invites: invites.body?.invites || [],
    used: invites.body?.used || [],
    pairing: openPairing,
    phone: { ...phoneBridge.state(), error: phones.error || "" }
  };
}

async function portariaDo(op, data) {
  const { server } = await portariaDoor();
  if (!server) return { error: "no server answered — neither the one that stays online nor the one on this machine" };

  if (op === "pair" || op === "pair-service" || op === "pair-screen") {
    const kind = op === "pair-service" ? "service" : op === "pair-screen" ? "screen" : "phone";
    const [said, before] = await Promise.all([
      phoneBridge.openCode(kind === "phone" ? {} : { kind, ttlMs: SERVICE_CODE_TTL_MS }),
      phoneBridge.devices()
    ]);
    if (said.error) return { error: said.error };
    pairedBeforeTheCode = before.error ? null : new Set((before.devices || []).map(pairedMark));
    openPairing = { code: said.code, expiresAt: Number(said.expiresAt) || 0, kind };
    writeConfig({ phone: true, ...(kind === "screen" ? { machines: true } : {}) }).catch(() => {});
    phoneBridge.tick().catch(() => {});
    return openPairing;
  }

  if (op === "unpair") {
    openPairing = null;
    return { closed: true };
  }

  if (op === "allow") return phoneBridge.allow(data.fingerprint, data.check);

  if (op === "revoke") {
    const phones = await phoneBridge.devices();
    const paired = (phones.devices || []).find((one) => one.fingerprint === String(data.fingerprint || ""));
    if (paired) {
      const gone = await phoneBridge.revoke(paired.fingerprint);
      if (gone.error || paired.kind !== "mac") return gone.error ? { error: gone.error } : { revoked: true };
    }
    const said = await server.client.post("/api/devices/revoke", { fingerprint: String(data.fingerprint || "") });
    return said.ok ? { revoked: true } : { error: said.error || "that device would not go" };
  }

  if (op === "invite") {
    const said = await server.client.post("/api/invites", {});
    return said.ok ? { link: said.body.link, expiresAt: said.body.expiresAt } : { error: said.error || "no invite came out" };
  }

  if (op === "cancel") {
    const said = await server.client.post("/api/invites/cancel", { link: String(data.link || "") });
    return said.ok ? { cancelled: true } : { error: said.error || "that invite would not go" };
  }

  if (op === "forget") {
    const said = await server.client.post("/api/peers/forget", { fingerprint: String(data.fingerprint || "") });
    if (said.ok) bondDesk.personGone(String(data.fingerprint || "")).catch(() => {});
    return said.ok ? { forgotten: true } : { error: said.error || "that peer would not go" };
  }

  if (op === "join") {
    const link = String(data.link || "").trim();
    if (!link) return { error: "no link to go in with" };
    const said = await server.client.post("/api/join", { link });
    return said.ok ? { joined: true, peer: said.body?.peer || null } : { error: said.error || "that link would not open" };
  }

  return { error: "no such thing to do" };
}


function invalidatePod() {
  podCache.at = 0;
  podUpCache = { at: 0, up: false, asking: null };
  invalidateFleetCache();
}

async function inPod(script, timeout = 30000) {
  return onTheServer(script, [], { timeout });
}

const RESTART_RC = `tmux kill-session -t rc 2>/dev/null
tmux new-session -d -s rc "export HOME=/workspace/home PATH=/workspace/npm-global/bin:\\$PATH; cd ${POD_HUB} 2>/dev/null || cd /workspace/hive; claude remote-control"
sleep 10
tmux send-keys -t rc y Enter 2>/dev/null
sleep 2
tmux capture-pane -t rc -p | tail -4`;

const CREDENTIAL_SAVED_PROBE = `home="$HOME"; [ -d /workspace/home ] && home=/workspace/home
[ -n "$(find "$home/.claude/.credentials.json" -mmin -2 2>/dev/null)" ] && grep -q accessToken "$home/.claude/.credentials.json" && echo ${CREDENTIAL_SAVED}`;

const OPEN_LOGIN = `tmux kill-session -t auth 2>/dev/null
tmux new-session -d -s auth "export HOME=/workspace/home PATH=/workspace/npm-global/bin:\\$PATH && claude auth login; sleep 900"
for i in $(seq 1 20); do
  sleep 2
  screen=$(tmux capture-pane -t auth -p -J 2>/dev/null)
  case "$screen" in *https://*) break;; esac
done
printf '%s\\n' "$screen"`;

const PRE_ACCEPT = `node -e 'const fs=require("fs");const p=process.env.HOME+"/.claude.json";let j={};try{j=JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){}j.hasCompletedOnboarding=true;j.bypassPermissionsModeAccepted=true;j.projects=j.projects||{};for(const d of ["${POD_HUB}","/workspace/repos/${REPO_FOLDER}","/workspace/hive"])j.projects[d]=Object.assign({},j.projects[d]||{},{hasTrustDialogAccepted:true});fs.writeFileSync(p,JSON.stringify(j,null,2))'
node -e 'const fs=require("fs");const p=process.env.HOME+"/.claude/settings.json";let j={};try{j=JSON.parse(fs.readFileSync(p,"utf8"))}catch(e){}j.crossSessionInbound="accept";j.skipDangerousModePermissionPrompt=true;fs.writeFileSync(p,JSON.stringify(j,null,2))'`;

async function podAction(action, data) {
  const ssh = currentSsh();
  if (ssh && action === "env") {
    return { error: `the server is ${ssh.label}, reached over ${ssh.via === "rex" ? "Rex" : "ssh"} — its .env is a file on that machine, and nothing here writes it` };
  }
  if (ssh && (action === "wake" || action === "restart")) {
    ssh.again();
    invalidatePod();
    return { ok: true, message: `dialling ${ssh.label} again` };
  }

  if (action === "wake") {
    const r = await powerSwitch("up");
    invalidatePod();
    if (!r.ok) return { error: clusterSaid(r.error, "bring back up") };
    return { ok: true, message: "coming back up — takes 20 to 40 seconds" };
  }

  if (action === "restart") {
    const r = await powerSwitch("restart");
    invalidatePod();
    if (!r.ok) return { error: clusterSaid(r.error, "restart") };
    return { ok: true, message: "restarting — the server is back in about a minute" };
  }

  if (action === "control") {
    const r = await inPod(RESTART_RC, 60000);
    invalidatePod();
    return { ok: true, message: /Connected|Capacity/i.test(r.out) ? "remote control connected" : "remote control restarted" };
  }

  if (action === "env") {
    if (!existsSync(ENV_FILE)) return { error: `no .env at ${ENV_FILE}` };
    const r = await powerSwitch("env", ENV_FILE);
    invalidatePod();
    if (!r.ok) return { error: r.error.split("\n").filter(Boolean).pop() || "could not write the secret" };
    return { ok: true, message: "secret updated and the server is restarting" };
  }

  if (action === "login-start") {
    const r = await inPod(OPEN_LOGIN, 60000);
    const url = (r.out.match(/https:\/\/claude\.ai\/\S+/g) || []).pop() || (r.out.match(/https:\/\/\S*claude\S+/g) || []).pop();
    if (!url) return { error: "could not find the login url on the server screen — look at the terminal below" };
    return { ok: true, url: url.replace(/[),.]+$/, "") };
  }

  if (action === "login-cancel") {
    await inPod("tmux kill-session -t auth 2>/dev/null; true", 20000);
    return { ok: true };
  }

  if (action === "login-code") {
    const code = String(data.code || "").trim();
    if (!/^[A-Za-z0-9._#\-=]{6,500}$/.test(code)) return { error: "that code has a strange character — copy it from the page again" };
    const send = `tmux send-keys -t auth -l "$1"
sleep 2
tmux send-keys -t auth Enter
sleep 10
tmux capture-pane -t auth -p | tail -6
${CREDENTIAL_SAVED_PROBE}`;
    const r = await onTheServer(send, [code], { timeout: 60000 });
    if (!loginConfirmed(r.out)) {
      return { error: (r.out.split("\n").map((l) => l.trim()).filter(Boolean).pop() || "the server did not confirm the login").slice(0, 160) };
    }
    await inPod(`${PRE_ACCEPT}\ntmux kill-session -t auth 2>/dev/null; true`, 40000);
    await inPod(RESTART_RC, 60000);
    invalidatePod();
    return { ok: true, message: "logged in; onboarding pre-accepted and remote control up" };
  }

  if (action === "sync-push") {
    const repo = String(data.repo || "");
    if (!SYNCABLE_REPO.test(repo) || repo.includes("..")) return { error: "that repo name cannot be right" };
    const dir = join(HUB, repo);
    if (!existsSync(join(dir, ".git"))) return { error: `${repo} is not a repo at the root of the hub` };
    if (!(await podUp())) return { error: "the server is asleep — wake it first" };
    const dest = `/workspace/repos/${repo}`;
    const twin = await onTheServer('test -e "$1/.git"', [dest], { timeout: 15000 });
    let cloned = false;
    if (!twin.ok) {
      const raw = (await sh("git", ["-C", dir, "remote", "get-url", "origin"], { timeout: 10000 })).trim();
      if (!raw) return { error: `${repo} has no origin remote — the pod would have nothing to clone from` };
      const origin = raw.replace(/^ssh:\/\/git@([^/]+)\//, "https://$1/").replace(/^git@([^:]+):/, "https://$1/");
      const branch = (await sh("git", ["-C", dir, "symbolic-ref", "--quiet", "--short", "HEAD"], { timeout: 10000 })).trim();
      let script = `git clone ${quoted(origin)} ${dest}`;
      if (branch) script += ` && (git -C ${dest} checkout ${quoted(branch)} >/dev/null 2>&1 || true)`;
      const clone = await inPod(script, 600000);
      if (!clone.ok) return { error: `the clone on the pod failed: ${gitSaid(clone.error)}` };
      cloned = true;
    }
    const status = await shr("git", ["-C", dir, "status", "--porcelain", "-z"], { timeout: 30000 });
    if (!status.ok) return { error: `git could not read ${repo}: ${status.error.split("\n").filter(Boolean)[0] || "?"}` };
    const { copy, gone } = looseOf(status.out, dir);
    if (!copy.length && !gone.length) {
      workspaceDomain.invalidateSync();
      return { ok: true, copied: 0, deleted: 0, message: cloned
        ? `${repo} is on the pod now — a fresh clone, with nothing loose to add`
        : `${repo} has nothing loose — every file is already committed` };
    }
    if (copy.length) {
      const list = join(tmpdir(), `hive-sync-${randomUUID()}`);
      await writeFile(list, copy.join("\0") + "\0");
      const packed = await shr(...inBash(`tar cf - -C ${JSON.stringify(dir)} --null -T ${JSON.stringify(asTheSystemWritesIt(list))} | base64`), { timeout: 300000, maxBuffer: 1 << 28 });
      await unlink(list).catch(() => {});
      if (!packed.ok) return { error: `the copy failed: ${gitSaid(packed.error)}` };
      const r = await onTheServer('base64 -d | tar xf - -C "$1"', [dest], { timeout: 300000, input: packed.out.replace(/\s/g, "") });
      if (!r.ok) return { error: `the copy failed: ${gitSaid(r.error)}` };
    }
    if (gone.length) {
      const list = join(tmpdir(), `hive-sync-${randomUUID()}`);
      await writeFile(list, gone.join("\0") + "\0");
      await unlink(list).catch(() => {});
      const r = await onTheServer('cd "$1" && printf %s "$2" | base64 -d | xargs -0 rm -f --',
        [dest, Buffer.from(gone.join("\0") + "\0", "utf8").toString("base64")], { timeout: 60000 });
      if (!r.ok) return { error: `the files landed, but deleting on the server what you deleted here failed: ${gitSaid(r.error)}` };
    }
    workspaceDomain.invalidateSync();
    const said = [`${copy.length} file${copy.length === 1 ? "" : "s"} copied to the pod`];
    if (gone.length) said.push(`${gone.length} removed there because they are gone here`);
    return { ok: true, copied: copy.length, deleted: gone.length, message: `${repo}: ${cloned ? "cloned on the pod, " : ""}${said.join(", ")}` };
  }

  return { error: "unknown action" };
}

const cloudReach = createReach({
  serverFor: () => serverFor(),
  pathFor: (path) => onTheHost(path),
  readElsewhere: async (path) => {
    if (!currentSsh()) return null;
    const got = await bytesFromServer('cat "$1"', [path], { timeout: 60000 });
    return got.ok ? got.data : null;
  }
});

const deploymentScript = (name) => deploymentScriptIn({ repo: REPO, hub: HUB, dir: DEPLOYMENT_DIR, name });
const askYourHost = (name, what) => {
  const script = deploymentScript(name);
  return script ? `run ${script}` : `ask whoever runs this server to ${what}`;
};

const ONBOARDED = join(HIVE_HOME, "onboarded");
const TOUR_FEEDBACK = join(HIVE_HOME, "tour-feedback.jsonl");

async function noteTourFeedback(b) {
  const stop = Number(b?.stop);
  if (!Number.isInteger(stop) || stop < 1 || stop > 40) return { error: "unknown stop" };
  const line = {
    at: new Date().toISOString(),
    stop,
    el: String(b?.el || "").slice(0, 60),
    title: String(b?.title || "").slice(0, 120),
    helpful: b?.helpful === true
  };
  try {
    await mkdir(HIVE_HOME, { recursive: true });
    await appendFile(TOUR_FEEDBACK, `${JSON.stringify(line)}\n`);
    return { ok: true };
  } catch (e) {
    return { error: String(e.message || e) };
  }
}
/* infra/scripts/setup.sh is the mark that tells a checkout from an installed app,
   so the bundle carries the script under a name of its own instead: a copy under
   infra/ would make the doctor read the bundle as the checkout and go looking for
   the deployment scripts inside it. */
export const SETUP_IN_A_CHECKOUT = "../infra/scripts/setup.sh";
export const SETUP_IN_A_BUNDLE = "../setup/setup.sh";
const SETUP_SH = [SETUP_IN_A_CHECKOUT, SETUP_IN_A_BUNDLE].map((one) => join(HERE, one)).find(existsSync) || join(HERE, SETUP_IN_A_CHECKOUT);

const DEPS = [
  { name: "tmux", why: "every session lives in a tmux window", install: installCommand("tmux"), posixOnly: true },
  { name: "kubectl", why: "reaches a server hosted on kubernetes", install: installCommand("kubectl"), forCluster: true },
  { name: "aws", why: `the credential for a server on that cluster, profile ${AWS_PROFILE}`, install: installCommand("awscli"), forCluster: true },
  { name: "gh", why: "the PR panel, reviews and merges", install: installCommand("gh") },
  { name: "claude", why: "the sessions themselves — or codex, kimi, kiro, cursor, gemini, antigravity or opencode, whichever the seats run on", install: "npm install -g @anthropic-ai/claude-code", forSeats: true }
];

const SEAT_AGENT_BINARIES = { codex: "codex", kimi: "kimi", kiro: "kiro-cli", cursor: "cursor-agent", gemini: "gemini", antigravity: "agy", opencode: "opencode" };

async function otherAgentsOnThisMachine() {
  const found = {};
  await Promise.all(Object.entries(SEAT_AGENT_BINARIES).map(async ([agent, binary]) => {
    const there = NATIVE
      ? await nativeRoom().program(binary).then((one) => ({ ok: !!one, out: one?.file || "" }))
      : await shr(...inBash(`command -v ${quoted(binary)}`), { timeout: 8000 });
    if (there.ok && there.out.trim()) found[agent] = there.out.trim().split("\n").pop();
  }));
  return found;
}

const DEV_NAME = /^[a-z][a-z0-9-]{1,29}$/;

function devSlug(text) {
  return String(text || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
}

async function which(cmd) {
  if (process.platform === "win32") {
    /* "bash" on a stock Windows PATH is the WSL launcher stub in System32, not Git
       Bash — command -v through it answers nothing unless a distro is set up. The
       app already carries a real Windows executable finder for seats; reuse it. */
    return pickWhere(await whereExe(process.env)(cmd));
  }
  const r = await shr(...inBash(`command -v ${cmd}`), { timeout: 6000 });
  const line = r.out.trim().split("\n").pop() || "";
  return line.startsWith("/") ? line : "";
}

async function guessDev() {
  if (DEV) return DEV;
  const gh = await sh("gh", ["api", "user", "--jq", ".login"], { timeout: 6000 });
  const login = devSlug(gh.trim());
  if (login) return login;
  return devSlug(process.env.USER || "");
}

function guessHub() {
  if (HUB && existsSync(HUB)) return HUB;
  const above = join(HERE, "../..");
  if (HUB_MARKERS.some((file) => existsSync(join(above, file)))) return above;
  return HUB;
}

const HUB_MARKERS = ["hub.yaml", "CLAUDE.md", "AGENTS.md"];

function hubLooks(path) {
  const { path: folder, why } = hubPathFrom(path, homedir());
  if (why) return { ok: false, why };
  if (!folder || !existsSync(folder)) return { ok: false, why: "that folder does not exist" };
  return { ok: true, instructions: HUB_MARKERS.some((file) => existsSync(join(folder, file))), env: existsSync(join(folder, ".env")) };
}

async function localClaude() {
  const r = await shr(theClaude(), ["auth", "status"], { timeout: 12000 });
  const j = extractJson(r.out) || {};
  return { loggedIn: !!j.loggedIn, email: j.email || "" };
}

async function signatureLook(url, audience) {
  if (!url || !audience) return { ok: false, why: "the server named no key this machine can sign for" };
  const said = await createBrokerClient({ url, identity: servers.identity, audience }).me();
  if (said.ok) return { ok: true };
  if (said.status === 401 || said.status === 403) return { ok: false, why: "this machine's key is not one that server trusts yet" };
  return { ok: false, why: (said.error.split("\n").filter(Boolean).pop() || "the server did not answer").slice(0, 160) };
}

let machineCache = { at: 0, data: null };

async function machineLook() {
  if (machineCache.data && Date.now() - machineCache.at < (machineCache.data.ok ? 60000 : 8000)) return machineCache.data;
  const config = readHiveEnvConfig();
  const wantsServer = serverIsWanted(process.env, config);
  const wantsCluster = clusterIsWanted(process.env, config);
  const clusterNamed = !!(NS && CLUSTER && AWS_PROFILE);
  const askCluster = wantsCluster && clusterNamed;
  const unnamed = { ok: false, out: "", error: "this machine knows which pod is yours but not which cluster it is on — run setup.sh again to pick up your deployment's defaults" };
  const [deps, aws, cluster, gh, claude] = await Promise.all([
    Promise.all(DEPS.map(async (d) => ({ ...d, path: await which(d.name) }))),
    askCluster ? shr("aws", ["sts", "get-caller-identity", "--profile", AWS_PROFILE, "--output", "json"], { timeout: 15000 }) : (wantsCluster ? unnamed : { ok: true, out: "", error: "" }),
    askCluster ? powerSwitch("reachable") : (wantsCluster ? unnamed : { ok: true, out: "", error: "" }),
    shr("gh", ["api", "user", "--jq", ".login"], { timeout: 12000 }),
    localClaude()
  ]);
  const lastLine = (text) => (text.split("\n").map((l) => l.trim()).filter(Boolean).pop() || "").slice(0, 160);
  const agents = await otherAgentsOnThisMachine();
  const anotherAgentHere = Object.keys(agents).length > 0;
  const agentSignedIn = claude.loggedIn;
  const machine = {
    wantsServer,
    wantsCluster,
    agents,
    deps: deps.map((d) => ({ name: d.name, ok: !!d.path, path: d.path, why: d.why, install: d.install, forCluster: !!d.forCluster, needed: machineNeeds(d, { wantsCluster, anotherAgentHere, agentSignedIn }) })),
    aws: { ok: aws.ok, needed: wantsCluster, profile: AWS_PROFILE, detail: aws.ok ? (extractJson(aws.out)?.Arn || "").split("/").slice(-1)[0] : lastLine(aws.error) },
    cluster: { ok: cluster.ok, needed: wantsCluster, named: clusterNamed, name: CLUSTER, namespace: NS, detail: cluster.ok ? `${CLUSTER} answers` : lastLine(cluster.error) },
    gh: { ok: gh.ok, detail: gh.ok ? lastLine(gh.out) : "gh auth login" },
    claude
  };
  machine.ok = machine.deps.every((d) => d.ok || !d.needed) && machine.gh.ok && (agentSignedIn || anotherAgentHere)
    && (!wantsCluster || (machine.aws.ok && machine.cluster.ok));
  machineCache = { at: Date.now(), data: machine };
  return machine;
}

function serverAddressOf(dev) {
  const ssh = currentSsh();
  if (ssh) return ssh.url();
  const asked = process.env.HIVE_SERVER_URL || readHiveEnvConfig().HIVE_SERVER_URL || "";
  return asked;
}

async function agentLook(id) {
  const { config } = await readConfig();
  const path = await providerBinaryPath(id, providerSettings(config, id));
  if (!path) return { installed: false, signed: false, email: "" };
  if (id === "claude") accountCache = { at: 0, list: [] };
  const held = (await providerAccountsOf(id).catch(() => [])).find((one) => one.name === DEFAULT_ACCOUNT);
  return { installed: true, signed: !!held && (held.loggedIn || (!!held.blind && id !== "claude")), email: held?.email || "" };
}

function startOwned(cmd, args, { env }) {
  const child = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, detached: !IS_WINDOWS });
  if (child.pid) ownHelpers.add(child.pid);
  child.once("close", () => ownHelpers.delete(child.pid));
  child.kill = () => killTree(child.pid);
  return child;
}

const entrance = createEntrance({ home: HOME, shr, start: startOwned, which, agentLook, installAgent, runProvider, isAgent: isProvider });

const entranceNow = () => ({ finished: existsSync(ONBOARDED), fresh: !existsSync(ONBOARDED) && !existsSync(HIVE_ENV_CONFIG) && !DEV, ...entrance.look() });

async function entranceAct(action, data) {
  const said = await entrance.act(action, data);
  if (action !== "projects") {
    invalidateOnboarding();
    invalidateProviders();
  }
  return said;
}

let onboardingCache = { at: 0, key: "", data: null };

async function onboardingState(query) {
  const dev = devSlug(query.dev || "") || DEV || (await guessDev());
  const typedHub = query.hub || guessHub();
  const hubPath = hubPathFrom(typedHub, homedir()).path || typedHub;
  const key = `${dev}|${typedHub}`;
  if (onboardingCache.data && onboardingCache.key === key && Date.now() - onboardingCache.at < 2500) return onboardingCache.data;

  const keyFile = join(HIVE_HOME, `key-${dev}`);
  const pub = existsSync(`${keyFile}.pub`) ? readFileSync(`${keyFile}.pub`, "utf8").trim() : "";

  const machine = await machineLook();

  const setup = {
    config: existsSync(HIVE_ENV_CONFIG) && DEV === dev,
    key: existsSync(keyFile) && !!pub,
    pub,
    line: pub ? `${dev} ${pub}` : ""
  };
  setup.ok = setup.config && setup.key;

  const wanted = machine.wantsServer;
  let server = { wanted, url: serverAddressOf(dev), answers: false, key: "", error: "", ssh: currentSsh()?.status() || null };
  if (server.ssh && !server.url) server.error = server.ssh.error || server.ssh.phase;
  let signature = { ok: false, why: wanted ? "waiting for the server" : "every seat runs on this machine" };
  let claudeOnServer = { loggedIn: false, remoteControl: false, plan: "" };
  if (wanted && server.url) {
    const asked = await askTheDoor(server.url);
    server = { ...server, answers: asked.ok, key: asked.fingerprint || "", error: asked.ok ? "" : asked.error };
    if (server.answers && setup.ok) {
      const [sig, state] = await Promise.all([signatureLook(server.url, server.key), insideTheServer()]);
      signature = sig;
      claudeOnServer = { loggedIn: !!state?.claude?.loggedIn, remoteControl: !!state?.remoteControl, plan: state?.claude?.plan || "" };
    }
  }

  const data = {
    dev, hub: hubPath, configHub: HUB || "", hubLooks: hubLooks(typedHub),
    wantsServer: wanted,
    machine, setup, server, signature, claudeOnServer, ownerKey: servers.identity?.publicSsh || "", serverGuide: SERVER_GUIDE,
    finished: existsSync(ONBOARDED),
    sandbox: SANDBOX,
    at: new Date().toISOString()
  };
  onboardingCache = { at: Date.now(), key, data };
  return data;
}

function invalidateOnboarding() { onboardingCache.at = 0; machineCache.at = 0; }

async function runSetup(name, typedHub) {
  const dev = devSlug(name);
  if (!DEV_NAME.test(dev)) return { error: "the name needs 2 to 30 characters: lowercase letters, digits and hyphens" };
  const look = hubLooks(typedHub);
  if (!look.ok) return { error: look.why };
  const hubPath = hubPathFrom(typedHub, homedir()).path;
  if (alreadySetUp(dev)) {
    await writeFile(HIVE_ENV_CONFIG, withHub(await readFile(HIVE_ENV_CONFIG, "utf8"), hubPath));
    return afterSetup(dev, "the folder changed, and everything else stayed");
  }
  /* plain "bash" resolves to the WSL launcher stub in System32 on a stock Windows
     PATH, not Git Bash — BASH is already resolved to the real one (or "" if
     genuinely missing), same as every other script this server runs */
  const r = await shr(BASH || "bash", [SETUP_SH, dev, hubPath], { timeout: 90000, env: { HIVE_HOME } });
  if (!r.ok) return { error: (r.error.split("\n").filter(Boolean).pop() || "setup.sh failed").slice(0, 200) };
  return afterSetup(dev, "key generated and hive installed");
}

const alreadySetUp = (dev) => DEV === dev && [HIVE_ENV_CONFIG, join(HIVE_HOME, `key-${dev}`), join(HIVE_HOME, `key-${dev}.pub`)].every((file) => existsSync(file));

function afterSetup(dev, message) {
  loadConfig();
  invalidateOnboarding();
  invalidatePod();
  doctor?.invalidateDoctor();
  const pub = readFileSync(join(HIVE_HOME, `key-${dev}.pub`), "utf8").trim();
  return { ok: true, dev, line: `${dev} ${pub}`, message };
}


async function onboardingAction(action, data) {
  if (SANDBOX && ["authorize", "wake", "login-start", "login-code", "control"].includes(action)) {
    return { error: `sandbox: "${action}" would touch the real cluster — skipped` };
  }
  if (action === "setup") return runSetup(data.name, data.hub);
  if (action === "finish") {
    await mkdir(HIVE_HOME, { recursive: true });
    await writeFile(ONBOARDED, `${new Date().toISOString()}\n`);
    invalidateOnboarding();
    return { ok: true };
  }
  if (action === "reset") {
    try { await unlink(ONBOARDED); } catch {}
    invalidateOnboarding();
    return { ok: true };
  }
  if (["wake", "login-start", "login-code", "login-cancel", "control"].includes(action)) {
    const r = await podAction(action, data);
    invalidateOnboarding();
    doctor?.invalidateDoctor();
    return r;
  }
  return { error: "unknown action" };
}

const BODY_CEILING = 64 << 20;

async function body(req) {
  let s = "";
  for await (const p of req) {
    s += p;
    if (s.length > BODY_CEILING) { req.destroy(); return { oversized: true }; }
  }
  try {
    const read = JSON.parse(s || "{}");
    reachContext.learn(read);
    return read;
  } catch {
    return {};
  }
}

const LAZY_PREFIX = "/assets/dist/lazy/";

const MONACO_TYPES = { js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", ttf: "font/ttf", woff: "font/woff", woff2: "font/woff2", svg: "image/svg+xml", map: "application/json" };

const STATIC = {
  "/assets/secret-asks.css": ["assets/secret-asks.css", "text/css"],
  "/assets/bonds.css": ["assets/bonds.css", "text/css"],
  "/assets/cell.css": ["assets/cell.css", "text/css"],
  "/assets/cell-pages.css": ["assets/cell-pages.css", "text/css"],
  "/assets/cell-cards.css": ["assets/cell-cards.css", "text/css"],
  "/assets/entrance.css": ["assets/entrance.css", "text/css"],
  "/assets/cell-chat.css": ["assets/cell-chat.css", "text/css"],
  "/assets/cell-work.css": ["assets/cell-work.css", "text/css"],
  "/assets/cell-board.css": ["assets/cell-board.css", "text/css"],
  "/assets/page-hand.css": ["assets/page-hand.css", "text/css"],
  "/assets/web-windows.css": ["assets/web-windows.css", "text/css"],
  "/assets/entry.css": ["assets/entry.css", "text/css"],
  "/assets/entry.js": ["assets/entry.js", "text/javascript"],
  "/assets/context-chips.css": ["assets/context-chips.css", "text/css"],
  "/assets/link-pills.css": ["assets/link-pills.css", "text/css"],
  "/assets/media-cards.css": ["assets/media-cards.css", "text/css"],
  "/assets/chat-as-context.css": ["assets/chat-as-context.css", "text/css"],
  "/assets/timeline.css": ["assets/timeline.css", "text/css"],
  "/assets/draft-place.css": ["assets/draft-place.css", "text/css"],
  "/assets/shortcuts.css": ["assets/shortcuts.css", "text/css"],
  "/assets/seat-hover-card.css": ["assets/seat-hover-card.css", "text/css"],
  "/assets/chats-logins.css": ["assets/chats-logins.css", "text/css"],
  "/assets/behavior.css": ["assets/behavior.css", "text/css"],
  "/assets/behavior-defaults.mjs": ["assets/behavior-defaults.mjs", "text/javascript"],
  "/assets/appearance.css": ["assets/appearance.css", "text/css"],
  "/assets/side-panel.css": ["assets/side-panel.css", "text/css"],
  "/assets/project-files.css": ["assets/project-files.css", "text/css"],
  "/assets/chat-terminal.css": ["assets/chat-terminal.css", "text/css"],
  "/assets/composer.css": ["assets/composer.css", "text/css"],
  "/assets/composer-attachments.css": ["assets/composer-attachments.css", "text/css"],
  "/assets/raycast/foundation.css": ["assets/raycast/foundation.css", "text/css"],
  "/assets/raycast/top.css": ["assets/raycast/top.css", "text/css"],
  "/assets/raycast/rail.css": ["assets/raycast/rail.css", "text/css"],
  "/assets/raycast/tile.css": ["assets/raycast/tile.css", "text/css"],
  "/assets/raycast/tools.css": ["assets/raycast/tools.css", "text/css"],
  "/assets/raycast/overlays.css": ["assets/raycast/overlays.css", "text/css"],
  "/assets/raycast/panels.css": ["assets/raycast/panels.css", "text/css"],
  "/assets/raycast/browser.css": ["assets/raycast/browser.css", "text/css"],
  "/assets/raycast/micro.css": ["assets/raycast/micro.css", "text/css"],
  "/assets/html-pages.css": ["assets/html-pages.css", "text/css"],
  "/assets/slack-text.mjs": ["assets/slack-text.mjs", "text/javascript"],
  "/assets/markdown.mjs": ["assets/markdown.mjs", "text/javascript"],
  "/assets/page-shield.mjs": ["assets/page-shield.mjs", "text/javascript"],
  "/assets/drops.mjs": ["assets/drops.mjs", "text/javascript"],
  "/assets/image-fit.mjs": ["assets/image-fit.mjs", "text/javascript"],
  "/assets/quick-chat.html": ["assets/quick-chat.html", "text/html"],
  "/assets/quick-chat.css": ["assets/quick-chat.css", "text/css"],
  "/assets/quick-chat.mjs": ["assets/quick-chat.mjs", "text/javascript"],
  "/assets/slash-command.mjs": ["assets/slash-command.mjs", "text/javascript"],
  "/assets/said-lists.mjs": ["assets/said-lists.mjs", "text/javascript"],
  "/assets/title-instructions.mjs": ["assets/title-instructions.mjs", "text/javascript"],
  "/assets/pr-views.mjs": ["assets/pr-views.mjs", "text/javascript"],
  "/assets/park-wake.mjs": ["assets/park-wake.mjs", "text/javascript"],
  "/assets/pr-wake.mjs": ["assets/pr-wake.mjs", "text/javascript"],
  "/assets/pets/pets.mjs": ["assets/pets/pets.mjs", "text/javascript"],
  "/assets/pets/visitor.mjs": ["assets/pets/visitor.mjs", "text/javascript"],
  "/assets/i18n.mjs": ["assets/i18n.mjs", "text/javascript"],
  "/assets/page-map.mjs": ["assets/page-map.mjs", "text/javascript"],
  "/assets/avatar/avatar.mjs": ["assets/avatar/avatar.mjs", "text/javascript"],
  "/assets/avatar/avatar-play.mjs": ["assets/avatar/avatar-play.mjs", "text/javascript"],
  "/assets/avatar/idle-clock.mjs": ["assets/avatar/idle-clock.mjs", "text/javascript"],
  "/assets/frame-rate.mjs": ["assets/frame-rate.mjs", "text/javascript"],
  "/assets/pets/tamagotchi.mjs": ["assets/pets/tamagotchi.mjs", "text/javascript"],
  "/assets/pets/rally.mjs": ["assets/pets/rally.mjs", "text/javascript"],
  "/assets/pets/max-form.mjs": ["assets/pets/max-form.mjs", "text/javascript"],
  "/assets/mood.mjs": ["assets/mood.mjs", "text/javascript"],
  "/assets/themes.mjs": ["assets/themes.mjs", "text/javascript"],
  "/assets/theme-css.mjs": ["assets/theme-css.mjs", "text/javascript"],
  "/assets/sky.mjs": ["assets/sky.mjs", "text/javascript"],
  "/assets/ink.mjs": ["assets/ink.mjs", "text/javascript"],
  "/assets/ghostty/ghostty.mjs": ["assets/ghostty/ghostty.mjs", "text/javascript"],
  "/assets/ghostty/term.mjs": ["assets/ghostty/term.mjs", "text/javascript"],
  "/assets/ghostty/ghostty-vt.wasm": ["assets/ghostty/ghostty-vt.wasm", "application/wasm"],
  "/assets/ghostty/ghostty-write-pty.wasm": ["assets/ghostty/ghostty-write-pty.wasm", "application/wasm"],
  "/assets/ghostty/SymbolsNerdFontMono-Regular.woff2": ["assets/ghostty/SymbolsNerdFontMono-Regular.woff2", "font/woff2"],
  "/vendor/xterm.mjs": ["node_modules/@xterm/xterm/lib/xterm.mjs", "text/javascript"],
  "/vendor/addon-fit.mjs": ["node_modules/@xterm/addon-fit/lib/addon-fit.mjs", "text/javascript"],
  "/vendor/addon-web-links.mjs": ["node_modules/@xterm/addon-web-links/lib/addon-web-links.mjs", "text/javascript"],
  "/vendor/xterm.css": ["node_modules/@xterm/xterm/css/xterm.css", "text/css"],
  "/assets/status-strip.mjs": ["assets/status-strip.mjs", "text/javascript"],
  "/assets/doctor-cell.mjs": ["assets/doctor-cell.mjs", "text/javascript"],
  "/assets/pollers.mjs": ["assets/pollers.mjs", "text/javascript"],
  "/assets/api.mjs": ["assets/api.mjs", "text/javascript"],
  "/assets/stt-sound.mjs": ["assets/stt-sound.mjs", "text/javascript"],
  "/assets/stt-worklet.mjs": ["assets/stt-worklet.mjs", "text/javascript"],
  "/assets/perf.mjs": ["assets/perf.mjs", "text/javascript"],
  "/assets/review-notes.mjs": ["assets/review-notes.mjs", "text/javascript"],
  "/assets/archive-search.mjs": ["assets/archive-search.mjs", "text/javascript"],
  "/assets/memory-links.mjs": ["assets/memory-links.mjs", "text/javascript"],
  "/assets/exact-phrase.mjs": ["assets/exact-phrase.mjs", "text/javascript"],
  "/assets/thread-rules.mjs": ["assets/thread-rules.mjs", "text/javascript"],
  "/assets/seat-marks.css": ["assets/seat-marks.css", "text/css"],
  "/assets/code-search.mjs": ["assets/code-search.mjs", "text/javascript"],
  "/assets/changes-view.mjs": ["assets/changes-view.mjs", "text/javascript"],
  "/assets/dist/hive.mjs": ["assets/dist/hive.mjs", "text/javascript"],
  "/assets/dist/hive.mjs.map": ["assets/dist/hive.mjs.map", "application/json"],
  "/assets/nudge.mp3": ["assets/nudge.mp3", "audio/mpeg"],
  "/assets/doctor-core.mjs": ["./doctor/doctor-core.mjs", "text/javascript"],
  "/assets/fonts/hack-regular.woff2": ["assets/fonts/hack-regular.woff2", "font/woff2"],
  "/assets/fonts/hack-bold.woff2": ["assets/fonts/hack-bold.woff2", "font/woff2"],
  "/assets/fonts/hack-italic.woff2": ["assets/fonts/hack-italic.woff2", "font/woff2"],
  "/assets/fonts/hack-bolditalic.woff2": ["assets/fonts/hack-bolditalic.woff2", "font/woff2"],
  "/assets/fonts/dmsans-normal-latin.woff2": ["assets/fonts/dmsans-normal-latin.woff2", "font/woff2"],
  "/assets/fonts/dmsans-normal-latin-ext.woff2": ["assets/fonts/dmsans-normal-latin-ext.woff2", "font/woff2"],
  "/assets/fonts/dmsans-italic-latin.woff2": ["assets/fonts/dmsans-italic-latin.woff2", "font/woff2"],
  "/assets/fonts/dmsans-italic-latin-ext.woff2": ["assets/fonts/dmsans-italic-latin-ext.woff2", "font/woff2"],
  "/assets/fonts/figtree-normal-latin.woff2": ["assets/fonts/figtree-normal-latin.woff2", "font/woff2"],
  "/assets/fonts/figtree-normal-latin-ext.woff2": ["assets/fonts/figtree-normal-latin-ext.woff2", "font/woff2"],
  "/assets/fonts/geist-normal-latin.woff2": ["assets/fonts/geist-normal-latin.woff2", "font/woff2"],
  "/assets/fonts/geist-normal-latin-ext.woff2": ["assets/fonts/geist-normal-latin-ext.woff2", "font/woff2"],
  "/assets/fonts/inter-normal-latin.woff2": ["assets/fonts/inter-normal-latin.woff2", "font/woff2"],
  "/assets/fonts/inter-normal-latin-ext.woff2": ["assets/fonts/inter-normal-latin-ext.woff2", "font/woff2"],
  "/assets/fonts/geistmono-normal-latin.woff2": ["assets/fonts/geistmono-normal-latin.woff2", "font/woff2"],
  "/assets/fonts/geistmono-normal-latin-ext.woff2": ["assets/fonts/geistmono-normal-latin-ext.woff2", "font/woff2"]
};

/* ── the machine that owns the fleet, served from its own pod ──────────────────────────────
   The phone door runs inside the pod, and everything it needs about the machine at home is
   already on the disk next to it: the deck of cards that machine publishes, and the peeled
   conversation of whatever seat it lent. Nothing here reaches for the machine — it reads what
   arrived, and leaves a note for what it wants. */

const doctor = await import("./lib/doctor-client.mjs").catch(() => null);
doctor?.runFixesOnTheServer((script) => onTheServer(script, [], { timeout: doctor.FIX_TIMEOUT }));
const routes = [];
const on = (method, path, fn) => routes.push({ method, path, fn });
const answer = async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const json = (o, code = 200) => {
    res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(o));
  };

  if (url.pathname.startsWith("/vendor/monaco/")) {
    const rel = url.pathname.slice("/vendor/monaco/".length);
    if (!rel || rel.includes("..") || rel.includes("\\")) { res.writeHead(404); return res.end(); }
    const file = join(HERE, "node_modules/monaco-editor/min/vs", rel);
    if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": MONACO_TYPES[rel.split(".").pop()] || "application/octet-stream", "cache-control": "max-age=86400" });
    return createReadStream(file).pipe(res);
  }

  if (url.pathname.startsWith(LAZY_PREFIX)) {
    const rel = url.pathname.slice(LAZY_PREFIX.length);
    if (!rel || rel.includes("..") || rel.includes("\\")) { res.writeHead(404); return res.end(); }
    const file = join(HERE, "assets/dist/lazy", rel);
    return sendFile(req, res, file, { "content-type": MONACO_TYPES[rel.split(".").pop()] || "application/octet-stream", "cache-control": REVALIDATE });
  }

  if (STATIC[url.pathname]) {
    const [path, type] = STATIC[url.pathname];
    return sendFile(req, res, join(HERE, path), { "content-type": type, "cache-control": REVALIDATE });
  }

  if (url.pathname.startsWith("/api/ext/") && await extensions.serve(req, res, url, json)) return;

  const hit = routes.find((r) => r.path === url.pathname && (r.method === null || r.method === req.method));
  if (hit) return reachContext.runForAsk(url.searchParams, () => hit.fn(req, res, url, json));

  const page = join(HERE, "app.html");
  const pageHeaders = { "content-type": "text/html; charset=utf-8", "cache-control": REVALIDATE };
  const pageStat = fileStat(page);
  if (pageStat && answerUnchanged(req, res, pageHeaders, etagOf(pageStat))) return;
  try {
    const html = await readFile(page, "utf8");
    res.writeHead(200, { ...pageHeaders, ...(pageStat ? { etag: etagOf(pageStat) } : {}) });
    res.end(html);
  } catch {
    res.writeHead(500);
    res.end("app.html not found");
  }
};

const browserFill = registerBrowserRoutes(on, { isSeatName, bodyOf: body, fleet, saveFiles, onTheServer, cloudReach, typeText, moved: invalidateFleetCache });
registerRenderRoutes(on, { isSeatName, bodyOf: body, HIVE_HOME, bytesFromServer, moved: invalidateFleetCache });
registerDeviceRoutes(on, { isSeatName, bodyOf: body, switches: async () => { const { config } = await readConfig(); return { devices: config.devices !== false, agents: config.deviceAgents !== false }; }, moved: invalidateFleetCache });
const prDomain = registerPrRoutes(on, { bodyOf: body, sh, shr, extractJson, languageOf, paintLines, liveSessions: () => cache.data?.sessions || [], ceilingOfChat: (name) => readCeiling(HIVE_HOME, name), transcriptOf: seatTranscript, writeLinks: async (list) => { await writePrLinks(list); invalidateFleetCache(); }, cacheFile: join(HIVE_HOME, "pr-cache.json"), moved: (at) => { prsMovedAt = at; invalidateFleetCache(); } });
prDomain.whoAmI();
registerPrReviewRoutes(on, { bodyOf: body, gh: (args, options = {}) => shr("gh", args, { timeout: 30000, maxBuffer: 16 << 20, ...options }), me: () => prDomain.whoAmI(), forget: (key) => prDomain.forget(key) });
registerPrWorkRoutes(on, { bodyOf: body, hub: HUB, git: gitIn, gh: (args, opts = {}) => shr("gh", args, opts), spawn: (chat) => { const job = openJob(chat); runJob(job, chat); return job; } });
const workspaceDomain = registerWorkspaceRoutes(on, { sh, shr, inBash, podUp, onTheServer, hub: HUB, workspaceOf, readManifest, bodyOf: body, gitSaid });
registerPrActionRoutes(on, { bodyOf: body, gh: (args, options = {}) => shr("gh", args, { timeout: 30000, maxBuffer: 16 << 20, ...options }), forget: (key) => prDomain.forget(key) });
const seatMoves = createSeatMoves({ moved: invalidateFleetCache });
registerHiveRoutes(on, { collect, internet, secretAsks: () => secretAsks.pending(), seatMoves: seatMoves.pending, doing: doingOfSeats, saw: (name, at) => isSeatName(name) && phoneBridge.saw(name, at), placed: (places) => { seatMoves.told(places); return phoneBridge.placed(places); }, isChat: isSeatName, bodyOf: body });
registerHostRoutes(on, { bodyOf: body, listHosts: () => hostList(), addHost: (target) => addHost(target), forgetHost: (id) => forgetHost(id), foldersOnHost: (id, path, more) => foldersOnHost(id, path, more), setHostFolder: (id, folder) => setHostFolder(id, folder) });
registerRoutingRoutes(on, { bodyOf: body, HIVE_HOME, isSeatName, routingOn, routerNow, routerKey: () => routerKey.now(), ask: askRouterModel });
registerDraftRoutes(on, { bodyOf: body, HIVE_HOME, isSeatName, publish: async (name, text, at) => { await phoneBridge.sendDraft(name, text, at); } });
registerInboxRoutes(on, { bodyOf: body, HIVE_HOME, settled: (keys) => { cleanUpSettled(keys).catch(() => {}); }, localSeats: () => (cache.data?.sessions || []).filter((one) => one.where === "local" && !one.anon).map((one) => one.name) });
registerMcpRoutes(on, { bodyOf: body, isSeatName, mcpLogins, onTheServer, startMcpLogin });
registerFilesRoutes(on, { bodyOf: body, isSeatName, seatFiles, rankFiles, fileIndex, indexCache, rankIndex, searchCode, writeRepoFile, readRepoFile, languageOf, paintLines });
registerChangesRoutes(on, { bodyOf: body, isSeatName, seatChanges, seatDiff, discardChange, openChange, revealChange });
registerChatPanelRoutes(on, { bodyOf: body, isSeatName, hive: HIVE_HOME, seatOf: (name) => (cache.data?.sessions || []).find((s) => s.name === name) || null, folderOf: async (name) => (await changesDirOf(name, "local", "")).dir, foregroundOf });
registerProjectFileRoutes(on, { isSeatName, projectFiles: createProjectFiles({ run: inSeatTree }), languageOf, paintLines });
const secretAsks = createSecretAsks({
  dir: join(HIVE_HOME, "secrets"),
  keep: workspaceDomain.keepCredential,
  fill: { read: readForFill, shape: (fields, values) => values.map((one, at) => shapedFor(fields[at].name, one)), type: browserFill.typeFields }
});
secretAsks.sweep();
setInterval(() => secretAsks.sweep(), 60 * 60 * 1000).unref?.();
registerSecretAskRoutes(on, { bodyOf: body, secrets: secretAsks, placeOf: workspaceDomain.credentialPlace, aim: browserFill.aimFields, moved: invalidateFleetCache });
registerCheckpointRoutes(on, { bodyOf: body, isSeatName, checkpoints: turnCheckpoints, seatOf: (name) => (cache.data?.sessions || []).find((s) => s.name === name && s.where === "local") || null });
registerRewindRoutes(on, {
  bodyOf: body,
  isSeatName,
  seatOf: (name) => (cache.data?.sessions || []).find((s) => s.name === name && s.where === "local") || null,
  checkpoints: turnCheckpoints,
  readEvents: (name) => readFile(join(HIVE_HOME, "events", `${name}.ndjson`), "utf8"),
  readMeta: async (name) => JSON.parse(await readFile(join(HIVE_HOME, "sessions", `${name}.json`), "utf8")),
  fork: async (id, options) => (await import(pathToFileURL(join(SERVER_DIR, "node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs")).href)).forkSession(id, options),
  readTranscript: async (id) => {
    const path = localTranscriptOf(id);
    return path ? readFile(path, "utf8") : "";
  },
  open: ({ id, cwd, title, events, meta, forkOf }) => reviveSession({ id, where: "local", cwd, title, structured: true }, { events, meta, forkOf })
});
registerConfigRoutes(on, { bodyOf: body, readConfig, writeConfig, shotsUsage: () => measureShots(SHOTS_DIR), fonts: createFontList(), moved: invalidateFleetCache });
registerLinkRoutes(on, {
  services: () => readLinkServices({ folder: DEPLOYMENT_DIR, repo: REPO, hub: HUB, shipped: SHIPPED_DEPLOYMENTS }),
  about: createLinkFacts({
    github: async (path) => extractJson(await sh("gh", ["api", path], { timeout: 15000 })),
    drive: driveSetting,
    driveTitle: async (itemId) => driveItemTitle({ origin: (await driveSetting()).url, store: driveStore, itemId })
  })
});
const sttEngine = createSttEngine({ home: HIVE_HOME, log: (line) => console.log(line) });
const sttInstaller = createSttInstaller({ home: HIVE_HOME, engine: sttEngine, log: (line) => console.log(line) });
const dictation = registerSttRoutes(on, {
  bodyOf: body,
  readConfig,
  engine: sttEngine,
  installer: sttInstaller,
  home: HIVE_HOME,
  onThePod: () => HIVE_HOME.startsWith("/workspace/"),
  listening: (listening) => extensions.dictationListening({ listening }),
  log: (line) => console.log(line)
});
registerWorktreeRoutes(on, { bodyOf: body, worktreeReport, removeWorktree, sweepWorktrees, idleHours: WT_IDLE_HOURS });
registerStorageRoutes(on, { storageNow, cleanStorageOnce, dropShelfCopy });
let resourcesCache = { at: 0, report: null };
async function resourcesNow({ force = false } = {}) {
  if (!force && resourcesCache.report && Date.now() - resourcesCache.at < REPORT_FRESH_MS) return resourcesCache.report;
  const sessions = ((cache.data || await collect()).sessions || []).filter((one) => one.where === "local" && !one.anon);
  const [memory, disk, table, rss, processes] = await Promise.all([readMemory(), readDisk(HOME), NATIVE ? [] : readTable(), readRss(), NATIVE ? readWindowsProcesses() : []]);
  const structured = sessions.filter((one) => one.kind === "structured");
  const drivers = new Map(await Promise.all(structured.map(async (one) => [one.name, await seats.command(one.name, { type: "state" }, { timeoutMs: 1500 }).catch(() => null)])));
  const servers = new Map(await Promise.all(sessions.map(async (one) => [one.name, await seatServers(one.name, { hive: HIVE_HOME, table: async () => table }).catch(() => [])])));
  const bytes = NATIVE ? memoryByRoot(driverRoots(drivers), processes) : memoryBySeat(table, rss, { hive: HIVE_HOME });
  const chats = chatRows({ sessions, bytes, rss, drivers, servers, lastActiveAt: (one) => seatLastActiveAt(fleet.get(seatKey("local", one.name)) || { name: one.name }) });
  resourcesCache = { at: Date.now(), report: resourcesReport({ memory, disk, chats }) };
  return resourcesCache.report;
}
registerResourceRoutes(on, {
  bodyOf: body,
  isSeatName,
  resourcesReport: resourcesNow,
  restChat: (name) => seats.command(name, { type: "rest" }, { timeoutMs: 5000 }),
  stopServer: (chat, pid) => stopSeatServer(chat, pid, { hive: HIVE_HOME })
});
registerProjectRoutes(on, { hubFolder: () => HUB_FOLDER, hubProjects: () => hubProjects(HUB), projectBranches: (project) => projectBranches(HUB, project, gitIn) });
registerUsageRoutes(on, { invalidateUsage: () => { usageCache = { ...usageCache, at: 0 }; }, readUsage, readClaudeLimits, tightestAccount });
async function judgeScopes(args, input) {
  const dir = await mkdtemp(join(tmpdir(), "hive-memory-judge-"));
  try {
    return await shr(...viaBash(theClaude(), args), { timeout: JUDGE_TIMEOUT_MS, maxBuffer: 16 << 20, cwd: dir, own: true, input });
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
async function judgeScopesWithAgy(args) {
  const dir = await mkdtemp(join(tmpdir(), "hive-memory-judge-"));
  try {
    return await shr(...viaBash("agy", args), { timeout: JUDGE_TIMEOUT_MS, maxBuffer: 16 << 20, cwd: dir, own: true });
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
const teamMemory = createTeamMemoryClient({ server: () => serverFor() });
const TEAM_MEMORY_HERE = join(HIVE_HOME, "team-memory");
let teamMemoryFollowed = null;
async function writeTeamMemoryHere() {
  const said = await teamMemory.state();
  if (said.state !== "ok") return said.state;
  materializeTeamMemory(TEAM_MEMORY_HERE, said);
  return "ok";
}
async function followTeamMemory() {
  const server = await serverFor().catch(() => null);
  if (!server?.stream || teamMemoryFollowed?.stream === server.stream) return;
  teamMemoryFollowed?.listen.stop();
  teamMemoryFollowed = {
    stream: server.stream,
    listen: server.stream.follow("team-memory", (envelope) => {
      if (envelope?.kind === "team-memory") writeTeamMemoryHere().catch(() => {});
    })
  };
}
function keepTeamMemoryHere() {
  followTeamMemory().catch(() => {});
  writeTeamMemoryHere().catch((wrong) => console.log(`hive: the team memory was not written to ${TEAM_MEMORY_HERE} — ${wrong.message}`));
}
const localMemories = createLocalMemories({ projectsRoot: join(HOME, ".claude", "projects"), dataDir: join(HIVE_HOME, "memories"), home: HOME });
registerMemoryRoutes(on, {
  bodyOf: body,
  local: localMemories,
  team: teamMemory,
  send: createTeamSender({ team: teamMemory, audit: createMemoryAudit({ run: judgeScopes, fallbackRun: judgeScopesWithAgy }) }),
  judge: createScopeJudge({ run: judgeScopes, fallbackRun: judgeScopesWithAgy }),
  hubFolder: () => (HUB ? readTeamFolder(join(HUB, TEAM_MEMORY_DIR)) : null),
  changed: () => writeTeamMemoryHere()
});
registerHistoryRoutes(on, { isSeatName, paneHistory, readImage });
registerAttachmentRoutes(on, { isSeatName, shotsDirOf, assetsDir: join(HUB, ".hive/assets"), cloudReach, slug, readAttachment });
registerMediaRoutes(on, { readAttachment, posterOf: createPosters() });
registerPrSearchRoutes(on, { sh, shr, liveSessions: () => cache.data?.sessions || [], hub: HUB });
registerArtifactRoutes(on, { publishPage, publishProposal, publishMarkdown: publishMarkdownToDrive, shelveKeptWithoutDrive, driveSetting, labelError, TELAS_TAKE_PROPOSALS, readProposalThumb: (slug) => readProposalThumb(SHELF_HOME, slug), bodyOf: body, isSeatName, keepArtifact, askedTab, artifactIndex, artifactKey, keptArtifacts, ARTIFACT_HOME, readFileSync, join, canonicalLabel, SHELF_SLUG, TABS, readShelfPage, SHELF_HOME, shelfRepoUrl, shelfPull, shelfIndex, getDev: () => DEV, readShelfComments, commentOnShelf, settleShelfComment, withPinShim, seatIsOnAPage, whoIsOnThePage, publishPanel, keepPrintToShelf, readShelfFile, keepThumbOnShelf, readShelfThumb: (slug, tab, v) => readThumb(SHELF_HOME, slug, tab, v) });
const TASKS_ARE_PERSONAL = "no shelf repo for tasks: with a company Drive tasks are personal, and the team's old shared tasks are kept as a page in the team's Drive folder";
const tasksShelf = tasksShelfUnlessDrive({
  shelf: { home: () => (shelfCloned ? SHELF_HOME : ""), turn: shelfTurn, pull: shelfPull, push: pushShelf },
  hasDrive: async () => Boolean((await driveSetting())?.url),
  refusal: TASKS_ARE_PERSONAL
});
registerTaskRoutes(on, {
  bodyOf: body,
  home: HIVE_HOME,
  me: () => DEV,
  shelf: tasksShelf,
  deliverSay,
  spawnSeat: async (asked) => {
    const job = openJob(asked);
    runJob(job, asked);
    return { name: job.name, id: job.id };
  },
  liveSeats: () => (cache.data?.sessions || []).map((seat) => seat.name),
  readErrands: () => readErrands(HIVE_HOME),
  prsOf: (name) => (cache.data?.sessions || []).find((seat) => seat.name === name)?.prs || [],
  taskHooks: { read: (asked) => extensions.tasksRead(asked), changed: (asked) => extensions.tasksChanged(asked) }
});
const routines = registerRoutineRoutes(on, {
  bodyOf: body,
  home: HIVE_HOME,
  openJob,
  runJob,
  appOpen: () => eventsWss.clients.size > 0,
  precheckRun: loginBashCheck,
  seatAlive: async (name) => (await collect()).sessions.find((seat) => seat.name === name && seat.where === "local") || null,
  sayTo: (name, text) => deliverSay(name, "", "", text, ASIDE),
  freshSession: (name) => startFreshSession(name, { command: (seat, cmd) => seats.command(seat, cmd) }),
  invalidate: invalidateFleetCache,
  log: console.log
});
registerBackgroundServiceRoutes(on, { bodyOf: body, home: homedir(), hiveHome: HIVE_HOME, appDir: SHIPPED, envOf: () => ({ ...process.env, HIVE_HOME, HIVE_SOCK: SOCK }), log: console.log });
const parking = registerParkRoutes(on, { bodyOf: body, home: HIVE_HOME, deliverSay, liveSessions: async () => (await collect()).sessions, knownSeats: () => fleetSeats("local").map((seat) => seat.name), checkRun: loginBashCheck, places: createPlaces({ askTool: async ({ server, tool, arguments: args, unattended }) => askHubTool({ server, tool, args, unattended, token: await gatewayToken(HUB) }) }), invalidate: invalidateFleetCache, log: console.log });
const prWatch = registerPrWatchRoutes(on, { bodyOf: body, home: HIVE_HOME, deliverSay, prsOf: chatPrsFromRegistry, readPr: (key) => prDomain.readForWatch(key), me: () => prDomain.whoAmI(), githubPausedUntil: () => prDomain.paused(), liveSessions: async () => (await collect()).sessions, knownSeats: () => fleetSeats("local").map((seat) => seat.name), invalidate: invalidateFleetCache, log: console.log });
extensions = await createExtensionRegistry({
  roots: [
    { origin: "built-in", dir: join(HERE, "extensions") },
    { origin: "hub", dir: HUB ? join(HUB, "extensions") : "" },
    { origin: "personal", dir: join(HIVE_HOME, "extensions") }
  ],
  config: (await readConfig()).config.extensions,
  stateDir: join(HIVE_HOME, "extension-state"),
  secretsFile: join(HIVE_HOME, "extension-secrets.json"),
  bodyOf: body,
  hubDir: HUB,
  log: console.log
}).load();
registerExtensionRoutes(on, { bodyOf: body, registry: extensions, readConfig, writeConfig, invalidateFleetCache, store: createExtensionStore({ repo: EXTENSIONS_REPO, personalDir: join(HIVE_HOME, "extensions") }) });
registerSeatRoutes(on, { podSay, warmASpare, knowsHost: (id) => sshHosts.has(id), bodyOf: body, phoneBridgeFor: () => phoneBridge, openJob, runJob, readErrands, isSeatName, deliverSay, wakeAndWait, fleetTick, structuredSeat, typeText, deliverAnswer, saveFiles, guessNextPrompt, bridgeFor: () => bridge, hiveHome: HIVE_HOME, serverFor, openShell, cancelOpeningShell, retireTiedShell, spawning, invalidateFleetCache, renameSeat, regenerateSeatTitle, cloudReach, killSeatWindow, historyClosedSeat, forgetSeat, noteClosedSeat, reopenLastClosed, seatLeftovers, removeWorktree, forgetShots, archiveSeat, reviveArchivedSeat, archivedSeats, saveArchivedSeats, eraseConversation });
registerSlackRoutes(on, { bodyOf: body, isSeatName, bridgeFor: () => slackBridge, linkerFor: () => slackLinker });
registerThreadRoutes(on, { bodyOf: body, liveSessions: () => cache.data?.sessions || [], threadKey, threadCache, collectThreads, readThreadRegistry, writeThreadRegistry, replyOnSlack, reactOnSlack, markOnSlack, slackFileOut });
registerAccountRoutes(on, { accountWishes: () => accountWishes, isSeatName, bodyOf: body, settingsEffort, agentCatalog, readAccounts, readLedger, noteBack, hiveHome: HIVE_HOME, invalidateAccountCache: () => { accountCache = { at: 0, list: [] }; invalidateProviders(); }, runAccount });
registerProviderRoutes(on, { bodyOf: body, readProviders, runProvider, invalidateProviders });
registerMessageSearchRoutes(on, { messageSearch: createMessageSearch({ eventsDir: join(HIVE_HOME, "events") }) });
const closestChats = createMeaningSearch({
  sessions: async () => (await scanHistory()).sessions || [],
  on: routingOn,
  key: () => routerKey.now(),
  ask: askRouterModel
});
const knownChat = async (id) => ((histCache.data || (await readArchiveFile()))?.sessions || []).find((one) => one.id === id) || null;
const chatLeft = createChatLeft({
  sessionsDir: join(HIVE_HOME, "sessions"),
  isSeatName,
  memories: async () => (await localMemories.list()).memories,
  registry: readPrRegistry,
  links: readPrLinks,
  prOf: (key) => prDomain.prCache.get(key)?.data,
  errands: () => readErrands(HIVE_HOME)
});
registerArchiveRoutes(on, { scanHistory, searchArchive, closestChats, knownChat, chatLeft, previewSession, runSessionSync, configureSessionSync, bodyOf: body, localSyncState, existsSync, syncEngine, getSyncSuggestion: () => syncSuggestion, syncStatus, bringLocal, reviveSession });
registerUpdateRoutes(on, { checkUpdate, getUpdatePhase: () => updatePhase, applyPublished, repo: REPO, shr, viaBash, appDir: APP_DIR, releaseTeam: RELEASE_TEAM, resetUpdateCache: () => { updateCache = { at: 0, data: null, running: false }; }, packaged: PACKAGED, platform: process.platform, builtBundle, existsSync, readdirSync, join, appBundle: process.env.HIVE_APP_BUNDLE, schedule: setTimeout, log: console.log });
registerDoctorRoutes(on, { doctor, bodyOf: body, HIVE_HOME });
registerOnboardingRoutes(on, { bodyOf: body, invalidateOnboarding, onboardingState, onboardingAction, noteTourFeedback, entranceNow, entranceAct });
registerTeamRoutes(on, {
  bodyOf: body,
  getDev: () => DEV,
  devName: DEV_NAME,
  deliverSay,
  dropLive,
  followTeamNotes,
  isSeatName,
  keepOwed,
  keyboards,
  knocksWaiting,
  peerTakesKnocks,
  lendKeyboard,
  takeKeyboardBack,
  noteToPeer,
  onPeerSeat,
  owing,
  peerKeyOf,
  getPokers: () => POKERS,
  pokesWaiting,
  bondRows: () => bondDesk.rows(),
  atTheDoor: async () => (await phoneBridge.waiting()).map(({ fingerprint, name, kind, check }) => ({ fingerprint, name, kind, check })),
  publishPanel,
  readHive,
  readTeam,
  refreshLentTurns,
  state: {
    get knocking() { return knocking; },
    set knocking(value) { knocking = value; },
    get poking() { return poking; },
    set poking(value) { poking = value; },
    get teamMoved() { return teamMoved; },
    set teamMoved(value) { teamMoved = value; }
  },
  tellTheAsker,
  turnsOfSeat
});
registerPortariaRoutes(on, { bodyOf: body, portariaState, portariaDo });
registerMacRoutes(on, { bodyOf: body, macs: () => otherMacs });
registerBondRoutes(on, { bodyOf: body, desk: bondDesk, invites: openInvites });
registerCanopyRoutes(on, { canopyStateOf, canopyLiveOf: () => canopyLive, isSeatName, newestCanopyTab, canopyCall });

const traces = createTraces({ dir: join(HIVE_HOME, "traces"), otlp: process.env.HIVE_OTLP_ENDPOINT || "" });
traces.watchLoop();
if (process.env.HIVE_OTLP_ENDPOINT) setInterval(() => { traces.flush().catch(() => {}); }, 5000).unref?.();
on("GET", "/api/traces/summary", async (req, res, url, json) => json(traces.summary()));
registerExternalMcpRoutes(on, { home: HIVE_HOME });
const traced = (req, res) => {
  const path = String(req.url || "").split("?")[0];
  if (path.startsWith("/api/")) {
    const end = traces.span("http", { method: req.method, route: path });
    res.on("finish", () => end({ status: res.statusCode }));
  }
  return answer(req, res);
};
const server = createServer(traced);
const pickProtocol = (offered) => (offered.has("hive") ? "hive" : false);

const wss = new WebSocketServer({ noServer: true, handleProtocols: pickProtocol });

wss.on("connection", (ws, req) => reachContext.runForAsk(new URL(req.url, "http://localhost").searchParams, () => terminalOverSocket(ws, req)));

async function terminalOverSocket(ws, req) {
  const url = new URL(req.url, "http://localhost");
  const name = url.searchParams.get("name");
  const where = url.searchParams.get("where") === "cloud" ? "cloud" : "local";
  const cols = Number(url.searchParams.get("cols")) || 120;
  const rows = Number(url.searchParams.get("rows")) || 30;
  const root = url.searchParams.get("target") === "pod";
  const authId = url.searchParams.get("auth");
  if (authId) {
    if (!isProvider(authId)) { ws.send(`\r\n\x1b[31mno agent goes by ${authId}\x1b[0m\r\n`); return ws.close(); }
    if (NATIVE) return pipeNative(ws, AUTH_SESSION(authId), cols, rows, "the sign-in window is not open — start it from providers");
    const view = nextView(`auth-${authId}`);
    if (!(await openAuthMirror(view, authId))) {
      ws.send("\r\n\x1b[2mthe sign-in window is not open — start it from providers\x1b[0m\r\n");
      return ws.close();
    }
    return pipeTmux(ws, view, cols, rows);
  }
  if (!name && !root) return ws.close();
  if (!root && !isSeatName(name)) {
    ws.send("\r\n\x1b[31mthis seat has a name tmux cannot address\x1b[0m\r\n");
    return ws.close();
  }
  if (where === "cloud" || root) {
    const seat = root ? SERVER_CONSOLE : name;
    if (root) {
      const opened = await onCloudSeats("POST", "", { name: seat, kind: "shell" });
      if (!opened.ok && !/already a seat here/.test(opened.error)) {
        ws.send(`\r\n\x1b[31m${opened.error}\x1b[0m\r\n`);
        return ws.close();
      }
    }
    const overHttp = await cloudReach.terminal({ seat, cols, rows });
    if (overHttp.how === "http") { bridgeTerminal(ws, overHttp.url, { reconnectKey: RECONNECT_KEY }); return; }
    ws.send(`\r\n\x1b[31m${overHttp.error || cloudDoorTrouble()}\x1b[0m\r\n`);
    return ws.close();
  }

  const window = await localWindowNamed(name);
  if (!window || window.dead) {
    if (window?.dead) closeEndedSeat(name).catch(() => {});
    ws.send("\r\n\x1b[2m─ this seat is closed ─\x1b[0m\r\n");
    return ws.close();
  }

  if (NATIVE) return pipeNative(ws, name, cols, rows);
  const session = nextView(name);
  await openMirror(session, name);
  return pipeTmux(ws, session, cols, rows, name);
}

const SERVER_CANDIDATES = [
  process.env.HIVE_SERVER_DIR,
  join(HERE, "../server"),
  join(HUB, REPO_FOLDER, "server")
].filter(Boolean);
const serverReady = (c) => existsSync(join(c, "node_modules/@anthropic-ai/claude-agent-sdk"));
const SERVER_DIR = SERVER_CANDIDATES.find((c) => existsSync(join(c, "bridge.mjs")) && serverReady(c))
  || SERVER_CANDIDATES.find((c) => existsSync(join(c, "bridge.mjs")))
  || join(HERE, "../server");
const ENGINE_DIR = join(SERVER_DIR, "engine");

async function ensureLocalServerDeps() {
  if (serverReady(SERVER_DIR)) return;
  const r = await shr(...viaBash("npm", ["install", "--omit=dev", "--no-audit", "--no-fund"]), { timeout: 240000, cwd: SERVER_DIR });
  console.log(r.ok ? `server deps installed in ${SERVER_DIR}` : `server deps missing in ${SERVER_DIR} and npm install failed: ${r.error.slice(0, 160)}`);
}
ensureLocalServerDeps().catch(() => {});
const bridge = await import(pathToFileURL(join(SERVER_DIR, "bridge.mjs")).href).catch(() => null);

const servers = createServers({
  home: HIVE_HOME,
  log: (line) => console.log(line)
});

const rexHostsSeen = { at: 0, hosts: [], asking: null, wanted: false };

function rexHostsWanted() {
  return !IS_WINDOWS && multiplexerSetting(CONFIG_FILE) === "rex" && Boolean(findOnPath("rex", process.env.PATH));
}

function refreshRexHosts() {
  if (rexHostsSeen.asking) return rexHostsSeen.asking;
  rexHostsSeen.wanted = rexHostsWanted();
  if (!rexHostsSeen.wanted) {
    rexHostsSeen.hosts = [];
    rexHostsSeen.at = Date.now();
    return Promise.resolve(rexHostsSeen.hosts);
  }
  rexHostsSeen.asking = shr(findOnPath("rex", process.env.PATH), ["hosts", "list", "--json"], { timeout: 15000, env: rexCliEnv(process.env) })
    .then((said) => {
      if (said.ok) rexHostsSeen.hosts = rexHostsOf(said.out);
      rexHostsSeen.at = Date.now();
      return rexHostsSeen.hosts;
    })
    .catch(() => rexHostsSeen.hosts)
    .finally(() => { rexHostsSeen.asking = null; });
  return rexHostsSeen.asking;
}

function rexHostsKnown() {
  if (Date.now() - rexHostsSeen.at > HOSTS_FRESH) refreshRexHosts().catch(() => {});
  return rexHostsSeen.wanted ? rexHostsSeen.hosts : [];
}

function hostHandle(id) {
  if (sshHosts.has(id)) return sshHosts.get(id);
  const make = isRexHostId(id) ? createRexHost : createSshHost;
  const handle = make({
    asked: id,
    publicKey: servers.identity.publicSsh,
    serverDir: SERVER_DIR,
    name: DEV || userInfo().username,
    hubFolder: HUB_FOLDER,
    ...(isRexHostId(id) ? { rexBin: findOnPath("rex", process.env.PATH) || "rex" } : {}),
    log: (line) => console.log(`hive: ${line}`),
    onUp: () => {
      doorCaches.delete(id);
      invalidatePod();
      invalidateOnboarding();
      if (!SANDBOX) onHost(id, () => ensurePodServer()).catch(() => {});
    },
    onDown: () => {
      doorCaches.delete(id);
      invalidatePod();
      invalidateOnboarding();
    }
  });
  sshHosts.set(id, handle);
  return handle;
}

function activateHost(id) {
  const handle = sshHosts.get(id);
  if (!handle) return null;
  if (!activeHosts.has(id)) {
    activeHosts.add(id);
    CLOUD = true;
    invalidatePod();
  }
  handle.url();
  return handle;
}

function seatsOnHost(id) {
  const names = new Set(fleetSeats("cloud").filter((seat) => hostOfRecord(seat) === id).map((seat) => seat.name));
  for (const [name, one] of Object.entries(podCache.windows || {})) if (one.host === id) names.add(name);
  return names.size;
}

function hostList() {
  const kept = hostBook.list().map((one) => {
    const seen = sshHosts.get(one.id)?.status();
    return { id: one.id, label: one.label, seed: one.seed, rex: isRexHostId(one.id), kept: true, active: activeHosts.has(one.id), phase: seen?.phase || "idle", error: seen?.error || "", seats: seatsOnHost(one.id), usedAt: one.usedAt, folder: one.folder || "", home: seen?.home || "", hub: !!seen?.hub };
  });
  const known = new Set(kept.map((one) => one.id));
  const fromRex = rexHostsKnown().filter((one) => !known.has(one.id)).map((one) => ({ id: one.id, label: one.label, seed: false, rex: true, kept: false, active: false, phase: "idle", error: "", seats: 0, usedAt: 0, folder: "", home: "", hub: false }));
  return [...kept, ...fromRex];
}

async function addHost(target) {
  if (isRexHostId(String(target || "").trim())) {
    const read = rexHostIdOf(target);
    if (!read.ok) return { error: read.error };
    if (!rexHostsWanted()) return { error: "Rex hosts need Rex on in Settings, Experimental" };
    const listed = await refreshRexHosts();
    if (!listed.some((one) => one.id === read.id)) return { error: `Rex has no host called ${read.label} — add it in Rex first` };
  }
  const added = hostBook.add(target);
  if (added.error) return added;
  const id = added.host.id;
  hostHandle(id);
  activateHost(id).again();
  hostBook.touch(id);
  invalidateFleetCache();
  return { ok: true, id, hosts: hostList() };
}

async function foldersOnHost(asked, path, { hidden = false } = {}) {
  const id = String(asked || "");
  if (!sshHosts.has(id)) return { error: "this hive keeps no host by that name — pick the host again" };
  activateHost(id);
  return onHost(id, async () => {
    const server = await serverFor();
    if (!server) return { error: cloudDoorTrouble() };
    const said = await server.client.get(`/api/folders?path=${encodeURIComponent(String(path || ""))}${hidden ? "&hidden=1" : ""}`, { timeoutMs: 15000 });
    if (said.ok && said.body) return said.body;
    return { error: said.error === "no such route" ? "the server on that host is older than this hive — connect to the host again" : said.error || "the host would not list that folder" };
  });
}

function setHostFolder(asked, folder) {
  const id = String(asked || "");
  const kept = hostBook.setFolder(id, folder);
  if (kept.error) return kept;
  invalidateFleetCache();
  return { ok: true, folder: kept.folder, hosts: hostList() };
}

function forgetHost(asked) {
  const id = String(asked || "");
  if (seatsOnHost(id)) return { error: "that host still has chats in this hive — close them first" };
  const gone = hostBook.forget(id);
  if (gone.error) return gone;
  sshHosts.get(id)?.stop();
  sshHosts.delete(id);
  activeHosts.delete(id);
  doorCaches.delete(id);
  doorComplaints.delete(id);
  servers.forget(`cloud:${id}`);
  streams.get(`cloud:${id}`)?.stop();
  streams.delete(`cloud:${id}`);
  streamAddresses.delete(`cloud:${id}`);
  CLOUD = SERVER_ASKED || activeHosts.size > 0;
  invalidatePod();
  return { ok: true, hosts: hostList() };
}

for (const one of hostBook.list()) hostHandle(one.id);
refreshRexHosts().catch(() => {});
if (SSH_ASKED) {
  const seeded = hostBook.list().find((one) => one.seed);
  if (seeded) activateHost(seeded.id);
  else console.log(`hive: HIVE_SERVER_SSH names no host this hive can dial — ${hostIdOf(SSH_ASKED).error}`);
}
process.once("exit", () => { for (const handle of sshHosts.values()) handle.stop(); });

const seats = createSessions({
  base: HIVE_HOME,
  tmux: rexMux ? (args) => rexMux.run(args) : null,
  driver: join(ENGINE_DIR, "driver.mjs"),
  onEvent: (name, event) => {
    desk.deliver(name, event);
    seatDoing.hear(name, event);
    if (seatTurns(name, event)) invalidateFleetCache();
  },
  transferValidate: async (agent, model) => {
    await providerReadyOrSay(agent);
    const models = await agentCatalog(agent);
    if (!models.some((row) => row.value === model && !row.needsVersion)) throw new Error("choose an available model from the picker");
  },
  transferStart: async (name, meta) => {
    await hubEnvIntoTmux();
    await seatInATmuxWindow({ name, agent: meta.agent || "claude", model: meta.model, cwd: meta.cwd, resumeId: meta.session_id, account: meta.account, structured: true, compactAt: await autocompactNow() });
  },
  transferSignal: async (name) => {
    const signalled = NATIVE
      ? await nativeRoom().type(name, "\x03")
      : (await shr(TMUX, ["send-keys", "-t", `${LOCAL_SESSION}:=${name}`, "C-c"], { timeout: 4000 })).ok;
    if (!signalled) throw new Error("the old driver's window could not receive the shutdown signal");
  },
  transferStop: async (name) => {
    if (NATIVE) nativeRoom().kill(name);
    else await shr(TMUX, ["kill-window", "-t", `${LOCAL_SESSION}:=${name}`], { timeout: 4000 });
  },
  transferChanged: (name, meta) => {
    chosenModels.set(name, meta.model_id || meta.model || "");
    invalidateFleetCache();
  },
  log: (line) => console.log(`hive: ${line}`)
});
accountWishes = createAccountWishes({ command: (name, cmd) => seats.command(name, cmd, { timeoutMs: 8000 }) });
const desk = createDesk(seats, { base: HIVE_HOME, keep: keepShot });

let lastConfig = null;
const phoneFiles = createPhoneFiles({ read: readAttachment, isSeatName });
const orderSeat = createSeatOrders({
  isSeatName,
  moves: seatMoves,
  archive: archiveSeat,
  close: createSeatCloser({ killSeatWindow, retireTiedShell, noteClosedSeat, historyClosedSeat, forgetSeat, spawning, forgetShots, invalidateFleetCache })
});

const computerName = createComputerName();

const otherMacs = createOtherMacs({
  home: HIVE_HOME,
  machineName: () => computerName(lastConfig?.machine),
  log: (line) => console.log(line)
});

const screenHost = createScreenHost({
  socketPath: () => SOCK,
  allowed: async () => !!(await readConfig()).config.machines,
  log: (line) => console.log(line)
});

const phoneBridge = createPhoneBridge({
  screens: screenHost,
  home: HIVE_HOME,
  identity: servers.identity,
  door: async () => { const one = await serverFor(); return one ? { url: one.url, audience: one.audience } : null; },
  seats: async () => {
    const { sessions: all } = await collect();
    return all.filter((one) => one.where === "local" && !one.anon).map((one) => ({ name: one.name, title: one.title || one.name, by: one.by || "" }));
  },
  parents: async () => {
    const { sessions: all } = await collect();
    return all.filter((one) => one.where === "cloud" && one.by).map((one) => ({ name: one.name, by: one.by }));
  },
  profile: () => (lastConfig ? { avatar: lastConfig.avatar || "", wear: lastConfig.wear || "", language: lastConfig.language || "", look: lastConfig.look || "", dress: phoneDress(lastConfig) } : null),
  language: () => lastConfig?.language || "en",
  draftOf: (name) => draftOf(HIVE_HOME, name),
  keepDraft: (name, text, at) => { keepDraft(HIVE_HOME, name, text, at); invalidateFleetCache(); },
  enabled: async () => { const { config } = await readConfig(); lastConfig = config; return !!config.phone && !SANDBOX; },
  machineName: () => computerName(lastConfig?.machine),
  pictureDir: join(HUB, ".hive/assets"),
  spawn: async (mission, { named } = {}) => {
    const asked = { ...mission, structured: true };
      delete asked.anon;
    const job = openJob(asked);
    await runJob(job, asked, { named });
    return job.step === "failed" ? { error: job.error } : { id: job.id, name: job.name, where: job.where };
  },
  answer: async (kind, payload) => {
    if (kind === "dictation") return dictation.forThePhone(payload);
    if (kind === "file") return phoneFiles(payload);
    if (kind === "shelf") {
      const slug = String(payload.slug || "");
      if (!SHELF_SLUG.test(slug)) return { error: "that is not a page on the shelf" };
      const drive = await driveSetting();
      if (drive) return { drive: driveAddressOfShelfPage(drive.url, slug, payload.tab), slug };
      const tab = TABS.includes(payload.tab) ? payload.tab : TABS[0];
      const v = Number(payload.v) || 0;
      let page = readShelfPage(SHELF_HOME, slug, tab, v);
      if (page.error) {
        await shelfPull().catch(() => {});
        page = readShelfPage(SHELF_HOME, slug, tab, v);
      }
      return page.error ? { error: page.error } : { html: page.html, slug, tab, v };
    }
    if (kind === "files") {
      const name = String(payload.seat || "");
      if (!isSeatName(name)) return { error: "that is not a seat name" };
      const where = payload.where === "cloud" ? "cloud" : "local";
      try { return { files: rankFiles(await seatFiles(name, where), String(payload.q || "")).slice(0, 30) }; }
      catch (wrong) { return { files: [], error: String(wrong?.message || wrong).slice(0, 160) }; }
    }
    if (kind === "people") {
      const team = await readTeam();
      return { people: (team.devs || []).map((one) => ({ name: one.dev, up: !!one.up, needs: Number(one.needs) || 0, seats: Array.isArray(one.seats) ? one.seats.length : 0, mine: !!one.mine })) };
    }
    if (kind === "providers") {
      const list = await readProviders();
      const agents = list.filter((one) => one.enabled).map((one) => ({ id: one.id, label: one.label, name: one.name, ready: !!one.ready, why: one.why || "", accounts: (one.accounts || []).map((account) => ({ name: account.name, loggedIn: !!account.loggedIn })) }));
      const models = {};
      for (const one of agents.filter((agent) => agent.ready)) {
        try { models[one.id] = (await agentCatalog(one.id)).filter((m) => !m.needsVersion).slice(0, 80).map((m) => ({ value: m.value, label: m.label, group: m.group || "", resolved: m.resolved || "", efforts: (m.efforts || []).map((e) => (typeof e === "string" ? e : e?.value)).filter(Boolean), defaultEffort: m.defaultEffort || "", isDefault: !!m.isDefault })); }
        catch (wrong) { models[one.id] = []; }
      }
      return { agents, models, defaultAgent: (agents.find((agent) => agent.ready) || agents[0])?.id || "claude" };
    }
    if (kind === "warm") {
      if (payload.drop) return warmASpare({ drop: true });
      const asked = { structured: true, where: "local", agent: String(payload.agent || ""), model: String(payload.model || ""), account: String(payload.account || "") };
      return warmASpare(asked).catch((wrong) => ({ ok: false, why: String(wrong?.message || wrong).slice(0, 160) }));
    }
    if (kind === "place") return orderSeat(payload);
    return { error: "this computer does not answer that" };
  },
  log: (line) => console.log(`hive: ${line}`)
});

const slackBridge = createSlackBridge({
  home: HIVE_HOME,
  keysOf: () => slackKeys({ env: process.env, envFile: ENV_FILE, home: HIVE_HOME }),
  openChat: async ({ prompt, errand }) => {
    const asked = { prompt, errand, structured: true, where: "local" };
    const job = openJob(asked);
    await runJob(job, asked);
    return job.step === "failed" ? { error: job.error } : { name: job.name, where: job.where };
  },
  say: (seat, text) => deliverSay(seat, "slack", "", text),
  socketImpl: WebSocket,
  log: (line) => console.log(`hive: ${line}`)
});

const slackLinker = createSlackLinker({
  home: HIVE_HOME,
  relayOf: () => relayOf({ env: process.env, config: readHiveEnvConfig() }),
  log: (line) => console.log(`hive: ${line}`)
});

on("GET", "/api/seat/earlier", async (req, res, url, json) => {
  const name = url.searchParams.get("name") || "";
  const where = url.searchParams.get("where") === "cloud" ? "cloud" : "local";
  const before = Number(url.searchParams.get("before")) || 0;
  const turns = Number(url.searchParams.get("turns")) || 0;
  if (!isSeatName(name)) return json({ error: "this seat has a name the driver cannot address" }, 400);
  if (!before) return json({ error: "earlier than what — a seq is needed" }, 400);
  const door = where === "local" ? desk : await serverFor();
  if (!door) return json({ error: where === "cloud" ? cloudDoorTrouble() : "this hive has no server for that side yet" }, 503);
  const held = await door.client.get(`/api/sessions/${encodeURIComponent(name)}/events?from=0&window=all&before=${before}&turns=${turns}`);
  if (!held.ok) return json({ error: held.error || "the server did not answer for this seat" }, 502);
  return json({ events: held.body?.events || [], earlier: !!held.body?.earlier, first: held.body?.first || 0 });
});
on("GET", "/api/seat/glance", async (req, res, url, json) => {
  const name = url.searchParams.get("name") || "";
  const where = url.searchParams.get("where") === "cloud" ? "cloud" : "local";
  if (!isSeatName(name)) return json({ error: "this seat has a name the driver cannot address" }, 400);
  const door = where === "local" ? desk : await serverFor();
  if (!door) return json({ error: where === "cloud" ? cloudDoorTrouble() : "this hive has no server for that side yet" }, 503);
  const held = await door.client.get(`/api/sessions/${encodeURIComponent(name)}/events?from=0&window=all&before=${GLANCE_BEFORE}&turns=${GLANCE_TURNS}`);
  if (!held.ok) return json({ error: held.error || "the server did not answer for this seat" }, 502);
  return json(seatGlance(held.body?.events || []));
});
on("GET", "/api/seat/tool-output", async (req, res, url, json) => {
  const name = url.searchParams.get("name") || "";
  const where = url.searchParams.get("where") === "cloud" ? "cloud" : "local";
  const id = url.searchParams.get("id") || "";
  if (!isSeatName(name)) return json({ error: "this seat has a name the driver cannot address" }, 400);
  const door = where === "local" ? desk : await serverFor();
  if (!door) return json({ error: where === "cloud" ? cloudDoorTrouble() : "this hive has no server for that side yet" }, 503);
  const held = await door.client.get(`/api/sessions/${encodeURIComponent(name)}/tool?id=${encodeURIComponent(id)}`);
  if (!held.ok) return json({ error: held.body?.error || held.error || "the server did not answer for this seat" }, 502);
  return json(held.body || {});
});
const streams = new Map();
const streamAddresses = new Map();

function streamFor(one) {
  const address = one.url || one.socket || "";
  const key = one.key || one.where;
  if (streams.has(key) && streamAddresses.get(key) === address) return streams.get(key);
  streams.get(key)?.stop();
  const stream = attachServerStream({
    identity: servers.identity,
    audience: one.audience,
    url: one.url || "",
    socket: one.socket || "",
    warn: (why) => console.log(`hive: ${key} — ${why}`)
  });
  streams.set(key, stream);
  streamAddresses.set(key, address);
  return stream;
}

const doorComplaints = new Map();
const cloudDoorSaid = (why, host = "") => {
  if (doorComplaints.get(host) === why) return;
  doorComplaints.set(host, why);
  console.log(`hive: the cloud door did not answer — ${why}`);
};

/* the reason the door gave is the whole diagnosis, and it used to end in this
   process's log, where nobody looks. A seat that cannot be reached says it. */
function cloudDoorTrouble() {
  const ssh = currentSsh();
  if (ssh) {
    const seen = ssh.status();
    return `no server answers on ${seen.label} over ${seen.via === "rex" ? "Rex" : "ssh"} — ${seen.error || seen.phase}`;
  }
  const where = readHiveEnvConfig().HIVE_SERVER_URL || process.env.HIVE_SERVER_URL || "";
  if (!where) return NO_ADDRESS;
  const why = doorComplaints.get("") || "it answered nothing, and said nothing about why";
  return `no server answers at ${where} — ${why}`;
}

const DOOR_FRESH = 30000;
const doorCaches = new Map();
let hiveName = "";

function myHiveName() {
  return hiveName;
}

async function whoAmI() {
  if (hiveName) return hiveName;
  await serverFor();
  return hiveName;
}

async function serverFor() {
  const host = currentHost();
  const ssh = sshHosts.get(host) || null;
  const tunnel = ssh ? ssh.url() : "";
  if (ssh && !tunnel) {
    doorCaches.delete(host);
    return null;
  }
  const kept = doorCaches.get(host);
  if (kept?.server && Date.now() - kept.at < DOOR_FRESH && (!ssh || kept.server.url === tunnel)) {
    return { ...kept.server, stream: streamFor(kept.server) };
  }
  const pinned = ssh?.key?.() || "";
  const found = ssh ? await findCloudServer({ env: { HIVE_SERVER_URL: tunnel, HIVE_SERVER_NAME: ssh.label, ...(pinned ? { HIVE_SERVER_KEY: pinned } : {}) } }) : await findCloudServer({
    env: { ...readHiveEnvConfig(), ...(process.env.HIVE_SERVER_URL ? { HIVE_SERVER_URL: process.env.HIVE_SERVER_URL } : {}) },
    read: () => (existsSync(HIVE_ENV_CONFIG) ? readFileSync(HIVE_ENV_CONFIG, "utf8") : ""),
    write: (text) => writeFileSync(HIVE_ENV_CONFIG, text)
  });
  if (found.error) { doorCaches.delete(host); cloudDoorSaid(found.error, host); return null; }
  if (pinned && (found.key !== pinned || found.stale)) { doorCaches.delete(host); cloudDoorSaid(`${found.url} answered with a key that is not the one ${ssh.label} started its server with`, host); return null; }
  const key = host ? `cloud:${host}` : "cloud";
  const reached = await servers.remote(key, { url: found.url, audience: found.key });
  if (!reached) { doorCaches.delete(host); cloudDoorSaid(`${found.url || "the door"} named no key I can sign for`, host); return null; }
  const one = { ...reached, where: "cloud", key };
  doorComplaints.delete(host);
  if (found.name && host === defaultHost()) hiveName = found.name;
  doorCaches.set(host, { at: Date.now(), server: one });
  return { ...one, stream: streamFor(one) };
}

/* the new-chat box asks the same question a live seat asks: what can this agent
   actually run here. The claude catalogue needs a session, so it is answered by
   the seat itself — here we only serve the two that answer from the CLI. */
const catalogCache = new Map();

async function agentCatalog(agent) {
  const kept = catalogCache.get(agent);
  if (kept && Date.now() - kept.at < 300000) return kept.models;
  await providerReadyOrSay(agent);
  const mod = await import(pathToFileURL(join(ENGINE_DIR, "agents.mjs")).href).catch(() => null);
  if (!mod) throw new Error(`this hive cannot reach its engine — looked in ${ENGINE_DIR}`);
  const models = agent === "claude" ? await claudeCatalog(mod) : await otherAgentCatalog(mod, agent);
  catalogCache.set(agent, { at: Date.now(), models });
  return models;
}

async function otherAgentCatalog(mod, agent) {
  const spec = mod.agents?.[agent];
  if (!spec?.listCatalog) throw new Error(`this hive's driver cannot list ${agent} models — update it`);
  return spec.listCatalog({ run: catalogRun, rpc: catalogRpc });
}

/* claude only answers what it can run from inside a session, so the box borrows
   one: no prompt is ever sent to it and it is closed as soon as it has spoken. */
async function claudeCatalog(mod) {
  if (!mod.normalizeClaudeModels) throw new Error("this hive's driver is too old to list claude models — update it");
  const sdk = await import(pathToFileURL(join(SERVER_DIR, "node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs")).href);
  const idle = (async function* () {})();
  const binary = await import(pathToFileURL(join(ENGINE_DIR, "claude-binary.mjs")).href).catch(() => null);
  const builtin = binary?.builtinClaudePath?.() || "";
  const chosen = binary?.chosenClaudeAsync ? await binary.chosenClaudeAsync({ builtin }).catch(() => null) : null;
  const seatClaude = chosen?.path && chosen.path !== builtin ? { pathToClaudeCodeExecutable: chosen.path } : {};
  const version = chosen?.version || "";
  const session = sdk.query({ prompt: idle, options: { cwd: HUB, permissionMode: "bypassPermissions", ...seatClaude } });
  try {
    return mod.normalizeClaudeModels(await session.supportedModels(), { version });
  } finally {
    try { await session.interrupt(); } catch {}
  }
}

/* what a seat runs at when nobody chose a level: the same settings files Claude
   Code reads. Answers for seats whose driver is too old to say it themselves. */
async function settingsEffort() {
  const mod = await import(pathToFileURL(join(ENGINE_DIR, "agents.mjs")).href).catch(() => null);
  if (!mod?.effortFromSettings) return "";
  const files = [
    join(process.env.CLAUDE_CONFIG_DIR || join(HOME, ".claude"), "settings.json"),
    join(HUB, ".claude", "settings.json"),
    join(HUB, ".claude", "settings.local.json"),
  ];
  const texts = [];
  for (const file of files) {
    try { texts.push(await readFile(file, "utf8")); } catch { texts.push(""); }
  }
  return mod.effortFromSettings(texts);
}

const catalogRun = (bin, args) => runProviderCatalog(bin, args, HUB);
const catalogRpc = (bin, args, use, env) => rpcProviderCatalog(bin, args, use, env, HUB);

const eventsWss = new WebSocketServer({ noServer: true, handleProtocols: pickProtocol });

const fleetWss = new WebSocketServer({ noServer: true, handleProtocols: pickProtocol });

fleetWss.on("connection", (ws) => serveFleetNudges(ws, fleetNudges));

const climb = (req, socket, head) => {
  const asked = new URL(req.url, "http://localhost");
  const target = asked.pathname === "/pty" ? wss : asked.pathname === "/events" ? eventsWss : asked.pathname === FLEET_PATH ? fleetWss : null;
  if (!target) return socket.destroy();
  target.handleUpgrade(req, socket, head, (ws) => target.emit("connection", ws, req));
};

server.on("upgrade", climb);

eventsWss.on("connection", (ws, req) => reachContext.runForAsk(new URL(req.url, "http://localhost").searchParams, () => seatOverSocket(ws, req)));

function seatOverSocket(ws, req) {
  const url = new URL(req.url, "http://localhost");
  const name = url.searchParams.get("name");
  const where = url.searchParams.get("where") === "cloud" ? "cloud" : "local";
  const from = Number(url.searchParams.get("from")) || 0;
  const asked = url.searchParams.get("window");
  const window = asked === "tail" || asked === "turns" ? asked : "all";
  const turns = Number(url.searchParams.get("turns")) || 0;
  const refuse = (error) => {
    if (ws.readyState === 1) ws.send(JSON.stringify({ bridge_reply: { ok: false, error }, cid: null }));
    ws.close();
  };
  if (!isSeatName(name)) return refuse("this seat has a name the driver cannot address");
  if (!bridge) return refuse(`bridge.mjs not found — looked in ${SERVER_DIR}`);

  seatThroughServer(ws, { where, name, from, window, turns, refuse });
}

async function seatThroughServer(ws, { where, name, from, window = "all", turns = 0, refuse }) {
  const door = where === "local" ? desk : await serverFor();
  if (!door) return refuse(where === "cloud" ? cloudDoorTrouble() : "this hive has no server for that side yet");

  const seat = attachSeat({
    client: door.client,
    stream: door.stream,
    name,
    from,
    window,
    turns,
    send: (line) => { if (ws.readyState === 1) ws.send(line); }
  });
  ws.on("message", (raw) => seat.command(raw.toString()));
  ws.on("close", () => seat.stop());
}

process.on("exit", killOwnHelpers);
process.on("exit", () => keepAwake?.stop());
process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));

const SOCK = process.env.HIVE_SOCK || socketPathFor({ home: HIVE_HOME, hub: HUB });

function leaveTheDoorToTheOtherHive() {
  console.error(`another hive already answers at ${SOCK}; this one drives no fleet and is leaving`);
  process.exit(ANOTHER_HIVE_OWNS_THE_PORT);
}

function tryTheDoor() {
  return new Promise((claimed, taken, broke) => {
    const lost = (wrong) => {
      if (wrong?.code === "EADDRINUSE") return claimed(false);
      broke ? broke(wrong) : claimed(false);
    };
    server.once("error", lost);
    server.listen(SOCK, () => {
      server.removeListener("error", lost);
      if (!isNamedPipe(SOCK)) { try { chmodSync(SOCK, 0o600); } catch {} }
      claimed(true);
    });
  });
}

async function claimDoor() {
  mkdirSync(HIVE_HOME, { recursive: true });
  let mine = await tryTheDoor();
  if (!mine) {
    if (await whoHasTheDoor(SOCK) === "another hive") leaveTheDoorToTheOtherHive();
    sweepStale(SOCK);
    mine = await tryTheDoor();
    if (!mine) leaveTheDoorToTheOtherHive();
  }
  console.log(`hive at ${SOCK} — no port, nothing on the network`);
  console.log(`hub ${HUB} · server ${readHiveEnvConfig().HIVE_SERVER_URL || "(none)"} · ssh hosts ${[...sshHosts.keys()].join(", ") || "(none)"} · pty over websocket, no ttyd`);
  canopyPoll();
}

if (!PACKAGED) await rebuildWhenStale(HERE);
await claimDoor();

if (!NATIVE) await sh(...inBash(`chmod +x ${JSON.stringify(join(HERE, "node_modules/node-pty/prebuilds"))}/*/spawn-helper 2>/dev/null; true`), { timeout: 5000 });
await sh("tmux", ["set-window-option", "-g", "aggressive-resize", "on"], { timeout: 3000 });

if (!process.env.HIVE_NO_SWEEP && OWNS_FLEET) sweepStrandedMirrors().catch(() => {});
if (!process.env.HIVE_NO_SWEEP && OWNS_FLEET) sweepStrandedHelpers().catch(() => {});
if (!process.env.HIVE_NO_SWEEP && OWNS_FLEET) sweepLive().catch(() => {});
await loadTitles();
await readPrLinks();
await loadFleet();
wakeHostsOfTheFleet();
await loadArchivedSeats();
if (!process.env.HIVE_NO_SWEEP && OWNS_FLEET && !NATIVE) await sweepAnonymousLeftovers().catch(() => {});
mirrorFleetToTheBox();
await reconcileLocalFleet().catch(() => {});
tellSeatsNobodyLooksYet();
if (!SANDBOX && CLOUD) (async () => { if (await podUp()) await ensurePodServer(); })().catch(() => {});
if (!SANDBOX) ensurePeerTools("local").catch(() => {});
hubEnvIntoTmux().catch(() => {});
endOldAutopush().catch(() => {});
if (OWNS_FLEET && !NATIVE && !rexMux) sweepSpares().catch(() => {});
setInterval(() => { dropTheSpareUnderStrain().catch(() => {}); }, 30000).unref?.();
publishPanel().catch(() => {});
setInterval(() => { publishPanel().catch(() => {}); }, 30000);
const closeToOtherMacs = async () => { if (screenHost.open.length && !(await readConfig()).config.machines) screenHost.stop(); };
if (!SANDBOX) { phoneBridge.tick().catch(() => {}); setInterval(() => { phoneBridge.tick().catch(() => {}); closeToOtherMacs().catch(() => {}); }, 5000); }
if (!SANDBOX) otherMacs.start().catch((wrong) => console.error(`screen: ${wrong.message}`));
if (!SANDBOX) { slackBridge.tick().catch(() => {}); setInterval(() => { slackBridge.tick().catch(() => {}); }, 5000); }
recallOwed();
followTeamNotes().catch(() => {});
keepTeamMemoryHere();
setInterval(keepTeamMemoryHere, PULL_EVERY_MS);
setInterval(() => { followTeamNotes().catch(() => {}); }, 30000);
setInterval(() => { drainOutHere().catch(() => {}); }, 2000);
setInterval(() => { collectAnswers().catch(() => {}); }, 5000);
setInterval(() => { bondDesk.sweep().catch(() => {}); }, 60000);
fleetTick().catch(() => {});
setInterval(() => { fleetTick().catch(() => {}); }, 20000);
setInterval(() => { if (someoneWaits(readErrands(HIVE_HOME))) collect().catch(() => {}); }, OPENER_TICK_MS);
setInterval(() => { routines.tick().catch(() => {}); }, 30000);
if (OWNS_FLEET) setInterval(() => { parking.tick().catch(() => {}); }, 30000);
if (OWNS_FLEET) setInterval(() => { prWatch.tick().catch(() => {}); }, PR_WATCH_EVERY_MS);
if (OWNS_FLEET) setInterval(() => { loginMarks.tick().catch(() => {}); }, LOGIN_MARK_TICK_MS).unref?.();
setTimeout(kickAgentUpdates, AUTO_UPDATE_FIRST).unref?.();
if (keepAwake) setInterval(() => { keepAwakeTick().catch(() => {}); }, KEEP_AWAKE_TICK_MS).unref?.();
setInterval(kickAgentUpdates, AUTO_UPDATE_EVERY).unref?.();
if (!process.env.HIVE_NO_SWEEP && OWNS_FLEET) setInterval(() => { closeQuietSeats().catch(() => {}); }, QUIET_SWEEP_EVERY_MS);
if (!process.env.HIVE_NO_SWEEP && OWNS_FLEET) {
  setTimeout(() => { cleanStorageWhenDue().catch(() => {}); }, 60000).unref?.();
  setInterval(() => { cleanStorageWhenDue().catch(() => {}); }, CLEANUP_CHECK_MS).unref?.();
}


scanHistory({}).catch(() => {});
setInterval(() => { scanHistory({}).catch(() => {}); }, 300000);


fileIndex("local").catch(() => {});

await ensureConfigFile();
