// The one theme module. Every colour, the fog's tint and density, the light colours, the lamp and the type, for
// the scene and for the chrome. The renderer reads `theme.scene`; the chrome reads CSS custom properties that
// applyTheme() writes from `theme.chrome` and `theme.type`. Re-theme here without touching the renderer.
// Lantern: gas-lamp amber against cold gray fog; brass and iron for the instruments; an ivory calling card.

const hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

export const theme = {
  name: "lantern: gas-lamp amber and cold gray",
  type: {
    family: "'Old Standard TT', serif",
    // Sizes in px. Names on a phone never go under 16.
    name: [19, 22], nameLead: [26, 34], caption: [16, 16], body: [17, 19],
  },
  chrome: {
    ink: "#0c1215",        // ground and text halos: the fog at its darkest
    abyss: "#05090b",      // deepest halo
    snow: "#fff3df",       // lamplit text
    silver: "#c3ccce",     // unlit text: cold gray
    sun: "#ffbf6a",        // accent: gas-lamp amber (the present, the lamp, the selection)
    rule: "#c3ccce33",     // hairlines on the fog
    card: "#10171bf2",     // results ground: an iron plate
    cardEdge: "#d3a75a66",
    deckGround: "#0c1215", // shade behind the full card
    // The calling card: ivory stock, iron ink, a brass edge, chapter references in amber-brown ink.
    paper: "#f1e8d4", paperShade: "#d9ccb0", paperInk: "#211b14", paperSoft: "#4d4234", paperAccent: "#83530f",
    paperRule: "#211b1426", gilt: "#b98a3e",
    // Instruments: brass plates on iron.
    brass: "#d4ad66", brassText: "#1c150b", brassShade: "#7a5520", brassRim: "#5b4018",
    brassLight: ["#b8893f", "#e9c987", "#f0d293", "#c49849"], brassFocus: "#f7e2b0",
    iron: "#1a2226", ironEdge: "#3a4549", ironText: "#e7ddc8",
    placeholder: "#3d2c10",
    flat: "#121a1e",       // ground of the drawing without WebGL
  },
  scene: {
    ground: hex("#040708"),                 // what shows through where the fog is thin
    lift: [0.018, 0.024, 0.027],            // grade: black point, a cold iron gray
    gamma: 1.36, vignette: 0.72, grain: 0.035, exposure: 1.08,
    fog: {
      density: 1.22,                        // overall thickness
      floor: 0.032,                         // haze everywhere, so the gaslight has something to light
      scale: [0.21, 0.34, 0.16],            // world-space noise frequency (x, y, depth): banks are wide sheets
      mass: [0.40, 0.86],                   // where a bank begins and where it is solid
      clear: [0.25, 1.35],                  // the lens keeps this distance clear, ramping to full fog
      shadow: hex("#080c0e"),               // the cold underside of a bank
      daylight: [[0.030, 0.038, 0.043], [0.40, 0.445, 0.47]], // cold gray moonlight from above: shaded and lit
      top: 0.6,                             // strength of the moonlight
      glow: 1.2,                            // strength of the lights' gaslight in the fog
    },
    lights: {
      warm: [1.0, 0.58, 0.22],              // recently mentioned: gas-lamp amber
      cool: [0.66, 0.74, 0.79],             // long ago: cold gray
      core: [1.0, 0.95, 0.84],              // the mantle's hot centre
      // Gaslight colour cast into the fog, by warmth (0 old, 1 recent): r, g, b = a + b * warmth.
      grid: { warm: [0.42, 0.58], green: [0.5, 0.06], blue: [0.55, -0.42] },
      pool: [0.13, 0.3],                    // radius of each light's pool in the fog: base, plus by importance
      warmth: 1.8,                          // how fast warmth fades with depth (1 linear; higher: only the recent glow amber)
      twinkle: 0,                           // steady: nothing flickers that the reader did not touch
    },
    threads: { near: 1.0, far: 0.45 },      // warmth along a tie, from the chosen light to the far end
    rims: [1.0, 0.82, 0.55],                // the first-visit rims
    // The reader's lamp. depth: world units ahead of the lens; width: half-depth of the fog slab it lights;
    // radius: world radius of the pool at that depth (desktop, phone); power: how strongly it lights the fog.
    lamp: { color: [1.0, 0.5, 0.17], depth: 2.05, width: 0.42, radius: [0.4, 0.33], power: 2.1, air: 0.1 },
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
