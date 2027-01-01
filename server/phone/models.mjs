const ASLEEP = /^this chat is asleep/;

export const isAsleep = (wrong) => ASLEEP.test(String(wrong?.message || wrong || ""));

export function modelRow(models, id) {
  const want = String(id || "");
  if (!want) return models.find((one) => one.isDefault) || null;
  return models.find((one) => one.value === want)
    || models.find((one) => one.resolved === want && !one.isDefault)
    || models.find((one) => one.resolved === want)
    || null;
}

const levelOf = (one) => (typeof one === "string" ? one : one?.value);

export function catalogIn(reply) {
  const said = reply?.models ? reply : reply?.data || {};
  const models = Array.isArray(said.models) ? said.models : [];
  return {
    models: models.map((one) => ({ ...one, efforts: (one.efforts || []).map(levelOf).filter(Boolean) })),
    current: said.current || {},
    agent: said.agent || ""
  };
}
