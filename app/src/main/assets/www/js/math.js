window.MW = window.MW || {};

(function (MW) {
  'use strict';

  const MathUtil = {
    clamp(v, lo, hi) {
      return v < lo ? lo : (v > hi ? hi : v);
    },
    lerp(a, b, t) {
      return a + (b - a) * t;
    },
    damp(a, b, lambda, dt) {
      return a + (b - a) * (1 - Math.exp(-lambda * dt));
    },
    smoothstep(e0, e1, x) {
      const t = MathUtil.clamp((x - e0) / (e1 - e0), 0, 1);
      return t * t * (3 - 2 * t);
    },
    wrapAngle(a) {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    },
    hexToRgb(hex) {
      const h = hex.replace('#', '');
      const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    },
    seededRandom(seed) {
      let s = seed >>> 0;
      return function () {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
  };

  const Vec3 = {
    create(x = 0, y = 0, z = 0) { return [x, y, z]; },
    add(a, b, out = [0, 0, 0]) { out[0] = a[0] + b[0]; out[1] = a[1] + b[1]; out[2] = a[2] + b[2]; return out; },
    sub(a, b, out = [0, 0, 0]) { out[0] = a[0] - b[0]; out[1] = a[1] - b[1]; out[2] = a[2] - b[2]; return out; },
    scale(a, s, out = [0, 0, 0]) { out[0] = a[0] * s; out[1] = a[1] * s; out[2] = a[2] * s; return out; },
    dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross(a, b, out = [0, 0, 0]) {
      const ax = a[0], ay = a[1], az = a[2];
      const bx = b[0], by = b[1], bz = b[2];
      out[0] = ay * bz - az * by;
      out[1] = az * bx - ax * bz;
      out[2] = ax * by - ay * bx;
      return out;
    },
    len(a) { return Math.hypot(a[0], a[1], a[2]); },
    lenSq(a) { return a[0] * a[0] + a[1] * a[1] + a[2] * a[2]; },
    normalize(a, out = [0, 0, 0]) {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      out[0] = a[0] / l; out[1] = a[1] / l; out[2] = a[2] / l;
      return out;
    },
    lerp(a, b, t, out = [0, 0, 0]) {
      out[0] = a[0] + (b[0] - a[0]) * t;
      out[1] = a[1] + (b[1] - a[1]) * t;
      out[2] = a[2] + (b[2] - a[2]) * t;
      return out;
    },
    dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); },
    dist2D(a, b) { return Math.hypot(a[0] - b[0], a[2] - b[2]); }
  };

  const Mat4 = {
    create() {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    identity(m) {
      m.fill(0);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    copy(out, a) {
      out.set(a);
      return out;
    },
    multiply(out, a, b) {
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      for (let i = 0; i < 4; i++) {
        const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
        out[i * 4]     = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
        out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
        out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
        out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
      }
      return out;
    },
    perspective(out, fovRad, aspect, near, far) {
      const f = 1.0 / Math.tan(fovRad * 0.5);
      const nf = 1.0 / (near - far);
      out.fill(0);
      out[0] = f / aspect;
      out[5] = f;
      out[10] = (far + near) * nf;
      out[11] = -1;
      out[14] = 2 * far * near * nf;
      return out;
    },
    ortho(out, l, r, b, t, n, f) {
      out.fill(0);
      const lr = 1 / (l - r);
      const bt = 1 / (b - t);
      const nf = 1 / (n - f);
      out[0] = -2 * lr;
      out[5] = -2 * bt;
      out[10] = 2 * nf;
      out[12] = (l + r) * lr;
      out[13] = (t + b) * bt;
      out[14] = (f + n) * nf;
      out[15] = 1;
      return out;
    },
    lookAt(out, eye, target, up) {
      let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
      let zl = Math.hypot(zx, zy, zz) || 1;
      zx /= zl; zy /= zl; zz /= zl;

      let xx = up[1] * zz - up[2] * zy;
      let xy = up[2] * zx - up[0] * zz;
      let xz = up[0] * zy - up[1] * zx;
      let xl = Math.hypot(xx, xy, xz);
      if (xl < 1e-6) { xx = 1; xy = 0; xz = 0; } else { xx /= xl; xy /= xl; xz /= xl; }

      const yx = zy * xz - zz * xy;
      const yy = zz * xx - zx * xz;
      const yz = zx * xy - zy * xx;

      out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
      out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
      out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
      out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
      out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
      out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
      out[15] = 1;
      return out;
    },
    fromTRS(out, pos, rotY, rotX = 0, rotZ = 0, sx = 1, sy = 1, sz = 1) {
      const cy = Math.cos(rotY), sy_ = Math.sin(rotY);
      const cx = Math.cos(rotX), sx_ = Math.sin(rotX);
      const cz = Math.cos(rotZ), sz_ = Math.sin(rotZ);

      // R = Ry * Rx * Rz
      const r00 = cy * cz + sy_ * sx_ * sz_;
      const r01 = -cy * sz_ + sy_ * sx_ * cz;
      const r02 = sy_ * cx;

      const r10 = cx * sz_;
      const r11 = cx * cz;
      const r12 = -sx_;

      const r20 = -sy_ * cz + cy * sx_ * sz_;
      const r21 = sy_ * sz_ + cy * sx_ * cz;
      const r22 = cy * cx;

      out[0] = r00 * sx; out[1] = r10 * sx; out[2] = r20 * sx; out[3] = 0;
      out[4] = r01 * sy; out[5] = r11 * sy; out[6] = r21 * sy; out[7] = 0;
      out[8] = r02 * sz; out[9] = r12 * sz; out[10] = r22 * sz; out[11] = 0;
      out[12] = pos[0];  out[13] = pos[1];  out[14] = pos[2];  out[15] = 1;
      return out;
    },
    fromBasis(out, pos, right, up, forward, sx = 1, sy = 1, sz = 1) {
      out[0] = right[0] * sx;   out[1] = right[1] * sx;   out[2] = right[2] * sx;   out[3] = 0;
      out[4] = up[0] * sy;      out[5] = up[1] * sy;      out[6] = up[2] * sy;      out[7] = 0;
      out[8] = forward[0] * sz; out[9] = forward[1] * sz; out[10] = forward[2] * sz; out[11] = 0;
      out[12] = pos[0];         out[13] = pos[1];         out[14] = pos[2];         out[15] = 1;
      return out;
    }
  };

  class ClosedSpline {
    constructor(controlPoints, samplesPerSegment = 24) {
      // controlPoints: [{ x, y, z, width, bank, zone }]
      this.ctrl = controlPoints;
      this.samples = [];
      this.totalLength = 0;
      const n = controlPoints.length;

      const catmull = (p0, p1, p2, p3, t) => {
        const t2 = t * t, t3 = t2 * t;
        return 0.5 * (
          (2 * p1) +
          (-p0 + p2) * t +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
          (-p0 + 3 * p1 - 3 * p2 + p3) * t3
        );
      };

      const raw = [];
      for (let i = 0; i < n; i++) {
        const p0 = controlPoints[(i - 1 + n) % n];
        const p1 = controlPoints[i];
        const p2 = controlPoints[(i + 1) % n];
        const p3 = controlPoints[(i + 2) % n];
        for (let s = 0; s < samplesPerSegment; s++) {
          const t = s / samplesPerSegment;
          raw.push({
            pos: [
              catmull(p0.x, p1.x, p2.x, p3.x, t),
              catmull(p0.y, p1.y, p2.y, p3.y, t),
              catmull(p0.z, p1.z, p2.z, p3.z, t)
            ],
            width: MathUtil.lerp(p1.width || 18, p2.width || 18, t),
            bank: MathUtil.lerp(p1.bank || 0, p2.bank || 0, t),
            zone: t < 0.5 ? (p1.zone || 'city') : (p2.zone || 'city'),
            s: 0
          });
        }
      }

      let acc = 0;
      for (let i = 0; i < raw.length; i++) {
        raw[i].s = acc;
        const next = raw[(i + 1) % raw.length];
        acc += Vec3.dist(raw[i].pos, next.pos);
      }
      this.totalLength = acc;

      for (let i = 0; i < raw.length; i++) {
        const prev = raw[(i - 1 + raw.length) % raw.length];
        const curr = raw[i];
        const next = raw[(i + 1) % raw.length];
        const tan = Vec3.normalize(Vec3.sub(next.pos, prev.pos));
        const worldUp = [0, 1, 0];
        let right = Vec3.normalize(Vec3.cross(tan, worldUp));
        let up = Vec3.normalize(Vec3.cross(right, tan));

        if (Math.abs(curr.bank) > 1e-4) {
          const cb = Math.cos(curr.bank), sb = Math.sin(curr.bank);
          const r2 = [
            right[0] * cb + up[0] * sb,
            right[1] * cb + up[1] * sb,
            right[2] * cb + up[2] * sb
          ];
          const u2 = [
            up[0] * cb - right[0] * sb,
            up[1] * cb - right[1] * sb,
            up[2] * cb - right[2] * sb
          ];
          right = Vec3.normalize(r2);
          up = Vec3.normalize(u2);
        }

        const tPrev = Vec3.normalize(Vec3.sub(curr.pos, prev.pos));
        const tNext = Vec3.normalize(Vec3.sub(next.pos, curr.pos));
        const crossY = tPrev[2] * tNext[0] - tPrev[0] * tNext[2];
        const ds = Math.max(0.1, Vec3.dist(prev.pos, next.pos) * 0.5);
        curr.tangent = tan;
        curr.right = right;
        curr.up = up;
        curr.curvature = crossY / ds;
        curr.yaw = Math.atan2(tan[0], tan[2]);
      }

      this.samples = raw;
    }

    wrapS(s) {
      const L = this.totalLength;
      return ((s % L) + L) % L;
    }

    sample(s) {
      const ws = this.wrapS(s);
      const arr = this.samples;
      let lo = 0, hi = arr.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (arr[mid].s <= ws) lo = mid;
        else hi = mid - 1;
      }
      const a = arr[lo];
      const b = arr[(lo + 1) % arr.length];
      const segLen = (lo === arr.length - 1 ? this.totalLength - a.s : b.s - a.s) || 1;
      const t = MathUtil.clamp((ws - a.s) / segLen, 0, 1);

      const pos = Vec3.lerp(a.pos, b.pos, t);
      const tangent = Vec3.normalize(Vec3.lerp(a.tangent, b.tangent, t));
      const right = Vec3.normalize(Vec3.lerp(a.right, b.right, t));
      const up = Vec3.normalize(Vec3.lerp(a.up, b.up, t));
      return {
        s: ws,
        pos,
        tangent,
        right,
        up,
        width: MathUtil.lerp(a.width, b.width, t),
        bank: MathUtil.lerp(a.bank, b.bank, t),
        curvature: MathUtil.lerp(a.curvature, b.curvature, t),
        yaw: Math.atan2(tangent[0], tangent[2]),
        zone: a.zone
      };
    }

    projectPoint(pos, hintS = null) {
      const arr = this.samples;
      const n = arr.length;
      let bestIdx = 0;
      let bestD2 = Infinity;

      if (hintS !== null) {
        const approxIdx = Math.floor((this.wrapS(hintS) / this.totalLength) * n) % n;
        const window = 40;
        for (let k = -window; k <= window; k++) {
          const i = (approxIdx + k + n) % n;
          const p = arr[i].pos;
          const dx = pos[0] - p[0], dz = pos[2] - p[2];
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
        }
      }
      if (bestD2 > 2500) {
        for (let i = 0; i < n; i++) {
          const p = arr[i].pos;
          const dx = pos[0] - p[0], dz = pos[2] - p[2];
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
        }
      }

      const a = arr[bestIdx];
      const dx = pos[0] - a.pos[0], dy = pos[1] - a.pos[1], dz = pos[2] - a.pos[2];
      const along = dx * a.tangent[0] + dy * a.tangent[1] + dz * a.tangent[2];
      const refined = this.sample(a.s + along);
      const rx = pos[0] - refined.pos[0], ry = pos[1] - refined.pos[1], rz = pos[2] - refined.pos[2];
      const lateral = rx * refined.right[0] + ry * refined.right[1] + rz * refined.right[2];
      const heightAbove = rx * refined.up[0] + ry * refined.up[1] + rz * refined.up[2];
      return {
        s: refined.s,
        lateral,
        heightAbove,
        sample: refined
      };
    }
  }

  MW.MathUtil = MathUtil;
  MW.Vec3 = Vec3;
  MW.Mat4 = Mat4;
  MW.ClosedSpline = ClosedSpline;
})(window.MW);
