import pc from "picocolors";

const ART = [
  "███████╗██╗  ██╗██╗██╗     ██╗     ███████╗",
  "██╔════╝██║ ██╔╝██║██║     ██║     ╚══███╔╝",
  "███████╗█████╔╝ ██║██║     ██║       ███╔╝ ",
  "╚════██║██╔═██╗ ██║██║     ██║      ███╔╝  ",
  "███████║██║  ██╗██║███████╗███████╗███████╗",
  "╚══════╝╚═╝  ╚═╝╚═╝╚══════╝╚══════╝╚══════╝",
];

const FROM = [0, 220, 255]; // cyan
const TO = [255, 60, 200]; // magenta

const mix = (t) => FROM.map((c, i) => Math.round(c + (TO[i] - c) * t));

function gradient(line, width) {
  return [...line]
    .map((ch, i) => {
      if (ch === " ") return ch;
      const [r, g, b] = mix(i / (width - 1));
      return `\x1b[38;2;${r};${g};${b}m${ch}`;
    })
    .join("") + "\x1b[0m";
}

export function banner(version) {
  const width = Math.max(...ART.map((l) => [...l].length));
  const art = pc.isColorSupported ? ART.map((l) => gradient(l, width)) : ART;
  const tagline = `  your software factory, installed  ${pc.dim(`v${version}`)}`;
  return `\n${art.map((l) => "  " + l).join("\n")}\n${pc.bold(tagline)}\n`;
}
