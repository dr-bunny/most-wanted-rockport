window.MW = window.MW || {};

(function (MW) {
  'use strict';

  const { ClosedSpline, MeshBuilder, Vec3, MathUtil, Data } = MW;

  const TRACK_LAYOUTS = {
    rosewood: [
      { x:    0, y:  0.0, z:    0, width: 23, bank:  0.00, zone: 'start' },
      { x:    0, y:  0.5, z:  170, width: 23, bank:  0.00, zone: 'factory' },
      { x:   58, y:  3.2, z:  325, width: 22, bank: -0.07, zone: 'factory' },
      { x:  195, y:  7.0, z:  415, width: 23, bank: -0.09, zone: 'bridge' },
      { x:  355, y:  5.0, z:  390, width: 24, bank: -0.06, zone: 'railyard' },
      { x:  468, y:  1.5, z:  268, width: 22, bank: -0.08, zone: 'railyard' },
      { x:  445, y:  0.0, z:  100, width: 23, bank:  0.05, zone: 'industrial' },
      { x:  335, y:  2.2, z:  -38, width: 21, bank:  0.09, zone: 'alley' },
      { x:  395, y:  4.8, z: -190, width: 22, bank: -0.08, zone: 'industrial' },
      { x:  300, y:  2.5, z: -335, width: 23, bank: -0.09, zone: 'factory' },
      { x:  132, y:  0.5, z: -365, width: 23, bank: -0.06, zone: 'factory' },
      { x:   15, y:  0.0, z: -230, width: 23, bank:  0.00, zone: 'start' }
    ],
    camden: [
      { x:    0, y:  2.0, z:    0, width: 24, bank:  0.00, zone: 'coast' },
      { x:   18, y:  4.2, z:  190, width: 24, bank:  0.03, zone: 'coast' },
      { x:  125, y: 11.0, z:  365, width: 23, bank: -0.09, zone: 'cliff' },
      { x:  295, y: 14.5, z:  455, width: 23, bank: -0.10, zone: 'cliff' },
      { x:  470, y:  9.0, z:  398, width: 25, bank: -0.08, zone: 'lighthouse' },
      { x:  568, y:  3.5, z:  222, width: 24, bank: -0.07, zone: 'coast' },
      { x:  515, y:  2.0, z:   25, width: 25, bank: -0.05, zone: 'pier' },
      { x:  392, y:  6.2, z: -150, width: 23, bank:  0.07, zone: 'canyon' },
      { x:  245, y:  9.8, z: -292, width: 23, bank: -0.08, zone: 'cliff' },
      { x:   72, y:  5.0, z: -275, width: 23, bank: -0.06, zone: 'coast' },
      { x:  -10, y:  2.0, z: -140, width: 24, bank:  0.00, zone: 'coast' }
    ],
    downtown: [
      { x:    0, y:  0.0, z:    0, width: 25, bank:  0.00, zone: 'downtown' },
      { x:    0, y:  2.0, z:  195, width: 25, bank:  0.00, zone: 'tunnel' },
      { x:   48, y:  1.0, z:  385, width: 24, bank: -0.06, zone: 'tunnel' },
      { x:  192, y:  5.5, z:  495, width: 25, bank: -0.08, zone: 'expressway' },
      { x:  385, y: 12.5, z:  485, width: 24, bank: -0.08, zone: 'bridge' },
      { x:  528, y:  9.0, z:  335, width: 25, bank: -0.09, zone: 'downtown' },
      { x:  520, y:  3.0, z:  125, width: 24, bank: -0.06, zone: 'downtown' },
      { x:  398, y:  0.5, z:  -48, width: 23, bank:  0.08, zone: 'plaza' },
      { x:  430, y:  4.2, z: -232, width: 24, bank: -0.08, zone: 'expressway' },
      { x:  276, y:  7.8, z: -375, width: 24, bank: -0.08, zone: 'bridge' },
      { x:   88, y:  3.0, z: -355, width: 24, bank: -0.06, zone: 'downtown' },
      { x:    0, y:  0.0, z: -190, width: 25, bank:  0.00, zone: 'downtown' }
    ]
  };

  function addOrientedBox(mb, pos, right, up, forward, sx, sy, sz, color, tag = 0, uvScale = 0.08) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const p = (lx, ly, lz) => [
      pos[0] + right[0] * lx + up[0] * ly + forward[0] * lz,
      pos[1] + right[1] * lx + up[1] * ly + forward[1] * lz,
      pos[2] + right[2] * lx + up[2] * ly + forward[2] * lz
    ];
    const v000 = p(-hx, -hy, -hz), v100 = p(hx, -hy, -hz);
    const v110 = p(hx, hy, -hz),   v010 = p(-hx, hy, -hz);
    const v001 = p(-hx, -hy, hz),  v101 = p(hx, -hy, hz);
    const v111 = p(hx, hy, hz),    v011 = p(-hx, hy, hz);
    const uX = Math.max(0.5, sx * uvScale), uY = Math.max(0.5, sy * uvScale), uZ = Math.max(0.5, sz * uvScale);
    mb.addQuad(v001, v101, v111, v011, color, tag, 0, 0, uX, uY);
    mb.addQuad(v100, v000, v010, v110, color, tag, 0, 0, uX, uY);
    mb.addQuad(v101, v100, v110, v111, color, tag, 0, 0, uZ, uY);
    mb.addQuad(v000, v001, v011, v010, color, tag, 0, 0, uZ, uY);
    mb.addQuad(v011, v111, v110, v010, color, tag, 0, 0, uX, uZ);
    mb.addQuad(v000, v100, v101, v001, color, tag, 0, 0, uX, uZ);
  }

  function addLayeredTree(mb, x, y, z, rng, foliageCol) {
    // Tapered trunk + 3 conical layered boughs (no blocky cube trees!)
    mb.addCylinder(x, y + 2.4, z, 0.22, 0.44, 4.8, 7, [0.16, 0.11, 0.08], 'y', 0.0, true);
    mb.addCylinder(x, y + 5.2, z, 0.35, 2.5, 3.2, 8, foliageCol, 'y', 0.0, true);
    mb.addCylinder(x, y + 7.4, z, 0.25, 2.0, 2.8, 8, [foliageCol[0] * 1.12, foliageCol[1] * 1.12, foliageCol[2] * 1.12], 'y', 0.0, true);
    mb.addCylinder(x, y + 9.2, z, 0.08, 1.3, 2.2, 8, [foliageCol[0] * 1.24, foliageCol[1] * 1.24, foliageCol[2] * 1.24], 'y', 0.0, true);
  }

  function buildPursuitBreakerMesh(gl, type) {
    const mb = new MeshBuilder();
    const steel = [0.24, 0.26, 0.30];
    const neonAmber = [1.0, 0.65, 0.08];
    const neonRed = [1.0, 0.14, 0.18];
    const neonCyan = [0.10, 0.85, 1.0];

    if (type === 'water_tower') {
      for (const sx of [-2.4, 2.4]) {
        for (const sz of [-2.4, 2.4]) {
          mb.addBox(sx, 4.0, sz, 0.45, 8.2, 0.45, steel, 0.0);
        }
      }
      mb.addCylinder(0, 10.2, 0, 3.6, 3.6, 4.6, 18, [0.36, 0.34, 0.38], 'y', 0.0, true);
      mb.addCylinder(0, 13.4, 0, 0.25, 3.9, 2.2, 18, [0.24, 0.22, 0.26], 'y', 0.0, true);
      mb.addCylinder(0, 10.2, 0, 3.72, 3.72, 0.45, 18, neonAmber, 'y', 0.92, true);
      mb.addBox(0, 1.3, 0, 5.0, 0.55, 5.0, neonAmber, 0.94);
    } else if (type === 'gas_canopy') {
      mb.addBox(-4.5, 3.5, 0, 0.75, 7.0, 0.75, [0.78, 0.82, 0.88], 0.0);
      mb.addBox( 4.5, 3.5, 0, 0.75, 7.0, 0.75, [0.78, 0.82, 0.88], 0.0);
      mb.addBox(0, 7.2, 0, 11.8, 1.15, 6.4, [0.16, 0.18, 0.24], 0.0);
      mb.addBox(0, 7.2,  3.25, 11.4, 0.45, 0.14, neonRed, 0.95);
      mb.addBox(0, 7.2, -3.25, 11.4, 0.45, 0.14, neonRed, 0.95);
      mb.addBox(0, 6.55, 0, 9.6, 0.12, 4.8, neonCyan, 0.82);
      mb.addBox(-4.5, 1.5, 0, 1.30, 2.5, 1.30, neonAmber, 0.94);
    } else {
      mb.addBox(-6.6, 4.2, 0, 0.88, 8.4, 0.88, [0.22, 0.24, 0.28], 0.0);
      mb.addBox( 6.6, 4.2, 0, 0.88, 8.4, 0.88, [0.22, 0.24, 0.28], 0.0);
      mb.addBox(0, 8.3, 0, 15.2, 1.35, 2.2, steel, 0.0);
      mb.addBox(0, 8.3,  1.15, 13.0, 0.52, 0.14, neonAmber, 0.96);
      mb.addBox(0, 8.3, -1.15, 13.0, 0.52, 0.14, neonAmber, 0.96);
      mb.addBox(-6.6, 1.5, 0, 1.45, 2.6, 1.45, neonAmber, 0.94);
    }
    return mb.upload(gl);
  }

  function buildTrack(gl, trackId) {
    const trackDef = Data.TRACKS.find(t => t.id === trackId) || Data.TRACKS[0];
    const layout = TRACK_LAYOUTS[trackDef.id] || TRACK_LAYOUTS.rosewood;
    const spline = new ClosedSpline(layout, 26);
    const rng = MathUtil.seededRandom(trackDef.id.charCodeAt(0) * 997 + 2026);

    // 1. Mirror-Wet Normal-Mapped Asphalt Road Ribbon Mesh
    const roadMb = new MeshBuilder();
    const samples = spline.samples;
    const n = samples.length;
    for (let i = 0; i < n; i++) {
      const a = samples[i];
      const b = samples[(i + 1) % n];
      const hwA = a.width * 0.5;
      const hwB = b.width * 0.5;
      const aL = Vec3.add(a.pos, Vec3.scale(a.right, -hwA));
      const aR = Vec3.add(a.pos, Vec3.scale(a.right,  hwA));
      const bL = Vec3.add(b.pos, Vec3.scale(b.right, -hwB));
      const bR = Vec3.add(b.pos, Vec3.scale(b.right,  hwB));
      const v0 = a.s;
      const v1 = i === n - 1 ? spline.totalLength : b.s;
      const i0 = roadMb.pushVertex(aL[0], aL[1], aL[2], a.up[0], a.up[1], a.up[2], 0, v0, 1, 1, 1, 0);
      const i1 = roadMb.pushVertex(aR[0], aR[1], aR[2], a.up[0], a.up[1], a.up[2], 1, v0, 1, 1, 1, 0);
      const i2 = roadMb.pushVertex(bR[0], bR[1], bR[2], b.up[0], b.up[1], b.up[2], 1, v1, 1, 1, 1, 0);
      const i3 = roadMb.pushVertex(bL[0], bL[1], bL[2], b.up[0], b.up[1], b.up[2], 0, v1, 1, 1, 1, 0);
      roadMb.indices.push(i0, i1, i2, i0, i2, i3);
    }
    const roadMesh = roadMb.upload(gl);

    // 2. Rainy Neon Dusk City, Textured Skyscrapers, Neon Billboards, Overhead Arches & Layered Trees
    const scMb = new MeshBuilder();
    const concreteCol = [0.22, 0.24, 0.28];
    const poleCol = [0.16, 0.18, 0.22];
    const neonPalette = [
      [0.10, 0.86, 1.0], // Electric Cyan
      [1.0, 0.58, 0.10], // Rockport Amber
      [1.0, 0.16, 0.56], // Underground Magenta
      [0.55, 0.32, 1.0]  // Violet Neon
    ];

    // Dark reflective night/dusk ocean or metropolitan ground plane
    if (trackDef.theme === 'coastal') {
      scMb.addBox(260, -4.5, 80, 1900, 1.0, 1900, [0.06, 0.10, 0.18], 0.0);
    } else {
      scMb.addBox(220, -2.5, 40, 1900, 1.0, 1900, [0.06, 0.07, 0.10], 0.0);
    }

    for (let i = 0; i < n; i++) {
      const a = samples[i];
      const b = samples[(i + 1) % n];
      const hwA = a.width * 0.5 + 0.55;
      const hwB = b.width * 0.5 + 0.55;

      // Barriers + glowing apex LED corner chevrons
      for (const side of [-1, 1]) {
        const aBot = Vec3.add(a.pos, Vec3.scale(a.right, side * hwA));
        const bBot = Vec3.add(b.pos, Vec3.scale(b.right, side * hwB));
        const aTop = [aBot[0], aBot[1] + 1.18, aBot[2]];
        const bTop = [bBot[0], bBot[1] + 1.18, bBot[2]];
        const isSharpCorner = Math.abs(a.curvature) > 0.0045 && (i % 3 === 0);
        const wallCol = isSharpCorner ? [1.0, 0.62, 0.08] : concreteCol;
        const wallTag = isSharpCorner ? 0.90 : 0.0;
        if (side === 1) scMb.addQuad(aBot, bBot, bTop, aTop, wallCol, wallTag, 0, 0, 1, 1, true);
        else scMb.addQuad(bBot, aBot, aTop, bTop, wallCol, wallTag, 0, 0, 1, 1, true);

        if (a.pos[1] > 1.5 || b.pos[1] > 1.5) {
          const aLow = [aBot[0], aBot[1] - 14, aBot[2]];
          const bLow = [bBot[0], bBot[1] - 14, bBot[2]];
          scMb.addQuad(aLow, bLow, bBot, aBot, [0.14, 0.15, 0.19], 0.0, 0, 0, 1, 1, true);
        }
      }

      // Alternating warm sodium & cool cyan LED highway streetlights
      if (i % 5 === 0 && a.zone !== 'tunnel') {
        const side = (i % 10 === 0) ? 1 : -1;
        const base = Vec3.add(a.pos, Vec3.scale(a.right, side * (a.width * 0.5 + 1.3)));
        addOrientedBox(scMb, [base[0], base[1] + 4.8, base[2]], a.right, [0, 1, 0], a.tangent, 0.22, 9.6, 0.22, poleCol, 0.0);
        const armPos = Vec3.add([base[0], base[1] + 9.4, base[2]], Vec3.scale(a.right, -side * 2.2));
        addOrientedBox(scMb, armPos, a.right, [0, 1, 0], a.tangent, 4.4, 0.16, 0.22, poleCol, 0.0);
        const lampPos = Vec3.add([base[0], base[1] + 9.15, base[2]], Vec3.scale(a.right, -side * 3.9));
        const lampCol = (i % 10 === 0) ? [1.0, 0.72, 0.32] : [0.55, 0.88, 1.0];
        addOrientedBox(scMb, lampPos, a.right, [0, 1, 0], a.tangent, 1.1, 0.20, 0.55, lampCol, 0.96);
      }

      // Periodic Neon Highway Overhead Arch Gantries (iconic Asphalt / NFS Underground visual!)
      if (i > 12 && i % 44 === 0 && a.zone !== 'tunnel') {
        const hw = a.width * 0.5 + 1.4;
        const pL = Vec3.add(a.pos, Vec3.scale(a.right, -hw));
        const pR = Vec3.add(a.pos, Vec3.scale(a.right,  hw));
        const neonCol = neonPalette[(i / 44) % neonPalette.length];
        addOrientedBox(scMb, [pL[0], pL[1] + 4.5, pL[2]], a.right, [0, 1, 0], a.tangent, 0.9, 9.2, 0.9, poleCol, 0.0);
        addOrientedBox(scMb, [pR[0], pR[1] + 4.5, pR[2]], a.right, [0, 1, 0], a.tangent, 0.9, 9.2, 0.9, poleCol, 0.0);
        addOrientedBox(scMb, [a.pos[0], a.pos[1] + 9.2, a.pos[2]], a.right, [0, 1, 0], a.tangent, a.width + 3.4, 1.5, 1.1, [0.10, 0.12, 0.16], 0.0);
        addOrientedBox(scMb, [a.pos[0], a.pos[1] + 9.2, a.pos[2]], a.right, [0, 1, 0], a.tangent, a.width * 0.86, 0.52, 1.32, neonCol, 0.96);
      }

      // Illuminated Neon Highway Tunnel
      if (a.zone === 'tunnel' && i % 2 === 0) {
        const halfW = a.width * 0.5 + 1.0;
        const leftWall = Vec3.add(a.pos, Vec3.scale(a.right, -halfW));
        const rightWall = Vec3.add(a.pos, Vec3.scale(a.right,  halfW));
        addOrientedBox(scMb, [leftWall[0], leftWall[1] + 4.5, leftWall[2]], a.right, [0, 1, 0], a.tangent, 1.4, 9.0, 15.0, [0.14, 0.15, 0.19], 0.0);
        addOrientedBox(scMb, [rightWall[0], rightWall[1] + 4.5, rightWall[2]], a.right, [0, 1, 0], a.tangent, 1.4, 9.0, 15.0, [0.14, 0.15, 0.19], 0.0);
        addOrientedBox(scMb, [a.pos[0], a.pos[1] + 9.2, a.pos[2]], a.right, [0, 1, 0], a.tangent, a.width + 3.6, 1.2, 15.0, [0.10, 0.12, 0.16], 0.0);
        addOrientedBox(scMb, [a.pos[0], a.pos[1] + 8.45, a.pos[2]], a.right, [0, 1, 0], a.tangent, 6.2, 0.24, 3.4, [1.0, 0.68, 0.26], 0.96);
        addOrientedBox(scMb, [leftWall[0], leftWall[1] + 2.2, leftWall[2]], a.right, [0, 1, 0], a.tangent, 1.55, 0.18, 6.0, [0.10, 0.85, 1.0], 0.88);
        addOrientedBox(scMb, [rightWall[0], rightWall[1] + 2.2, rightWall[2]], a.right, [0, 1, 0], a.tangent, 1.55, 0.18, 6.0, [0.10, 0.85, 1.0], 0.88);
      }

      // Rich Textured Skyscrapers, Neon Billboards, Industrial Towers & Layered Trees!
      if (i % 4 === 2 && a.zone !== 'tunnel') {
        for (const side of [-1, 1]) {
          if (trackDef.theme === 'coastal' && side === 1 && rng() > 0.24) continue;

          const distOut = a.width * 0.5 + 9.5 + rng() * 18;
          const bPos = Vec3.add(a.pos, Vec3.scale(a.right, side * distOut));

          // Occasional Glowing Roadside Neon Billboard right near the shoulder!
          if (rng() < 0.14) {
            const bbPos = Vec3.add(a.pos, Vec3.scale(a.right, side * (a.width * 0.5 + 5.2)));
            const neonCol = neonPalette[Math.floor(rng() * neonPalette.length)];
            addOrientedBox(scMb, [bbPos[0], bbPos[1] + 3.8, bbPos[2]], a.right, [0, 1, 0], a.tangent, 0.55, 7.6, 0.55, poleCol, 0.0);
            addOrientedBox(scMb, [bbPos[0], bbPos[1] + 7.4, bbPos[2]], a.right, [0, 1, 0], a.tangent, 1.0, 3.6, 9.6, [0.09, 0.10, 0.14], 0.0);
            addOrientedBox(scMb, [bbPos[0], bbPos[1] + 7.4, bbPos[2]], a.right, [0, 1, 0], a.tangent, 1.15, 2.7, 8.6, neonCol, 0.92);
            continue;
          }

          if (trackDef.theme === 'downtown') {
            const bw = 13 + rng() * 14;
            const bd = 13 + rng() * 14;
            const bh = 28 + rng() * 64;
            // Textured Glass Skyscraper Facade (tag = 0.40 samples uCityTex with illuminated windows!)
            addOrientedBox(scMb, [bPos[0], bPos[1] + bh * 0.5 - 3, bPos[2]], a.right, [0, 1, 0], a.tangent, bw, bh, bd, [0.85, 0.90, 1.0], 0.40, 0.065);
            // Rooftop Neon Crown Strip!
            const crownCol = neonPalette[Math.floor(rng() * neonPalette.length)];
            addOrientedBox(scMb, [bPos[0], bPos[1] + bh - 3.6, bPos[2]], a.right, [0, 1, 0], a.tangent, bw + 0.45, 0.85, bd + 0.45, crownCol, 0.94);
          } else if (trackDef.theme === 'industrial') {
            if (rng() < 0.30) {
              const leafCol = rng() > 0.5 ? [0.42, 0.22, 0.10] : [0.16, 0.26, 0.18];
              addLayeredTree(scMb, bPos[0], bPos[1] - 1.5, bPos[2], rng, leafCol);
            } else {
              const bw = 14 + rng() * 12;
              const bd = 14 + rng() * 14;
              const bh = 14 + rng() * 20;
              addOrientedBox(scMb, [bPos[0], bPos[1] + bh * 0.5 - 2, bPos[2]], a.right, [0, 1, 0], a.tangent, bw, bh, bd, [0.78, 0.72, 0.68], 0.40, 0.075);
              addOrientedBox(scMb, [bPos[0], bPos[1] + bh - 2.4, bPos[2]], a.right, [0, 1, 0], a.tangent, bw + 0.3, 0.65, bd + 0.3, rng() > 0.5 ? [1.0, 0.60, 0.12] : [0.12, 0.82, 1.0], 0.90);
              if (rng() < 0.32) {
                scMb.addCylinder(bPos[0], bPos[1] + bh + 9, bPos[2], 1.1, 1.8, 20, 10, [0.24, 0.24, 0.28], 'y', 0.0, true);
                scMb.addCylinder(bPos[0], bPos[1] + bh + 18, bPos[2], 1.24, 1.24, 1.3, 10, [1.0, 0.18, 0.12], 'y', 0.95, true);
              }
            }
          } else {
            if (side === -1) {
              if (rng() < 0.35) {
                addLayeredTree(scMb, bPos[0], bPos[1] - 1.0, bPos[2], rng, [0.12, 0.28, 0.22]);
              } else {
                const cw = 18 + rng() * 16;
                const ch = 18 + rng() * 34;
                addOrientedBox(scMb, [bPos[0], bPos[1] + ch * 0.4 - 4, bPos[2]], a.right, [0, 1, 0], a.tangent, cw, ch, cw * 0.9, [0.24, 0.22, 0.28], 0.0);
              }
            } else {
              // Illuminated Coastal Resort Tower / Pier Beacon
              const bh = 12 + rng() * 18;
              addOrientedBox(scMb, [bPos[0], bPos[1] + bh * 0.5 - 3, bPos[2]], a.right, [0, 1, 0], a.tangent, 9, bh, 9, [0.82, 0.88, 1.0], 0.40, 0.08);
              addOrientedBox(scMb, [bPos[0], bPos[1] + bh - 3.2, bPos[2]], a.right, [0, 1, 0], a.tangent, 9.4, 0.7, 9.4, [0.12, 0.88, 1.0], 0.94);
            }
          }
        }
      }
    }

    // Start/Finish Neon Start Gantry at s = 0
    const s0 = spline.sample(0);
    const hw0 = s0.width * 0.5 + 1.3;
    const pL = Vec3.add(s0.pos, Vec3.scale(s0.right, -hw0));
    const pR = Vec3.add(s0.pos, Vec3.scale(s0.right,  hw0));
    addOrientedBox(scMb, [pL[0], pL[1] + 4.9, pL[2]], s0.right, [0, 1, 0], s0.tangent, 1.2, 9.8, 1.4, [0.14, 0.16, 0.20], 0.0);
    addOrientedBox(scMb, [pR[0], pR[1] + 4.9, pR[2]], s0.right, [0, 1, 0], s0.tangent, 1.2, 9.8, 1.4, [0.14, 0.16, 0.20], 0.0);
    addOrientedBox(scMb, [s0.pos[0], s0.pos[1] + 9.5, s0.pos[2]], s0.right, [0, 1, 0], s0.tangent, s0.width + 4.0, 2.0, 1.8, [0.09, 0.11, 0.16], 0.0);
    addOrientedBox(scMb, [s0.pos[0], s0.pos[1] + 9.8, s0.pos[2]], s0.right, [0, 1, 0], s0.tangent, s0.width * 0.88, 0.52, 2.05, [1.0, 0.62, 0.10], 0.98);
    addOrientedBox(scMb, [s0.pos[0], s0.pos[1] + 9.0, s0.pos[2]], s0.right, [0, 1, 0], s0.tangent, s0.width * 0.88, 0.35, 2.05, [0.10, 0.88, 1.0], 0.96);

    // Jump Ramps with Glowing Cyan Boost Strips
    const rampFractions = [0.17, 0.48, 0.79];
    const ramps = [];
    rampFractions.forEach(f => {
      const sVal = spline.totalLength * f;
      const sp = spline.sample(sVal);
      const lat = (f === 0.48 ? -3.8 : 3.8);
      const rPos = Vec3.add(sp.pos, Vec3.scale(sp.right, lat));
      const rampW = 5.6, rampLen = 14.0, rampH = 2.2;
      const q0 = Vec3.add(Vec3.add(rPos, Vec3.scale(sp.right, -rampW * 0.5)), Vec3.scale(sp.tangent, -rampLen * 0.5));
      const q1 = Vec3.add(Vec3.add(rPos, Vec3.scale(sp.right,  rampW * 0.5)), Vec3.scale(sp.tangent, -rampLen * 0.5));
      const q2 = Vec3.add(Vec3.add(Vec3.add(rPos, Vec3.scale(sp.right,  rampW * 0.5)), Vec3.scale(sp.tangent,  rampLen * 0.5)), [0, rampH, 0]);
      const q3 = Vec3.add(Vec3.add(Vec3.add(rPos, Vec3.scale(sp.right, -rampW * 0.5)), Vec3.scale(sp.tangent,  rampLen * 0.5)), [0, rampH, 0]);
      scMb.addQuad(q0, q1, q2, q3, [0.16, 0.18, 0.24], 0.0, 0, 0, 1, 1, true);
      const b0 = Vec3.add(Vec3.add(rPos, Vec3.scale(sp.right, -1.3)), Vec3.scale(sp.tangent, -rampLen * 0.46));
      const b1 = Vec3.add(Vec3.add(rPos, Vec3.scale(sp.right,  1.3)), Vec3.scale(sp.tangent, -rampLen * 0.46));
      const b2 = Vec3.add(Vec3.add(Vec3.add(rPos, Vec3.scale(sp.right,  1.3)), Vec3.scale(sp.tangent,  rampLen * 0.48)), [0, rampH + 0.07, 0]);
      const b3 = Vec3.add(Vec3.add(Vec3.add(rPos, Vec3.scale(sp.right, -1.3)), Vec3.scale(sp.tangent,  rampLen * 0.48)), [0, rampH + 0.07, 0]);
      scMb.addQuad(b0, b1, b2, b3, [0.08, 0.88, 1.0], 0.96, 0, 0, 1, 1, true);
      ramps.push({ s: sVal, pos: rPos, lateral: lat, width: rampW, length: rampLen, height: rampH });
    });

    // Hiding Spots (2 glowing emerald Cooldown pull-off zones)
    const hidingSpots = [];
    [0.34, 0.72].forEach(f => {
      const sVal = spline.totalLength * f;
      const sp = spline.sample(sVal);
      const lat = sp.width * 0.34;
      const hPos = Vec3.add(sp.pos, Vec3.scale(sp.right, lat));
      addOrientedBox(scMb, [hPos[0], hPos[1] + 0.07, hPos[2]], sp.right, sp.up, sp.tangent, 6.4, 0.10, 13.5, [0.06, 0.95, 0.65], 0.92);
      hidingSpots.push({ s: sVal, pos: hPos, lateral: lat, radius: 9.2 });
    });

    const sceneryMesh = scMb.upload(gl);

    const breakerTypes = ['gas_canopy', 'water_tower', 'gantry'];
    const breakerFracs = [0.24, 0.56, 0.86];
    const breakerMeshes = {
      gas_canopy: buildPursuitBreakerMesh(gl, 'gas_canopy'),
      water_tower: buildPursuitBreakerMesh(gl, 'water_tower'),
      gantry: buildPursuitBreakerMesh(gl, 'gantry')
    };

    const pursuitBreakers = breakerFracs.map((f, idx) => {
      const sVal = spline.totalLength * f;
      const sp = spline.sample(sVal);
      const type = breakerTypes[idx % breakerTypes.length];
      const lat = type === 'gantry' ? 0 : (idx % 2 === 0 ? -4.5 : 4.5);
      const pos = Vec3.add(sp.pos, Vec3.scale(sp.right, lat));
      return {
        id: idx, type, s: sVal, pos, yaw: sp.yaw, lateral: lat,
        mesh: breakerMeshes[type], triggered: false, collapseTime: 0, respawnTimer: 0
      };
    });

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    samples.forEach(sp => {
      if (sp.pos[0] < minX) minX = sp.pos[0];
      if (sp.pos[0] > maxX) maxX = sp.pos[0];
      if (sp.pos[2] < minZ) minZ = sp.pos[2];
      if (sp.pos[2] > maxZ) maxZ = sp.pos[2];
    });
    const span = Math.max(maxX - minX, maxZ - minZ) || 1;
    const mapBounds = {
      minX, minZ, span,
      padX: (span - (maxX - minX)) * 0.5,
      padZ: (span - (maxZ - minZ)) * 0.5
    };

    return {
      def: trackDef, spline, roadMesh, sceneryMesh, breakerMeshes,
      ramps, hidingSpots, pursuitBreakers, mapBounds,
      dispose() {
        roadMesh.dispose();
        sceneryMesh.dispose();
        Object.values(breakerMeshes).forEach(m => m.dispose());
      }
    };
  }

  MW.TrackGen = { buildTrack };
})(window.MW);
