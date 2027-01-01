import { createMemo } from "solid-js";
import { encode } from "../vendor/uqr.mjs";

export function PairQr(props) {
  const qr = createMemo(() => {
    const { size, data } = encode(props.link, { border: 4 });
    let d = "";
    data.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x} ${y}h1v1h-1z`; }));
    return { size, d };
  });
  return (
    <svg class="pt-qr" viewBox={`0 0 ${qr().size} ${qr().size}`} shape-rendering="crispEdges"
      role="img" aria-label={props.label} data-link={props.link}><path d={qr().d} /></svg>
  );
}
