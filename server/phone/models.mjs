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
