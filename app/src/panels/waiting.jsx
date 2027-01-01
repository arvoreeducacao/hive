import { waitHtml } from "../app/waiting.js";
import { Raw } from "../raw.jsx";

export const Waiting = (props) => <Raw html={waitHtml(props.shape, props.say)} />;
