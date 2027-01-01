import { ONLY_MODES } from "./protocol.mjs";

export const DEFAULT_MODEL = "default";
export const EFFORT_OPTION = "effort";
const DRIVERS = { claude: "claudeAgent" };
const slug = (text) => text.normalize("NFD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28);
const hash = (text) => {
  let value = 5381;
  for (const character of text) value = (value * 33 ^ character.codePointAt(0)) >>> 0;
  return value.toString(36);
};

export const driverOf = (agent) => DRIVERS[agent] ?? (slug(agent) || "claudeAgent");

export function instanceIdOf(agent, account) {
  const base = slug(agent || "claude") || "claude";
  return account ? `${base}_${slug(account)}_${hash(account)}` : base;
}

const cleaned = (text) => String(text ?? "").trim();
const withoutVariant = (id) => id.replace(/\[[^\]]*\]$/, "");

function aliasesOf(models) {
  const taken = new Set(models.map((one) => one.value));
  const aliases = new Map();
  for (const model of [...models].sort((a, b) => Number(a.value === DEFAULT_MODEL) - Number(b.value === DEFAULT_MODEL))) {
    const full = cleaned(model.resolved);
    const fresh = [...new Set([full, withoutVariant(full)])].filter((one) => one && !taken.has(one));
    for (const one of fresh) taken.add(one);
    aliases.set(model.value, fresh);
  }
  return aliases;
}

const modelWire = (model, aliases, phrase) => {
  const efforts = (model.efforts ?? []).filter((one) => cleaned(one).length > 0);
  return {
    slug: model.value,
    name: model.value === DEFAULT_MODEL ? phrase("Account default") : cleaned(model.label) || model.value,
    ...(cleaned(model.group) ? { subProvider: cleaned(model.group) } : {}),
    ...(aliases.length > 0 ? { aliases } : {}),
    isCustom: false,
    ...(model.isDefault === true ? { isDefault: true } : {}),
    capabilities: efforts.length === 0 ? null : {
      optionDescriptors: [
        {
          id: EFFORT_OPTION,
          label: phrase("Effort"),
          type: "select",
          role: "reasoning",
          options: efforts.map((one) => ({
            id: one,
            label: one,
            ...(one === model.defaultEffort ? { isDefault: true } : {})
          }))
        }
      ]
    }
  };
};

export class ProviderBook {
  known = { agents: [], models: {} };
  instances = new Map();
  get value() {
    return this.known;
  }

  get defaultAgent() {
    return this.known.defaultAgent || this.known.agents.find((one) => one.ready)?.id || "claude";
  }

  take(next) {
    this.known = next;
    for (const agent of next.agents) {
      this.remember(agent.id, "");
      for (const account of agent.accounts ?? []) this.remember(agent.id, account.name);
    }
  }

  remember(agent, account) {
    const id = instanceIdOf(agent, account);
    this.instances.set(id, { agent, account });
    return id;
  }

  accountsOf(agent) {
    return (this.known.agents.find((one) => one.id === agent)?.accounts ?? []).filter((one) => one.loggedIn !== false).map((one) => one.name);
  }

  selectionOf(seat) {
    const agent = seat.agent || this.defaultAgent;
    const account = seat.account || this.accountsOf(agent)[0] || "";
    return {
      instanceId: this.remember(agent, account),
      model: seat.model || DEFAULT_MODEL,
      ...(seat.effort ? { options: [{ id: EFFORT_OPTION, value: seat.effort }] } : {})
    };
  }

  read(selection) {
    const held = this.instances.get(String(selection?.instanceId ?? ""));
    const options = Array.isArray(selection?.options) ? selection.options : [];
    const effort = options.find((one) => one?.id === EFFORT_OPTION)?.value;
    const model = String(selection?.model ?? "");
    return {
      agent: held?.agent ?? this.defaultAgent,
      account: held?.account ?? "",
      model: model === DEFAULT_MODEL ? "" : model,
      effort: typeof effort === "string" ? effort : ""
    };
  }

  enabled() {
    return Object.fromEntries([...this.instances].map(([id, { agent }]) => [id, { driver: driverOf(agent), enabled: true }]));
  }

  wire(checkedAt, commands, phrase) {
    return this.known.agents.flatMap((agent) => {
      const accounts = agent.accounts ?? [];
      const rows = accounts.length > 0 ? accounts : [{ name: "", loggedIn: agent.ready === true }];
      const label = cleaned(agent.label) || cleaned(agent.name) || agent.id;
      const models = this.known.models[agent.id] ?? [];
      const aliases = aliasesOf(models);
      return rows.map((account) => {
        const ready = agent.ready === true && account.loggedIn !== false;
        return {
          instanceId: this.remember(agent.id, account.name),
          driver: driverOf(agent.id),
          displayName: account.name && accounts.length > 1 ? `${label} · ${account.name}` : label,
          enabled: true,
          installed: true,
          version: null,
          status: ready ? "ready" : "error",
          auth: {
            status: account.loggedIn === false ? "unauthenticated" : "authenticated",
            ...(account.name ? { label: account.name } : {})
          },
          checkedAt,
          ...(ready || !cleaned(agent.why) ? {} : { message: cleaned(agent.why) }),
          supportedRuntimeModes: [ONLY_MODES.runtimeMode],
          showInteractionModeToggle: false,
          models: models.map((model) => modelWire(model, aliases.get(model.value), phrase)),
          slashCommands: commands.map((name) => ({ name })),
          skills: []
        };
      });
    });
  }
}
