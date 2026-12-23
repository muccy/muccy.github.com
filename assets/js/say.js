// The sentences the show says while it runs. They come with the page, in its language (src/copy.json, say_*).
import { $ } from "./util.js";

let sentences;

export function learn() { sentences = JSON.parse($("#say").textContent); }

export const say = (key, n) => sentences[key].replace("{n}", n);
