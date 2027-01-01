const nothing = () => {};

const atOnce = (change) => change();

function sizeAtOnce(rows, then = nothing, steadily = atOnce) {
  steadily(() => { for (const el of rows) el.setAttribute("data-sizing", ""); });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    steadily(() => { for (const el of rows) el.removeAttribute("data-sizing"); });
    then();
  }));
}

export { sizeAtOnce };
