import { useEffect, useState } from "react";
import { keep } from "./keep";

// The shop's one Animations switch (the owner, 2026-12-10: "there should be a toggle turn off animations and that's it").
// On for every collector, whatever their device's Reduce Motion says ("bypass the reduce motion just leave it active" ·
// "many many people are going to have the same issue just leave it on"). The switch in the footer
// (src/components/Footer.jsx) turns all of it off, and this browser keeps that for good.
//   - <html data-motion="on|off">: set before the first paint by index.html's own little script (so a collector who
//     turned it off never sees the snow flash in), and again by setMotion. Every stylesheet's calm rule hangs on
//     html[data-motion="off"].
//   - What moves by code asks motionOn() at the moment it moves (a smooth scroll), or useMotion() to follow a flip at
//     once (the snow, the Home window, the phone's walls, the welcome's balloons).
export const MOTION_KEY = "fonkiart-motion";
const heard = new Set();

export const motionOn = () => keep.get(MOTION_KEY) !== "off";

export function setMotion(on) {
  const word = on ? "on" : "off";
  keep.set(MOTION_KEY, word);
  globalThis.document?.documentElement?.setAttribute?.("data-motion", word);
  for (const fn of [...heard]) fn(!!on);
}

export function useMotion() {
  const [on, setOn] = useState(motionOn);
  useEffect(() => {
    heard.add(setOn);
    return () => { heard.delete(setOn); };
  }, []);
  return on;
}
