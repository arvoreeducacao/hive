const items = new WeakMap();

let opener = null;

const markMedia = (el, itemOf) => items.set(el, itemOf);

const markedMedia = (el) => items.get(el)?.() || null;

const onOpenMedia = (open) => { opener = open; };

const openMedia = (from, item) => opener?.(from, item) || false;

export { markMedia, markedMedia, onOpenMedia, openMedia };
