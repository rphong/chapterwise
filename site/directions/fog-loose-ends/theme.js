// The one theme module. Every colour, the fog's tint and density, the light colours and the type, for the
// scene and for the chrome. The renderer reads `theme.scene`; the chrome reads CSS custom properties that
// applyTheme() writes from `theme.chrome` and `theme.type`. Re-theme here without touching the renderer.
// Default: deep blue fog, gold for the present, silver for the old.

const hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

export const theme = {
  name: "deep blue and gold",
  type: {
    family: "Newsreader, serif",
    // Sizes in px. Names on a phone never go under 16.
    name: [20, 24], nameLead: [26, 34], caption: [16, 16], body: [17, 20],
  },
  chrome: {
    ink: "#061923",        // ground and text halos
    abyss: "#02111b",      // deepest halo
    snow: "#fffaf0",       // primary text
    silver: "#d2edf3",     // secondary text
    sun: "#ffda97",        // accent: the present, the selection, the search
    rule: "#b0dddd44",     // hairlines
    card: "#061923f2",     // preview and results ground
    cardEdge: "#ffda9740",
    deckGround: "#051722", // full card ground
    brass: "#ffdf9e", brassText: "#2b2016", brassShade: "#986220", brassRim: "#78511e",
    brassLight: ["#edbf77", "#ffe7ae", "#ffe8af", "#f0c97c"], brassFocus: "#fff7da",
    placeholder: "#392607",
    flat: "#102938",       // ground of the drawing without WebGL
    loose: "#ffdc99",      // a loose end's question, written at its frayed end
    knot: "#a9d4ec",       // an answered question
  },
  scene: {
    ground: hex("#010509"),                 // what shows through where the fog is thin
    lift: [0.011, 0.041, 0.074],            // grade: black point
    gamma: 1.47, vignette: 0.77, grain: 0.04, exposure: 1.09,
    fog: {
      density: 1.0,                         // overall thickness
      floor: 0.016,                         // thin haze everywhere
      scale: [0.21, 0.34, 0.16],            // world-space noise frequency (x, y, depth): banks are wide sheets
      clear: [0.25, 1.35],                  // the lens keeps this distance clear, ramping to full fog
      shadow: hex("#04131d"),               // the cool underside of a bank
      daylight: [[0.018, 0.12, 0.199], [0.265, 0.58, 0.693]], // top light: shaded and lit
      top: 0.62,                            // strength of the cool top light
      glow: 1.0,                            // strength of the lights' glow in the fog
    },
    lights: {
      warm: [1.0, 0.526, 0.147],            // recently mentioned
      cool: [0.42, 0.79, 1.0],              // long ago
      core: [1.0, 0.98, 0.91],              // white-hot centre
      grid: { warm: [0.34, 0.66], green: [0.76, -0.28], blue: [1.0, -0.91] }, // glow colour by warmth
      twinkle: 0.11,                        // depth of the gentle twinkle
    },
    threads: { near: 1.0, far: 0.37 },      // warmth along a tie, from the chosen light to the far end
    questions: {
      open: [1.0, 0.86, 0.6],               // a loose thread: pale gold silk
      knot: [0.55, 0.78, 0.92],             // a tied knot: cool silver, quieter
      fogDim: 0.42,                         // the fog's brightness in the loose-ends view
    },
    rims: [1.0, 0.86, 0.62],                // the first-visit rims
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
