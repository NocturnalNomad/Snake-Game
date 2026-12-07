import { shouldPlay, playIntro } from "./intro.js";
import { startDojo } from "./samurai.js";

const canvas = document.getElementById("dojo");
const score = document.getElementById("cut-count");
const touch = document.querySelector(".touch");
const touchMode = matchMedia("(hover: none) and (pointer: coarse)").matches;

const begin = () => startDojo(canvas, {
  touch, touchMode,
  onCut: (n) => { if (score) score.textContent = String(n).padStart(3, "0"); },
});

if (shouldPlay()) {
  const fontsReady = document.fonts?.ready ?? Promise.resolve();
  let dojo = null;
  fontsReady.then(() => { dojo = begin(); dojo.pause(); });
  playIntro().then(() => (dojo ? dojo.resume() : fontsReady.then(() => dojo?.resume())));
} else {
  (document.fonts?.ready ?? Promise.resolve()).then(begin);
}
