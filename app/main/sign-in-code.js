const GOOGLE_SIGN_IN_CODE = /^4\/[0-9A-Za-z_-]{20,512}$/;

function signInCodeFrom(text) {
  const held = String(text || "").trim();
  return GOOGLE_SIGN_IN_CODE.test(held) ? held : "";
}

module.exports = { signInCodeFrom, GOOGLE_SIGN_IN_CODE };
