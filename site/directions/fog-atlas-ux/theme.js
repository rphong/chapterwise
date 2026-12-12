// The one theme module. Every colour, the fog's tint and density, the ink of the stars, the engraving and the
// type, for the scene and for the chrome. The renderer reads `theme.scene`; the chrome reads CSS custom
// properties that applyTheme() writes from `theme.chrome` and `theme.type`.
// Atlas: cream paper and ink. The fog is engraved haze, the lights are ink stars, depth is ink fading into the
// paper, and one deep blue marks what is chosen.

const hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

export const theme = {
  name: "paper and ink",
  type: {
    family: "'EB Garamond', serif",
    // Sizes in px. Names on a phone never go under 16.
    name: [18, 21], nameLead: [25, 32], caption: [16, 16], body: [17, 20],
  },
  chrome: {
    paper: "#f2eadb",      // the sheet
    paperLift: "#f7f1e4",  // cards and the index, a shade lighter than the sheet
    ink: "#221b15",        // primary text and the stars
    inkSoft: "#4b4036",    // secondary text (8.4:1 on paper)
    inkFaint: "#655a4e",   // tertiary text (5.6:1 on paper)
    rule: "#3a2e2433",     // hairlines
    ruleStrong: "#3a2e2480",
    blue: "#1d3d8c",       // what is chosen: the selection, its ties, the matches (8.1:1 on paper)
    blueWash: "#1d3d8c14",
    flat: "#f2eadb",       // ground of the drawing without WebGL
  },
  scene: {
    paper: hex("#f2eadb"),
    // The fog as ink: a pale wash under the engraving, the colour of the engraved lines, and their colour in the
    // shaded undersides of the banks.
    wash: hex("#a3abb1"),
    haze: hex("#5f6a75"),
    shade: hex("#3f4954"),
    warm: hex("#f5dca8"),                   // the paper warmed around recent stars
    fog: {
      density: 0.78,                        // overall thickness
      floor: 0.012,                         // thin haze everywhere
      scale: [0.21, 0.34, 0.16],            // world-space noise frequency (x, y, depth): banks are wide sheets
      clear: [0.25, 1.35],                  // the lens keeps this distance clear, ramping to full fog
      ink: 0.82,                            // how much ink a bank of fog lays down
      lift: 0.84,                           // how much the top light spares the upper faces of banks
      clearing: 0.9,                        // how much a star's light clears the haze around it
      warmth: 0.9,                          // how warm the clearing around a recent star is
      past: 0.4,                            // how far the deep fog fades towards the paper
    },
    engraving: {
      spacing: [4.1, 3.6],                  // hatch spacing in CSS px: phone, desktop
      wash: 0.34,                           // continuous tone under the lines
      line: 0.74,                           // strength of the hatch lines
      cross: 0.42,                          // tone above which a second, crossing set appears
      grain: 0.016,                         // paper fibre
    },
    rings: { ink: hex("#3b2f25"), strength: 0.62, far: 0.4, radius: [0.92, 1.36] }, // radius: phone, desktop
    lights: {
      warm: hex("#1b140f"),                 // recently mentioned: dense warm ink
      cool: hex("#5d6873"),                 // long ago: thin cool ink
      blue: hex("#1d3d8c"),                 // chosen
      grid: { warm: [1, 0], green: [0, 1], blue: [0, 0] }, // glow grid channels: clearing, warmth, unused
      twinkle: 0,                           // printed stars do not twinkle
    },
    threads: { near: 1.0, far: 0.37 },      // strength along a tie, from the chosen light to the far end
    rims: [1.0, 0.86, 0.62],
  },
};

const kebab = (k) => k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
export function applyTheme(t = theme, root = document.documentElement) {
  for (const [k, v] of Object.entries(t.chrome)) {
    if (Array.isArray(v)) v.forEach((c, i) => root.style.setProperty(`--${kebab(k)}-${i}`, c));
    else root.style.setProperty(`--${kebab(k)}`, v);
  }
  root.style.setProperty("--font", t.type.family);
  for (const key of ["name", "nameLead", "caption", "body"]) {
    const [phone, desk] = t.type[key];
    root.style.setProperty(`--${kebab(key)}-phone`, phone + "px");
    root.style.setProperty(`--${kebab(key)}-desk`, desk + "px");
  }
}
