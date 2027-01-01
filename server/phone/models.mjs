const ASLEEP = /^this chat is asleep/;

export const isAsleep = (wrong) => ASLEEP.test(String(wrong?.message || wrong || ""));

const withoutVariant = (id) => String(id || "").replace(/\[[^\]]*\]/g, "");

export function modelRow(models, id) {
  const want = String(id || "");
  if (!want) return models.find((one) => one.isDefault) || null;
  const bare = withoutVariant(want);
  const behind = (same) => models.find((one) => one.resolved && same(one.resolved) && !one.isDefault) || models.find((one) => one.resolved && same(one.resolved));
  return models.find((one) => one.value === want)
    || behind((id) => id === want)
    || behind((id) => withoutVariant(id) === bare)
    || models.find((one) => withoutVariant(one.value) === bare)
    || null;
}

const levelOf = (one) => (typeof one === "string" ? one : one?.value);

export function catalogIn(reply) {
  const said = reply?.models ? reply : reply?.data || {};
  const models = Array.isArray(said.models) ? said.models : [];
  return {
    models: models.filter((one) => !one.needsVersion).map((one) => ({ ...one, efforts: (one.efforts || []).map(levelOf).filter(Boolean) })),
    current: said.current || {},
    agent: said.agent || ""
  };
}

export function modelsFrom(said, agent = "") {
  const wanted = agent || said?.defaultAgent || "claude";
  const known = catalogIn({ models: said?.models?.[wanted], agent: wanted });
  return known.models.length ? known : null;
}
