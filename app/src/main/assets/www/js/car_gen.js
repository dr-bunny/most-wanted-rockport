window.MW = window.MW || {};

(function (MW) {
  'use strict';

  const { MeshBuilder, MathUtil, Data } = MW;

  // High-Resolution 1024x1024 Procedural Livery Texture Generator
  function createLiveryTexture(gl, renderer, liveryId) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 1024, 1024);

    if (liveryId === 'clean') return renderer.createCanvasTexture(c);

    if (liveryId === 'mw_hero') {
      // Iconic Most Wanted sweeping metallic royal-blue chevron & widebody flanks
      const g = ctx.createLinearGradient(0, 0, 1024, 1024);
      g.addColorStop(0, '#072a8a');
      g.addColorStop(0.5, '#1976ff');
      g.addColorStop(1, '#062066');
      ctx.fillStyle = g;

      // Twin center hood-to-trunk aerodynamic racing bands
      ctx.beginPath();
      ctx.moveTo(310, 0); ctx.lineTo(440, 0); ctx.lineTo(410, 1024); ctx.lineTo(270, 1024);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(584, 0); ctx.lineTo(714, 0); ctx.lineTo(754, 1024); ctx.lineTo(614, 1024);
      ctx.closePath(); ctx.fill();

      // Sweeping flank spears along both sides (u in [0..0.28] & [0.72..1.0])
      ctx.fillStyle = '#0e4bd4';
      ctx.beginPath();
      ctx.moveTo(0, 130); ctx.lineTo(255, 320); ctx.lineTo(255, 990); ctx.lineTo(0, 880);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(1024, 130); ctx.lineTo(769, 320); ctx.lineTo(769, 990); ctx.lineTo(1024, 880);
      ctx.closePath(); ctx.fill();

      // Glowing silver-cyan contour pinstripes
      ctx.strokeStyle = '#9ee2ff';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, 118); ctx.lineTo(258, 308);
      ctx.moveTo(1024, 118); ctx.lineTo(766, 308);
      ctx.stroke();

      // Subtle sponsor graphics on doors
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = 'italic 900 28px sans-serif';
      ctx.fillText('ROCKPORT GT', 36, 560);
      ctx.fillText('ROCKPORT GT', 795, 560);
    } else if (liveryId === 'dual_stripe') {
      ctx.fillStyle = '#101319';
      ctx.fillRect(398, 0, 92, 1024);
      ctx.fillRect(534, 0, 92, 1024);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(378, 0, 14, 1024);
      ctx.fillRect(632, 0, 14, 1024);
    } else if (liveryId === 'blacklist_slash') {
      ctx.fillStyle = '#0d1016';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 160 + i * 220);
        ctx.lineTo(1024, 340 + i * 220);
        ctx.lineTo(1024, 435 + i * 220);
        ctx.lineTo(0, 255 + i * 220);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#ff2a44';
      ctx.fillRect(0, 560, 1024, 36);
      ctx.fillStyle = '#00e5ff';
      ctx.fillRect(0, 608, 1024, 12);
    } else if (liveryId === 'tribal_flame') {
      const fg = ctx.createLinearGradient(0, 0, 0, 1024);
      fg.addColorStop(0, '#fef08a');
      fg.addColorStop(0.45, '#f97316');
      fg.addColorStop(1, '#dc2626');
      ctx.fillStyle = fg;
      for (let side = 0; side < 2; side++) {
        ctx.save();
        if (side === 1) { ctx.translate(1024, 0); ctx.scale(-1, 1); }
        ctx.beginPath();
        ctx.moveTo(0, 30);
        ctx.quadraticCurveTo(360, 160, 210, 380);
        ctx.quadraticCurveTo(420, 490, 190, 720);
        ctx.quadraticCurveTo(340, 850, 0, 970);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (liveryId === 'carbon_hood') {
      ctx.fillStyle = '#12151c';
      ctx.fillRect(220, 0, 584, 460);
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 4;
      for (let y = 0; y < 460; y += 16) {
        ctx.beginPath();
        ctx.moveTo(220, y); ctx.lineTo(804, y + 16);
        ctx.stroke();
      }
      ctx.fillStyle = '#00d8ff';
      ctx.fillRect(0, 680, 1024, 24);
    } else if (liveryId === 'police_rpd') {
      ctx.fillStyle = '#0b0e14';
      ctx.fillRect(0, 0, 1024, 355);
      ctx.fillRect(0, 710, 1024, 314);
      ctx.fillStyle = '#f4f7fb';
      ctx.fillRect(0, 355, 1024, 355);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 505, 1024, 26);
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 66px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ROCKPORT PD', 512, 475);
      ctx.font = '900 44px sans-serif';
      ctx.fillText('INTERCEPTOR 911', 512, 600);
    } else if (liveryId === 'police_rhino') {
      ctx.fillStyle = '#0e1117';
      ctx.fillRect(0, 0, 1024, 1024);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 475, 1024, 38);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 56px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('RPD TACTICAL', 512, 450);
    } else if (liveryId === 'police_interceptor') {
      ctx.fillStyle = '#0f1522';
      ctx.fillRect(0, 0, 1024, 1024);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(350, 0, 324, 1024);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 450, 1024, 58);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '900 48px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('FEDERAL PURSUIT', 512, 495);
    }

    return renderer.createCanvasTexture(c);
  }

  // Smooth 24-segment Alloy Wheel + Slotted Brake Rotor + Glowing Red/Gold Brembo Brake Caliper
  function buildWheelMesh(gl, rimId, radius = 0.36, width = 0.30) {
    const mb = new MeshBuilder();
    const tireCol = [0.055, 0.058, 0.068];
    const rimObj = Data.RIMS.find(r => r.id === rimId) || Data.RIMS[0];
    const rimCol = MathUtil.hexToRgb(rimObj.color);
    const lipCol = [0.88, 0.91, 0.96];
    const rotorCol = [0.60, 0.62, 0.68];
    const caliperCol = [0.95, 0.14, 0.10];

    // Smooth chamfered tire profile (beveled shoulders -> realistic rounded sidewall!)
    const segs = 24;
    const prof = [
      { x: -width * 0.50, r: radius * 0.72 },
      { x: -width * 0.48, r: radius * 0.94 },
      { x: -width * 0.38, r: radius * 1.00 },
      { x:  width * 0.38, r: radius * 1.00 },
      { x:  width * 0.48, r: radius * 0.94 },
      { x:  width * 0.50, r: radius * 0.72 }
    ];
    const tireRings = prof.map((p, pi) => {
      const ring = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        ring.push({ pos: [p.x, Math.cos(a) * p.r, Math.sin(a) * p.r], u: i / segs, v: pi / (prof.length - 1) });
      }
      return ring;
    });
    mb.addSmoothLoft(tireRings, tireCol, 0.0, false, false);

    // Chrome/Polished outer rim lip + concave inner barrel
    mb.addCylinder(0, 0, 0, radius * 0.73, radius * 0.73, width + 0.014, 24, lipCol, 'x', 0.0, true);
    mb.addCylinder(0, 0, 0, radius * 0.65, radius * 0.65, width + 0.022, 20, [0.05, 0.06, 0.08], 'x', 0.0, true);

    // Metallic ventilated slotted brake disc & glowing red Brembo caliper inside wheel
    mb.addCylinder(0, 0, 0, radius * 0.52, radius * 0.52, width * 0.30, 18, rotorCol, 'x', 0.0, true);
    mb.addBox(0, radius * 0.32, radius * 0.28, width * 0.58, radius * 0.24, radius * 0.26, caliperCol, 0.0, 0.5, 0, 0);

    // Sculpted Y-spokes / Deep-dish 5-spokes / Forged Mesh
    const spokeCount = rimId === 'deep_five' ? 5 : (rimId === 'bronze_mesh' ? 10 : 7);
    const spokeThick = rimId === 'deep_five' ? 0.062 : 0.030;
    for (let i = 0; i < spokeCount; i++) {
      const ang = (i / spokeCount) * Math.PI * 2;
      const rMid = radius * 0.35;
      mb.addBox(0, Math.cos(ang) * rMid, Math.sin(ang) * rMid, width + 0.032, radius * 0.64, spokeThick, rimCol, 0.0, ang, 0, 0);
      if (rimId === 'gt_multi' || rimId === 'gold_bbs') {
        const ang2 = ang + 0.16;
        mb.addBox(0, Math.cos(ang2) * rMid, Math.sin(ang2) * rMid, width + 0.028, radius * 0.62, spokeThick * 0.85, rimCol, 0.0, ang2, 0, 0);
      }
    }
    mb.addCylinder(0, 0, 0, radius * 0.16, radius * 0.16, width + 0.046, 14, lipCol, 'x', 0.0, true);
    return mb.upload(gl);
  }

  // Smooth-Shaded Multi-Ring Sculpted 3D Car Body + Visible Interior + Translucent Glass Cabin!
  function buildCarMeshes(gl, archetype, spoilerId = 'gt_wing', isPolice = false, policeTier = 0) {
    const mb = new MeshBuilder();
    const glassMb = new MeshBuilder();

    const paint = [1.0, 1.0, 1.0]; // tag = 0.25 -> full metallic clearcoat + CubeMap + Livery
    const carbon = [0.065, 0.072, 0.090];
    const chrome = [0.86, 0.90, 0.96];
    const interiorDark = [0.08, 0.09, 0.12];
    const seatCol = [0.16, 0.18, 0.22];
    const cageCol = [0.85, 0.56, 0.12];
    const xenonCol = [0.92, 0.97, 1.0];
    const drlCyan = [0.35, 0.88, 1.0];
    const tailRed = [1.0, 0.06, 0.05];
    const glassTint = [0.08, 0.13, 0.20];

    // Define sleek aerodynamic longitudinal cross-sections per archetype (+Z is forward!)
    // Each station: { z, yBot, yBelt, yCrown, wBot, wHip, wTop, flare, v }
    let stations, cabStations, wheelOffsets, rearZ, frontZ, hoodY, roofY, bodyW;

    if (archetype === 'exotic') {
      // Razor-low V10 Italian Mid-Engine Wedge Supercar
      bodyW = 1.05; frontZ = 2.34; rearZ = -2.30; hoodY = 0.72; roofY = 1.14;
      stations = [
        { z: -2.30, yBot: 0.26, yBelt: 0.68, yCrown: 0.77, wBot: 0.92, wHip: 0.98, wTop: 0.86, v: 0.99 },
        { z: -1.85, yBot: 0.22, yBelt: 0.76, yCrown: 0.84, wBot: 0.98, wHip: 1.06, wTop: 0.92, v: 0.86 },
        { z: -1.25, yBot: 0.19, yBelt: 0.78, yCrown: 0.85, wBot: 1.00, wHip: 1.08, wTop: 0.94, v: 0.72 },
        { z: -0.45, yBot: 0.18, yBelt: 0.75, yCrown: 0.81, wBot: 0.96, wHip: 1.02, wTop: 0.90, v: 0.56 },
        { z:  0.55, yBot: 0.18, yBelt: 0.73, yCrown: 0.78, wBot: 0.96, wHip: 1.01, wTop: 0.89, v: 0.36 },
        { z:  1.35, yBot: 0.19, yBelt: 0.70, yCrown: 0.75, wBot: 0.98, wHip: 1.04, wTop: 0.88, v: 0.20 },
        { z:  1.95, yBot: 0.19, yBelt: 0.56, yCrown: 0.62, wBot: 0.92, wHip: 0.96, wTop: 0.80, v: 0.08 },
        { z:  2.34, yBot: 0.20, yBelt: 0.40, yCrown: 0.44, wBot: 0.80, wHip: 0.84, wTop: 0.68, v: 0.01 }
      ];
      cabStations = [
        { z: -1.48, yBot: 0.81, yTop: 0.86, wBot: 0.82, wTop: 0.72 },
        { z: -0.68, yBot: 0.80, yTop: 1.14, wBot: 0.86, wTop: 0.62 },
        { z:  0.46, yBot: 0.77, yTop: 1.12, wBot: 0.84, wTop: 0.60 },
        { z:  1.42, yBot: 0.71, yTop: 0.75, wBot: 0.80, wTop: 0.70 }
      ];
      wheelOffsets = [[-0.96, 0.36, 1.36], [0.96, 0.36, 1.36], [-0.99, 0.36, -1.32], [0.99, 0.36, -1.32]];
    } else if (archetype === 'muscle') {
      // Sculpted Long-Hood Wide-Haunch American Muscle Coupe
      bodyW = 1.02; frontZ = 2.42; rearZ = -2.38; hoodY = 0.88; roofY = 1.34;
      stations = [
        { z: -2.38, yBot: 0.26, yBelt: 0.84, yCrown: 0.91, wBot: 0.94, wHip: 0.98, wTop: 0.88, v: 0.99 },
        { z: -1.75, yBot: 0.23, yBelt: 0.88, yCrown: 0.94, wBot: 0.99, wHip: 1.05, wTop: 0.92, v: 0.84 },
        { z: -1.10, yBot: 0.22, yBelt: 0.86, yCrown: 0.92, wBot: 0.97, wHip: 1.03, wTop: 0.90, v: 0.68 },
        { z:  0.10, yBot: 0.22, yBelt: 0.84, yCrown: 0.89, wBot: 0.95, wHip: 0.99, wTop: 0.89, v: 0.45 },
        { z:  1.35, yBot: 0.22, yBelt: 0.84, yCrown: 0.91, wBot: 0.97, wHip: 1.02, wTop: 0.89, v: 0.20 },
        { z:  2.05, yBot: 0.23, yBelt: 0.78, yCrown: 0.84, wBot: 0.94, wHip: 0.97, wTop: 0.85, v: 0.08 },
        { z:  2.42, yBot: 0.24, yBelt: 0.66, yCrown: 0.72, wBot: 0.86, wHip: 0.90, wTop: 0.78, v: 0.01 }
      ];
      cabStations = [
        { z: -1.68, yBot: 0.90, yTop: 0.96, wBot: 0.84, wTop: 0.74 },
        { z: -0.90, yBot: 0.89, yTop: 1.34, wBot: 0.86, wTop: 0.68 },
        { z:  0.22, yBot: 0.86, yTop: 1.32, wBot: 0.85, wTop: 0.67 },
        { z:  0.98, yBot: 0.84, yTop: 0.89, wBot: 0.83, wTop: 0.74 }
      ];
      wheelOffsets = [[-0.94, 0.37, 1.44], [0.94, 0.37, 1.44], [-0.96, 0.37, -1.36], [0.96, 0.37, -1.36]];
    } else if (archetype === 'suv_rhino') {
      // Heavy Tactical Police Rhino SUV
      bodyW = 1.08; frontZ = 2.46; rearZ = -2.42; hoodY = 1.12; roofY = 1.88;
      stations = [
        { z: -2.42, yBot: 0.40, yBelt: 1.08, yCrown: 1.15, wBot: 1.04, wHip: 1.08, wTop: 0.98, v: 0.99 },
        { z: -1.30, yBot: 0.38, yBelt: 1.10, yCrown: 1.17, wBot: 1.06, wHip: 1.10, wTop: 1.00, v: 0.72 },
        { z:  0.40, yBot: 0.38, yBelt: 1.08, yCrown: 1.15, wBot: 1.06, wHip: 1.09, wTop: 0.99, v: 0.40 },
        { z:  1.65, yBot: 0.38, yBelt: 1.06, yCrown: 1.13, wBot: 1.04, wHip: 1.08, wTop: 0.96, v: 0.16 },
        { z:  2.46, yBot: 0.40, yBelt: 0.94, yCrown: 1.00, wBot: 0.96, wHip: 1.00, wTop: 0.88, v: 0.01 }
      ];
      cabStations = [
        { z: -2.26, yBot: 1.13, yTop: 1.86, wBot: 1.00, wTop: 0.84 },
        { z: -0.90, yBot: 1.14, yTop: 1.88, wBot: 1.00, wTop: 0.84 },
        { z:  0.66, yBot: 1.13, yTop: 1.86, wBot: 0.98, wTop: 0.82 },
        { z:  1.34, yBot: 1.10, yTop: 1.16, wBot: 0.96, wTop: 0.84 }
      ];
      wheelOffsets = [[-1.00, 0.45, 1.46], [1.00, 0.45, 1.46], [-1.00, 0.45, -1.44], [1.00, 0.45, -1.44]];
    } else if (archetype === 'sedan_rally' || archetype === 'police_cruiser' || archetype === 'traffic') {
      // Sculpted Modern Sport Sedan / RPD Patrol Cruiser
      bodyW = 0.96; frontZ = 2.28; rearZ = -2.26; hoodY = 0.83; roofY = 1.38;
      stations = [
        { z: -2.26, yBot: 0.25, yBelt: 0.80, yCrown: 0.87, wBot: 0.88, wHip: 0.93, wTop: 0.83, v: 0.99 },
        { z: -1.50, yBot: 0.23, yBelt: 0.84, yCrown: 0.90, wBot: 0.94, wHip: 0.99, wTop: 0.88, v: 0.78 },
        { z: -0.60, yBot: 0.22, yBelt: 0.82, yCrown: 0.87, wBot: 0.92, wHip: 0.96, wTop: 0.86, v: 0.56 },
        { z:  0.65, yBot: 0.22, yBelt: 0.80, yCrown: 0.85, wBot: 0.92, wHip: 0.96, wTop: 0.86, v: 0.34 },
        { z:  1.45, yBot: 0.22, yBelt: 0.79, yCrown: 0.84, wBot: 0.94, wHip: 0.98, wTop: 0.86, v: 0.18 },
        { z:  1.98, yBot: 0.23, yBelt: 0.70, yCrown: 0.76, wBot: 0.90, wHip: 0.93, wTop: 0.80, v: 0.08 },
        { z:  2.28, yBot: 0.24, yBelt: 0.56, yCrown: 0.62, wBot: 0.82, wHip: 0.86, wTop: 0.74, v: 0.01 }
      ];
      cabStations = [
        { z: -1.56, yBot: 0.85, yTop: 0.91, wBot: 0.83, wTop: 0.73 },
        { z: -0.88, yBot: 0.85, yTop: 1.38, wBot: 0.84, wTop: 0.66 },
        { z:  0.42, yBot: 0.83, yTop: 1.36, wBot: 0.83, wTop: 0.65 },
        { z:  1.12, yBot: 0.80, yTop: 0.85, wBot: 0.81, wTop: 0.72 }
      ];
      wheelOffsets = [[-0.89, 0.35, 1.34], [0.89, 0.35, 1.34], [-0.89, 0.35, -1.32], [0.89, 0.35, -1.32]];
    } else {
      // Hero Bavaria M3-R GTR / JDM GT-R34 Widebody Sculpted Coupe
      bodyW = 1.02; frontZ = 2.34; rearZ = -2.32; hoodY = 0.82; roofY = 1.29;
      stations = [
        { z: -2.32, yBot: 0.24, yBelt: 0.78, yCrown: 0.87, wBot: 0.92, wHip: 0.97, wTop: 0.86, v: 0.99 },
        { z: -1.78, yBot: 0.20, yBelt: 0.84, yCrown: 0.90, wBot: 0.99, wHip: 1.06, wTop: 0.92, v: 0.84 },
        { z: -1.12, yBot: 0.19, yBelt: 0.83, yCrown: 0.89, wBot: 0.98, wHip: 1.05, wTop: 0.91, v: 0.68 },
        { z: -0.25, yBot: 0.19, yBelt: 0.80, yCrown: 0.85, wBot: 0.94, wHip: 0.98, wTop: 0.88, v: 0.50 },
        { z:  0.65, yBot: 0.19, yBelt: 0.79, yCrown: 0.84, wBot: 0.94, wHip: 0.99, wTop: 0.88, v: 0.34 },
        { z:  1.42, yBot: 0.19, yBelt: 0.78, yCrown: 0.83, wBot: 0.98, wHip: 1.05, wTop: 0.89, v: 0.19 },
        { z:  1.96, yBot: 0.20, yBelt: 0.68, yCrown: 0.74, wBot: 0.93, wHip: 0.97, wTop: 0.82, v: 0.08 },
        { z:  2.34, yBot: 0.21, yBelt: 0.52, yCrown: 0.58, wBot: 0.84, wHip: 0.88, wTop: 0.74, v: 0.01 }
      ];
      cabStations = [
        { z: -1.64, yBot: 0.85, yTop: 0.90, wBot: 0.84, wTop: 0.72 },
        { z: -0.82, yBot: 0.85, yTop: 1.29, wBot: 0.85, wTop: 0.65 },
        { z:  0.38, yBot: 0.82, yTop: 1.27, wBot: 0.84, wTop: 0.63 },
        { z:  1.16, yBot: 0.78, yTop: 0.83, wBot: 0.82, wTop: 0.72 }
      ];
      wheelOffsets = [[-0.93, 0.36, 1.38], [0.93, 0.36, 1.38], [-0.95, 0.36, -1.35], [0.95, 0.36, -1.35]];
    }

    // 1. Build 10-point Curved Cross-Section Rings along the entire chassis (smooth averaged normals!)
    const bodyRings = stations.map(st => {
      const yMid = (st.yBot + st.yBelt) * 0.5;
      const yShoulder = st.yBelt + (st.yCrown - st.yBelt) * 0.55;
      return [
        { pos: [-st.wBot * 0.88, st.yBot, st.z],        u: 0.00, v: st.v }, // Left rocker tuck
        { pos: [-st.wHip,        yMid,    st.z],        u: 0.12, v: st.v }, // Left lower flank curve
        { pos: [-st.wHip * 0.97, st.yBelt, st.z],       u: 0.24, v: st.v }, // Left fender beltline
        { pos: [-st.wTop,        yShoulder, st.z],      u: 0.34, v: st.v }, // Left hood/trunk shoulder
        { pos: [-st.wTop * 0.42, st.yCrown, st.z],      u: 0.44, v: st.v }, // Left hood power dome
        { pos: [ st.wTop * 0.42, st.yCrown, st.z],      u: 0.56, v: st.v }, // Right hood power dome
        { pos: [ st.wTop,        yShoulder, st.z],      u: 0.66, v: st.v }, // Right hood/trunk shoulder
        { pos: [ st.wHip * 0.97, st.yBelt, st.z],       u: 0.76, v: st.v }, // Right fender beltline
        { pos: [ st.wHip,        yMid,    st.z],        u: 0.88, v: st.v }, // Right lower flank curve
        { pos: [ st.wBot * 0.88, st.yBot, st.z],        u: 1.00, v: st.v }  // Right rocker tuck
      ];
    });
    mb.addSmoothLoft(bodyRings, paint, 0.25, false, true);

    // Front bumper fascia & rear tail cap + underbody floor pan
    const fSt = stations[stations.length - 1], bSt = stations[0];
    mb.addQuad(
      [-fSt.wBot * 0.88, fSt.yBot, fSt.z], [fSt.wBot * 0.88, fSt.yBot, fSt.z],
      [fSt.wTop, fSt.yBelt, fSt.z], [-fSt.wTop, fSt.yBelt, fSt.z], paint, 0.25, 0.2, 0.01, 0.8, 0.06
    );
    mb.addQuad(
      [bSt.wBot * 0.88, bSt.yBot, bSt.z], [-bSt.wBot * 0.88, bSt.yBot, bSt.z],
      [-bSt.wTop, bSt.yBelt, bSt.z], [bSt.wTop, bSt.yBelt, bSt.z], paint, 0.25, 0.2, 0.94, 0.8, 0.99
    );
    mb.addBox(0, 0.20, 0, bodyW * 1.65, 0.08, Math.abs(frontZ - rearZ) * 0.90, [0.03, 0.03, 0.04], 0.0);

    // 2. Sculpted Widebody Wheel Arch Flares (curved multi-segment arches over all 4 wheels!)
    wheelOffsets.forEach(w => {
      const side = w[0] > 0 ? 1 : -1;
      // Dark recessed wheel well housing
      mb.addBox(w[0] - side * 0.10, w[1] + 0.06, w[2], 0.30, 0.56, 0.84, [0.025, 0.028, 0.035], 0.0);
      // Curved arch lip built from 6 angled flare segments
      for (let k = 0; k < 5; k++) {
        const a0 = -Math.PI * 0.42 + (k / 5) * Math.PI * 0.84;
        const a1 = -Math.PI * 0.42 + ((k + 1) / 5) * Math.PI * 0.84;
        const am = (a0 + a1) * 0.5;
        const rArch = 0.46;
        mb.addBox(
          w[0] + side * 0.08,
          w[1] + Math.cos(am) * rArch,
          w[2] + Math.sin(am) * rArch,
          0.16, 0.10, 0.28,
          paint, 0.25, am, 0, 0
        );
      }
    });

    // 3. Visible Detailed Interior Cabin (bucket seats, rollcage, steering wheel, glowing cyan/amber dash!)
    const c1 = cabStations[1], c2 = cabStations[2];
    const cabZMid = (c1.z + c2.z) * 0.5;
    const seatY = c1.yBot - 0.02;
    // Interior tub & center console
    mb.addBox(0, seatY - 0.08, cabZMid, c1.wBot * 1.55, 0.14, 1.55, interiorDark, 0.0);
    mb.addBox(0, seatY + 0.06, cabZMid + 0.15, 0.24, 0.22, 1.15, [0.12, 0.13, 0.16], 0.0);
    // Twin racing bucket seats (left & right)
    for (const sx of [-0.36, 0.36]) {
      mb.addBox(sx, seatY + 0.18, cabZMid - 0.18, 0.42, 0.44, 0.12, seatCol, 0.0, -0.22, 0, 0);
      mb.addBox(sx, seatY + 0.36, cabZMid - 0.24, 0.28, 0.16, 0.10, [0.75, 0.14, 0.12], 0.0);
    }
    // Steering wheel & glowing digital instrument cluster
    mb.addCylinder(-0.36, seatY + 0.22, cabZMid + 0.46, 0.14, 0.14, 0.04, 12, [0.14, 0.15, 0.18], 'z', 0.0);
    mb.addBox(0, seatY + 0.20, cabZMid + 0.62, c1.wBot * 1.48, 0.20, 0.26, interiorDark, 0.0);
    mb.addBox(-0.36, seatY + 0.25, cabZMid + 0.55, 0.34, 0.09, 0.04, [0.15, 0.85, 1.0], 0.85);
    // Tubular Rollcage (classic Most Wanted GT race car detail!)
    if (!isPolice && archetype !== 'traffic') {
      mb.addCylinder(-c1.wTop * 0.82, (c1.yBot + c1.yTop) * 0.5, c1.z + 0.08, 0.03, 0.03, c1.yTop - c1.yBot, 8, cageCol, 'y', 0.0);
      mb.addCylinder( c1.wTop * 0.82, (c1.yBot + c1.yTop) * 0.5, c1.z + 0.08, 0.03, 0.03, c1.yTop - c1.yBot, 8, cageCol, 'y', 0.0);
      mb.addCylinder(0, c1.yTop - 0.08, c1.z + 0.08, 0.03, 0.03, c1.wTop * 1.65, 8, cageCol, 'x', 0.0);
    }

    // Painted curved roof cap + sleek A-pillars & C-pillars (opaque bodywork framing the glass!)
    const roofRings = cabStations.slice(1, 3).map((cs, idx) => [
      { pos: [-cs.wTop * 0.98, cs.yTop - 0.04, cs.z], u: 0.22, v: idx === 0 ? 0.62 : 0.38 },
      { pos: [-cs.wTop * 0.48, cs.yTop + 0.02, cs.z], u: 0.40, v: idx === 0 ? 0.62 : 0.38 },
      { pos: [ cs.wTop * 0.48, cs.yTop + 0.02, cs.z], u: 0.60, v: idx === 0 ? 0.62 : 0.38 },
      { pos: [ cs.wTop * 0.98, cs.yTop - 0.04, cs.z], u: 0.78, v: idx === 0 ? 0.62 : 0.38 }
    ]);
    mb.addSmoothLoft(roofRings, paint, 0.25, false, true);

    // 4. Translucent Curved Glass Cabin Mesh (rendered with alpha + mirror CubeMap Fresnel!)
    const glassRings = cabStations.map((cs, i) => [
      { pos: [-cs.wBot * 0.96, cs.yBot, cs.z],        u: 0.0, v: i / 3 },
      { pos: [-cs.wTop * 0.96, cs.yTop - 0.03, cs.z], u: 0.25, v: i / 3 },
      { pos: [ cs.wTop * 0.96, cs.yTop - 0.03, cs.z], u: 0.75, v: i / 3 },
      { pos: [ cs.wBot * 0.96, cs.yBot, cs.z],        u: 1.0, v: i / 3 }
    ]);
    glassMb.addSmoothLoft(glassRings, glassTint, 0.0, false, true);

    // 5. Aerodynamic Trim, Carbon Splitter + Canards, Side Mirrors, Diffuser, Quad Titanium Exhausts
    mb.addBox(0, 0.19, frontZ + 0.07, bodyW * 1.88, 0.055, 0.32, carbon, 0.0);
    // Front corner aero canards
    mb.addBox(-bodyW * 0.92, 0.32, frontZ - 0.14, 0.14, 0.04, 0.26, carbon, 0.0, 0.18, 0.2, 0);
    mb.addBox( bodyW * 0.92, 0.32, frontZ - 0.14, 0.14, 0.04, 0.26, carbon, 0.0, 0.18, -0.2, 0);
    // Carbon side skirts with aero winglets
    mb.addBox(-bodyW * 1.01, 0.19, 0.0, 0.12, 0.08, 2.38, carbon, 0.0);
    mb.addBox( bodyW * 1.01, 0.19, 0.0, 0.12, 0.08, 2.38, carbon, 0.0);
    // Sculpted mirrors on stalks
    const mirY = hoodY + 0.16;
    mb.addBox(-bodyW * 0.94, mirY, 0.68, 0.22, 0.10, 0.15, paint, 0.25, 0, 0.18, 0);
    mb.addBox( bodyW * 0.94, mirY, 0.68, 0.22, 0.10, 0.15, paint, 0.25, 0, -0.18, 0);

    // Deep Front Radiator Grille + Chrome Twin Kidney/Sport Frame
    mb.addBox(0, hoodY * 0.50, frontZ + 0.01, bodyW * 1.08, 0.24, 0.08, [0.03, 0.03, 0.04], 0.0);
    mb.addBox(-0.22, hoodY * 0.68, frontZ + 0.02, 0.34, 0.13, 0.05, chrome, 0.0);
    mb.addBox( 0.22, hoodY * 0.68, frontZ + 0.02, 0.34, 0.13, 0.05, chrome, 0.0);
    // Hood heat extractors
    if (archetype === 'coupe_gt' || archetype === 'jdm_coupe' || archetype === 'muscle') {
      mb.addBox(-0.34, hoodY + 0.03, 1.38, 0.32, 0.035, 0.54, carbon, 0.0);
      mb.addBox( 0.34, hoodY + 0.03, 1.38, 0.32, 0.035, 0.54, carbon, 0.0);
    }

    // Rear Carbon Diffuser with 6 Vertical Strakes + Quad Titanium Exhausts + Illuminated License Plate!
    mb.addBox(0, 0.24, rearZ - 0.03, bodyW * 1.72, 0.22, 0.20, carbon, 0.0);
    for (let f = -2.5; f <= 2.5; f += 1) {
      mb.addBox(f * 0.24, 0.21, rearZ - 0.10, 0.035, 0.16, 0.18, [0.14, 0.15, 0.18], 0.0);
    }
    for (const ex of [-0.58, -0.42, 0.42, 0.58]) {
      mb.addCylinder(ex, 0.27, rearZ - 0.10, 0.064, 0.064, 0.22, 12, chrome, 'z', 0.0, true);
      mb.addCylinder(ex, 0.27, rearZ - 0.20, 0.048, 0.048, 0.04, 10, [0.12, 0.45, 0.95], 'z', 0.65, false);
    }
    // Illuminated "ROCKPORT MW-05" rear license plate glow
    mb.addBox(0, hoodY * 0.66, rearZ - 0.03, 0.46, 0.12, 0.04, [0.95, 0.88, 0.68], 0.72);

    // 6. Multi-Element Xenon Projector Headlights + Cyan Angel-Eye DRL Blades + Glowing LED Taillight Bar!
    const hlY = hoodY * 0.72;
    mb.addBox(-bodyW * 0.64, hlY, frontZ + 0.01, 0.44, 0.14, 0.10, [0.05, 0.06, 0.08], 0.0);
    mb.addBox( bodyW * 0.64, hlY, frontZ + 0.01, 0.44, 0.14, 0.10, [0.05, 0.06, 0.08], 0.0);
    mb.addBox(-bodyW * 0.62, hlY, frontZ + 0.04, 0.34, 0.09, 0.06, xenonCol, 0.96);
    mb.addBox( bodyW * 0.62, hlY, frontZ + 0.04, 0.34, 0.09, 0.06, xenonCol, 0.96);
    mb.addBox(-bodyW * 0.72, hlY + 0.06, frontZ + 0.03, 0.38, 0.035, 0.06, drlCyan, 0.92);
    mb.addBox( bodyW * 0.72, hlY + 0.06, frontZ + 0.03, 0.38, 0.035, 0.06, drlCyan, 0.92);

    // Razor LED Taillights
    const tlY = hoodY * 0.90;
    mb.addBox(-bodyW * 0.64, tlY, rearZ - 0.02, 0.48, 0.12, 0.08, tailRed, 0.95);
    mb.addBox( bodyW * 0.64, tlY, rearZ - 0.02, 0.48, 0.12, 0.08, tailRed, 0.95);
    if (archetype === 'exotic' || archetype === 'coupe_gt' || archetype === 'jdm_coupe') {
      mb.addBox(0, tlY, rearZ - 0.02, bodyW * 0.88, 0.045, 0.06, tailRed, 0.88);
    }

    // 7. Rear Spoilers (Carbon GT / Time-Attack Dual / Ducktail)
    if (!isPolice && archetype !== 'traffic') {
      const wingY = hoodY + 0.10;
      if (spoilerId === 'gt_wing') {
        mb.addBox(-0.52, wingY + 0.18, rearZ + 0.12, 0.05, 0.36, 0.24, carbon, 0.0);
        mb.addBox( 0.52, wingY + 0.18, rearZ + 0.12, 0.05, 0.36, 0.24, carbon, 0.0);
        mb.addBox(0, wingY + 0.36, rearZ + 0.07, bodyW * 1.98, 0.055, 0.34, carbon, 0.0, 0.12, 0, 0);
        mb.addBox(-bodyW * 0.99, wingY + 0.36, rearZ + 0.07, 0.045, 0.24, 0.40, paint, 0.25);
        mb.addBox( bodyW * 0.99, wingY + 0.36, rearZ + 0.07, 0.045, 0.24, 0.40, paint, 0.25);
      } else if (spoilerId === 'carbon_big') {
        mb.addBox(-0.58, wingY + 0.26, rearZ + 0.10, 0.05, 0.52, 0.26, carbon, 0.0);
        mb.addBox( 0.58, wingY + 0.26, rearZ + 0.10, 0.05, 0.52, 0.26, carbon, 0.0);
        mb.addBox(0, wingY + 0.48, rearZ + 0.05, bodyW * 2.12, 0.055, 0.38, carbon, 0.0, 0.16, 0, 0);
        mb.addBox(0, wingY + 0.32, rearZ + 0.10, bodyW * 1.88, 0.045, 0.22, carbon, 0.0, 0.08, 0, 0);
        mb.addBox(-bodyW * 1.06, wingY + 0.48, rearZ + 0.05, 0.045, 0.32, 0.46, carbon, 0.0);
        mb.addBox( bodyW * 1.06, wingY + 0.48, rearZ + 0.05, 0.045, 0.32, 0.46, carbon, 0.0);
      } else if (spoilerId === 'ducktail') {
        mb.addBox(0, wingY + 0.09, rearZ + 0.04, bodyW * 1.78, 0.17, 0.22, paint, 0.25, -0.36, 0, 0);
      }
    }

    // 8. Police Ramming Bullbar & Sleek LED Lightbar
    if (isPolice) {
      const barH = archetype === 'suv_rhino' ? 0.58 : 0.42;
      mb.addBox(0, 0.46, frontZ + 0.20, bodyW * 1.28, 0.10, 0.14, [0.10, 0.11, 0.14], 0.0);
      mb.addBox(-0.42, 0.46, frontZ + 0.18, 0.10, barH, 0.18, [0.10, 0.11, 0.14], 0.0);
      mb.addBox( 0.42, 0.46, frontZ + 0.18, 0.10, barH, 0.18, [0.10, 0.11, 0.14], 0.0);
      mb.addBox(0, roofY + 0.07, -0.15, 1.24, 0.075, 0.24, [0.08, 0.09, 0.12], 0.0);
    }

    const bodyMesh = mb.upload(gl);
    const glassMesh = glassMb.upload(gl);

    let strobeLeftMesh = null, strobeRightMesh = null;
    if (isPolice) {
      const ml = new MeshBuilder(), mr = new MeshBuilder();
      const lCol = policeTier === 2 ? [1.0, 0.65, 0.06] : [1.0, 0.06, 0.08];
      const rCol = [0.06, 0.48, 1.0];
      ml.addBox(-0.36, roofY + 0.12, -0.15, 0.50, 0.12, 0.22, lCol, 0.98);
      mr.addBox( 0.36, roofY + 0.12, -0.15, 0.50, 0.12, 0.22, rCol, 0.98);
      strobeLeftMesh = ml.upload(gl);
      strobeRightMesh = mr.upload(gl);
    }

    // Dual-Stage Nitrous Exhaust Flame + Backfire Core Cones
    const nf = new MeshBuilder();
    for (const ex of [-0.50, 0.50]) {
      nf.addCylinder(ex, 0.27, rearZ - 0.72, 0.02, 0.14, 1.18, 10, [0.14, 0.78, 1.0], 'z', 0.97, true);
      nf.addCylinder(ex, 0.27, rearZ - 0.48, 0.01, 0.08, 0.62, 8, [1.0, 0.96, 0.90], 'z', 0.99, true);
    }
    const nitroMesh = nf.upload(gl);

    // Exhaust Shift Backfire Pop Flame (amber-orange burst)
    const bf = new MeshBuilder();
    for (const ex of [-0.50, 0.50]) {
      bf.addCylinder(ex, 0.27, rearZ - 0.42, 0.01, 0.12, 0.52, 8, [1.0, 0.48, 0.08], 'z', 0.96, true);
    }
    const backfireMesh = bf.upload(gl);

    return {
      bodyMesh,
      glassMesh,
      strobeLeftMesh,
      strobeRightMesh,
      nitroMesh,
      backfireMesh,
      wheelOffsets,
      rearZ,
      tlY,
      bodyW,
      dispose() {
        bodyMesh.dispose();
        glassMesh.dispose();
        nitroMesh.dispose();
        backfireMesh.dispose();
        if (strobeLeftMesh) strobeLeftMesh.dispose();
        if (strobeRightMesh) strobeRightMesh.dispose();
      }
    };
  }

  // Next-Gen Rainy Neon Underground Safehouse Garage Showroom
  function buildGarageShowroom(gl) {
    const mb = new MeshBuilder();
    // Wet brushed-steel rotating turntable with glowing cyan & amber neon rings
    mb.addCylinder(0, -0.16, 0, 4.6, 4.9, 0.32, 40, [0.11, 0.13, 0.17], 'y', 0.0, true);
    mb.addCylinder(0, -0.02, 0, 4.72, 4.72, 0.05, 40, [0.10, 0.82, 1.0], 'y', 0.92, true);
    mb.addCylinder(0, -0.05, 0, 5.15, 5.15, 0.04, 40, [1.0, 0.55, 0.08], 'y', 0.85, true);
    // Glossy dark concrete floor
    mb.addBox(0, -0.36, 0, 64, 0.2, 64, [0.06, 0.07, 0.10], 0.0);
    // Steel warehouse columns with amber/cyan vertical neon accents
    const pillars = [[-11, -10], [11, -10], [-11, 10], [11, 10], [-14, 0], [14, 0]];
    pillars.forEach(([px, pz], idx) => {
      mb.addBox(px, 4.5, pz, 1.15, 9.6, 1.15, [0.12, 0.14, 0.18], 0.0);
      mb.addBox(px, 4.2, pz, 1.24, 5.2, 0.16, idx % 2 === 0 ? [0.10, 0.82, 1.0] : [1.0, 0.52, 0.10], 0.86);
    });
    // Overhead photography softbox LED rigs (reflect cleanly across smooth car hood & roof!)
    mb.addBox(0, 7.8, -4.5, 16, 0.24, 0.75, [0.95, 0.98, 1.0], 0.96);
    mb.addBox(0, 7.8,  4.5, 16, 0.24, 0.75, [0.45, 0.86, 1.0], 0.94);
    mb.addBox(-6.5, 7.6, 0, 0.65, 0.24, 12, [1.0, 0.65, 0.25], 0.92);
    mb.addBox( 6.5, 7.6, 0, 0.65, 0.24, 12, [1.0, 0.22, 0.58], 0.90);
    // Tool chests & racing tire stacks
    mb.addBox(-9.5, 0.9, -6.5, 2.5, 1.8, 0.95, [0.80, 0.12, 0.14], 0.0);
    mb.addBox( 9.5, 0.8, -6.5, 2.9, 1.6, 1.0, [0.16, 0.19, 0.24], 0.0);
    for (let t = 0; t < 4; t++) {
      mb.addCylinder(8.2, 0.2 + t * 0.36, 4.8, 0.45, 0.45, 0.32, 16, [0.05, 0.05, 0.06], 'y', 0.0, true);
    }
    return mb.upload(gl);
  }

  MW.CarGen = {
    createLiveryTexture,
    buildWheelMesh,
    buildCarMeshes,
    buildGarageShowroom
  };
})(window.MW);
