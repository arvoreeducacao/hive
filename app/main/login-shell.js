const LOGIN_SHELL_FRESH = 24 * 60 * 60 * 1000;

function loginShellSaved({ text, shell, home, now, fresh = LOGIN_SHELL_FRESH }) {
  let saved;
  try { saved = JSON.parse(text); } catch { return null; }
  if (!saved || typeof saved !== "object") return null;
  if (saved.shell !== shell || saved.home !== home) return null;
  if (typeof saved.path !== "string" || !saved.path || typeof saved.hasToken !== "boolean") return null;
  const age = now - Number(saved.at);
  if (!(age >= 0 && age < fresh)) return null;
  return { path: saved.path, hasToken: saved.hasToken };
}

function loginShellToSave({ shell, home, path, token, now }) {
  return JSON.stringify({ shell, home, path, hasToken: !!token, at: now });
}

function skipsTheProbe(saved, { inheritedToken = "" } = {}) {
  return !!saved && (!saved.hasToken || !!inheritedToken);
}

module.exports = { LOGIN_SHELL_FRESH, loginShellSaved, loginShellToSave, skipsTheProbe };
