import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { clusterIsWanted, serverIsWanted } from "../lib/env.mjs";
import { machineNeeds } from "../lib/providers.mjs";

const APP = fileURLToPath(new URL("..", import.meta.url));
const server = readFileSync(join(APP, "server.mjs"), "utf8");

test("a server is wanted when there is an address to reach it at, and a name is never one", () => {
  assert.equal(serverIsWanted({}), false);
  assert.equal(serverIsWanted({ HIVE_DEV: "ada" }), false, "a name is who you are, not somewhere to reach");
  assert.equal(serverIsWanted({ HIVE_DEV: "ada", HIVE_DOOR_DOMAIN: "hive.example" }), false,
    "an address built out of somebody's name is the deployment's habit, not something the app may assume");
  assert.equal(serverIsWanted({}, { HIVE_POD: "ws-ada-0" }), false, "a pod is where a server sleeps, not how it is reached");
  assert.equal(serverIsWanted({ HIVE_SERVER_URL: "https://hive.example.com" }), true);
  assert.equal(serverIsWanted({}, { HIVE_SERVER_URL: "https://hive.example.com" }), true);
  assert.equal(serverIsWanted({ HIVE_SERVER_URL: "https://hive.example.com", HIVE_WANTS_SERVER: "0" }), false);
  assert.equal(serverIsWanted({ HIVE_WANTS_SERVER: "1" }), true);
});

test("a server reached by its address is not a cluster", () => {
  assert.equal(clusterIsWanted({ HIVE_SERVER_URL: "https://hive.example.com" }), false);
  assert.equal(clusterIsWanted({ HIVE_POD: "ws-ada-0" }), true);
  assert.equal(clusterIsWanted({ HIVE_DEV: "ada", HIVE_DOOR_DOMAIN: "hive.example" }), false,
    "a server reached over http is not a cluster, and must not ask anybody for kubectl");
  assert.equal(clusterIsWanted({ HIVE_POD: "ws-ada-0", HIVE_WANTS_CLUSTER: "0" }), false);
  assert.equal(clusterIsWanted({ HIVE_SERVER_URL: "https://hive.example.com", HIVE_WANTS_CLUSTER: "1" }), true);
  assert.equal(clusterIsWanted({}), false);
});

test("the cluster is only asked about when the server sits on one", () => {
  const look = server.slice(server.indexOf("async function machineLook"), server.indexOf("let onboardingCache"));
  for (const call of ["sts", "get-caller-identity"]) assert.ok(look.includes(call), "the aws probe moved and this test lost its subject");
  assert.match(look, /askCluster \? shr\("aws"/, "the aws probe runs for a server that is only an address");
  assert.match(look, /askCluster \? powerSwitch\("reachable"\)/, "the cluster probe runs for a server that is only an address");
  assert.match(look, /const askCluster = wantsCluster && clusterNamed/, "the app can run kubectl with an empty namespace again");
});

test("a machine whose server is not on a cluster is not held back by cluster tools", () => {
  const look = server.slice(server.indexOf("async function machineLook"), server.indexOf("let onboardingCache"));
  assert.match(look, /needed: machineNeeds\(d, \{ wantsCluster, anotherAgentHere, agentSignedIn \}\)/);
  assert.equal(machineNeeds({ name: "kubectl", forCluster: true }, { wantsCluster: false }), false);
  assert.match(look, /machine\.deps\.every\(\(d\) => d\.ok \|\| !d\.needed\)/);
  assert.match(look, /!wantsCluster \|\| \(machine\.aws\.ok && machine\.cluster\.ok\)/);
});

test("the way in asks the server itself, not the cluster it might sit on", () => {
  const state = server.slice(server.indexOf("async function onboardingState"), server.indexOf("function invalidateOnboarding"));
  assert.match(state, /askTheDoor\(server\.url\)/, "the way in still asks kubernetes whether a seat can run");
  assert.doesNotMatch(state, /podLook|kubectl/, "the way in still reaches for the cluster");
});

test("nothing in the way in reaches for a cluster any more", () => {
  const state = server.slice(server.indexOf("async function onboardingState"), server.indexOf("function invalidateOnboarding"));
  assert.doesNotMatch(state, /kubectl|podStateOf/, "the way in still asks the cluster instead of the server");
  assert.match(state, /insideTheServer\(\)/, "the login state has to come from the server itself");
});

test("authorising a key is the server's business, not something the app writes over kubectl", () => {
  assert.doesNotMatch(server, /authorizeOnPod/, "the app still writes into allowed_signers behind the server's back");
});
