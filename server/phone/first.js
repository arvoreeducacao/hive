(() => {
  if (window.ReactNativeWebView) document.documentElement.classList.add("in-app");
  try {
    if (localStorage.getItem("hive-phone-look") !== "cell") return;
    document.body.classList.add("look-cell");
    const worn = JSON.parse(localStorage.getItem("hive-phone-dress") || "null")?.[matchMedia("(prefers-color-scheme: light)").matches ? "day" : "night"];
    if (!worn) return;
    document.body.classList.toggle("day", worn.light);
    document.body.dataset.texture = worn.texture;
    for (const [name, value] of Object.entries(worn.vars)) document.documentElement.style.setProperty(name, value);
  } catch {}
})();
