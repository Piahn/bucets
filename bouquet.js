/* ==========================================================================
   Stargazer Lily & Blush Rose 3D ASCII Bouquet Engine
   High-resolution Z-buffered 3D point-cloud renderer adapted from bouqet.py.
   ========================================================================== */

(() => {
  "use strict";

  const DEFAULT_CONFIG = {
    to: "Nirmala Dewi Anjani",
    from: "",
    messages: [
      "Selamat ulang tahun, Nirmala — semoga selalu dikelilingi hal-hal baik.",
      "Panjang umur, sehat selalu, dan semoga semua yang kamu semogakan tercapai.",
      "Terima kasih sudah hadir dan bikin hari-hari terasa lebih hangat.",
      "Selamat bertambah usia, semoga tahun ini jauh lebih indah dari sebelumnya.",
    ],
  };

  function loadConfig() {
    const params = new URLSearchParams(window.location.search);
    const to = (params.get("to") || DEFAULT_CONFIG.to).trim();
    const from = (params.get("from") || DEFAULT_CONFIG.from).trim();
    const intro = params.get("intro") !== "0";
    const angleParam = parseFloat(params.get("angle"));
    const initAngle = Number.isFinite(angleParam) ? angleParam : 0.0;
    const msgParam = params.get("msg");
    let messages = [...DEFAULT_CONFIG.messages];
    if (msgParam && msgParam.trim()) {
      const split = msgParam
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      if (split.length > 0) messages = split;
    }
    return { to, from, messages, intro, initAngle };
  }

  const config = loadConfig();

  // Deterministic PRNG
  function createRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function norm(x, y, z) {
    const m = Math.hypot(x, y, z) || 1.0;
    return [x / m, y / m, z / m];
  }

  function cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  }

  function basis(axis) {
    const helper = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm(...cross(helper, axis));
    const v = cross(axis, u);
    return [u, v];
  }

  // Botanical color ramps matched directly to the reference bouquet photo
  const PALETTES = {
    // Stargazer Lily: velvety deep berry-magenta heart, vibrant pink petal, crisp white border
    LILY_DEEP: ["#59072a", "#850d40", "#b5185c", "#d82d76", "#eb4d8f"],
    LILY_PINK: ["#a8245c", "#cc3f79", "#e86499", "#f58eb7", "#fbbad4"],
    LILY_WHITE: ["#d8c7cf", "#ede2e7", "#f8f2f5", "#ffffff", "#ffffff"],
    LILY_SPECKLE: ["#3b031a", "#520726", "#6e0c35"],
    LILY_STAMEN: ["#8f6114", "#bf8724", "#e3b042", "#f6d479", "#fff0bc"],
    LILY_THROAT: ["#7e9940", "#a6c25d", "#cbe08a", "#eaf5bf"],

    // Blush Pink Roses: deep dusty-rose inner spiral opening into soft pastel blush petals
    ROSE_SHADOW: ["#592837", "#733548", "#8f455c"],
    ROSE_DEEP: ["#873b52", "#a8526c", "#c76e88", "#df8ea5"],
    ROSE_MID: ["#b5677e", "#d1859b", "#e6a4b7", "#f4c2d0", "#fce0e8"],
    ROSE_LIGHT: ["#cfa1ae", "#e3b9c5", "#f2cfd9", "#fae4eb", "#fff5f8"],

    // Unopened Green Lily Buds: vivid botanical lime-olive fluted spindles
    BUD_GREEN: ["#345212", "#4c751b", "#6b9c28", "#90c23c", "#b5df5a", "#daf58e"],
    BUD_TIP: ["#668c24", "#92ba3e", "#c2e06e", "#e6f5ad"],

    // Stems & Foliage Crevices
    STEM_GREEN: ["#223815", "#314f1e", "#436b2a", "#59853b"],

    // Korean Layered Wrapping Paper (Blush Pink & Ivory Cream)
    PAPER_PINK: ["#825e60", "#a3797b", "#c29899", "#dab4b2", "#ecd0cc", "#f8e4e0"],
    PAPER_PINK_EDGE: ["#69494b", "#8a6366", "#ad8385"],
    PAPER_CREAM: ["#999183", "#b8b0a0", "#d4ccb9", "#e8e2d2", "#f4f0e4", "#fffdf7"],
    PAPER_CREAM_EDGE: ["#7d7568", "#9e9688", "#bfb7a8"],
    PAPER_TULLE: ["#948477", "#b5a496", "#cfc1b4", "#e6dcd2", "#f5efe8"],
    PAPER_TAG: ["#8f8580", "#aba09b", "#c4bab5"],

    // Waist Blush Satin Ribbon & Sheer White Lace Tails
    RIBBON_BLUSH: ["#8c5d62", "#ad787d", "#cc989d", "#e4b7ba", "#f6d7d9"],
    LACE_WHITE: ["#bdb4b7", "#dad2d5", "#efeaec", "#ffffff"],

    // Delicate Dried Olive/Brown Filler Sprigs (Caspea)
    SPRIG_BROWN: ["#54453c", "#6e5b4f", "#8a7466", "#a68f80"],

    // Subtle floating embers/hearts
    HEARTS: ["#c94b78", "#de6d96", "#ef9ab9", "#f8c7d9"],
  };

  // Sculptural, light-handed ASCII ramps (no heavy blocky '@' bricks!)
  const PAPER_RAMP = " .,:;-=+*";
  const PETAL_RAMP = ".:;-=+*%#";
  const BUD_RAMP = ".:-=+*#%#";
  const SHADE_RAMP = ".:-=+*#%";

  // Dual lighting for clean 3D depth separation
  const [LX, LY, LZ] = norm(-0.34, 0.56, 0.75);
  const [L2X, L2Y, L2Z] = norm(0.56, 0.22, 0.8);

  // ---------------------------------------------------------------------------
  // 3D Botanical Scene Construction
  // ---------------------------------------------------------------------------
  function buildScene() {
    const rnd = createRng(42);
    const pts = [];
    const lacePts = [];
    const babies = [];
    const sparkles = [];

    function pushPt(
      x,
      y,
      z,
      nx,
      ny,
      nz,
      pal,
      tone,
      twoSided,
      ramp,
      overrideCh,
      bloomAt,
      zBias = 0
    ) {
      pts.push({
        x,
        y,
        z,
        nx,
        ny,
        nz,
        pal,
        tone,
        twoSided,
        ramp,
        ch: overrideCh,
        bloomAt,
        zBias,
      });
    }

    // -------------------------------------------------------------------------
    // A. Korean Layered Wrapping Paper (Stepped Architectural Crown + Skirt)
    // -------------------------------------------------------------------------
    const waistY = -0.26;

    function addPaperSheet({
      azCenter,
      azWidth,
      yTop,
      rBottom = 0.11,
      rTop = 0.64,
      zOffset = -0.08,
      pal = PALETTES.PAPER_PINK,
      edgePal = PALETTES.PAPER_PINK_EDGE,
      curlTop = 0.028,
      rippleAmp = 0.012,
      uSteps = 44,
      vSteps = 46,
      bloomAt = 0.05,
      hasTag = false,
      topSlope = 0.0,
    }) {
      for (let iv = 0; iv <= vSteps; iv++) {
        const v = iv / vSteps;
        const r = rBottom + (rTop - rBottom) * Math.pow(v, 0.92);
        const y = waistY + (yTop - waistY) * v;
        const wSpan = azWidth * (0.24 + 0.76 * v);

        for (let iu = 0; iu <= uSteps; iu++) {
          const u = (iu / uSteps) * 2 - 1;
          const az = azCenter + u * wSpan * 0.5;

          const ripple =
            rippleAmp * Math.sin(u * Math.PI * 2.0) * v +
            curlTop * v * v * (u * u * 0.45 - 0.1);
          const rr = r + ripple;

          // Clean Korean straight-cut panel top with gentle corner bevel & optional tilt
          const cornerBevel = Math.max(0, Math.abs(u) - 0.85) * 0.12 * v;
          const topShape = y + topSlope * u * v - cornerBevel;

          const sx = Math.sin(az) * rr;
          const sz = Math.cos(az) * rr + zOffset * v;

          const [nx, ny, nz] = norm(
            Math.sin(az) + 0.16 * Math.cos(az) * Math.cos(u * Math.PI * 2.0),
            -0.24,
            Math.cos(az) - 0.16 * Math.sin(az) * Math.cos(u * Math.PI * 2.0)
          );

          let usePal = pal;
          let tone = 0.05 + 0.1 * Math.sin(u * Math.PI * 1.4) + 0.08 * v;
          let ch = null;

          // Crisp architectural sheet edge so overlapping pink & cream sheets read distinctly
          const isSideEdge = iu === 0 || iu === uSteps;
          const isTopEdge = iv === vSteps;
          if (isSideEdge) {
            usePal = edgePal;
            tone = -0.05;
            ch = "|";
          } else if (isTopEdge) {
            tone += 0.18;
            ch = "-";
          }

          // Subtle frosted florist label on outer-left blush pink wing (matching the photo)
          if (hasTag && v > 0.65 && v < 0.85 && u > 0.15 && u < 0.68) {
            usePal = PALETTES.PAPER_TAG;
            tone = -0.02;
            if (v > 0.72 && v < 0.78 && u > 0.36 && u < 0.48) {
              ch = "·";
              tone = 0.2;
            }
          }

          pushPt(
            sx,
            topShape,
            sz,
            nx,
            ny,
            nz,
            usePal,
            tone,
            true,
            PAPER_RAMP,
            ch,
            bloomAt,
            -0.06
          );
        }
      }
    }

    // Back & Side Stepped Crown Fan (faithful left-to-right rhythm of the photo!)
    // 1. Far-left blush wing with florist tag
    addPaperSheet({
      azCenter: -1.94,
      azWidth: 0.72,
      yTop: 0.54,
      rTop: 0.78,
      zOffset: -0.04,
      topSlope: -0.06,
      pal: PALETTES.PAPER_PINK,
      edgePal: PALETTES.PAPER_PINK_EDGE,
      hasTag: true,
      bloomAt: 0.06,
    });
    // 2. Left-mid ivory cream wing peeking out on the left
    addPaperSheet({
      azCenter: -1.66,
      azWidth: 0.56,
      yTop: 0.32,
      rTop: 0.82,
      zOffset: 0.0,
      topSlope: -0.05,
      pal: PALETTES.PAPER_CREAM,
      edgePal: PALETTES.PAPER_CREAM_EDGE,
      bloomAt: 0.07,
    });
    // 3. Upper-left tall blush panel
    addPaperSheet({
      azCenter: -2.44,
      azWidth: 0.58,
      yTop: 0.72,
      rTop: 0.65,
      zOffset: -0.09,
      pal: PALETTES.PAPER_PINK,
      edgePal: PALETTES.PAPER_PINK_EDGE,
      bloomAt: 0.05,
    });
    // 4. Top-center-left cream panel
    addPaperSheet({
      azCenter: -2.86,
      azWidth: 0.5,
      yTop: 0.78,
      rTop: 0.58,
      zOffset: -0.12,
      pal: PALETTES.PAPER_CREAM,
      edgePal: PALETTES.PAPER_CREAM_EDGE,
      bloomAt: 0.04,
    });
    // 5. Tallest prominent ivory/cream panel (signature peak at top-center-right in photo!)
    addPaperSheet({
      azCenter: 2.86,
      azWidth: 0.54,
      yTop: 0.86,
      rTop: 0.58,
      zOffset: -0.12,
      pal: PALETTES.PAPER_CREAM,
      edgePal: PALETTES.PAPER_CREAM_EDGE,
      bloomAt: 0.04,
    });
    // 6. Upper-right blush panel
    addPaperSheet({
      azCenter: 2.46,
      azWidth: 0.56,
      yTop: 0.74,
      rTop: 0.64,
      zOffset: -0.09,
      pal: PALETTES.PAPER_PINK,
      edgePal: PALETTES.PAPER_PINK_EDGE,
      bloomAt: 0.05,
    });
    // 7. Right-upper blush wing
    addPaperSheet({
      azCenter: 2.04,
      azWidth: 0.6,
      yTop: 0.62,
      rTop: 0.73,
      zOffset: -0.06,
      topSlope: 0.05,
      pal: PALETTES.PAPER_PINK,
      edgePal: PALETTES.PAPER_PINK_EDGE,
      bloomAt: 0.06,
    });
    // 8. Right-mid prominent ivory/cream wing (very visible on right side of photo!)
    addPaperSheet({
      azCenter: 1.66,
      azWidth: 0.62,
      yTop: 0.42,
      rTop: 0.82,
      zOffset: 0.0,
      topSlope: 0.06,
      pal: PALETTES.PAPER_CREAM,
      edgePal: PALETTES.PAPER_CREAM_EDGE,
      bloomAt: 0.07,
    });

    // Lower-left & lower-right swept blush-pink side folds (stay cleanly below flowers!)
    addPaperSheet({
      azCenter: -1.42,
      azWidth: 0.58,
      yTop: 0.06,
      rBottom: 0.12,
      rTop: 0.8,
      zOffset: 0.02,
      pal: PALETTES.PAPER_PINK,
      edgePal: PALETTES.PAPER_PINK_EDGE,
      uSteps: 36,
      vSteps: 32,
      bloomAt: 0.09,
    });
    addPaperSheet({
      azCenter: 1.42,
      azWidth: 0.58,
      yTop: 0.05,
      rBottom: 0.12,
      rTop: 0.8,
      zOffset: 0.02,
      pal: PALETTES.PAPER_PINK,
      edgePal: PALETTES.PAPER_PINK_EDGE,
      uSteps: 36,
      vSteps: 32,
      bloomAt: 0.09,
    });

    // Front Lower Diagonal V-Cuff (2 layered blush-pink rolled folds beneath baby's breath)
    for (let layer = 0; layer < 2; layer++) {
      const yLift = layer === 0 ? 0.18 : 0.11;
      const rSpan = layer === 0 ? 0.46 : 0.36;
      const zPush = layer === 0 ? 0.0 : 0.045;
      for (let iv = 0; iv <= 28; iv++) {
        const v = iv / 28;
        const yBase = waistY + yLift * v;
        const r = 0.12 + rSpan * Math.pow(v, 0.9);
        for (let iu = -36; iu <= 36; iu++) {
          const u = iu / 36;
          const az = u * 1.28;
          const vDip = -(layer === 0 ? 0.1 : 0.065) * (1 - Math.abs(u)) * v;
          const fold = 0.02 * Math.sin(u * Math.PI * 2.4 + layer) * v;
          const rr = r + fold;
          const x = Math.sin(az) * rr;
          const z = Math.cos(az) * rr * 0.7 + zPush * v;
          const y = yBase + vDip;
          const [nx, ny, nz] = norm(Math.sin(az), 0.28, Math.cos(az));
          const isRim = iv >= 27;
          const edgeHi = isRim ? 0.22 : -0.05 + 0.1 * Math.cos(u * 4 + layer);
          pushPt(
            x,
            y,
            z,
            nx,
            ny,
            nz,
            PALETTES.PAPER_PINK,
            edgeHi,
            true,
            PAPER_RAMP,
            isRim ? "-" : null,
            0.12 + layer * 0.02,
            0.0
          );
        }
      }
    }

    // Soft Champagne Tulle/Tissue Ruffle right above the front V-cuff
    for (let i = 0; i < 420; i++) {
      const u = (i / 420) * 2 - 1;
      const az = u * 0.72;
      const wave = Math.sin(u * 18) * 0.02 + Math.cos(u * 10) * 0.014;
      const rr = 0.23 + 0.075 * rnd() + wave;
      const y = -0.15 + 0.08 * rnd() + 0.018 * Math.sin(u * 12);
      const x = Math.sin(az) * rr;
      const z = Math.cos(az) * rr * 0.82 + 0.05;
      const [nx, ny, nz] = norm(Math.sin(az), 0.45, Math.cos(az));
      pushPt(
        x,
        y,
        z,
        nx,
        ny,
        nz,
        PALETTES.PAPER_TULLE,
        0.04,
        true,
        ".:~-",
        null,
        0.15,
        0.01
      );
    }

    // Lower Flared Pleated Blush-Pink Skirt (waist y=-0.26 down to y=-0.84)
    const skirtRings = 62;
    const skirtY0 = waistY;
    const skirtY1 = -0.84;
    for (let ir = 0; ir < skirtRings; ir++) {
      const t = ir / (skirtRings - 1);
      const baseR = 0.112 + 0.25 * Math.pow(t, 0.88);
      const count = Math.max(36, Math.floor(210 * baseR));
      for (let j = 0; j < count; j++) {
        const ph = ((j + 0.25 * rnd()) / count) * Math.PI * 2;
        const pleatVal = Math.sin(7 * ph + 0.35);
        const pleat = (0.15 * pleatVal + 0.05 * Math.cos(11 * ph - 0.7)) * t;
        const r = baseR * (1 + pleat);
        const hemWave = t > 0.88 ? 0.025 * pleatVal * ((t - 0.88) / 0.12) : 0;
        const y = skirtY0 + (skirtY1 - skirtY0) * t + hemWave;
        const c = Math.cos(ph);
        const s = Math.sin(ph);
        const [nx, ny, nz] = norm(
          s + 0.34 * c * Math.cos(7 * ph + 0.35),
          0.3,
          c - 0.34 * s * Math.cos(7 * ph + 0.35)
        );
        // Strong light/shadow pleat contrast so accordion folds read crisply
        const foldShade = 0.22 * pleatVal - 0.06 * t;
        pushPt(
          r * s,
          y,
          r * c,
          nx,
          ny,
          nz,
          PALETTES.PAPER_PINK,
          foldShade,
          true,
          PAPER_RAMP,
          null,
          0.08,
          0.0
        );
      }
    }

    // -------------------------------------------------------------------------
    // B. Blush Satin Bow & Sheer White Lace Ribbon Tails
    // -------------------------------------------------------------------------
    const bandR = 0.122;
    for (let j = 0; j < 120; j++) {
      const ph = (j / 120) * Math.PI * 2;
      for (const dy of [-0.02, -0.01, 0.0, 0.01, 0.02]) {
        const r = bandR + (Math.abs(dy) < 0.014 ? 0.006 : 0.0);
        pushPt(
          r * Math.sin(ph),
          waistY + dy,
          r * Math.cos(ph),
          Math.sin(ph),
          0.1,
          Math.cos(ph),
          PALETTES.RIBBON_BLUSH,
          0.06,
          false,
          PETAL_RAMP,
          null,
          0.14,
          0.03
        );
      }
    }

    const knotZ = bandR + 0.022;
    for (const side of [-1, 1]) {
      for (let j = 0; j < 85; j++) {
        const a = (j / 85) * Math.PI * 2;
        const lx = side * (0.105 + 0.105 * Math.cos(a));
        const ly = -0.02 + 0.058 * Math.sin(a) - 0.038 * (Math.abs(lx) / 0.21);
        const lz = 0.035 * Math.sin(a * 0.5) + 0.015 * Math.cos(a);
        for (const fill of [1.0, 0.82, 0.64, 0.46]) {
          pushPt(
            lx * fill,
            waistY + ly * fill,
            knotZ + lz * fill,
            side * 0.25,
            0.25,
            0.93,
            PALETTES.RIBBON_BLUSH,
            0.12 - 0.1 * (1 - fill),
            true,
            PAPER_RAMP,
            null,
            0.16,
            0.04
          );
        }
      }
      // Subtle wider blush satin ribbon ear peeking on right/left
      for (let j = 0; j < 38; j++) {
        const t = j / 37;
        for (let wi = -2; wi <= 2; wi++) {
          const w = wi * 0.015;
          const x = side * (0.04 + 0.14 * t) + w;
          const y = waistY - 0.02 - 0.24 * t;
          const z = knotZ + 0.015 + 0.07 * t;
          pushPt(
            x,
            y,
            z,
            side * 0.2,
            0.1,
            0.96,
            PALETTES.RIBBON_BLUSH,
            0.04,
            true,
            PAPER_RAMP,
            null,
            0.17,
            0.032
          );
        }
      }
    }

    // Center knot
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        pushPt(
          dx * 0.01,
          waistY + dy * 0.01,
          knotZ + 0.024,
          0,
          0.1,
          1,
          PALETTES.RIBBON_BLUSH,
          0.22,
          true,
          PETAL_RAMP,
          "*",
          0.16,
          0.05
        );
      }
    }

    // Two Sheer White Lace Ribbon Tails draping down over the blush skirt
    const laceConfigs = [
      { xStart: -0.024, xDrift: -0.08, phase: 0.4, len: 0.54 },
      { xStart: 0.024, xDrift: 0.075, phase: 1.9, len: 0.57 },
    ];
    for (const lc of laceConfigs) {
      for (let j = 0; j <= 56; j++) {
        const t = j / 56;
        const skirtAtT = 0.112 + 0.25 * Math.pow(t * (lc.len / 0.58), 0.88);
        for (let wi = -4; wi <= 4; wi++) {
          const w = wi / 4;
          const ribbonHalfW = 0.032 + 0.014 * t;
          const isEdge = Math.abs(wi) === 4;
          const isFiligree = (j + Math.abs(wi)) % 2 === 0;
          if (!isEdge && !isFiligree) continue;

          const baseX = lc.xStart + lc.xDrift * Math.pow(t, 1.1) + w * ribbonHalfW;
          const baseY = waistY - 0.025 - lc.len * t;
          const az = Math.atan2(baseX, skirtAtT + 0.045);
          const baseZ = Math.cos(az) * (skirtAtT + 0.04) + 0.03;

          const laceChar = isEdge ? ":" : (j + wi) % 4 === 0 ? "+" : "·";
          lacePts.push({
            x: baseX,
            y: baseY,
            z: baseZ,
            t,
            phase: lc.phase,
            ch: laceChar,
            pal: PALETTES.LACE_WHITE,
            tone: isEdge ? 0.22 : 0.08,
            bloomAt: 0.18 + t * 0.08,
          });
        }
      }
    }

    // -------------------------------------------------------------------------
    // C. 3D Stargazer Lilies (Crisp 6-petal white-edged berry-magenta stars!)
    // -------------------------------------------------------------------------
    function addStargazerLily(pos, rawAxis, radius, roll, bloomAt) {
      const axis = norm(...rawAxis);
      const [u, v] = basis(axis);

      // Subtle dark shadow backing slightly behind the throat so the white petals pop!
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const rr = radius * 0.42 * (0.4 + 0.6 * rnd());
        const px = pos[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * rr - axis[0] * 0.02;
        const py = pos[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * rr - axis[1] * 0.02;
        const pz = pos[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * rr - axis[2] * 0.02;
        pushPt(
          px,
          py,
          pz,
          axis[0],
          axis[1],
          axis[2],
          PALETTES.LILY_SPECKLE,
          -0.3,
          true,
          ".:",
          ".",
          bloomAt,
          0.015
        );
      }

      // Luminous greenish-white throat star core
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2;
        const rr = radius * 0.12 * (0.3 + 0.7 * rnd());
        const px = pos[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * rr + axis[0] * 0.015;
        const py = pos[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * rr + axis[1] * 0.015;
        const pz = pos[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * rr + axis[2] * 0.015;
        pushPt(
          px,
          py,
          pz,
          axis[0],
          axis[1],
          axis[2],
          PALETTES.LILY_THROAT,
          0.2,
          true,
          PETAL_RAMP,
          "*",
          bloomAt,
          0.045
        );
      }

      // 6 pointed lanceolate petals (3 broader inner + 3 slender outer)
      for (let p = 0; p < 6; p++) {
        const isInner = p % 2 === 0;
        const theta = roll + (p * Math.PI) / 3;
        const ct = Math.cos(theta);
        const st = Math.sin(theta);
        const rdir = [u[0] * ct + v[0] * st, u[1] * ct + v[1] * st, u[2] * ct + v[2] * st];
        const tdir = [-u[0] * st + v[0] * ct, -u[1] * st + v[1] * ct, -u[2] * st + v[2] * ct];

        const sSteps = 32;
        const wSteps = 15;
        const petalLen = radius * (isInner ? 1.05 : 0.98);
        const maxHalfW = radius * (isInner ? 0.34 : 0.27);

        for (let is = 1; is <= sSteps; is++) {
          const s = is / sSteps;
          const halfW = maxHalfW * Math.sin(Math.PI * Math.pow(s, 0.72)) * (1 - 0.18 * s);
          const lift =
            petalLen *
            ((isInner ? 0.4 : 0.32) * s - 0.34 * s * s * s + (isInner ? 0.035 : 0.0));
          const radDist = petalLen * (0.08 + 0.94 * s);

          for (let iw = -wSteps; iw <= wSteps; iw++) {
            const w = iw / wSteps;
            const absW = Math.abs(w);
            if (halfW < 0.003 && Math.abs(iw) > 1) continue;

            const cup =
              0.025 * radius * (1 - w * w) * Math.sin(Math.PI * s) +
              (absW > 0.75 ? 0.008 * radius * Math.sin(s * 14) : 0);

            const px =
              pos[0] +
              rdir[0] * radDist +
              tdir[0] * (w * halfW) +
              axis[0] * (lift + cup);
            const py =
              pos[1] +
              rdir[1] * radDist +
              tdir[1] * (w * halfW) +
              axis[1] * (lift + cup);
            const pz =
              pos[2] +
              rdir[2] * radDist +
              tdir[2] * (w * halfW) +
              axis[2] * (lift + cup);

            const slope = 0.55 - 0.95 * s * s;
            const [nx, ny, nz] = norm(
              axis[0] + rdir[0] * (-slope * 0.55) + tdir[0] * (w * 0.35),
              axis[1] + rdir[1] * (-slope * 0.55) + tdir[1] * (w * 0.35),
              axis[2] + rdir[2] * (-slope * 0.55) + tdir[2] * (w * 0.35)
            );

            // Signature Stargazer color bands:
            // Crisp wide pure-white outer rim -> vibrant pink -> deep berry-magenta midrib & throat
            let pal = PALETTES.LILY_PINK;
            let tone = 0.06 + 0.1 * s;
            let ch = null;

            const isWhiteRim =
              absW > 0.68 || s > 0.85 || (absW > 0.56 && s > 0.72);
            const isMidrib = absW < 0.22 * (1 - 0.3 * s) && s < 0.78;
            const isThroat = s < 0.32 && absW < 0.62;
            const speckleHash = Math.sin(is * 12.9898 + iw * 78.233 + p * 37.7) * 43758.5453;
            const speckleFrac = speckleHash - Math.floor(speckleHash);

            if (isWhiteRim) {
              pal = PALETTES.LILY_WHITE;
              tone = 0.3;
              ch = absW > 0.86 || s > 0.92 ? "*" : "+";
            } else if (isThroat || isMidrib) {
              pal = PALETTES.LILY_DEEP;
              tone = isMidrib ? -0.06 : -0.14;
            } else if (s > 0.18 && s < 0.6 && absW < 0.54 && speckleFrac > 0.88) {
              pal = PALETTES.LILY_SPECKLE;
              tone = -0.2;
              ch = ":";
            }

            pushPt(
              px,
              py,
              pz,
              nx,
              ny,
              nz,
              pal,
              tone,
              true,
              PETAL_RAMP,
              ch,
              bloomAt + s * 0.08,
              0.04 + 0.018 * (1 - s)
            );
          }
        }
      }

      // 6 Delicate Protruding Golden Stamens
      for (let st = 0; st < 6; st++) {
        const a = roll + (st + 0.5) * (Math.PI / 3);
        const sdir = [
          u[0] * Math.cos(a) + v[0] * Math.sin(a),
          u[1] * Math.cos(a) + v[1] * Math.sin(a),
          u[2] * Math.cos(a) + v[2] * Math.sin(a),
        ];
        for (let k = 1; k <= 10; k++) {
          const f = k / 10;
          const outR = radius * 0.22 * f;
          const upL = radius * (0.44 * f - 0.06 * f * f);
          const px = pos[0] + sdir[0] * outR + axis[0] * upL;
          const py = pos[1] + sdir[1] * outR + axis[1] * upL;
          const pz = pos[2] + sdir[2] * outR + axis[2] * upL;
          const isAnther = k >= 9;
          pushPt(
            px,
            py,
            pz,
            axis[0],
            axis[1],
            axis[2],
            isAnther ? PALETTES.LILY_STAMEN : PALETTES.LILY_THROAT,
            isAnther ? 0.22 : 0.1,
            true,
            PETAL_RAMP,
            isAnther ? "o" : ":",
            bloomAt + 0.07,
            0.075
          );
        }
      }
    }

    // -------------------------------------------------------------------------
    // D. 3D Blush Pink Roses (Distinct spiral cupped petals with crevice depth)
    // -------------------------------------------------------------------------
    function addBlushRose(pos, rawAxis, radius, roll, bloomAt) {
      const axis = norm(...rawAxis);
      const [u, v] = basis(axis);

      // Tight deeper dusty-rose spiral heart
      for (let i = 0; i < 80; i++) {
        const t = i / 79;
        const a = roll + t * Math.PI * 5.6;
        const rr = radius * 0.36 * Math.sqrt(t);
        const lift = radius * (0.28 + 0.16 * (1 - t));
        const px = pos[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * rr + axis[0] * lift;
        const py = pos[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * rr + axis[1] * lift;
        const pz = pos[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * rr + axis[2] * lift;
        pushPt(
          px,
          py,
          pz,
          axis[0],
          axis[1],
          axis[2],
          t < 0.3 ? PALETTES.ROSE_SHADOW : PALETTES.ROSE_DEEP,
          -0.12 + 0.2 * t,
          true,
          PETAL_RAMP,
          null,
          bloomAt,
          0.032
        );
      }

      const rings = [
        { count: 5, r0: 0.26, r1: 0.62, tilt: 0.35, h: 0.34, pal: PALETTES.ROSE_DEEP, tone: 0.0 },
        { count: 6, r0: 0.46, r1: 0.86, tilt: 0.62, h: 0.28, pal: PALETTES.ROSE_MID, tone: 0.08 },
        { count: 7, r0: 0.65, r1: 1.04, tilt: 0.92, h: 0.18, pal: PALETTES.ROSE_LIGHT, tone: 0.16 },
      ];

      rings.forEach((ring, rIdx) => {
        for (let p = 0; p < ring.count; p++) {
          const theta = roll + rIdx * 0.72 + (p / ring.count) * Math.PI * 2;
          const ct = Math.cos(theta);
          const st = Math.sin(theta);
          const rdir = [u[0] * ct + v[0] * st, u[1] * ct + v[1] * st, u[2] * ct + v[2] * st];
          const tdir = [-u[0] * st + v[0] * ct, -u[1] * st + v[1] * ct, -u[2] * st + v[2] * ct];

          for (let is = 0; is <= 9; is++) {
            const s = is / 9;
            const rad = radius * (ring.r0 + (ring.r1 - ring.r0) * s);
            const lift = radius * (ring.h * Math.sin(s * Math.PI * 0.72) + 0.12 * (1 - ring.tilt) * s);
            const halfW = radius * (0.28 + 0.14 * rIdx) * Math.sin(Math.PI * (0.18 + 0.78 * s));

            for (let iw = -5; iw <= 5; iw++) {
              const w = iw / 5;
              const inwardCup = -0.14 * radius * (w * w) * (0.5 + 0.5 * s);
              const px =
                pos[0] +
                rdir[0] * (rad + inwardCup) +
                tdir[0] * (w * halfW) +
                axis[0] * lift;
              const py =
                pos[1] +
                rdir[1] * (rad + inwardCup) +
                tdir[1] * (w * halfW) +
                axis[1] * lift;
              const pz =
                pos[2] +
                rdir[2] * (rad + inwardCup) +
                tdir[2] * (w * halfW) +
                axis[2] * lift;

              const [nx, ny, nz] = norm(
                axis[0] * 0.65 + rdir[0] * 0.65 + tdir[0] * w * 0.25,
                axis[1] * 0.65 + rdir[1] * 0.65 + tdir[1] * w * 0.25,
                axis[2] * 0.65 + rdir[2] * 0.65 + tdir[2] * w * 0.25
              );

              // Crisp spiral petal edge highlight vs dark petal base crease
              const isCrease = is <= 1;
              const isLip = is === 9;
              const usePal = isCrease ? PALETTES.ROSE_SHADOW : ring.pal;
              const toneAdj = isLip ? 0.2 : isCrease ? -0.18 : 0.0;
              pushPt(
                px,
                py,
                pz,
                nx,
                ny,
                nz,
                usePal,
                ring.tone + toneAdj,
                true,
                PETAL_RAMP,
                isLip ? "*" : null,
                bloomAt + rIdx * 0.025,
                0.025 + 0.006 * (2 - rIdx)
              );
            }
          }
        }
      });
    }

    // -------------------------------------------------------------------------
    // E. 3D Unopened Green Lily Buds (Signature tall lime-green fluted spikes!)
    // -------------------------------------------------------------------------
    function addLilyBud(basePos, rawDir, length, maxR, bloomAt) {
      const dir = norm(...rawDir);
      const [u, v] = basis(dir);
      const stepsL = 38;

      for (let il = 0; il <= stepsL; il++) {
        const t = il / stepsL;
        const env = Math.sin(Math.PI * Math.pow(t, 0.68)) * (1 - 0.12 * t);
        const rBase = Math.max(0.004, maxR * env);
        const ringPts = Math.max(8, Math.floor(32 * env));

        const bend = 0.024 * t * t;
        for (let k = 0; k < ringPts; k++) {
          const ph = (k / ringPts) * Math.PI * 2;
          const rib = 0.15 * Math.cos(3 * ph);
          const r = rBase * (1 + rib);
          const c = Math.cos(ph);
          const s = Math.sin(ph);

          const px =
            basePos[0] + dir[0] * (length * t) + u[0] * (r * c + bend) + v[0] * (r * s);
          const py =
            basePos[1] + dir[1] * (length * t) + u[1] * (r * c + bend) + v[1] * (r * s);
          const pz =
            basePos[2] + dir[2] * (length * t) + u[2] * (r * c + bend) + v[2] * (r * s);

          const [nx, ny, nz] = norm(
            u[0] * c + v[0] * s + dir[0] * 0.25,
            u[1] * c + v[1] * s + dir[1] * 0.25,
            u[2] * c + v[2] * s + dir[2] * 0.25
          );

          const isTip = t > 0.82;
          const ridgeTone = rib > 0.07 ? 0.18 : rib < -0.07 ? -0.18 : 0.0;
          pushPt(
            px,
            py,
            pz,
            nx,
            ny,
            nz,
            isTip ? PALETTES.BUD_TIP : PALETTES.BUD_GREEN,
            ridgeTone + 0.08 * t,
            false,
            BUD_RAMP,
            null,
            bloomAt + t * 0.05,
            0.042
          );
        }
      }
    }

    // -------------------------------------------------------------------------
    // F. Delicate Dried Filler Sprigs (Caspea twigs peeking against the paper)
    // -------------------------------------------------------------------------
    function addFillerSprig(startPos, rawDir, length, bloomAt) {
      const dir = norm(...rawDir);
      const [u, v] = basis(dir);
      for (let i = 0; i <= 22; i++) {
        const t = i / 22;
        const sway = 0.02 * Math.sin(t * 5);
        const px = startPos[0] + dir[0] * length * t + u[0] * sway;
        const py = startPos[1] + dir[1] * length * t + u[1] * sway;
        const pz = startPos[2] + dir[2] * length * t + u[2] * sway;
        pushPt(
          px,
          py,
          pz,
          0,
          0.5,
          0.86,
          PALETTES.SPRIG_BROWN,
          0.0,
          true,
          ".:-",
          t > 0.35 && i % 3 === 0 ? "," : ".",
          bloomAt,
          0.015
        );

        if (i > 4 && i % 3 === 0) {
          for (const side of [-1, 1]) {
            const bLen = length * 0.24 * (1 - 0.32 * t);
            for (let b = 1; b <= 6; b++) {
              const bf = b / 6;
              const bx = px + (dir[0] * 0.55 + u[0] * side * 0.8 + v[0] * 0.2) * bLen * bf;
              const by = py + (dir[1] * 0.55 + u[1] * side * 0.8 + v[1] * 0.2) * bLen * bf;
              const bz = pz + (dir[2] * 0.55 + u[2] * side * 0.8 + v[2] * 0.2) * bLen * bf;
              pushPt(
                bx,
                by,
                bz,
                0,
                0.5,
                0.86,
                PALETTES.SPRIG_BROWN,
                0.08,
                true,
                ".:-",
                b === 6 ? "·" : ".",
                bloomAt + 0.03,
                0.015
              );
            }
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // G. Spaced, Photo-Faithful Botanical Arrangement
    // -------------------------------------------------------------------------

    // 1) HERO STARGAZER LILIES (4 front/mid focal lilies + 1 back lily for 360°)
    // Big unmistakable center-front hero lily
    addStargazerLily([-0.02, 0.05, 0.42], [-0.04, 0.26, 0.96], 0.275, 0.2, 0.42);
    // Lower-right stargazer lily (clearly separated to the right)
    addStargazerLily([0.39, 0.04, 0.26], [0.56, 0.22, 0.8], 0.23, 0.78, 0.48);
    // Mid-left stargazer lily
    addStargazerLily([-0.39, 0.14, 0.22], [-0.6, 0.28, 0.75], 0.22, -0.35, 0.46);
    // Upper-center stargazer lily blooming upward above hero lily
    addStargazerLily([0.04, 0.35, 0.15], [0.06, 0.58, 0.81], 0.23, 0.52, 0.52);
    // Back lily for 360° spin
    addStargazerLily([-0.04, 0.28, -0.2], [-0.1, 0.7, -0.7], 0.2, 1.1, 0.55);

    // 2) TALL GREEN UNOPENED LILY BUDS (5 signature botanical lime-green spikes)
    addLilyBud([-0.25, 0.26, 0.13], [-0.26, 0.95, 0.18], 0.34, 0.056, 0.32);
    addLilyBud([0.08, 0.46, -0.01], [0.05, 0.99, 0.08], 0.25, 0.044, 0.35);
    addLilyBud([0.34, 0.31, 0.1], [0.38, 0.91, 0.16], 0.34, 0.055, 0.34);
    addLilyBud([0.45, 0.21, 0.04], [0.62, 0.77, 0.12], 0.25, 0.042, 0.38);
    addLilyBud([0.17, 0.09, 0.3], [0.4, 0.8, 0.44], 0.2, 0.036, 0.4);

    // 3) BLUSH PINK ROSES (11 distinct pastel roses nestled cleanly behind & between)
    const roseSpecs = [
      { pos: [-0.26, 0.48, -0.02], axis: [-0.3, 0.82, 0.48], r: 0.13, t: 0.24 },
      { pos: [-0.07, 0.51, -0.05], axis: [-0.06, 0.88, 0.46], r: 0.125, t: 0.26 },
      { pos: [0.18, 0.47, -0.04], axis: [0.22, 0.86, 0.45], r: 0.125, t: 0.28 },
      { pos: [-0.16, 0.27, 0.18], axis: [-0.25, 0.62, 0.74], r: 0.12, t: 0.3 },
      { pos: [0.21, 0.29, 0.16], axis: [0.28, 0.66, 0.7], r: 0.12, t: 0.31 },
      { pos: [0.37, 0.37, 0.01], axis: [0.5, 0.74, 0.44], r: 0.115, t: 0.32 },
      { pos: [-0.36, 0.36, 0.04], axis: [-0.52, 0.72, 0.45], r: 0.115, t: 0.29 },
      { pos: [-0.27, 0.06, 0.26], axis: [-0.42, 0.34, 0.84], r: 0.11, t: 0.36 },
      { pos: [0.19, 0.04, 0.28], axis: [0.32, 0.3, 0.9], r: 0.11, t: 0.37 },
      // Back-side roses for 360° fullness
      { pos: [-0.22, 0.36, -0.17], axis: [-0.42, 0.78, -0.46], r: 0.12, t: 0.35 },
      { pos: [0.22, 0.36, -0.17], axis: [0.42, 0.78, -0.46], r: 0.12, t: 0.35 },
    ];
    roseSpecs.forEach((rs, idx) => {
      addBlushRose(rs.pos, rs.axis, rs.r, idx * 1.17, rs.t);
    });

    // Dark foliage core stems tying the dome down into the waist
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const sx = 0.26 * Math.sin(a);
      const sz = 0.2 * Math.cos(a);
      for (let j = 0; j < 20; j++) {
        const t = j / 19;
        pushPt(
          sx * (1 - 0.72 * t),
          0.12 - 0.36 * t,
          sz * (1 - 0.72 * t),
          Math.sin(a),
          0.2,
          Math.cos(a),
          PALETTES.STEM_GREEN,
          -0.15,
          true,
          SHADE_RAMP,
          null,
          0.12,
          -0.02
        );
      }
    }

    // 4) DELICATE BROWN/OLIVE FILLER SPRIGS against left, top & right wings
    addFillerSprig([-0.42, 0.24, 0.03], [-0.72, 0.65, 0.2], 0.3, 0.55);
    addFillerSprig([-0.45, 0.12, 0.06], [-0.88, 0.38, 0.24], 0.28, 0.57);
    addFillerSprig([-0.28, 0.48, -0.07], [-0.45, 0.88, -0.12], 0.25, 0.56);
    addFillerSprig([0.02, 0.52, -0.08], [0.08, 0.98, -0.15], 0.24, 0.56);
    addFillerSprig([0.42, 0.26, 0.03], [0.76, 0.6, 0.2], 0.28, 0.58);
    addFillerSprig([0.46, 0.13, 0.06], [0.88, 0.35, 0.24], 0.26, 0.58);

    // 5) FLUFFY WHITE BABY'S BREATH (Airy crisp white dots framing below & between)
    const babyClusters = [
      { c: [-0.16, -0.09, 0.43], spread: 0.085, count: 28 },
      { c: [0.01, -0.11, 0.45], spread: 0.09, count: 32 },
      { c: [0.18, -0.08, 0.42], spread: 0.085, count: 28 },
      { c: [-0.31, -0.03, 0.34], spread: 0.08, count: 22 },
      { c: [0.34, -0.04, 0.33], spread: 0.08, count: 22 },
      { c: [0.29, 0.21, 0.22], spread: 0.08, count: 22 },
      { c: [-0.28, 0.24, 0.2], spread: 0.08, count: 20 },
      { c: [-0.1, 0.43, 0.12], spread: 0.075, count: 18 },
      { c: [0.15, 0.42, 0.1], spread: 0.075, count: 18 },
      { c: [-0.2, 0.54, -0.02], spread: 0.075, count: 16 },
      { c: [0.28, 0.48, -0.02], spread: 0.075, count: 16 },
      { c: [-0.43, 0.19, 0.12], spread: 0.07, count: 14 },
      { c: [0.45, 0.17, 0.1], spread: 0.07, count: 14 },
      { c: [0.0, 0.26, -0.26], spread: 0.12, count: 18 },
    ];

    for (const cl of babyClusters) {
      for (let i = 0; i < cl.count; i++) {
        const r = cl.spread * Math.pow(rnd(), 0.58);
        const a = rnd() * Math.PI * 2;
        const el = (rnd() - 0.5) * Math.PI;
        babies.push({
          x: cl.c[0] + r * Math.cos(a) * Math.cos(el),
          y: cl.c[1] + r * Math.sin(el) * 0.82,
          z: cl.c[2] + r * Math.sin(a) * Math.cos(el),
          phase: rnd() * Math.PI * 2,
          bloomAt: 0.58 + rnd() * 0.24,
        });
      }
    }

    // 6) Quiet ambient dust/twinkles around the bouquet
    for (let i = 0; i < 34; i++) {
      const a = rnd() * Math.PI * 2;
      const rr = 0.84 + rnd() * 0.34;
      sparkles.push({
        x: rr * Math.cos(a),
        y: -0.65 + rnd() * 1.6,
        z: rr * Math.sin(a),
        phase: rnd() * Math.PI * 2,
        speed: 1.4 + rnd() * 2.2,
      });
    }

    return { pts, lacePts, babies, sparkles };
  }

  // ---------------------------------------------------------------------------
  // Gentle Music-Box "Happy Birthday" Synthesizer (Web Audio API, default ON)
  // ---------------------------------------------------------------------------
  class BirthdayMusicBox {
    constructor() {
      this.ctx = null;
      this.enabled = true; // default ON
      this.playing = false;
      this.timer = null;
      this.noteIdx = 0;
      // [melodyMidi, beats, optionalHarmonyBassMidi]
      this.melody = [
        [67, 0.75, null], [67, 0.25, null], [69, 1, 55], [67, 1, 60], [72, 1, 64], [71, 2, 55],
        [67, 0.75, null], [67, 0.25, null], [69, 1, 55], [67, 1, 59], [74, 1, 62], [72, 2, 60],
        [67, 0.75, null], [67, 0.25, null], [79, 1, 60], [76, 1, 64], [72, 1, 60], [71, 1, 53], [69, 1.8, 57],
        [77, 0.75, null], [77, 0.25, null], [76, 1, 60], [72, 1, 55], [74, 1, 59], [72, 2.6, 60],
      ];
    }

    midiToFreq(m) {
      return 440 * Math.pow(2, (m - 69) / 12);
    }

    playTone(midi, durSec, peakGain = 0.095, withOvertone = true) {
      if (!this.ctx || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const freq = this.midiToFreq(midi);

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + Math.max(0.95, durSec * 1.9));

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      if (withOvertone) {
        const overtone = this.ctx.createOscillator();
        const overGain = this.ctx.createGain();
        overtone.type = "triangle";
        overtone.frequency.setValueAtTime(freq * 2, now);
        overGain.gain.setValueAtTime(0.0001, now);
        overGain.gain.exponentialRampToValueAtTime(peakGain * 0.22, now + 0.01);
        overGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
        overtone.connect(overGain);
        overGain.connect(gain);
        overtone.start(now);
        overtone.stop(now + 0.28);
      }

      osc.start(now);
      osc.stop(now + Math.max(1.0, durSec * 2.0));
    }

    step() {
      if (!this.playing || !this.enabled) return;
      const [midi, beats, bass] = this.melody[this.noteIdx];
      const durMs = beats * 465;
      if (this.ctx && this.ctx.state === "running") {
        this.playTone(midi, durMs / 1000, 0.095, true);
        if (bass) this.playTone(bass, (durMs / 1000) * 1.3, 0.036, false);
        this.noteIdx = (this.noteIdx + 1) % this.melody.length;
      }
      this.timer = window.setTimeout(() => this.step(), durMs);
    }

    ensureContext() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
      }
      return true;
    }

    start() {
      this.enabled = true;
      if (!this.ensureContext()) return false;
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (!this.playing) {
        this.playing = true;
        this.noteIdx = 0;
        this.step();
      }
      return true;
    }

    unlockIfEnabled() {
      if (!this.enabled) return;
      this.start();
    }

    stop() {
      this.enabled = false;
      this.playing = false;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
    }

    toggle() {
      if (this.enabled) {
        this.stop();
        return false;
      }
      return this.start();
    }
  }

  // ---------------------------------------------------------------------------
  // High-Resolution Canvas ASCII Engine
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("bouquet-canvas");
  const ctx = canvas.getContext("2d", { alpha: true });

  const scene = buildScene();
  const musicBox = new BirthdayMusicBox();

  const hearts = [];
  for (let i = 0; i < 14; i++) {
    hearts.push({
      x: Math.random(),
      y: Math.random(),
      speed: 0.02 + Math.random() * 0.032,
      phase: Math.random() * Math.PI * 2,
      color: PALETTES.HEARTS[Math.floor(Math.random() * PALETTES.HEARTS.length)],
    });
  }

  const state = {
    entered: !config.intro,
    paused: false,
    mode: "sway",
    spinSpeed: 0.52,
    baseAngle: config.initAngle,
    angle: config.initAngle,
    tilt: 0.13,
    zoom: 1.0,
    bloomStart: config.intro ? performance.now() + 999999 : performance.now() - 10000,
    bloomDuration: 2200,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragBaseAngle: 0,
    dragBaseTilt: 0,
    swayClock: 0,
  };

  let cols = 130;
  let rows = 80;
  let fontSize = 7.5;
  let cellW = 4.6;
  let cellH = 7.8;
  let zbuf = new Float32Array(0);
  let charBuf = [];
  let colorBuf = [];
  let dirtyCells = [];

  function resizeCanvas() {
    const stage = canvas.parentElement;
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // High-resolution micro-ASCII sizing: guarantees 105–155 cols across the bouquet
    // so every lily petal, white edge, rose spiral & paper pleat renders with sharp detail!
    const minDim = Math.min(rect.width, rect.height);
    fontSize = Math.max(5.5, Math.min(8.6, minDim / 74));

    ctx.font = `600 ${fontSize}px "JetBrains Mono", "Cascadia Code", Consolas, monospace`;
    ctx.textBaseline = "top";
    cellW = Math.max(3.4, ctx.measureText("M").width);
    cellH = fontSize * 1.04;

    cols = Math.max(70, Math.floor(rect.width / cellW));
    rows = Math.max(48, Math.floor(rect.height / cellH));

    const total = cols * rows;
    zbuf = new Float32Array(total);
    charBuf = new Array(total);
    colorBuf = new Array(total);
    dirtyCells = [];
  }

  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  // Full 3D orbit drag (horizontal 360° + vertical top-to-bottom tilt!) & wheel zoom
  canvas.addEventListener("pointerdown", (e) => {
    musicBox.unlockIfEnabled();
    state.isDragging = true;
    state.dragStartX = e.clientX;
    state.dragStartY = e.clientY;
    state.dragBaseAngle = state.angle;
    state.dragBaseTilt = state.tilt;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!state.isDragging) return;
    const dx = e.clientX - state.dragStartX;
    const dy = e.clientY - state.dragStartY;
    state.angle = state.dragBaseAngle + dx * 0.0085;
    state.baseAngle = state.angle;
    state.swayClock = 0;
    // Full vertical tilt: drag up/down freely to inspect from top down or underneath!
    state.tilt = Math.max(-1.52, Math.min(1.52, state.dragBaseTilt + dy * 0.0085));
  });

  function stopDrag(e) {
    if (!state.isDragging) return;
    state.isDragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (_) {
      // ignore
    }
  }
  canvas.addEventListener("pointerup", stopDrag);
  canvas.addEventListener("pointercancel", stopDrag);

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      state.zoom = Math.max(0.75, Math.min(1.45, state.zoom - e.deltaY * 0.0007));
    },
    { passive: false }
  );

  // ---------------------------------------------------------------------------
  // Editorial Birthday Note & Typewriter
  // ---------------------------------------------------------------------------
  const toLabelEl = document.getElementById("to-label");
  const fromLabelEl = document.getElementById("from-label");
  const typedMsgEl = document.getElementById("typed-message");
  const msgCounterEl = document.getElementById("msg-counter");

  let msgIndex = 0;
  let charIndex = 0;
  let msgPhase = "typing";
  let msgTimer = 0;

  function updateCounter() {
    if (!msgCounterEl) return;
    const total = config.messages.length;
    msgCounterEl.textContent = `${String((msgIndex % total) + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
  }

  function applyHeaderText() {
    const introNameEl = document.getElementById("intro-name");
    if (introNameEl) {
      introNameEl.textContent = config.to || "Nirmala Dewi Anjani";
    }
    toLabelEl.textContent = config.to
      ? `Selamat Ulang Tahun, ${config.to}.`
      : "Selamat Ulang Tahun.";
    fromLabelEl.textContent = config.from ? `— dari ${config.from}` : "— stargazer lily & blush rose";

    if (!config.intro && config.messages.length > 0) {
      msgIndex = 0;
      typedMsgEl.textContent = config.messages[0];
      charIndex = config.messages[0].length;
      msgPhase = "hold";
    } else {
      msgIndex = 0;
      charIndex = 0;
      msgPhase = "typing";
      msgTimer = 0;
      typedMsgEl.textContent = "";
    }
    updateCounter();
  }
  applyHeaderText();

  function nextMessage() {
    if (config.messages.length <= 1) return;
    msgIndex = (msgIndex + 1) % config.messages.length;
    charIndex = 0;
    msgPhase = "typing";
    msgTimer = 0;
    typedMsgEl.textContent = "";
    updateCounter();
  }

  function updateMessages(dt) {
    const list = config.messages;
    if (!list.length) return;
    const current = list[msgIndex % list.length];
    msgTimer += dt;

    if (msgPhase === "typing") {
      if (msgTimer >= 0.042) {
        msgTimer = 0;
        charIndex++;
        typedMsgEl.textContent = current.slice(0, charIndex);
        if (charIndex >= current.length) {
          msgPhase = "hold";
          msgTimer = 0;
        }
      }
    } else if (msgPhase === "hold") {
      if (list.length > 1 && msgTimer >= 3.8) {
        msgPhase = "erasing";
        msgTimer = 0;
      }
    } else if (msgPhase === "erasing") {
      if (msgTimer >= 0.018) {
        msgTimer = 0;
        charIndex--;
        typedMsgEl.textContent = current.slice(0, Math.max(0, charIndex));
        if (charIndex <= 0) {
          msgIndex = (msgIndex + 1) % list.length;
          msgPhase = "typing";
          msgTimer = 0;
          updateCounter();
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Main 3D ASCII Frame Renderer
  // ---------------------------------------------------------------------------
  const CAM_DIST = 4.4;
  const PIVOT_Y = 0.01;

  function renderFrame(now, dt) {
    const t = now * 0.001;
    const bloomProgress = Math.min(1, (now - state.bloomStart) / state.bloomDuration);

    if (!state.paused && !state.isDragging) {
      if (state.mode === "spin") {
        state.angle += state.spinSpeed * dt;
        state.baseAngle = state.angle;
      } else {
        state.swayClock += dt;
        const target = state.baseAngle + Math.sin(state.swayClock * 0.45) * 0.34;
        state.angle += (target - state.angle) * Math.min(1, dt * 3.5);
      }
    }

    for (let i = 0; i < hearts.length; i++) {
      const h = hearts[i];
      h.y -= h.speed * dt;
      if (h.y < -0.02) {
        h.y = 1.02;
        h.x = Math.random();
      }
    }

    zbuf.fill(-1e9);
    dirtyCells.length = 0;

    const aspect = cellH / cellW;
    const maxScaleH = (rows - 2) / 1.78;
    const maxScaleW = (cols - 4) / (1.68 * aspect);
    const scale = Math.max(10, Math.min(maxScaleH, maxScaleW) * state.zoom);
    const sxScale = scale * aspect;
    const cx = cols * 0.5;
    const cy = rows * 0.51;

    const ca = Math.cos(state.angle);
    const sa = Math.sin(state.angle);
    const ct = Math.cos(state.tilt);
    const st = Math.sin(state.tilt);

    function plot(col, row, z, ch, color) {
      if (col < 0 || col >= cols || row < 0 || row >= rows) return;
      const idx = row * cols + col;
      if (z > zbuf[idx]) {
        if (zbuf[idx] === -1e9) {
          dirtyCells.push(idx);
        }
        zbuf[idx] = z;
        charBuf[idx] = ch;
        colorBuf[idx] = color;
      }
    }

    // 1. Subtle floating background hearts
    for (let i = 0; i < hearts.length; i++) {
      const h = hearts[i];
      const hx = (h.x + 0.014 * Math.sin(t * 0.9 + h.phase)) % 1;
      const col = Math.floor(((hx + 1) % 1) * cols);
      const row = Math.floor(h.y * rows);
      plot(col, row, -50, "♥", h.color);
    }

    // 2. Main 3D Bouquet Point Cloud
    const pts = scene.pts;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (bloomProgress < p.bloomAt) continue;

      let pop = 1.0;
      if (bloomProgress < 1.0) {
        const local = Math.min(1, (bloomProgress - p.bloomAt) / 0.22);
        pop = 1 - Math.pow(1 - local, 3);
      }

      const x = p.x * pop;
      const y = (p.y - PIVOT_Y) * pop;
      const z = p.z * pop;

      const xr = x * ca - z * sa;
      const zr = x * sa + z * ca;
      const yt = y * ct - zr * st;
      const zt = y * st + zr * ct;

      const f = CAM_DIST / (CAM_DIST - zt);
      const col = (cx + xr * f * sxScale) | 0;
      const row = (cy - yt * f * scale) | 0;

      const nxr = p.nx * ca - p.nz * sa;
      const nzr = p.nx * sa + p.nz * ca;
      const nyt = p.ny * ct - nzr * st;
      const nzt = p.ny * st + nzr * ct;

      let dot1 = nxr * LX + nyt * LY + nzt * LZ;
      let dot2 = nxr * L2X + nyt * L2Y + nzt * L2Z;
      if (p.twoSided) {
        if (dot1 < 0) dot1 = -dot1 * 0.58;
        if (dot2 < 0) dot2 = -dot2 * 0.42;
      }

      // Depth shading adds clean 3D separation between front lilies & back paper
      const depthLift = Math.max(-0.14, Math.min(0.12, zt * 0.16));
      let b = 0.2 + 0.62 * Math.max(0, dot1) + 0.2 * Math.max(0, dot2) + p.tone + depthLift;
      if (b < 0) b = 0;
      else if (b > 0.999) b = 0.999;

      const ch = p.ch || p.ramp[(b * p.ramp.length) | 0];
      const color = p.pal[(b * p.pal.length) | 0];
      plot(col, row, zt + p.zBias, ch, color);
    }

    // 3. Sheer White Lace Ribbon Tails
    const lacePts = scene.lacePts;
    for (let i = 0; i < lacePts.length; i++) {
      const lp = lacePts[i];
      if (bloomProgress < lp.bloomAt) continue;
      const swayX = Math.sin(t * 2.0 + lp.phase - lp.t * 3.0) * 0.02 * lp.t;
      const swayZ = Math.cos(t * 1.6 + lp.phase - lp.t * 2.4) * 0.01 * lp.t;

      const x = lp.x + swayX;
      const y = lp.y - PIVOT_Y;
      const z = lp.z + swayZ;

      const xr = x * ca - z * sa;
      const zr = x * sa + z * ca;
      const yt = y * ct - zr * st;
      const zt = y * st + zr * ct;

      const f = CAM_DIST / (CAM_DIST - zt);
      const col = (cx + xr * f * sxScale) | 0;
      const row = (cy - yt * f * scale) | 0;

      const shimmer = 0.65 + 0.22 * Math.sin(t * 2.3 + lp.t * 5 + lp.phase) + lp.tone;
      const b = Math.max(0, Math.min(0.999, shimmer));
      const color = lp.pal[(b * lp.pal.length) | 0];
      plot(col, row, zt + 0.048, lp.ch, color);
    }

    // 4. Crisp Fluffy White Baby's Breath
    const babies = scene.babies;
    for (let i = 0; i < babies.length; i++) {
      const bb = babies[i];
      if (bloomProgress < bb.bloomAt) continue;

      const x = bb.x;
      const y = bb.y - PIVOT_Y;
      const z = bb.z;

      const xr = x * ca - z * sa;
      const zr = x * sa + z * ca;
      const yt = y * ct - zr * st;
      const zt = y * st + zr * ct;

      const f = CAM_DIST / (CAM_DIST - zt);
      const col = (cx + xr * f * sxScale) | 0;
      const row = (cy - yt * f * scale) | 0;

      const tw = Math.sin(t * 2.2 + bb.phase);
      const ch = tw > 0.72 ? "*" : tw > -0.15 ? "°" : "·";
      const color = tw > 0.72 ? "#ffffff" : tw > -0.15 ? "#f8f4f0" : "#ded6d0";
      plot(col, row, zt + 0.075, ch, color);
    }

    // 5. Delicate Ambient Stardust
    const sparkles = scene.sparkles;
    for (let i = 0; i < sparkles.length; i++) {
      const sp = sparkles[i];
      const x = sp.x;
      const y = sp.y - PIVOT_Y + 0.025 * Math.sin(t * 0.8 + sp.phase);
      const z = sp.z;

      const xr = x * ca - z * sa;
      const zr = x * sa + z * ca;
      const yt = y * ct - zr * st;
      const zt = y * st + zr * ct;

      const f = CAM_DIST / (CAM_DIST - zt);
      const col = (cx + xr * f * sxScale) | 0;
      const row = (cy - yt * f * scale) | 0;

      const tw = Math.sin(t * sp.speed + sp.phase);
      if (tw > 0.86) {
        plot(col, row, zt, "+", "#fff5f8");
      } else if (tw > 0.45) {
        plot(col, row, zt, "·", "#e8b6c7");
      }
    }

    // 6. Batched Canvas Paint
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    const offsetX = (rect.width - cols * cellW) * 0.5;
    const offsetY = (rect.height - rows * cellH) * 0.5;

    const byColor = new Map();
    for (let i = 0; i < dirtyCells.length; i++) {
      const idx = dirtyCells[i];
      const colStr = colorBuf[idx];
      let bucket = byColor.get(colStr);
      if (!bucket) {
        bucket = [];
        byColor.set(colStr, bucket);
      }
      bucket.push(idx);
    }

    byColor.forEach((indices, colStr) => {
      ctx.fillStyle = colStr;
      for (let k = 0; k < indices.length; k++) {
        const idx = indices[k];
        const r = (idx / cols) | 0;
        const c = idx - r * cols;
        ctx.fillText(charBuf[idx], offsetX + c * cellW, offsetY + r * cellH);
      }
    });
  }

  let lastTime = performance.now();
  renderFrame(lastTime, 0);
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) * 0.001);
    lastTime = now;
    renderFrame(now, dt);
    if (state.entered) updateMessages(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ---------------------------------------------------------------------------
  // Minimal Editorial Controls & Stationery Customizer
  // ---------------------------------------------------------------------------
  const btnPause = document.getElementById("btn-pause");
  const btnMode = document.getElementById("btn-mode");
  const btnBloom = document.getElementById("btn-bloom");
  const btnMusic = document.getElementById("btn-music");
  const btnCustomize = document.getElementById("btn-customize");
  const btnNextMsg = document.getElementById("btn-next-msg");

  const modal = document.getElementById("customize-modal");
  const btnCloseModal = document.getElementById("btn-close-modal");
  const inputTo = document.getElementById("input-to");
  const inputFrom = document.getElementById("input-from");
  const inputMessages = document.getElementById("input-messages");
  const btnApply = document.getElementById("btn-apply");
  const btnCopyLink = document.getElementById("btn-copy-link");
  const toastEl = document.getElementById("toast");

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add("show");
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => toastEl.classList.remove("show"), 2400);
  }

  function togglePause() {
    state.paused = !state.paused;
    btnPause.textContent = state.paused ? "play" : "pause";
    btnPause.classList.toggle("is-on", state.paused);
  }

  function toggleMode() {
    state.mode = state.mode === "sway" ? "spin" : "sway";
    if (state.mode === "sway") {
      state.swayClock = 0;
      btnMode.textContent = "360°";
      btnMode.classList.remove("is-on");
    } else {
      btnMode.textContent = "front";
      btnMode.classList.add("is-on");
    }
  }

  function replayBloom() {
    state.bloomStart = performance.now();
    state.baseAngle = 0;
    state.angle = 0;
    state.tilt = 0.13;
    state.swayClock = 0;
  }

  // Opening Transition ("Selamat ulang tahun Nirmala Dewi Anjani") + Default-ON Music
  const introCurtain = document.getElementById("intro-curtain");
  const btnEnter = document.getElementById("btn-enter");

  function syncMusicButton() {
    btnMusic.textContent = musicBox.enabled ? "music: on" : "music";
    btnMusic.classList.toggle("is-on", musicBox.enabled);
  }
  syncMusicButton();

  // Attempt immediate auto-start; if browser blocks until gesture, unlock on first tap/click/key
  musicBox.start();
  const unlockOnce = () => {
    musicBox.unlockIfEnabled();
  };
  window.addEventListener("pointerdown", unlockOnce, { passive: true });
  window.addEventListener("keydown", unlockOnce, { passive: true });

  function dismissIntro(fromGesture = false) {
    if (state.entered) return;
    state.entered = true;
    if (introCurtain) introCurtain.classList.add("is-leaving");
    if (fromGesture) musicBox.unlockIfEnabled();
    state.bloomStart = performance.now() + 180;
    msgIndex = 0;
    charIndex = 0;
    msgPhase = "typing";
    msgTimer = 0;
    typedMsgEl.textContent = "";
    updateCounter();
  }

  if (!config.intro && introCurtain) {
    introCurtain.style.display = "none";
  } else if (introCurtain) {
    introCurtain.addEventListener("click", () => dismissIntro(true));
    if (btnEnter) {
      btnEnter.addEventListener("click", (e) => {
        e.stopPropagation();
        dismissIntro(true);
      });
    }
    // Gentle automatic fallback transition after 5.6s if user just watches
    window.setTimeout(() => dismissIntro(false), 5600);
  }

  btnPause.addEventListener("click", togglePause);
  btnMode.addEventListener("click", toggleMode);
  btnBloom.addEventListener("click", replayBloom);
  if (btnNextMsg) btnNextMsg.addEventListener("click", nextMessage);

  btnMusic.addEventListener("click", () => {
    musicBox.toggle();
    syncMusicButton();
  });

  btnCustomize.addEventListener("click", () => {
    inputTo.value = config.to;
    inputFrom.value = config.from;
    inputMessages.value = config.messages.join("\n");
    modal.classList.add("open");
  });

  btnCloseModal.addEventListener("click", () => modal.classList.remove("open"));
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.remove("open");
  });

  btnApply.addEventListener("click", () => {
    config.to = inputTo.value.trim();
    config.from = inputFrom.value.trim();
    const lines = inputMessages.value
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length > 0) config.messages = lines;
    applyHeaderText();
    replayBloom();
    modal.classList.remove("open");
    showToast("Kartu ucapan diperbarui");
  });

  btnCopyLink.addEventListener("click", async () => {
    const to = inputTo.value.trim();
    const from = inputFrom.value.trim();
    const lines = inputMessages.value
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    const url = new URL(window.location.href);
    url.search = "";
    if (to) url.searchParams.set("to", to);
    if (from) url.searchParams.set("from", from);
    if (lines.length > 0) url.searchParams.set("msg", lines.join("|"));

    try {
      await navigator.clipboard.writeText(url.toString());
      showToast("Link personalisasi disalin");
    } catch (_) {
      window.history.replaceState({}, "", url.toString());
      showToast("URL diperbarui di address bar");
    }
  });

  window.addEventListener("keydown", (e) => {
    if (modal.classList.contains("open")) {
      if (e.key === "Escape") modal.classList.remove("open");
      return;
    }
    if (e.code === "Space") {
      e.preventDefault();
      togglePause();
    } else if (e.key === "r" || e.key === "R") {
      state.spinSpeed = -state.spinSpeed;
      if (state.mode !== "spin") toggleMode();
    } else if (e.key === "+" || e.key === "=") {
      state.spinSpeed = Math.sign(state.spinSpeed || 1) * Math.min(2.2, Math.abs(state.spinSpeed) + 0.2);
    } else if (e.key === "-") {
      state.spinSpeed = Math.sign(state.spinSpeed || 1) * Math.max(0.15, Math.abs(state.spinSpeed) - 0.15);
    } else if (e.key === "n" || e.key === "N") {
      nextMessage();
    } else if (e.key === "m" || e.key === "M") {
      musicBox.toggle();
      syncMusicButton();
    } else if (e.key === "e" || e.key === "E") {
      inputTo.value = config.to;
      inputFrom.value = config.from;
      inputMessages.value = config.messages.join("\n");
      modal.classList.add("open");
    }
  });
})();
