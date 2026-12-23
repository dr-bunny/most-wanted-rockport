window.MW = window.MW || {};

(function (MW) {
  'use strict';

  const { Mat4, Vec3, MathUtil } = MW;

  // High-detail MeshBuilder supporting smooth-shaded Bezier lofts + crisp mechanical details
  // Interleaved layout: pos(3), norm(3), uv(2), color(4: r, g, b, matTag)
  // matTag convention:
  //   0.00      -> standard non-painted material (carbon/chrome/tire/interior/concrete)
  //   0.25      -> car metallic clearcoat body paint (receives uPaintTint + uLiveryTex)
  //   0.40      -> textured city facade / billboard (samples uAlbedoMap + uNormalMap)
  //   0.55..1.0 -> pure emissive neon/headlight/taillight/strobe (blooms!)
  class MeshBuilder {
    constructor() {
      this.verts = [];
      this.indices = [];
      this.vCount = 0;
    }

    pushVertex(x, y, z, nx, ny, nz, u, v, r, g, b, tag = 0) {
      this.verts.push(x, y, z, nx, ny, nz, u, v, r, g, b, tag);
      return this.vCount++;
    }

    addTri(a, b, c) {
      this.indices.push(a, b, c);
    }

    addQuad(p0, p1, p2, p3, color, tag = 0, u0 = 0, v0 = 0, u1 = 1, v1 = 1, doubleSided = false) {
      const e1 = Vec3.sub(p1, p0);
      const e2 = Vec3.sub(p2, p0);
      const n = Vec3.normalize(Vec3.cross(e1, e2));
      const r = color[0], g = color[1], b = color[2];
      const i0 = this.pushVertex(p0[0], p0[1], p0[2], n[0], n[1], n[2], u0, v0, r, g, b, tag);
      const i1 = this.pushVertex(p1[0], p1[1], p1[2], n[0], n[1], n[2], u1, v0, r, g, b, tag);
      const i2 = this.pushVertex(p2[0], p2[1], p2[2], n[0], n[1], n[2], u1, v1, r, g, b, tag);
      const i3 = this.pushVertex(p3[0], p3[1], p3[2], n[0], n[1], n[2], u0, v1, r, g, b, tag);
      this.indices.push(i0, i1, i2, i0, i2, i3);
      if (doubleSided) {
        const j0 = this.pushVertex(p0[0], p0[1], p0[2], -n[0], -n[1], -n[2], u0, v0, r, g, b, tag);
        const j1 = this.pushVertex(p1[0], p1[1], p1[2], -n[0], -n[1], -n[2], u1, v0, r, g, b, tag);
        const j2 = this.pushVertex(p2[0], p2[1], p2[2], -n[0], -n[1], -n[2], u1, v1, r, g, b, tag);
        const j3 = this.pushVertex(p3[0], p3[1], p3[2], -n[0], -n[1], -n[2], u0, v1, r, g, b, tag);
        this.indices.push(j0, j2, j1, j0, j3, j2);
      }
    }

    // Smooth-shaded loft across an array of cross-section rings:
    // rings[i] = array of { pos:[x,y,z], u, v } with identical length per ring.
    // Computes smooth averaged normals across adjacent quads for liquid-smooth curved car bodywork!
    addSmoothLoft(rings, color, tag = 0.25, closedLoop = false, flipWinding = false) {
      const rCount = rings.length;
      if (rCount < 2) return;
      const pCount = rings[0].length;
      const baseIdx = this.vCount;
      const accumN = [];
      for (let i = 0; i < rCount * pCount; i++) accumN.push([0, 0, 0]);

      const tris = [];
      const maxJ = closedLoop ? pCount : pCount - 1;
      for (let i = 0; i < rCount - 1; i++) {
        for (let j = 0; j < maxJ; j++) {
          const jNext = (j + 1) % pCount;
          const a = i * pCount + j;
          const b = i * pCount + jNext;
          const c = (i + 1) * pCount + jNext;
          const d = (i + 1) * pCount + j;

          const pa = rings[i][j].pos;
          const pb = rings[i][jNext].pos;
          const pc = rings[i + 1][jNext].pos;
          const pd = rings[i + 1][j].pos;

          let n1, n2;
          if (!flipWinding) {
            n1 = Vec3.cross(Vec3.sub(pb, pa), Vec3.sub(pc, pa));
            n2 = Vec3.cross(Vec3.sub(pc, pa), Vec3.sub(pd, pa));
            tris.push([a, b, c], [a, c, d]);
          } else {
            n1 = Vec3.cross(Vec3.sub(pc, pa), Vec3.sub(pb, pa));
            n2 = Vec3.cross(Vec3.sub(pd, pa), Vec3.sub(pc, pa));
            tris.push([a, c, b], [a, d, c]);
          }
          for (const idx of [a, b, c]) {
            accumN[idx][0] += n1[0]; accumN[idx][1] += n1[1]; accumN[idx][2] += n1[2];
          }
          for (const idx of [a, c, d]) {
            accumN[idx][0] += n2[0]; accumN[idx][1] += n2[1]; accumN[idx][2] += n2[2];
          }
        }
      }

      for (let i = 0; i < rCount; i++) {
        for (let j = 0; j < pCount; j++) {
          const idx = i * pCount + j;
          const pt = rings[i][j];
          const n = Vec3.normalize(accumN[idx]);
          this.pushVertex(
            pt.pos[0], pt.pos[1], pt.pos[2],
            n[0], n[1], n[2],
            pt.u ?? (j / Math.max(1, pCount - 1)),
            pt.v ?? (i / Math.max(1, rCount - 1)),
            color[0], color[1], color[2], tag
          );
        }
      }

      for (let t = 0; t < tris.length; t++) {
        const tri = tris[t];
        this.indices.push(baseIdx + tri[0], baseIdx + tri[1], baseIdx + tri[2]);
      }
    }

    addBox(cx, cy, cz, sx, sy, sz, color, tag = 0, rotX = 0, rotY = 0, rotZ = 0, uvScale = 1) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const m = Mat4.fromTRS(Mat4.create(), [cx, cy, cz], rotY, rotX, rotZ);
      const xf = (x, y, z) => [
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14]
      ];
      const v000 = xf(-hx, -hy, -hz), v100 = xf(hx, -hy, -hz);
      const v110 = xf(hx, hy, -hz),  v010 = xf(-hx, hy, -hz);
      const v001 = xf(-hx, -hy, hz), v101 = xf(hx, -hy, hz);
      const v111 = xf(hx, hy, hz),   v011 = xf(-hx, hy, hz);
      const uX = Math.max(1, sx * uvScale), uY = Math.max(1, sy * uvScale), uZ = Math.max(1, sz * uvScale);
      this.addQuad(v001, v101, v111, v011, color, tag, 0, 0, uX, uY);
      this.addQuad(v100, v000, v010, v110, color, tag, 0, 0, uX, uY);
      this.addQuad(v101, v100, v110, v111, color, tag, 0, 0, uZ, uY);
      this.addQuad(v000, v001, v011, v010, color, tag, 0, 0, uZ, uY);
      this.addQuad(v011, v111, v110, v010, color, tag, 0, 0, uX, uZ);
      this.addQuad(v000, v100, v101, v001, color, tag, 0, 0, uX, uZ);
    }

    addCylinder(cx, cy, cz, rTop, rBot, height, segs, color, axis = 'y', tag = 0, smooth = true) {
      const half = height * 0.5;
      const ringBot = [], ringTop = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const u = i / segs;
        if (axis === 'x') {
          ringTop.push({ pos: [cx + half, cy + ca * rTop, cz + sa * rTop], u, v: 1 });
          ringBot.push({ pos: [cx - half, cy + ca * rBot, cz + sa * rBot], u, v: 0 });
        } else if (axis === 'z') {
          ringTop.push({ pos: [cx + ca * rTop, cy + sa * rTop, cz + half], u, v: 1 });
          ringBot.push({ pos: [cx + ca * rBot, cy + sa * rBot, cz - half], u, v: 0 });
        } else {
          ringTop.push({ pos: [cx + ca * rTop, cy + half, cz + sa * rTop], u, v: 1 });
          ringBot.push({ pos: [cx + ca * rBot, cy - half, cz + sa * rBot], u, v: 0 });
        }
      }
      if (smooth) {
        this.addSmoothLoft([ringBot, ringTop], color, tag, false, false);
      } else {
        for (let i = 0; i < segs; i++) {
          this.addQuad(ringBot[i].pos, ringBot[i + 1].pos, ringTop[i + 1].pos, ringTop[i].pos, color, tag);
        }
      }
      const cTop = axis === 'x' ? [cx + half, cy, cz] : (axis === 'z' ? [cx, cy, cz + half] : [cx, cy + half, cz]);
      const cBot = axis === 'x' ? [cx - half, cy, cz] : (axis === 'z' ? [cx, cy, cz - half] : [cx, cy - half, cz]);
      const nTop = axis === 'x' ? [1, 0, 0] : (axis === 'z' ? [0, 0, 1] : [0, 1, 0]);
      const nBot = [-nTop[0], -nTop[1], -nTop[2]];
      const ctIdx = this.pushVertex(cTop[0], cTop[1], cTop[2], nTop[0], nTop[1], nTop[2], 0.5, 0.5, color[0], color[1], color[2], tag);
      const cbIdx = this.pushVertex(cBot[0], cBot[1], cBot[2], nBot[0], nBot[1], nBot[2], 0.5, 0.5, color[0], color[1], color[2], tag);
      for (let i = 0; i < segs; i++) {
        const pt0 = ringTop[i].pos, pt1 = ringTop[i + 1].pos;
        const pb0 = ringBot[i].pos, pb1 = ringBot[i + 1].pos;
        const t0 = this.pushVertex(pt0[0], pt0[1], pt0[2], nTop[0], nTop[1], nTop[2], 0, 0, color[0], color[1], color[2], tag);
        const t1 = this.pushVertex(pt1[0], pt1[1], pt1[2], nTop[0], nTop[1], nTop[2], 0, 0, color[0], color[1], color[2], tag);
        this.indices.push(ctIdx, t1, t0);
        const b0 = this.pushVertex(pb0[0], pb0[1], pb0[2], nBot[0], nBot[1], nBot[2], 0, 0, color[0], color[1], color[2], tag);
        const b1 = this.pushVertex(pb1[0], pb1[1], pb1[2], nBot[0], nBot[1], nBot[2], 0, 0, color[0], color[1], color[2], tag);
        this.indices.push(cbIdx, b0, b1);
      }
    }

    upload(gl) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.verts), gl.STATIC_DRAW);

      const useUint32 = this.vCount > 65535;
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(
        gl.ELEMENT_ARRAY_BUFFER,
        useUint32 ? new Uint32Array(this.indices) : new Uint16Array(this.indices),
        gl.STATIC_DRAW
      );

      const stride = 12 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * 4);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 8 * 4);

      gl.bindVertexArray(null);
      return {
        vao, vbo, ibo,
        count: this.indices.length,
        indexType: useUint32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
        dispose() {
          gl.deleteVertexArray(vao);
          gl.deleteBuffer(vbo);
          gl.deleteBuffer(ibo);
        }
      };
    }
  }

  // ==================== GLSL ES 3.00 NEXT-GEN RAINY NEON DUSK SHADERS ====================

  const SKY_VS = `#version 300 es
  precision highp float;
  out vec2 vUv;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vUv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0);
  }`;

  const SKY_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;
  uniform mat4 uInvVP;
  uniform vec3 uSunDir;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform float uTime;
  uniform float uLightning;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(19.3, 11.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec4 clip = vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec4 world = uInvVP * clip;
    vec3 dir = normalize(world.xyz / world.w);
    float h = clamp(dir.y, -0.25, 1.0);

    // Rainy Neon Dusk gradient: deep indigo storm zenith -> violet-magenta dusk -> warm amber-neon city horizon
    vec3 col = mix(uSkyHorizon, uSkyMid, smoothstep(-0.02, 0.22, h));
    col = mix(col, uSkyTop, smoothstep(0.18, 0.72, h));

    // Distant twilight sunset glow breaking through storm bank
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    col += vec3(1.0, 0.42, 0.24) * pow(sunDot, 4.0) * 0.62;
    col += vec3(1.15, 0.70, 0.36) * pow(sunDot, 32.0) * 0.95;
    col += vec3(1.4, 1.05, 0.72) * smoothstep(0.997, 0.9994, sunDot) * 1.4;

    // Distant Rockport skyline silhouette + cyan/amber city light dome
    float az = atan(dir.x, dir.z);
    float cityH = 0.028 + 0.055 * step(0.45, hash(vec2(floor(az * 24.0), 1.0))) * hash(vec2(floor(az * 24.0), 3.0));
    if (dir.y > -0.02 && dir.y < cityH) {
      float win = step(0.62, hash(floor(vec2(az * 160.0, dir.y * 260.0))));
      vec3 winCol = mix(vec3(1.0, 0.68, 0.28), vec3(0.20, 0.85, 1.0), hash(floor(vec2(az * 40.0, 7.0))));
      col = mix(vec3(0.03, 0.04, 0.07), winCol * 1.25, win * 0.55);
    }

    // Layered brooding storm clouds lit from below by neon city glow & dusk sun
    if (dir.y > 0.015) {
      vec2 cloudUv = dir.xz / (dir.y + 0.14) * 1.35 + vec2(uTime * 0.018, uTime * 0.008);
      float c = fbm(cloudUv);
      float c2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.012, 0.0));
      float mask = smoothstep(0.38, 0.78, c * 0.7 + c2 * 0.3) * smoothstep(0.015, 0.18, dir.y) * (1.0 - smoothstep(0.72, 0.98, dir.y));
      vec3 underGlow = mix(vec3(0.24, 0.14, 0.32), vec3(0.95, 0.45, 0.25), pow(sunDot, 2.2));
      underGlow += vec3(0.10, 0.38, 0.58) * (1.0 - smoothstep(0.0, 0.35, dir.y)) * 0.55;
      vec3 cloudCol = mix(vec3(0.05, 0.06, 0.12), underGlow, smoothstep(0.35, 0.78, c2));
      cloudCol += vec3(0.65, 0.80, 1.0) * uLightning * smoothstep(0.45, 0.8, c);
      col = mix(col, cloudCol, mask * 0.84);
    } else if (dir.y <= -0.02) {
      col = mix(uSkyHorizon * 0.55, vec3(0.02, 0.03, 0.05), smoothstep(-0.02, -0.22, dir.y));
    }

    fragColor = vec4(col, 1.0);
  }`;

  const SHADOW_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  uniform mat4 uLightMVP;
  void main() {
    gl_Position = uLightMVP * vec4(aPos, 1.0);
  }`;

  const SHADOW_FS = `#version 300 es
  precision highp float;
  out vec4 fragColor;
  void main() { fragColor = vec4(1.0); }`;

  const PBR_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNorm;
  layout(location = 2) in vec2 aUV;
  layout(location = 3) in vec4 aColor;

  uniform mat4 uModel;
  uniform mat4 uVP;
  uniform mat4 uLightVP;

  out vec3 vWorldPos;
  out vec3 vNormal;
  out vec2 vUV;
  out vec4 vColor;
  out vec4 vShadowCoord;

  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(uModel) * aNorm);
    vUV = aUV;
    vColor = aColor;
    vShadowCoord = uLightVP * wp;
    gl_Position = uVP * wp;
  }`;

  // Next-Gen Car + City PBR Fragment Shader with 6-Face CubeMap IBL, Clearcoat, Dual-Siren & Neon Bounce
  const PBR_FS = `#version 300 es
  precision highp float;
  in vec3 vWorldPos;
  in vec3 vNormal;
  in vec2 vUV;
  in vec4 vColor;
  in vec4 vShadowCoord;
  out vec4 fragColor;

  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  uniform float uMetalness;
  uniform float uRoughness;
  uniform float uClearcoat;
  uniform float uAlpha;
  uniform vec3 uPaintTint;
  uniform float uUseLivery;
  uniform sampler2D uLiveryTex;
  uniform sampler2D uCityTex;
  uniform samplerCube uEnvCube;

  uniform float uShadowsEnabled;
  uniform sampler2D uShadowMap;
  uniform float uShadowTexel;

  uniform vec3 uSirenPos;
  uniform vec3 uSirenColor;
  uniform float uSirenPower;
  uniform vec3 uUnderglowColor;
  uniform float uEmissiveBoost;
  uniform float uWetness;

  float calcShadow(vec4 sc, float ndl) {
    if (uShadowsEnabled < 0.5) return 1.0;
    vec3 proj = sc.xyz / sc.w * 0.5 + 0.5;
    if (proj.x < 0.02 || proj.x > 0.98 || proj.y < 0.02 || proj.y > 0.98 || proj.z > 0.99) return 1.0;
    float bias = max(0.0020 * (1.0 - ndl), 0.0007);
    float sum = 0.0;
    for (int x = -1; x <= 1; x++) {
      for (int y = -1; y <= 1; y++) {
        float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * uShadowTexel).r;
        sum += (proj.z - bias <= d) ? 1.0 : 0.0;
      }
    }
    return mix(0.30, 1.0, sum / 9.0);
  }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L = normalize(uSunDir);

    vec3 baseCol = vColor.rgb;
    float tag = vColor.a;

    float isBodyPaint = step(0.15, tag) * (1.0 - step(0.35, tag));
    float isCityTex   = step(0.35, tag) * (1.0 - step(0.50, tag));
    float isEmissive  = step(0.50, tag);

    // Pure glowing emissive lights (headlights, taillights, neon trims, police strobes)
    if (isEmissive > 0.5) {
      float boost = (tag > 0.85 ? 2.8 : 1.7) * uEmissiveBoost;
      vec3 eCol = baseCol * boost;
      float dist = length(uCamPos - vWorldPos);
      float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.5));
      fragColor = vec4(mix(eCol, uFogColor, clamp(fog * 0.55, 0.0, 0.82)), uAlpha);
      return;
    }

    vec3 extraEmissive = vec3(0.0);
    if (isCityTex > 0.5) {
      vec4 ct = texture(uCityTex, vUV);
      // City facade: dark glass + warm/cyan glowing office windows encoded in bright pixels
      baseCol = mix(baseCol * 0.45, ct.rgb * baseCol, 0.88);
      float winMask = smoothstep(0.58, 0.85, max(ct.r, max(ct.g, ct.b)));
      extraEmissive = ct.rgb * winMask * 1.45;
    }

    if (isBodyPaint > 0.5) {
      baseCol *= uPaintTint;
      if (uUseLivery > 0.5) {
        vec4 liv = texture(uLiveryTex, vUV);
        baseCol = mix(baseCol, liv.rgb, liv.a);
      }
    }

    float metal = mix(uMetalness * 0.4, uMetalness, isBodyPaint);
    // Rain-slicked clearcoat makes everything slightly glossier!
    float rough = mix(max(uRoughness, isCityTex > 0.5 ? 0.24 : 0.36), max(0.07, uRoughness * (1.0 - uWetness * 0.25)), isBodyPaint);
    float cc = max(uClearcoat * isBodyPaint, isCityTex > 0.5 ? 0.55 : 0.0);

    float NdotL = max(dot(N, L), 0.0);
    float NdotV = max(dot(N, V), 0.001);
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float HdotV = max(dot(H, V), 0.0);
    float shadow = calcShadow(vShadowCoord, NdotL);

    // Metallic PBR Cook-Torrance GGX
    vec3 F0 = mix(vec3(0.045), baseCol, metal);
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - HdotV, 5.0);
    float a = rough * rough;
    float a2 = a * a;
    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
    float D = a2 / (3.14159 * denom * denom + 1e-4);
    float k = (rough + 1.0) * (rough + 1.0) * 0.125;
    float G = (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));
    vec3 spec = (D * G * F) / (4.0 * NdotV * NdotL + 0.001);

    // Liquid-glass Rainy Clearcoat specular lobe
    float ccSpec = 0.0;
    if (cc > 0.05) {
      float ca2 = 0.0038;
      float cden = NdotH * NdotH * (ca2 - 1.0) + 1.0;
      float cD = ca2 / (3.14159 * cden * cden + 1e-4);
      ccSpec = cD * (0.24 * pow(1.0 - NdotV, 1.4) + 0.08) * cc;
    }

    vec3 kD = (1.0 - F) * (1.0 - metal);
    vec3 direct = (kD * baseCol / 3.14159 + spec + vec3(ccSpec)) * uSunColor * NdotL * shadow;

    // 6-Face CubeMap Environment Reflection (gives genuine Asphalt/NFS liquid paint reflections!)
    vec3 R = reflect(-V, N);
    vec3 envRefl = texture(uEnvCube, R).rgb;
    vec3 envDiff = texture(uEnvCube, N).rgb;

    vec3 fresnelV = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - NdotV, 4.5);
    vec3 ambient = baseCol * (envDiff * 0.55 + vec3(0.05, 0.06, 0.10)) * (1.0 - metal * 0.72);
    vec3 ibl = envRefl * (fresnelV * (1.15 - rough * 0.55) + vec3(cc * (0.14 + 0.62 * pow(1.0 - NdotV, 2.8))));

    // Neon rim silhouette edge highlight (makes cars pop dramatically against rainy night/dusk)
    float rim = pow(1.0 - NdotV, 3.0) * smoothstep(-0.2, 0.7, N.y);
    vec3 rimCol = mix(vec3(0.18, 0.72, 1.0), vec3(1.0, 0.52, 0.18), clamp(R.x * 0.5 + 0.5, 0.0, 1.0));
    vec3 col = direct + ambient + ibl + rimCol * rim * (0.16 + isBodyPaint * 0.24) + extraEmissive;

    // Dynamic Police Red/Blue Strobe Reflection across wet bodywork
    if (uSirenPower > 0.01) {
      vec3 toSiren = uSirenPos - vWorldPos;
      float d2 = dot(toSiren, toSiren) + 10.0;
      float att = uSirenPower * 65.0 / d2;
      vec3 sL = normalize(toSiren);
      float sNdL = max(dot(N, sL), 0.0);
      vec3 sH = normalize(sL + V);
      float sSpec = pow(max(dot(N, sH), 0.0), 48.0);
      col += uSirenColor * att * (baseCol * sNdL * 0.45 + vec3(sSpec * (0.55 + cc * 1.4)));
    }

    // Underglow bounce on lower sills & fenders
    if (length(uUnderglowColor) > 0.01 && vWorldPos.y < 1.25) {
      col += uUnderglowColor * max(0.0, -N.y * 0.7 + 0.35) * 0.35;
    }

    // Translucent Glass Cabin Fresnel opacity (more mirror-like at grazing angles, see-through straight on!)
    float outAlpha = uAlpha;
    if (uAlpha < 0.99) {
      float glassF = 0.28 + 0.68 * pow(1.0 - NdotV, 2.6);
      col = mix(col * 0.4, envRefl * 1.35 + vec3(ccSpec * 1.5), glassF);
      outAlpha = clamp(uAlpha + glassF * 0.42, 0.32, 0.95);
    }

    float dist = length(uCamPos - vWorldPos);
    float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.5));
    col = mix(col, uFogColor, clamp(fog, 0.0, 0.92));

    fragColor = vec4(col, outAlpha);
  }`;

  // Next-Gen Mirror-Wet Normal-Mapped & Puddle-Reflective Asphalt Shader
  const ROAD_FS = `#version 300 es
  precision highp float;
  in vec3 vWorldPos;
  in vec3 vNormal;
  in vec2 vUV;
  in vec4 vColor;
  in vec4 vShadowCoord;
  out vec4 fragColor;

  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uWetness;
  uniform float uTime;

  uniform sampler2D uRoadAlbedo;
  uniform sampler2D uRoadNormal;
  uniform sampler2D uRoadRough;
  uniform samplerCube uEnvCube;

  uniform float uShadowsEnabled;
  uniform sampler2D uShadowMap;
  uniform float uShadowTexel;

  uniform vec3 uSirenPos;
  uniform vec3 uSirenColor;
  uniform float uSirenPower;

  uniform vec3 uPlayerPos;
  uniform vec3 uPlayerFwd;
  uniform vec3 uUnderglowColor;

  float calcShadow(vec4 sc, float ndl) {
    if (uShadowsEnabled < 0.5) return 1.0;
    vec3 proj = sc.xyz / sc.w * 0.5 + 0.5;
    if (proj.x < 0.02 || proj.x > 0.98 || proj.y < 0.02 || proj.y > 0.98 || proj.z > 0.99) return 1.0;
    float bias = max(0.0018 * (1.0 - ndl), 0.0006);
    float sum = 0.0;
    for (int x = -1; x <= 1; x++) {
      for (int y = -1; y <= 1; y++) {
        float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * uShadowTexel).r;
        sum += (proj.z - bias <= d) ? 1.0 : 0.0;
      }
    }
    return mix(0.24, 1.0, sum / 9.0);
  }

  void main() {
    vec3 baseN = normalize(vNormal);
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L = normalize(uSunDir);

    float u = vUV.x; // 0..1 across width
    float v = vUV.y; // meters along track
    vec2 tileUv = vec2(u * 3.0, v * 0.14);
    vec2 macroUv = vec2(u * 0.85, v * 0.025);

    vec3 tarmacTex = texture(uRoadAlbedo, tileUv).rgb;
    vec3 nMap = texture(uRoadNormal, tileUv).rgb * 2.0 - 1.0;
    vec3 rMap = texture(uRoadRough, macroUv).rgb;

    // Animated tiny raindrop ripples inside mirror puddles!
    float puddle = smoothstep(0.34, 0.68, rMap.r) * uWetness;
    float ripple = sin(vWorldPos.x * 16.0 + uTime * 9.0) * cos(vWorldPos.z * 16.0 - uTime * 7.5) * 0.015 * puddle;

    // Flatten asphalt micro-normal inside puddles so reflections are razor-sharp
    vec3 N = normalize(baseN + vec3(nMap.x * (1.0 - puddle * 0.88) * 0.32 + ripple, 0.0, nMap.y * (1.0 - puddle * 0.88) * 0.32 - ripple));

    // Tire track darkening + wet tarmac darkening
    float tireTrack = exp(-pow((abs(u - 0.5) - 0.23) * 10.0, 2.0)) * 0.20;
    vec3 asphalt = tarmacTex * (0.28 - tireTrack * 0.12) * mix(1.0, 0.46, puddle);

    // Crisp road markings: double amber center, dashed lanes, edge lines, red/white curbs, checkered start
    float centerDist = abs(u - 0.5);
    float doubleYellow = smoothstep(0.008, 0.003, abs(centerDist - 0.011));
    float dash = step(0.42, fract(v * 0.085));
    float laneLines = (smoothstep(0.007, 0.0025, abs(u - 0.25)) + smoothstep(0.007, 0.0025, abs(u - 0.75))) * dash;
    float edgeLines = smoothstep(0.011, 0.004, abs(u - 0.052)) + smoothstep(0.011, 0.004, abs(u - 0.948));
    float startBand = step(0.0, v) * step(v, 5.5);
    float checker = mod(floor(u * 14.0) + floor(v * 0.75), 2.0);

    vec3 paint = asphalt;
    paint = mix(paint, vec3(1.0, 0.68, 0.14), doubleYellow * 0.90);
    paint = mix(paint, vec3(0.88, 0.92, 0.98), clamp(laneLines + edgeLines, 0.0, 1.0) * 0.82);
    paint = mix(paint, mix(vec3(0.06), vec3(0.95), checker), startBand * 0.90);

    if (u < 0.036 || u > 0.964) {
      float curb = step(0.5, fract(v * 0.22));
      paint = mix(vec3(0.90, 0.14, 0.12), vec3(0.92, 0.92, 0.94), curb);
    }

    float NdotL = max(dot(N, L), 0.0);
    float NdotV = max(dot(N, V), 0.001);
    float shadow = calcShadow(vShadowCoord, NdotL);

    vec3 H = normalize(L + V);
    float specPow = mix(36.0, 320.0, puddle);
    float spec = pow(max(dot(N, H), 0.0), specPow) * mix(0.32, 2.8, puddle);

    // Mirror-wet CubeMap reflections of Rainy Neon Dusk city + streetlights!
    vec3 R = reflect(-V, N);
    vec3 envRefl = texture(uEnvCube, R).rgb;
    float fresnel = 0.05 + 0.92 * pow(1.0 - NdotV, 3.6);

    // Periodic glowing overhead sodium/cyan streetlamp reflection pools stretched along wet asphalt
    float lampPhase = fract(v * 0.028);
    float lampPool = exp(-pow((lampPhase - 0.5) * 4.2, 2.0)) * (0.45 + puddle * 1.15);
    vec3 lampTint = mix(vec3(1.0, 0.62, 0.22), vec3(0.18, 0.80, 1.0), step(0.5, fract(v * 0.014)));

    vec3 col = paint * (uSunColor * NdotL * shadow * 0.65 + vec3(0.08, 0.10, 0.16));
    col += uSunColor * spec * shadow;
    col += lampTint * lampPool * (0.28 + pow(1.0 - NdotV, 2.0) * 0.55);
    col = mix(col, envRefl * 1.25, clamp(fresnel * (0.34 + puddle * 0.62), 0.0, 0.90));

    // Player Car High-Intensity Xenon Headlight Beams + Taillight Red Glow + Underglow Pool on Wet Asphalt
    vec3 relP = vWorldPos - uPlayerPos;
    float pDist2 = dot(relP.xz, relP.xz);
    if (pDist2 < 2400.0) {
      float pDist = sqrt(pDist2);
      vec2 pf = normalize(uPlayerFwd.xz + vec2(1e-4));
      float along = dot(relP.xz, pf);
      float side = abs(relP.x * pf.y - relP.z * pf.x);
      // Twin crisp xenon headlight pools ahead of player
      if (along > 0.5 && along < 48.0) {
        float beamW = 2.6 + along * 0.24;
        float cone = exp(-pow(side / beamW, 2.2)) * smoothstep(48.0, 2.5, along) * smoothstep(0.5, 3.2, along);
        col += vec3(0.92, 0.97, 1.15) * cone * (0.68 + puddle * 1.10);
      }
      // Glowing red taillight reflection right behind player car
      if (along < -1.0 && along > -15.0) {
        float tGlow = exp(-pow(side / 2.2, 2.0)) * smoothstep(-15.0, -2.0, along);
        col += vec3(1.15, 0.08, 0.06) * tGlow * (0.38 + puddle * 0.85);
      }
      // Underglow pool directly beneath car
      float ug = exp(-pDist2 * 0.16);
      col += uUnderglowColor * ug * (0.75 + puddle * 0.95);
    }

    // Intense Dynamic Red/Blue Police Siren Reflections sweeping across rain-drenched road!
    if (uSirenPower > 0.01) {
      vec3 toS = uSirenPos - vWorldPos;
      float d2 = dot(toS, toS) + 14.0;
      float att = uSirenPower * 135.0 / d2;
      vec3 sH = normalize(normalize(toS) + V);
      float sSpec = pow(max(dot(N, sH), 0.0), mix(22.0, 180.0, puddle));
      col += uSirenColor * att * (0.48 + sSpec * (0.95 + puddle * 2.8));
    }

    float dist = length(uCamPos - vWorldPos);
    float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.5));
    col = mix(col, uFogColor, clamp(fog, 0.0, 0.93));

    fragColor = vec4(col, 1.0);
  }`;

  // Simple Additive / Alpha Effect Shader (Contact AO, Volumetric Beams, LED Taillight Ribbons, Rain Streaks)
  const VFX_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec2 aUV;
  layout(location = 2) in vec4 aColor;
  uniform mat4 uMVP;
  out vec2 vUV;
  out vec4 vColor;
  void main() {
    vUV = aUV;
    vColor = aColor;
    gl_Position = uMVP * vec4(aPos, 1.0);
  }`;

  const VFX_FS = `#version 300 es
  precision highp float;
  in vec2 vUV;
  in vec4 vColor;
  uniform int uMode; // 0 = soft radial AO, 1 = volumetric beam, 2 = solid/ribbon
  out vec4 fragColor;
  void main() {
    if (uMode == 0) {
      vec2 d = vUV * 2.0 - 1.0;
      float r = length(d * vec2(1.05, 0.92));
      float a = smoothstep(1.0, 0.18, r) * vColor.a;
      fragColor = vec4(vColor.rgb, a);
    } else if (uMode == 1) {
      float edge = smoothstep(0.0, 0.45, vUV.x) * smoothstep(1.0, 0.55, vUV.x);
      float fade = pow(1.0 - vUV.y, 1.7) * smoothstep(0.0, 0.08, vUV.y);
      fragColor = vec4(vColor.rgb, vColor.a * edge * fade);
    } else {
      fragColor = vColor;
    }
  }`;

  const PARTICLE_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec4 aColor;
  layout(location = 2) in float aSize;
  uniform mat4 uVP;
  uniform float uPointScale;
  out vec4 vColor;
  void main() {
    vec4 clip = uVP * vec4(aPos, 1.0);
    gl_Position = clip;
    gl_PointSize = clamp((aSize * uPointScale) / max(clip.w, 0.5), 2.0, 110.0);
    vColor = aColor;
  }`;

  const PARTICLE_FS = `#version 300 es
  precision highp float;
  in vec4 vColor;
  out vec4 fragColor;
  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(c, c);
    if (r2 > 1.0) discard;
    float soft = pow(1.0 - r2, 1.8);
    fragColor = vec4(vColor.rgb, vColor.a * soft);
  }`;

  const QUAD_VS = `#version 300 es
  precision highp float;
  out vec2 vUv;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vUv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;

  const BLOOM_EXTRACT_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;
  uniform sampler2D uTex;
  void main() {
    vec3 c = texture(uTex, vUv).rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float w = smoothstep(0.60, 1.10, lum);
    fragColor = vec4(c * w, 1.0);
  }`;

  const BLUR_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;
  uniform sampler2D uTex;
  uniform vec2 uDir;
  void main() {
    vec3 sum = texture(uTex, vUv).rgb * 0.227027;
    sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
    sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
    sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
    sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
    fragColor = vec4(sum, 1.0);
  }`;

  // Final Post-Processing Composite: Camera Raindrops + Dual Bloom + ACES + Rainy Neon Dusk Grade + Speed Blur
  const COMPOSITE_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;
  uniform sampler2D uScene;
  uniform sampler2D uBloom;
  uniform float uBloomStrength;
  uniform float uNitro;
  uniform float uSpeedRatio;
  uniform float uSpeedbreaker;
  uniform float uDamageFlash;
  uniform float uTakedownFlash;
  uniform float uRainStrength;
  uniform float uTime;
  uniform vec2 uSunScreenPos;
  uniform float uSunVisible;

  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  // Animated camera lens raindrop distortion along screen periphery
  vec2 raindropOffset(vec2 uv, float t) {
    vec2 g = uv * vec2(14.0, 8.0);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float n = hash21(id);
    float dropT = fract(t * (0.22 + n * 0.18) + n);
    float yOff = 0.35 - dropT * 0.72;
    vec2 d = f - vec2((n - 0.5) * 0.45, yOff);
    float r = length(d * vec2(1.0, 0.72));
    float mask = smoothstep(0.16, 0.04, r) * smoothstep(0.0, 0.15, dropT) * (1.0 - smoothstep(0.82, 1.0, dropT));
    return d * mask * 0.16;
  }

  void main() {
    vec2 center = vec2(0.5, 0.46);
    vec2 delta = vUv - center;
    float dist = length(delta);

    // Subtle refracting camera raindrops on outer rim during Rainy Neon Dusk
    vec2 sampleUv = vUv;
    float dropHighlight = 0.0;
    if (uRainStrength > 0.05) {
      float edgeMask = smoothstep(0.24, 0.62, dist);
      vec2 ro = raindropOffset(vUv, uTime) * uRainStrength * edgeMask;
      sampleUv = clamp(vUv + ro, vec2(0.002), vec2(0.998));
      dropHighlight = length(ro) * 9.5;
    }

    // Asphalt/NFS radial speed motion blur + Nitrous RGB shockwave aberration
    float blurAmt = (uNitro * 0.022 + max(0.0, uSpeedRatio - 0.55) * 0.015) * smoothstep(0.14, 0.66, dist);
    vec3 col;
    if (blurAmt > 0.0005) {
      vec2 dir = delta * blurAmt;
      vec3 cR = (texture(uScene, sampleUv - dir * 1.3).rgb + texture(uScene, sampleUv - dir * 0.65).rgb + texture(uScene, sampleUv).rgb) * 0.3333;
      vec3 cG = (texture(uScene, sampleUv - dir * 0.95).rgb + texture(uScene, sampleUv - dir * 0.45).rgb + texture(uScene, sampleUv).rgb) * 0.3333;
      vec3 cB = (texture(uScene, sampleUv - dir * 0.50).rgb + texture(uScene, sampleUv).rgb) * 0.5;
      col = vec3(cR.r, cG.g, cB.b);
    } else {
      col = texture(uScene, sampleUv).rgb;
    }

    // Lush HDR Neon Bloom
    vec3 bloom = texture(uBloom, sampleUv).rgb;
    col += bloom * (uBloomStrength + uNitro * 0.42);
    col += vec3(0.45, 0.75, 1.0) * dropHighlight * 0.45;

    // Anamorphic dusk lens flare streak
    if (uSunVisible > 0.01) {
      float sd = length((vUv - uSunScreenPos) * vec2(1.6, 1.0));
      float streak = exp(-abs(vUv.y - uSunScreenPos.y) * 28.0) * exp(-abs(vUv.x - uSunScreenPos.x) * 3.2);
      col += vec3(1.0, 0.58, 0.28) * (exp(-sd * 4.5) * 0.22 + streak * 0.32) * uSunVisible;
    }

    // ACES Filmic Tone Mapping
    col = aces(col * 1.18);

    // Rainy Neon Dusk Filmic Grade (deep slate-blue shadows, vibrant amber & cyan mid/highlights)
    vec3 duskGrade = vec3(
      pow(col.r, 0.96) * 1.03,
      pow(col.g, 0.99) * 1.00,
      pow(col.b, 0.93) * 1.08
    );
    col = mix(col, duskGrade, 0.65);

    // Speedbreaker slow-mo desaturated teal cinema wash
    if (uSpeedbreaker > 0.01) {
      float l = dot(col, vec3(0.3, 0.59, 0.11));
      vec3 sbCol = mix(vec3(l) * vec3(0.80, 0.95, 1.15), col, 0.38);
      col = mix(col, sbCol, uSpeedbreaker * 0.88);
    }

    // Nitrous Shockwave cyan rim energy
    if (uNitro > 0.01) {
      col += vec3(0.06, 0.52, 1.0) * uNitro * smoothstep(0.34, 0.78, dist) * 0.48;
    }

    // Takedown & Damage flashes
    col += vec3(1.0, 0.72, 0.22) * uTakedownFlash * 0.42;
    col += vec3(0.96, 0.12, 0.08) * uDamageFlash * smoothstep(0.18, 0.72, dist) * 0.58;

    // Subtle cinematic vignette
    float vig = 1.0 - smoothstep(0.42, 0.98, dist) * (0.40 + uSpeedbreaker * 0.28);
    col *= vig;

    col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
    fragColor = vec4(col, 1.0);
  }`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      console.error('Shader compile error:', log);
      throw new Error('Shader compile failed: ' + log);
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      console.error('Program link error:', log);
      throw new Error('Program link failed: ' + log);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    const uniforms = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      uniforms[info.name] = gl.getUniformLocation(prog, info.name);
    }
    return { program: prog, uniforms };
  }

  const QUALITY_PRESETS = {
    low:    { dprCap: 0.80, shadowRes: 0,    bloom: false, bloomStrength: 0.0,  particles: 0.45, rainCount: 140, rainLens: 0.0 },
    medium: { dprCap: 1.05, shadowRes: 512,  bloom: true,  bloomStrength: 0.56, particles: 0.75, rainCount: 280, rainLens: 0.65 },
    high:   { dprCap: 1.40, shadowRes: 1024, bloom: true,  bloomStrength: 0.78, particles: 1.0,  rainCount: 440, rainLens: 1.0 },
    ultra:  { dprCap: 1.85, shadowRes: 2048, bloom: true,  bloomStrength: 0.92, particles: 1.40, rainCount: 560, rainLens: 1.15 }
  };

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', {
        antialias: false,
        alpha: false,
        depth: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false
      });
      if (!gl) throw new Error('WebGL2 is not supported on this device.');
      this.gl = gl;
      this.anisoExt = gl.getExtension('EXT_texture_filter_anisotropic') ||
                      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      this.maxAniso = this.anisoExt ? Math.min(8, gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 1;

      this.quality = 'high';
      this.preset = QUALITY_PRESETS.high;
      this.width = 1280;
      this.height = 720;

      // Shader Programs
      this.skyProg = createProgram(gl, SKY_VS, SKY_FS);
      this.shadowProg = createProgram(gl, SHADOW_VS, SHADOW_FS);
      this.pbrProg = createProgram(gl, PBR_VS, PBR_FS);
      this.roadProg = createProgram(gl, PBR_VS, ROAD_FS);
      this.vfxProg = createProgram(gl, VFX_VS, VFX_FS);
      this.partProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS);
      this.extractProg = createProgram(gl, QUAD_VS, BLOOM_EXTRACT_FS);
      this.blurProg = createProgram(gl, QUAD_VS, BLUR_FS);
      this.compProg = createProgram(gl, QUAD_VS, COMPOSITE_FS);

      this.emptyVao = gl.createVertexArray();
      this.whiteTex = this.createSolidTexture(255, 255, 255, 0);

      // Build immediate procedural PBR textures + 6-face Rainy Neon Dusk CubeMap
      // (On Android APK with high-res packs, streamHighResPack() upgrades these to 2K/4K baked PNGs seamlessly!)
      this.envCube = this._createProceduralEnvCube();
      this.roadAlbedoTex = this._createProceduralRoadAlbedo();
      this.roadNormalTex = this._createProceduralRoadNormal();
      this.roadRoughTex = this._createProceduralRoadRoughness();
      this.cityFacadeTex = this._createProceduralCityFacade();

      // Contact AO Quad & Volumetric Headlight Cone Mesh
      this.aoQuad = this._createVFXQuad(0, 0, 0, 2.75, 5.45, [0.0, 0.0, 0.0, 0.78]);
      this.beamMesh = this._createHeadlightBeamMesh();

      // Dynamic Particle Buffer (sparks, tire smoke, water spray mist, nitro flames, fireballs)
      this.maxParticles = 1100;
      this.particles = [];
      this.partData = new Float32Array(this.maxParticles * 8);
      this.partVao = gl.createVertexArray();
      gl.bindVertexArray(this.partVao);
      this.partVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.partData.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);
      gl.bindVertexArray(null);

      // Dynamic Skid Mark Buffer
      this.maxSkids = 300;
      this.skidHead = 0;
      this.skidCount = 0;
      this.skidDirty = false;
      this.skidVerts = new Float32Array(this.maxSkids * 6 * 12);
      this.skidVao = gl.createVertexArray();
      gl.bindVertexArray(this.skidVao);
      this.skidVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skidVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.skidVerts.byteLength, gl.DYNAMIC_DRAW);
      const stride = 12 * 4;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
      gl.bindVertexArray(null);

      // Dynamic Glowing LED Taillight Light-Trail Ribbons + 3D Falling Rain Streaks Buffer
      this.maxTrails = 220;
      this.trailHead = 0;
      this.trails = [];
      this.vfxDynVerts = new Float32Array(1200 * 6 * 9); // pos(3), uv(2), color(4)
      this.vfxDynVao = gl.createVertexArray();
      gl.bindVertexArray(this.vfxDynVao);
      this.vfxDynVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vfxDynVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.vfxDynVerts.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 20);
      gl.bindVertexArray(null);

      // 3D Rain drops pool (relative to camera)
      this.rainDrops = [];
      for (let i = 0; i < 560; i++) {
        this.rainDrops.push({
          rx: (Math.random() - 0.5) * 44,
          ry: Math.random() * 20,
          rz: (Math.random() - 0.5) * 44,
          speed: 22 + Math.random() * 14
        });
      }

      // Default Rainy Neon Dusk Environment
      this.env = {
        sunDir: Vec3.normalize([0.52, 0.14, -0.84]),
        sunColor: [1.32, 0.76, 0.48],
        skyTop: [0.04, 0.06, 0.16],
        skyMid: [0.18, 0.10, 0.28],
        skyHorizon: [0.58, 0.24, 0.32],
        fogColor: [0.11, 0.09, 0.16],
        fogDensity: 0.0026,
        wetness: 0.94,
        rain: 1.0
      };

      this.fx = { nitro: 0, speedRatio: 0, speedbreaker: 0, damageFlash: 0, takedownFlash: 0, lightning: 0 };
      this.sirenPos = [0, 2, 0];
      this.sirenColor = [0, 0, 0];
      this.sirenPower = 0;
      this.playerPos = [0, 0, 0];
      this.playerFwd = [0, 0, 1];
      this.underglowColor = [0, 0, 0];

      this.camPos = [0, 4, -10];
      this.camTarget = [0, 1.2, 0];
      this.fov = 62 * Math.PI / 180;
      this.projMat = Mat4.create();
      this.viewMat = Mat4.create();
      this.vpMat = Mat4.create();
      this.invVpMat = Mat4.create();
      this.lightVP = Mat4.create();
      this.tmpMat = Mat4.create();

      this.fbos = {};
      this.shadowFbo = null;
      this.shadowTex = null;
      this.shadowRes = 0;

      this.resize();
      this.setupShadowMap(this.preset.shadowRes);
    }

    // Stream pre-baked 2K/4K PBR texture packs from Android APK assets (packs/) when available!
    streamHighResPack(trackId) {
      if (!window.AndroidBridge || !window.AndroidBridge.hasHighResPacks || !window.AndroidBridge.hasHighResPacks()) {
        return;
      }
      const loadImgToTex = (url, targetProp, isLinear) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const gl = this.gl;
          const t = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
          if (this.anisoExt) gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this.maxAniso);
          if (this[targetProp]) gl.deleteTexture(this[targetProp]);
          this[targetProp] = t;
        };
        img.src = url;
      };
      loadImgToTex(`packs/${trackId}/road_albedo.png`, 'roadAlbedoTex');
      loadImgToTex(`packs/${trackId}/road_normal.png`, 'roadNormalTex');
      loadImgToTex(`packs/${trackId}/road_rough.png`, 'roadRoughTex');
      loadImgToTex(`packs/${trackId}/city_facade.png`, 'cityFacadeTex');

      // Also stream high-res CubeMap faces once
      if (!this._cubeStreamed) {
        this._cubeStreamed = true;
        const faces = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
        const targets = [
          this.gl.TEXTURE_CUBE_MAP_POSITIVE_X, this.gl.TEXTURE_CUBE_MAP_NEGATIVE_X,
          this.gl.TEXTURE_CUBE_MAP_POSITIVE_Y, this.gl.TEXTURE_CUBE_MAP_NEGATIVE_Y,
          this.gl.TEXTURE_CUBE_MAP_POSITIVE_Z, this.gl.TEXTURE_CUBE_MAP_NEGATIVE_Z
        ];
        faces.forEach((f, idx) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            const gl = this.gl;
            gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.envCube);
            gl.texImage2D(targets[idx], 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
          };
          img.src = `packs/env/cube_${f}.png`;
        });
      }
    }

    _createProceduralEnvCube() {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
      const size = 128;
      const targets = [
        gl.TEXTURE_CUBE_MAP_POSITIVE_X, gl.TEXTURE_CUBE_MAP_NEGATIVE_X,
        gl.TEXTURE_CUBE_MAP_POSITIVE_Y, gl.TEXTURE_CUBE_MAP_NEGATIVE_Y,
        gl.TEXTURE_CUBE_MAP_POSITIVE_Z, gl.TEXTURE_CUBE_MAP_NEGATIVE_Z
      ];
      const faceCanvas = document.createElement('canvas');
      faceCanvas.width = size;
      faceCanvas.height = size;
      const ctx = faceCanvas.getContext('2d');

      for (let f = 0; f < 6; f++) {
        ctx.fillStyle = '#080b18';
        ctx.fillRect(0, 0, size, size);
        if (f === 2) {
          // +Y zenith: brooding indigo storm sky + bright studio/street light strips for glossy car roofs!
          const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.7);
          g.addColorStop(0, '#2a3a6a');
          g.addColorStop(1, '#0c1026');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, size, size);
          // Crisp overhead light strips (Asphalt/NFS showroom & highway specular reflection bands!)
          ctx.fillStyle = 'rgba(255, 224, 170, 0.92)';
          ctx.fillRect(16, 20, size - 32, 10);
          ctx.fillStyle = 'rgba(90, 215, 255, 0.85)';
          ctx.fillRect(16, size - 30, size - 32, 10);
        } else if (f === 3) {
          // -Y wet ground bounce
          ctx.fillStyle = '#121522';
          ctx.fillRect(0, 0, size, size);
        } else {
          // Side faces: dramatic Rainy Neon Dusk twilight + glowing neon skyline band!
          const g = ctx.createLinearGradient(0, 0, 0, size);
          g.addColorStop(0.0, '#0a0f24');
          g.addColorStop(0.38, '#2b1b42');
          g.addColorStop(0.50, '#b54e3c');
          g.addColorStop(0.56, '#141726');
          g.addColorStop(1.0, '#090b12');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, size, size);

          // Glowing neon city bars along horizon so reflections shimmer on curved car doors!
          for (let x = 4; x < size; x += 12) {
            const cols = ['#ff9e2c', '#00d8ff', '#ff2d78', '#ffe082'];
            ctx.fillStyle = cols[(x + f * 3) % cols.length];
            ctx.fillRect(x, size * 0.44 + ((x * 7) % 10), 6, 4 + ((x * 3) % 8));
          }
          if (f === 5) {
            // Dusk sun bloom on -Z
            const sg = ctx.createRadialGradient(size * 0.65, size * 0.42, 2, size * 0.65, size * 0.42, 34);
            sg.addColorStop(0, 'rgba(255,235,180,1)');
            sg.addColorStop(0.4, 'rgba(255,130,60,0.75)');
            sg.addColorStop(1, 'rgba(255,100,50,0)');
            ctx.fillStyle = sg;
            ctx.fillRect(0, 0, size, size);
          }
        }
        gl.texImage2D(targets[f], 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, faceCanvas);
      }
      gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return tex;
    }

    _makeRepeatTex(canvas) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      if (this.anisoExt) gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this.maxAniso);
      return t;
    }

    _createProceduralRoadAlbedo() {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 512;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#383a40';
      ctx.fillRect(0, 0, 512, 512);
      const rng = MathUtil.seededRandom(101);
      // High-frequency tarmac mineral aggregate
      for (let i = 0; i < 18000; i++) {
        const v = Math.floor(38 + rng() * 52);
        ctx.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
        ctx.fillRect(rng() * 512, rng() * 512, 1 + rng() * 2.5, 1 + rng() * 2.5);
      }
      // Subtle tar crack seams
      ctx.strokeStyle = 'rgba(14,15,18,0.65)';
      ctx.lineWidth = 2;
      for (let k = 0; k < 10; k++) {
        ctx.beginPath();
        let x = rng() * 512, y = rng() * 512;
        ctx.moveTo(x, y);
        for (let s = 0; s < 8; s++) {
          x += (rng() - 0.5) * 44; y += (rng() - 0.5) * 44;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      return this._makeRepeatTex(c);
    }

    _createProceduralRoadNormal() {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(256, 256);
      const rng = MathUtil.seededRandom(202);
      const h = new Float32Array(256 * 256);
      for (let i = 0; i < h.length; i++) h[i] = rng();
      for (let y = 0; y < 256; y++) {
        for (let x = 0; x < 256; x++) {
          const l = h[y * 256 + ((x + 255) & 255)];
          const r = h[y * 256 + ((x + 1) & 255)];
          const u = h[((y + 255) & 255) * 256 + x];
          const d = h[((y + 1) & 255) * 256 + x];
          const dx = (l - r) * 1.4, dy = (u - d) * 1.4, dz = 1.0;
          const inv = 1 / Math.hypot(dx, dy, dz);
          const idx = (y * 256 + x) * 4;
          img.data[idx]     = Math.floor((dx * inv * 0.5 + 0.5) * 255);
          img.data[idx + 1] = Math.floor((dy * inv * 0.5 + 0.5) * 255);
          img.data[idx + 2] = Math.floor((dz * inv * 0.5 + 0.5) * 255);
          img.data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return this._makeRepeatTex(c);
    }

    _createProceduralRoadRoughness() {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#555555';
      ctx.fillRect(0, 0, 256, 256);
      const rng = MathUtil.seededRandom(303);
      // Organic elongated rain puddles along road surface
      for (let i = 0; i < 36; i++) {
        const x = rng() * 256, y = rng() * 256;
        const rad = 18 + rng() * 44;
        const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
        g.addColorStop(0, 'rgba(255,255,255,0.92)');
        g.addColorStop(1, 'rgba(80,80,80,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, rad * 0.65, rad * 1.35, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      return this._makeRepeatTex(c);
    }

    _createProceduralCityFacade() {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 512;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#121622';
      ctx.fillRect(0, 0, 512, 512);
      const rng = MathUtil.seededRandom(404);
      // Glass skyscraper mullion grid with lit warm/cyan/magenta interior offices
      const cols = 16, rows = 24;
      const cw = 512 / cols, ch = 512 / rows;
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
          const lit = rng();
          if (lit > 0.68) {
            const palette = ['#ffd480', '#ffaa44', '#6ee7ff', '#e0f2fe', '#ff70a6'];
            ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
          } else {
            const v = Math.floor(16 + rng() * 24);
            ctx.fillStyle = `rgb(${v},${v + 5},${v + 16})`;
          }
          ctx.fillRect(k * cw + 3, r * ch + 3, cw - 6, ch - 6);
        }
      }
      return this._makeRepeatTex(c);
    }

    _createVFXQuad(cx, cy, cz, sx, sz, col) {
      const gl = this.gl;
      const hx = sx * 0.5, hz = sz * 0.5;
      const verts = new Float32Array([
        cx - hx, cy, cz - hz, 0, 0, col[0], col[1], col[2], col[3],
        cx + hx, cy, cz - hz, 1, 0, col[0], col[1], col[2], col[3],
        cx + hx, cy, cz + hz, 1, 1, col[0], col[1], col[2], col[3],
        cx - hx, cy, cz - hz, 0, 0, col[0], col[1], col[2], col[3],
        cx + hx, cy, cz + hz, 1, 1, col[0], col[1], col[2], col[3],
        cx - hx, cy, cz + hz, 0, 1, col[0], col[1], col[2], col[3]
      ]);
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 20);
      gl.bindVertexArray(null);
      return { vao, vbo, count: 6 };
    }

    _createHeadlightBeamMesh() {
      const gl = this.gl;
      const v = [];
      const pushBeam = (ox) => {
        const c = [0.78, 0.92, 1.0, 0.24];
        const y0 = 0.62, y1 = 0.12, z0 = 2.28, z1 = 19.5;
        const w0 = 0.22, w1 = 2.6;
        // Horizontal fan quad
        const q = [
          [ox - w0, y0, z0, 0, 0], [ox + w0, y0, z0, 1, 0], [ox + w1, y1, z1, 1, 1],
          [ox - w0, y0, z0, 0, 0], [ox + w1, y1, z1, 1, 1], [ox - w1, y1, z1, 0, 1]
        ];
        q.forEach(p => v.push(p[0], p[1], p[2], p[3], p[4], c[0], c[1], c[2], c[3]));
      };
      pushBeam(-0.65);
      pushBeam(0.65);
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 20);
      gl.bindVertexArray(null);
      return { vao, vbo, count: v.length / 9 };
    }

    addTaillightRibbon(p0, p1, color = [1.0, 0.08, 0.06, 0.72], width = 0.14) {
      if (this.trails.length >= this.maxTrails) this.trails.shift();
      this.trails.push({ p0: [...p0], p1: [...p1], color: [...color], width, life: 0.34, maxLife: 0.34 });
    }

    setQuality(q) {
      if (!QUALITY_PRESETS[q]) return;
      this.quality = q;
      this.preset = QUALITY_PRESETS[q];
      this.resize();
      this.setupShadowMap(this.preset.shadowRes);
    }

    createSolidTexture(r, g, b, a) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r, g, b, a]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    }

    createCanvasTexture(canvas) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (this.anisoExt) gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this.maxAniso);
      return t;
    }

    createFBO(w, h, withDepth) {
      const gl = this.gl;
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

      let depthRb = null;
      if (withDepth) {
        depthRb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fbo, tex, depthRb, w, h };
    }

    disposeFBO(obj) {
      if (!obj) return;
      const gl = this.gl;
      if (obj.fbo) gl.deleteFramebuffer(obj.fbo);
      if (obj.tex) gl.deleteTexture(obj.tex);
      if (obj.depthRb) gl.deleteRenderbuffer(obj.depthRb);
    }

    setupShadowMap(res) {
      const gl = this.gl;
      if (this.shadowFbo) gl.deleteFramebuffer(this.shadowFbo);
      if (this.shadowTex) gl.deleteTexture(this.shadowTex);
      this.shadowFbo = null; this.shadowTex = null; this.shadowRes = res;
      if (res <= 0) return;

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, res, res, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.shadowFbo = fbo;
      this.shadowTex = tex;
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, this.preset.dprCap);
      const cw = Math.max(320, Math.floor(window.innerWidth * dpr));
      const ch = Math.max(200, Math.floor(window.innerHeight * dpr));
      if (this.canvas.width !== cw || this.canvas.height !== ch) {
        this.canvas.width = cw;
        this.canvas.height = ch;
      }
      this.width = cw;
      this.height = ch;

      this.disposeFBO(this.fbos.scene);
      this.disposeFBO(this.fbos.bloomA);
      this.disposeFBO(this.fbos.bloomB);

      this.fbos.scene = this.createFBO(cw, ch, true);
      const bw = Math.max(128, cw >> 2);
      const bh = Math.max(96, ch >> 2);
      this.fbos.bloomA = this.createFBO(bw, bh, false);
      this.fbos.bloomB = this.createFBO(bw, bh, false);
    }

    spawnParticle(pos, vel, color, size, life, gravity = 0) {
      if (this.particles.length >= Math.floor(this.maxParticles * this.preset.particles)) return;
      this.particles.push({
        x: pos[0], y: pos[1], z: pos[2],
        vx: vel[0], vy: vel[1], vz: vel[2],
        r: color[0], g: color[1], b: color[2], a: color[3] ?? 1.0,
        size, life, maxLife: life, gravity
      });
    }

    addSkidSegment(p0, p1, right, width = 0.28) {
      const idx = this.skidHead;
      this.skidHead = (this.skidHead + 1) % this.maxSkids;
      this.skidCount = Math.min(this.maxSkids, this.skidCount + 1);
      const off = idx * 6 * 12;
      const hw = width * 0.5;
      const a0 = [p0[0] - right[0] * hw, p0[1] + 0.05, p0[2] - right[2] * hw];
      const a1 = [p0[0] + right[0] * hw, p0[1] + 0.05, p0[2] + right[2] * hw];
      const b0 = [p1[0] - right[0] * hw, p1[1] + 0.05, p1[2] - right[2] * hw];
      const b1 = [p1[0] + right[0] * hw, p1[1] + 0.05, p1[2] + right[2] * hw];
      const v = this.skidVerts;
      const writeV = (k, p) => {
        const o = off + k * 12;
        v[o] = p[0]; v[o + 1] = p[1]; v[o + 2] = p[2];
        v[o + 3] = 0; v[o + 4] = 1; v[o + 5] = 0;
        v[o + 6] = 0; v[o + 7] = 0;
        v[o + 8] = 0.02; v[o + 9] = 0.02; v[o + 10] = 0.03; v[o + 11] = 0;
      };
      writeV(0, a0); writeV(1, a1); writeV(2, b1);
      writeV(3, a0); writeV(4, b1); writeV(5, b0);
      this.skidDirty = true;
    }

    clearVFX() {
      this.particles.length = 0;
      this.trails.length = 0;
      this.skidHead = 0;
      this.skidCount = 0;
      this.skidDirty = false;
    }

    updateParticles(dt) {
      const list = this.particles;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) {
          list[i] = list[list.length - 1];
          list.pop();
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.05 && p.gravity < 0) {
          p.y = 0.05; p.vy = -p.vy * 0.35; p.vx *= 0.8; p.vz *= 0.8;
        }
      }
      for (let i = this.trails.length - 1; i >= 0; i--) {
        this.trails[i].life -= dt;
        if (this.trails[i].life <= 0) this.trails.splice(i, 1);
      }
      // Update 3D falling rain pool
      if (this.env.rain > 0.05) {
        const n = this.preset.rainCount;
        for (let i = 0; i < n; i++) {
          const d = this.rainDrops[i];
          d.ry -= d.speed * dt;
          if (d.ry < -1.5) {
            d.ry = 17 + Math.random() * 5;
            d.rx = (Math.random() - 0.5) * 44;
            d.rz = (Math.random() - 0.5) * 44;
          }
        }
      }
    }

    invertMat4(out, m) {
      const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
      const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
      const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
      const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10;
      const b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
      const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
      const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
      const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31;
      const b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (Math.abs(det) < 1e-8) return Mat4.identity(out);
      det = 1.0 / det;
      out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
      out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
      out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
      out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
      out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
      out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
      out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
      out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
      out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      return out;
    }

    renderFrame(time, drawList, shadowList, roadMesh, glassList = [], carGroundMatrices = []) {
      const gl = this.gl;
      const aspect = this.width / Math.max(1, this.height);
      Mat4.perspective(this.projMat, this.fov, aspect, 0.3, 1050.0);
      Mat4.lookAt(this.viewMat, this.camPos, this.camTarget, [0, 1, 0]);
      Mat4.multiply(this.vpMat, this.projMat, this.viewMat);

      const rotView = Mat4.copy(Mat4.create(), this.viewMat);
      rotView[12] = rotView[13] = rotView[14] = 0;
      const skyVP = Mat4.multiply(Mat4.create(), this.projMat, rotView);
      this.invertMat4(this.invVpMat, skyVP);

      // 1. Directional Shadow Map Pass
      const focus = this.camTarget;
      const sunOff = Vec3.scale(this.env.sunDir, 90);
      const lightEye = [focus[0] + sunOff[0], focus[1] + sunOff[1], focus[2] + sunOff[2]];
      const lView = Mat4.lookAt(Mat4.create(), lightEye, focus, [0, 1, 0]);
      const lProj = Mat4.ortho(Mat4.create(), -64, 64, -64, 64, 10, 220);
      Mat4.multiply(this.lightVP, lProj, lView);

      if (this.shadowFbo && this.shadowRes > 0) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
        gl.viewport(0, 0, this.shadowRes, this.shadowRes);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.shadowProg.program);
        const uLMVP = this.shadowProg.uniforms.uLightMVP;
        for (let i = 0; i < shadowList.length; i++) {
          const item = shadowList[i];
          Mat4.multiply(this.tmpMat, this.lightVP, item.matrix);
          gl.uniformMatrix4fv(uLMVP, false, this.tmpMat);
          gl.bindVertexArray(item.mesh.vao);
          gl.drawElements(gl.TRIANGLES, item.mesh.count, item.mesh.indexType, 0);
        }
        gl.bindVertexArray(null);
      }

      // 2. Main Scene Pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos.scene.fbo);
      gl.viewport(0, 0, this.width, this.height);
      gl.clearColor(0.03, 0.04, 0.08, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // 2a. Rainy Neon Dusk Sky Dome
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(this.skyProg.program);
      const su = this.skyProg.uniforms;
      gl.uniformMatrix4fv(su.uInvVP, false, this.invVpMat);
      gl.uniform3fv(su.uSunDir, this.env.sunDir);
      gl.uniform3fv(su.uSkyTop, this.env.skyTop);
      gl.uniform3fv(su.uSkyMid, this.env.skyMid);
      gl.uniform3fv(su.uSkyHorizon, this.env.skyHorizon);
      gl.uniform1f(su.uTime, time);
      gl.uniform1f(su.uLightning, this.fx.lightning);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      // Bind shared texture units:
      // 1 = shadowMap, 2 = envCube, 3 = roadAlbedo, 4 = roadNormal, 5 = roadRough, 6 = cityFacade
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex || this.whiteTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.envCube);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.roadAlbedoTex);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.roadNormalTex);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.roadRoughTex);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.cityFacadeTex);

      // 2b. Mirror-Wet Normal-Mapped Road
      if (roadMesh) {
        gl.useProgram(this.roadProg.program);
        const ru = this.roadProg.uniforms;
        gl.uniformMatrix4fv(ru.uModel, false, Mat4.identity(this.tmpMat));
        gl.uniformMatrix4fv(ru.uVP, false, this.vpMat);
        gl.uniformMatrix4fv(ru.uLightVP, false, this.lightVP);
        gl.uniform3fv(ru.uCamPos, this.camPos);
        gl.uniform3fv(ru.uSunDir, this.env.sunDir);
        gl.uniform3fv(ru.uSunColor, this.env.sunColor);
        gl.uniform3fv(ru.uSkyTop, this.env.skyTop);
        gl.uniform3fv(ru.uSkyHorizon, this.env.skyHorizon);
        gl.uniform3fv(ru.uFogColor, this.env.fogColor);
        gl.uniform1f(ru.uFogDensity, this.env.fogDensity);
        gl.uniform1f(ru.uWetness, this.env.wetness);
        gl.uniform1f(ru.uTime, time);
        gl.uniform1i(ru.uRoadAlbedo, 3);
        gl.uniform1i(ru.uRoadNormal, 4);
        gl.uniform1i(ru.uRoadRough, 5);
        gl.uniform1i(ru.uEnvCube, 2);
        gl.uniform1f(ru.uShadowsEnabled, this.shadowRes > 0 ? 1.0 : 0.0);
        gl.uniform1i(ru.uShadowMap, 1);
        gl.uniform1f(ru.uShadowTexel, this.shadowRes > 0 ? 1.0 / this.shadowRes : 0.001);
        gl.uniform3fv(ru.uSirenPos, this.sirenPos);
        gl.uniform3fv(ru.uSirenColor, this.sirenColor);
        gl.uniform1f(ru.uSirenPower, this.sirenPower);
        gl.uniform3fv(ru.uPlayerPos, this.playerPos);
        gl.uniform3fv(ru.uPlayerFwd, this.playerFwd);
        gl.uniform3fv(ru.uUnderglowColor, this.underglowColor);

        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(roadMesh.vao);
        gl.drawElements(gl.TRIANGLES, roadMesh.count, roadMesh.indexType, 0);
        gl.enable(gl.CULL_FACE);
      }

      // 2c. Grounded Contact Ambient Occlusion Decals under Every Car
      if (carGroundMatrices.length > 0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        gl.useProgram(this.vfxProg.program);
        gl.uniform1i(this.vfxProg.uniforms.uMode, 0);
        gl.bindVertexArray(this.aoQuad.vao);
        for (let i = 0; i < carGroundMatrices.length; i++) {
          Mat4.multiply(this.tmpMat, this.vpMat, carGroundMatrices[i].aoMat);
          gl.uniformMatrix4fv(this.vfxProg.uniforms.uMVP, false, this.tmpMat);
          gl.drawArrays(gl.TRIANGLES, 0, this.aoQuad.count);
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.CULL_FACE);
      }

      // 2d. Opaque PBR Scene Meshes (Sculpted Cars, Interiors, Rims, City Skyscrapers, Billboards, Pursuit Breakers)
      const bindPBRGlobals = () => {
        gl.useProgram(this.pbrProg.program);
        const pu = this.pbrProg.uniforms;
        gl.uniformMatrix4fv(pu.uVP, false, this.vpMat);
        gl.uniformMatrix4fv(pu.uLightVP, false, this.lightVP);
        gl.uniform3fv(pu.uCamPos, this.camPos);
        gl.uniform3fv(pu.uSunDir, this.env.sunDir);
        gl.uniform3fv(pu.uSunColor, this.env.sunColor);
        gl.uniform3fv(pu.uSkyTop, this.env.skyTop);
        gl.uniform3fv(pu.uSkyHorizon, this.env.skyHorizon);
        gl.uniform3fv(pu.uFogColor, this.env.fogColor);
        gl.uniform1f(pu.uFogDensity, this.env.fogDensity);
        gl.uniform1f(pu.uWetness, this.env.wetness);
        gl.uniform1f(pu.uShadowsEnabled, this.shadowRes > 0 ? 1.0 : 0.0);
        gl.uniform1i(pu.uShadowMap, 1);
        gl.uniform1f(pu.uShadowTexel, this.shadowRes > 0 ? 1.0 / this.shadowRes : 0.001);
        gl.uniform3fv(pu.uSirenPos, this.sirenPos);
        gl.uniform3fv(pu.uSirenColor, this.sirenColor);
        gl.uniform1f(pu.uSirenPower, this.sirenPower);
        gl.uniform1i(pu.uLiveryTex, 0);
        gl.uniform1i(pu.uEnvCube, 2);
        gl.uniform1i(pu.uCityTex, 6);
        return pu;
      };

      const pu = bindPBRGlobals();
      const drawPBRList = (list) => {
        for (let i = 0; i < list.length; i++) {
          const d = list[i];
          gl.uniformMatrix4fv(pu.uModel, false, d.matrix);
          gl.uniform1f(pu.uMetalness, d.metalness ?? 0.25);
          gl.uniform1f(pu.uRoughness, d.roughness ?? 0.45);
          gl.uniform1f(pu.uClearcoat, d.clearcoat ?? 0.0);
          gl.uniform1f(pu.uAlpha, d.alpha ?? 1.0);
          gl.uniform3fv(pu.uPaintTint, d.paintTint || [1, 1, 1]);
          gl.uniform3fv(pu.uUnderglowColor, d.underglow || [0, 0, 0]);
          gl.uniform1f(pu.uEmissiveBoost, d.emissiveBoost ?? 1.0);
          if (d.liveryTex) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, d.liveryTex);
            gl.uniform1f(pu.uUseLivery, 1.0);
          } else {
            gl.uniform1f(pu.uUseLivery, 0.0);
          }
          if (d.noCull) gl.disable(gl.CULL_FACE);
          gl.bindVertexArray(d.mesh.vao);
          gl.drawElements(gl.TRIANGLES, d.mesh.count, d.mesh.indexType, 0);
          if (d.noCull) gl.enable(gl.CULL_FACE);
        }
      };

      drawPBRList(drawList);

      // 2e. Translucent Tinted Glass Cabin Pass (shows interior rollcage, seats & glowing dash underneath!)
      if (glassList.length > 0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        drawPBRList(glassList);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      // 2f. Skid Marks
      if (this.skidCount > 0) {
        if (this.skidDirty) {
          gl.bindBuffer(gl.ARRAY_BUFFER, this.skidVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.skidVerts.subarray(0, this.skidCount * 6 * 12));
          this.skidDirty = false;
        }
        gl.disable(gl.CULL_FACE);
        gl.uniformMatrix4fv(pu.uModel, false, Mat4.identity(this.tmpMat));
        gl.uniform1f(pu.uMetalness, 0.0); gl.uniform1f(pu.uRoughness, 0.85); gl.uniform1f(pu.uClearcoat, 0.0);
        gl.uniform1f(pu.uAlpha, 1.0); gl.uniform3fv(pu.uPaintTint, [1, 1, 1]); gl.uniform1f(pu.uUseLivery, 0.0);
        gl.bindVertexArray(this.skidVao);
        gl.drawArrays(gl.TRIANGLES, 0, this.skidCount * 6);
        gl.enable(gl.CULL_FACE);
      }

      // 2g. Additive Volumetric Headlight Beams, Glowing LED Taillight Ribbons & 3D Falling Rain Streaks
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.vfxProg.program);

      // Headlight Beams
      if (carGroundMatrices.length > 0) {
        gl.uniform1i(this.vfxProg.uniforms.uMode, 1);
        gl.bindVertexArray(this.beamMesh.vao);
        for (let i = 0; i < carGroundMatrices.length; i++) {
          if (!carGroundMatrices[i].beams) continue;
          Mat4.multiply(this.tmpMat, this.vpMat, carGroundMatrices[i].carMat);
          gl.uniformMatrix4fv(this.vfxProg.uniforms.uMVP, false, this.tmpMat);
          gl.drawArrays(gl.TRIANGLES, 0, this.beamMesh.count);
        }
      }

      // Taillight Ribbons + 3D Falling Rain Streaks (batched into vfxDynVbo)
      let vIdx = 0;
      const dv = this.vfxDynVerts;
      const pushQuad = (a, b, c, d, r, g, bl, al) => {
        if (vIdx + 54 > dv.length) return;
        const pts = [a, b, c, a, c, d];
        for (let k = 0; k < 6; k++) {
          const p = pts[k];
          dv[vIdx++] = p[0]; dv[vIdx++] = p[1]; dv[vIdx++] = p[2];
          dv[vIdx++] = 0.5; dv[vIdx++] = 0.5;
          dv[vIdx++] = r; dv[vIdx++] = g; dv[vIdx++] = bl; dv[vIdx++] = al;
        }
      };

      for (let i = 0; i < this.trails.length; i++) {
        const tr = this.trails[i];
        const t = tr.life / tr.maxLife;
        const hw = tr.width * (0.4 + 0.6 * t);
        const a = [tr.p0[0], tr.p0[1] - hw, tr.p0[2]];
        const b = [tr.p0[0], tr.p0[1] + hw, tr.p0[2]];
        const c = [tr.p1[0], tr.p1[1] + hw, tr.p1[2]];
        const d = [tr.p1[0], tr.p1[1] - hw, tr.p1[2]];
        pushQuad(a, b, c, d, tr.color[0], tr.color[1], tr.color[2], tr.color[3] * t);
      }

      if (this.env.rain > 0.05) {
        const nRain = this.preset.rainCount;
        const cPos = this.camPos;
        const streakLen = 1.05 + this.fx.speedRatio * 0.65;
        for (let i = 0; i < nRain; i++) {
          const rd = this.rainDrops[i];
          const x = cPos[0] + rd.rx;
          const y = cPos[1] - 3.5 + rd.ry;
          const z = cPos[2] + rd.rz;
          const w = 0.022;
          pushQuad(
            [x - w, y, z], [x + w, y, z],
            [x + w + 0.14, y + streakLen, z + 0.08], [x - w + 0.14, y + streakLen, z + 0.08],
            0.62, 0.78, 1.0, 0.24 * this.env.rain
          );
        }
      }

      if (vIdx > 0) {
        gl.uniform1i(this.vfxProg.uniforms.uMode, 2);
        gl.uniformMatrix4fv(this.vfxProg.uniforms.uMVP, false, this.vpMat);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vfxDynVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, dv.subarray(0, vIdx));
        gl.bindVertexArray(this.vfxDynVao);
        gl.drawArrays(gl.TRIANGLES, 0, vIdx / 9);
      }

      // 2h. Particles
      if (this.particles.length > 0) {
        const n = Math.min(this.particles.length, this.maxParticles);
        const pd = this.partData;
        for (let i = 0; i < n; i++) {
          const p = this.particles[i];
          const k = i * 8;
          const t = MathUtil.clamp(p.life / p.maxLife, 0, 1);
          pd[k] = p.x; pd[k + 1] = p.y; pd[k + 2] = p.z;
          pd[k + 3] = p.r; pd[k + 4] = p.g; pd[k + 5] = p.b; pd[k + 6] = p.a * t;
          pd[k + 7] = p.size * (0.65 + (1 - t) * 0.75);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pd.subarray(0, n * 8));
        gl.useProgram(this.partProg.program);
        gl.uniformMatrix4fv(this.partProg.uniforms.uVP, false, this.vpMat);
        gl.uniform1f(this.partProg.uniforms.uPointScale, this.height * 0.65);
        gl.bindVertexArray(this.partVao);
        gl.drawArrays(gl.POINTS, 0, n);
      }

      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);

      // 3. Dual-Pass Wide HDR Neon Bloom
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.emptyVao);

      if (this.preset.bloom) {
        const bA = this.fbos.bloomA, bB = this.fbos.bloomB;
        gl.viewport(0, 0, bA.w, bA.h);

        gl.bindFramebuffer(gl.FRAMEBUFFER, bA.fbo);
        gl.useProgram(this.extractProg.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.fbos.scene.tex);
        gl.uniform1i(this.extractProg.uniforms.uTex, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // 2 blur iterations for plush wide Asphalt-grade neon bloom
        gl.useProgram(this.blurProg.program);
        gl.uniform1i(this.blurProg.uniforms.uTex, 0);
        for (let pass = 0; pass < 2; pass++) {
          const step = pass === 0 ? 1.4 : 2.8;
          gl.bindFramebuffer(gl.FRAMEBUFFER, bB.fbo);
          gl.bindTexture(gl.TEXTURE_2D, bA.tex);
          gl.uniform2f(this.blurProg.uniforms.uDir, step / bA.w, 0.0);
          gl.drawArrays(gl.TRIANGLES, 0, 3);

          gl.bindFramebuffer(gl.FRAMEBUFFER, bA.fbo);
          gl.bindTexture(gl.TEXTURE_2D, bB.tex);
          gl.uniform2f(this.blurProg.uniforms.uDir, 0.0, step / bA.h);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
      }

      // 4. Final Composite (ACES + Rainy Neon Dusk Grade + Camera Raindrops + Speed Blur)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.width, this.height);
      gl.useProgram(this.compProg.program);
      const cu = this.compProg.uniforms;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.fbos.scene.tex);
      gl.uniform1i(cu.uScene, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.preset.bloom ? this.fbos.bloomA.tex : this.whiteTex);
      gl.uniform1i(cu.uBloom, 1);
      gl.uniform1f(cu.uBloomStrength, this.preset.bloom ? this.preset.bloomStrength : 0.0);
      gl.uniform1f(cu.uNitro, this.fx.nitro);
      gl.uniform1f(cu.uSpeedRatio, this.fx.speedRatio);
      gl.uniform1f(cu.uSpeedbreaker, this.fx.speedbreaker);
      gl.uniform1f(cu.uDamageFlash, this.fx.damageFlash);
      gl.uniform1f(cu.uTakedownFlash, this.fx.takedownFlash);
      gl.uniform1f(cu.uRainStrength, this.env.rain * this.preset.rainLens);
      gl.uniform1f(cu.uTime, time);

      const sd = this.env.sunDir;
      const sx = skyVP[0] * sd[0] + skyVP[4] * sd[1] + skyVP[8] * sd[2];
      const sy = skyVP[1] * sd[0] + skyVP[5] * sd[1] + skyVP[9] * sd[2];
      const sw = skyVP[3] * sd[0] + skyVP[7] * sd[1] + skyVP[11] * sd[2];
      let sunVis = 0, sunU = 0.5, sunV = 0.5;
      if (sw > 0.05) {
        sunU = (sx / sw) * 0.5 + 0.5;
        sunV = (sy / sw) * 0.5 + 0.5;
        if (sunU > -0.2 && sunU < 1.2 && sunV > -0.2 && sunV < 1.2) {
          sunVis = 1.0 - MathUtil.clamp(Math.hypot(sunU - 0.5, sunV - 0.5) * 0.7, 0, 0.85);
        }
      }
      gl.uniform2f(cu.uSunScreenPos, sunU, sunV);
      gl.uniform1f(cu.uSunVisible, sunVis);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    }
  }

  MW.MeshBuilder = MeshBuilder;
  MW.Renderer = Renderer;
})(window.MW);
