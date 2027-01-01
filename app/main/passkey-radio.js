const SERVICES = ["FFF9", "FDE2"];
const ADVERT_BYTES = 20;
const POWERED_ON = 5;
const STATES = { 2: "missing", 3: "denied", 4: "off", 5: "on" };

function openRadio({ heard, changed }) {
  const koffi = require("koffi");
  const lib = koffi.load("/usr/lib/libobjc.A.dylib");
  koffi.load("/System/Library/Frameworks/CoreBluetooth.framework/CoreBluetooth");

  const id = "void *";
  const send = (answer, ...given) => lib.func("objc_msgSend", answer, [id, id, ...given]);
  const sel = lib.func("sel_registerName", id, ["str"]);
  const kind = lib.func("objc_getClass", id, ["str"]);
  const born = lib.func("objc_allocateClassPair", id, [id, "str", "size_t"]);
  const teach = lib.func("class_addMethod", "bool", [id, id, id, "str"]);
  const enroll = lib.func("objc_registerClassPair", "void", [id]);
  const ask = send(id);
  const named = send(id, "str");
  const lookUp = send(id, id);
  const begin = send(id, id, id);
  const run = send("void", id, id);
  const stop = send("void");
  const measure = send("ulong");
  const read = send("long");

  const kept = (thing) => ask(thing, sel("retain"));
  const text = (plain) => kept(named(kind("NSString"), sel("stringWithUTF8String:"), plain));
  const serviceData = text("kCBAdvDataServiceData");
  const services = SERVICES.map((short) => kept(lookUp(kind("CBUUID"), sel("UUIDWithString:"), text(short))));
  const often = kept(begin(kind("NSDictionary"), sel("dictionaryWithObject:forKey:"), kept(send(id, "bool")(kind("NSNumber"), sel("numberWithBool:"), true)), text("kCBScanOptionAllowDuplicates")));

  let wanted = false;
  let state = 0;
  let central = null;

  const scan = () => {
    if (state !== POWERED_ON || !central) return;
    if (wanted) run(central, sel("scanForPeripheralsWithServices:options:"), null, often);
    else stop(central, sel("stopScan"));
  };

  const turned = koffi.register((_self, _sel, from) => {
    central = from;
    state = Number(read(from, sel("state")));
    scan();
    changed(STATES[state] || "unknown");
  }, koffi.pointer(koffi.proto("void HivePasskeyTurned(void *self, void *sel, void *central)")));

  const found = koffi.register((_self, _sel, _from, _device, advert) => {
    const list = advert && lookUp(advert, sel("objectForKey:"), serviceData);
    if (!list) return;
    for (const service of services) {
      const data = lookUp(list, sel("objectForKey:"), service);
      if (!data || Number(measure(data, sel("length"))) < ADVERT_BYTES) continue;
      heard(Buffer.from(koffi.decode(ask(data, sel("bytes")), "uint8_t", ADVERT_BYTES)));
    }
  }, koffi.pointer(koffi.proto("void HivePasskeyFound(void *self, void *sel, void *central, void *device, void *advert, void *strength)")));

  const ears = born(kind("NSObject"), "HivePasskeyEars", 0);
  teach(ears, sel("centralManagerDidUpdateState:"), turned, "v@:@");
  teach(ears, sel("centralManager:didDiscoverPeripheral:advertisementData:RSSI:"), found, "v@:@@@@");
  enroll(ears);
  const listener = ask(ask(ears, sel("alloc")), sel("init"));
  const manager = ask(kind("CBCentralManager"), sel("alloc"));
  begin(manager, sel("initWithDelegate:queue:"), listener, null);

  return {
    state: () => STATES[state] || "unknown",
    listen(on) {
      wanted = on;
      scan();
    }
  };
}

function createRadio({ open = openRadio } = {}) {
  const listeners = new Set();
  let radio = null;
  return {
    listen({ heard, changed = () => {} }) {
      const one = { heard, changed };
      listeners.add(one);
      radio ||= open({
        heard: (advert) => { for (const each of [...listeners]) each.heard(advert); },
        changed: (state) => { for (const each of [...listeners]) each.changed(state); }
      });
      radio.listen(true);
      if (radio.state() !== "unknown") changed(radio.state());
      return () => {
        if (listeners.delete(one) && !listeners.size) radio.listen(false);
      };
    }
  };
}

module.exports = { ADVERT_BYTES, SERVICES, STATES, createRadio };
