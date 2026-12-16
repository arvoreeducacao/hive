export function claudeProjectSlug(path) {
  return String(path || "").replace(/[^A-Za-z0-9]/g, "-");
}
