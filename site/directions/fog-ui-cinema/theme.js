// The one theme module. Every colour, the fog's tint and density, the light colours and the type, for the
// scene and for the chrome. The renderer reads `theme.scene`; the chrome reads CSS custom properties that
// applyTheme() writes from `theme.chrome` and `theme.type`. Re-theme here without touching the renderer.
// Cinema: cold silver-gray fog graded like film, generous dark, one amber accent for the chosen light and its
// ties, one face (Fraunces), light and large.

const hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

export const theme = {
  name: "silver and amber",
  type: {
    family: "Fraunces, serif",
    // Sizes in px, [phone, desktop]. Text on a phone never goes under 16.
    name: [17, 20],        // a name resting in the fog (scaled a little by depth)
    nameLead: [30, 46],    // the chosen light's name in the scene
    rise: [40, 66],        // a name raised by hover or tap, at the near depth (scaled down with depth)
    caption: [16, 16], body: [18, 22],
    // Fraunces axes: light and crisp for display, a little heavier for reading.
    display: '"opsz" 144, "SOFT" 0, "WONK" 0', reading: '"SOFT" 0, "WONK" 0',
    weightDisplay: 260, weightName: 330, weightBody: 380,
  },
  chrome: {
    ink: "#0a0c0e",        // ground and text halos
    abyss: "#040506",      // deepest halo
    snow: "#eef1f2",       // primary text: silver-white
    silver: "#a9b2b8",     // secondary text
    accent: "#ffb763",     // amber: the chosen light, its ties, the search's focus
    rule: "#c8d1d72e",     // hairlines
    card: "#07090bdb",     // results ground
    cardEdge: "#ffb76333",
    deckGround: "#060709", // the side panel's ground
    placeholder: "#9aa3a9",
    flat: "#14181b",       // ground of the drawing without WebGL
  },
  scene: {
    ground: hex("#020304"),                 // what shows through where the fog is thin
    lift: [0.016, 0.02, 0.026],             // grade: a cool black point
    exposure: 1.16, contrast: 1.12, saturation: 0.62,
    vignette: 0.86, grain: 0.034,            // grain is fixed to the screen: it never flickers
    fog: {
      density: 1.18,                        // overall thickness
      floor: 0.012,                         // thin haze everywhere
      scale: [0.24, 0.36, 0.19],            // world-space noise frequency (x, y, depth): billows, not sheets
      clear: [0.25, 1.25],                  // the lens keeps this distance clear, ramping to full fog
      key: [0.3, 0.74, -0.6],               // direction the moonlight travels: down and towards the lens (backlit)
      keyLight: [0.84, 0.9, 0.97],          // its colour: cold silver
      keyStrength: 0.92,
      ambient: [0.056, 0.066, 0.08],        // the dark undersides
      glow: 0.42,                           // strength of the lights' glow in the fog
    },
    lights: {
      warm: [1.0, 0.9, 0.78],               // recently mentioned: a warm white
      cool: [0.66, 0.78, 0.94],             // long ago: a cold silver-blue
      core: [1.0, 0.99, 0.97],              // white-hot centre
      accent: [1.0, 0.62, 0.24],            // the chosen light and its ties
      grid: { warm: [0.78, 0.26], green: [0.86, 0.1], blue: [1.0, -0.08] }, // glow colour by warmth: silver
      twinkle: 0.0,                         // lamps in fog do not twinkle
    },
    threads: { near: 1.0, far: 0.45 },      // strength along a tie, from the chosen light to the far end
    rims: [0.9, 0.93, 1.0],                 // the first-visit rims
  },
};

const kebab = (k) => k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
export function applyTheme(t = theme, root = document.documentElement) {
  for (const [k, v] of Object.entries(t.chrome)) {
    if (Array.isArray(v)) v.forEach((c, i) => root.style.setProperty(`--${kebab(k)}-${i}`, c));
    else root.style.setProperty(`--${kebab(k)}`, v);
  }
  root.style.setProperty("--font", t.type.family);
  root.style.setProperty("--display", t.type.display);
  root.style.setProperty("--reading", t.type.reading);
  for (const k of ["weightDisplay", "weightName", "weightBody"]) root.style.setProperty(`--${kebab(k)}`, t.type[k]);
  for (const key of ["name", "nameLead", "rise", "caption", "body"]) {
    const [phone, desk] = t.type[key];
    root.style.setProperty(`--${kebab(key)}-phone`, phone + "px");
    root.style.setProperty(`--${kebab(key)}-desk`, desk + "px");
  }
}
