window.MW = window.MW || {};

(function (MW) {
  'use strict';

  const { Vec3, MathUtil } = MW;

  // NFS Most Wanted (2005) Weighty Grip-to-Slide Vehicle Physics
  // Features genuine 2D velocity vector (vx, vz), progressive lateral tire grip & slip angle,
  // 4-wheel spring-damper suspension (squat/dive/roll/rebound), counter-steer assist,
  // Drift-Exit Surge, rain tire spray, exhaust backfire pops, and LED taillight light-ribbons!
  class PlayerVehicle {
    constructor(spec, track) {
      this.spec = spec;
      this.track = track;
      this.reset(track, 0, -2.5);
    }

    reset(track, startS = 0, lateral = -2.5) {
      this.track = track;
      const sp = track.spline.sample(startS);
      this.pos = Vec3.add(sp.pos, Vec3.scale(sp.right, lateral));
      this.pos[1] += 0.05;

      // True 2D world velocity vector + scalar forward speed readout
      this.vx = 0;
      this.vz = 0;
      this.vel = [0, 0, 0];
      this.speed = 0; // forward signed speed (m/s)
      this.vLat = 0;  // lateral slide velocity (m/s)
      this.slipAngle = 0;

      this.yaw = sp.yaw;
      this.yawRate = 0;
      this.pitch = 0;
      this.roll = 0;
      this.vy = 0;
      this.grounded = true;
      this.airTime = 0;

      // 4-wheel spring-damper suspension state
      this.suspOffset = 0;
      this.suspVel = 0;
      this.longG = 0;
      this.latG = 0;
      this.prevForwardSpeed = 0;

      // Progressive analog-feel steering & drift
      this.smoothSteer = 0;
      this.steerAngle = 0;
      this.driftAngle = 0;
      this.isDrifting = false;
      this.driftTime = 0;
      this.driftExitBoostTimer = 0;
      this.wheelSpin = 0;
      this.backfireTimer = 0;
      this.isBraking = false;

      this.nitro = this.spec.nitroCap * 0.70;
      this.nitroMax = this.spec.nitroCap;
      this.nitroActive = false;

      this.speedbreaker = 100;
      this.speedbreakerActive = false;

      this.gear = 1;
      this.rpm = 1650;
      this.spikePenaltyTimer = 0;
      this.nearMissCooldown = 0;

      this.s = sp.s;
      this.prevS = sp.s;
      this.lateral = lateral;
      this.lap = 1;
      this.totalDistance = 0;

      this.lastLeftTire = null;
      this.lastRightTire = null;
      this.lastTailL = null;
      this.lastTailR = null;
    }

    getForward() {
      return [Math.sin(this.yaw), 0, Math.cos(this.yaw)];
    }

    getRight() {
      return [-Math.cos(this.yaw), 0, Math.sin(this.yaw)];
    }

    addNitro(amount) {
      this.nitro = MathUtil.clamp(this.nitro + amount, 0, this.nitroMax);
    }

    update(dt, input, renderer, audio, callbacks) {
      const spline = this.track.spline;
      const spec = this.spec;

      // Speedbreaker slow-mo charge & heavy-mass toggle
      if (input.speedbreaker && this.speedbreaker > 7 && Math.abs(this.speed) > 10) {
        this.speedbreakerActive = true;
        this.speedbreaker = Math.max(0, this.speedbreaker - dt * 34);
      } else {
        this.speedbreakerActive = false;
        this.speedbreaker = Math.min(100, this.speedbreaker + dt * 14);
      }

      if (this.spikePenaltyTimer > 0) this.spikePenaltyTimer = Math.max(0, this.spikePenaltyTimer - dt);
      if (this.nearMissCooldown > 0) this.nearMissCooldown = Math.max(0, this.nearMissCooldown - dt);
      if (this.backfireTimer > 0) this.backfireTimer = Math.max(0, this.backfireTimer - dt);
      if (this.driftExitBoostTimer > 0) this.driftExitBoostTimer = Math.max(0, this.driftExitBoostTimer - dt);

      // Decompose current world velocity into car local Forward & Lateral axes
      const fwd = this.getForward();
      const right = this.getRight();
      let vFwd = this.vx * fwd[0] + this.vz * fwd[2];
      let vLat = this.vx * right[0] + this.vz * right[2];

      // Car performance envelope (1 m/s = 3.6 km/h -> 290..385 km/h exhilarating arcade-sim pacing)
      const baseMaxSpeed = (62 + spec.topSpeed * 0.30) * (this.spikePenaltyTimer > 0 ? 0.56 : 1.0);
      const accelPower = (26 + spec.accel * 0.28) * (this.spikePenaltyTimer > 0 ? 0.65 : 1.0);
      const handleFactor = 0.88 + spec.handling * 0.0085;

      // Nitrous Oxide Shockwave
      const wantsNitro = input.nitro && this.nitro > 3 && vFwd > 8;
      if (wantsNitro) {
        if (!this.nitroActive) this.backfireTimer = 0.16;
        this.nitroActive = true;
        this.nitro = Math.max(0, this.nitro - dt * 24);
      } else {
        this.nitroActive = false;
        this.nitro = Math.min(this.nitroMax, this.nitro + dt * 2.5);
      }

      const exitSurge = this.driftExitBoostTimer > 0 ? 1.14 : 1.0;
      const maxSpeed = (this.nitroActive ? baseMaxSpeed * (1.28 * (spec.nitroPower / 1.08)) : baseMaxSpeed) * exitSurge;

      // Progressive analog-feel steering ramp (smooths digital touch buttons into silky turns!)
      const rawSteer = MathUtil.clamp(input.steer, -1, 1);
      const rampSpeed = Math.abs(rawSteer) > Math.abs(this.smoothSteer) ? 9.5 : 13.5;
      this.smoothSteer = MathUtil.damp(this.smoothSteer, rawSteer, rampSpeed, dt);
      this.steerAngle = this.smoothSteer * 0.44;

      // Gas & Brake pedals (supports Auto-Accelerate OR Manual Gas toggle!)
      const braking = !!input.brake;
      this.isBraking = braking && vFwd > 4;
      const throttle = braking ? 0 : (input.throttle !== undefined ? input.throttle : 1.0);

      // Longitudinal Drive / Brake Forces
      if (throttle > 0) {
        const speedRatio = MathUtil.clamp(vFwd / maxSpeed, 0, 1.3);
        const torqueCurve = Math.max(0.24, 1.0 - speedRatio * 0.65);
        const nMult = (this.nitroActive ? 2.15 * spec.nitroPower : 1.0) * exitSurge;
        vFwd += accelPower * torqueCurve * nMult * throttle * dt;
      }
      if (braking) {
        if (vFwd > 2.5) {
          vFwd = Math.max(0, vFwd - 48 * spec.braking * dt);
        } else {
          vFwd = Math.max(-20, vFwd - 18 * dt);
        }
      }

      // Aerodynamic + rolling drag
      const aeroDrag = this.isDrifting ? 0.0020 : 0.0011;
      vFwd -= vFwd * Math.abs(vFwd) * aeroDrag * dt;
      if (!this.nitroActive && this.driftExitBoostTimer <= 0 && vFwd > baseMaxSpeed) {
        vFwd = MathUtil.damp(vFwd, baseMaxSpeed, 2.0, dt);
      }
      vFwd = MathUtil.clamp(vFwd, -20, maxSpeed * 1.08);

      // NFS Most Wanted Weighty Grip-to-Slide Dynamics!
      const speedAbs = Math.abs(vFwd);
      const wantsDrift = this.grounded && (input.drift || (braking && Math.abs(this.smoothSteer) > 0.35)) && speedAbs > 22 && Math.abs(this.smoothSteer) > 0.12;
      if (wantsDrift) {
        this.isDrifting = true;
        this.driftTime += dt;
        // Charge Nitrous rapidly during controlled slides!
        this.addNitro(dt * 21.0);
      } else {
        if (this.isDrifting && this.driftTime > 0.55) {
          // Snappy Drift-Exit Boost when catching the slide cleanly!
          this.driftExitBoostTimer = Math.min(0.9, 0.35 + this.driftTime * 0.28);
          this.backfireTimer = 0.14;
          if (callbacks && callbacks.onDriftComplete) callbacks.onDriftComplete(this.driftTime);
        }
        this.isDrifting = false;
        this.driftTime = 0;
      }

      // Yaw Rate Physics: crisp front turn-in + controlled drift oversteer + subtle counter-steer stabilization
      const speedSteerCurve = MathUtil.clamp(speedAbs / 12, 0, 1) * (1.0 - MathUtil.clamp((speedAbs - 42) / 145, 0, 0.42));
      const sbAuthority = this.speedbreakerActive ? 1.52 : 1.0;
      const driftYawMult = this.isDrifting ? 1.48 : 1.0;
      const dirSign = vFwd >= -0.2 ? 1 : -1;
      const targetYawRate = -this.smoothSteer * 1.88 * handleFactor * driftYawMult * sbAuthority * speedSteerCurve * dirSign;

      // Subtle automatic counter-steer stability so slides feel heroic, never spin-out frustrating
      const slipStabilizer = this.isDrifting ? 0.015 : 0.048;
      const stabilizedYawRate = targetYawRate - vLat * slipStabilizer * dirSign;
      this.yawRate = MathUtil.damp(this.yawRate, stabilizedYawRate, this.isDrifting ? 7.5 : 13.0, dt);
      this.yaw += this.yawRate * dt;

      // Very gentle spline-assist ONLY when hands-off straight (keeps highway cruising planted)
      const projPre = spline.projectPoint(this.pos, this.s);
      const trackYawDiff = MathUtil.wrapAngle(projPre.sample.yaw - this.yaw);
      if (Math.abs(rawSteer) < 0.05 && this.grounded && !this.isDrifting && Math.abs(trackYawDiff) < 0.65 && vFwd > 18) {
        this.yaw += trackYawDiff * 0.95 * dt;
      }

      // Recompute local forward/right after yaw step & apply progressive lateral tire grip!
      const fwd2 = this.getForward();
      const right2 = this.getRight();

      // Kick lateral velocity outward slightly when initiating a handbrake drift (classic MW tail-kick!)
      if (this.isDrifting && Math.abs(vLat) < speedAbs * 0.42) {
        vLat += -this.smoothSteer * 11.5 * dt;
      }

      // Tire Lateral Grip Curve: planted high grip normally, smooth sliding grip during drift
      const latGrip = this.grounded
        ? (this.isDrifting ? 2.55 : (9.2 * handleFactor)) * (this.speedbreakerActive ? 1.65 : 1.0)
        : 0.4;
      vLat = MathUtil.damp(vLat, 0, latGrip, dt);
      // Clamp maximum slip so car always carries forward momentum cleanly through bends
      const maxLatSlide = Math.max(4, speedAbs * (this.isDrifting ? 0.56 : 0.24));
      vLat = MathUtil.clamp(vLat, -maxLatSlide, maxLatSlide);

      // Reconstruct world 2D velocity vector (vx, vz)
      this.vx = fwd2[0] * vFwd + right2[0] * vLat;
      this.vz = fwd2[2] * vFwd + right2[2] * vLat;
      this.vel[0] = this.vx;
      this.vel[2] = this.vz;
      this.speed = vFwd;
      this.vLat = vLat;
      this.slipAngle = Math.atan2(vLat, Math.max(5, Math.abs(vFwd)));
      this.driftAngle = MathUtil.damp(this.driftAngle, MathUtil.clamp(-this.slipAngle * 0.92, -0.52, 0.52), 10, dt);

      // Integrate 2D world position
      this.pos[0] += this.vx * dt;
      this.pos[2] += this.vz * dt;

      // Project onto track spline for elevation, banking, jump ramps & barriers
      const proj = spline.projectPoint(this.pos, this.s);
      const sp = proj.sample;
      let groundY = sp.pos[1] + proj.lateral * Math.sin(sp.bank);

      // Jump Ramps
      let onRamp = false;
      for (let i = 0; i < this.track.ramps.length; i++) {
        const r = this.track.ramps[i];
        let ds = proj.s - r.s;
        const L = spline.totalLength;
        if (ds > L * 0.5) ds -= L;
        if (ds < -L * 0.5) ds += L;
        if (Math.abs(ds) < r.length * 0.55 && Math.abs(proj.lateral - r.lateral) < r.width * 0.58) {
          const frac = MathUtil.clamp((ds + r.length * 0.5) / r.length, 0, 1);
          const rampTop = sp.pos[1] + frac * r.height;
          if (rampTop > groundY) {
            groundY = rampTop;
            onRamp = true;
            if (frac > 0.78 && this.grounded && vFwd > 25) {
              this.vy = Math.min(14.5, vFwd * 0.24);
              this.grounded = false;
              this.addNitro(12);
              if (callbacks && callbacks.onRampLaunch) callbacks.onRampLaunch();
            }
          }
        }
      }

      // Vertical Gravity + 4-Wheel Spring-Damper Landing Compression
      if (!this.grounded) {
        this.vy -= 26.5 * dt;
        this.pos[1] += this.vy * dt;
        this.airTime += dt;
        if (this.pos[1] <= groundY) {
          this.pos[1] = groundY;
          this.suspVel = Math.max(-4.5, this.vy * 0.25); // Compress suspension on landing!
          if (this.airTime > 0.35 && callbacks && callbacks.onLanding) {
            callbacks.onLanding(this.airTime);
          }
          this.vy = 0;
          this.grounded = true;
          this.airTime = 0;
        }
      } else {
        this.pos[1] = MathUtil.damp(this.pos[1], groundY, 24, dt);
      }

      // Solve Suspension Spring-Damper (k = 65, c = 11)
      const springForce = -65.0 * this.suspOffset - 11.0 * this.suspVel;
      this.suspVel += springForce * dt;
      this.suspOffset = MathUtil.clamp(this.suspOffset + this.suspVel * dt, -0.18, 0.14);

      // Guardrail Deflection (dt-scaled smooth slide along barrier, zero snagging!)
      const maxLat = sp.width * 0.5 - 1.15;
      if (Math.abs(proj.lateral) > maxLat) {
        const sign = Math.sign(proj.lateral);
        const clampedLat = sign * maxLat;
        const clampedPos = Vec3.add(sp.pos, Vec3.scale(sp.right, clampedLat));
        this.pos[0] = clampedPos[0];
        this.pos[2] = clampedPos[2];

        // Project velocity smoothly along track tangent so you glide off barriers cleanly
        const alignDiff = MathUtil.wrapAngle(sp.yaw - this.yaw);
        this.yaw += alignDiff * Math.min(1.0, 9.5 * dt);
        const vAlong = this.vx * sp.tangent[0] + this.vz * sp.tangent[2];
        const dampedAlong = vAlong * Math.pow(0.76, dt);
        this.vx = sp.tangent[0] * dampedAlong;
        this.vz = sp.tangent[2] * dampedAlong;
        this.speed = dampedAlong;

        if (Math.abs(dampedAlong) > 18) {
          if (Math.random() < 0.55) {
            const sparkPos = [this.pos[0] + sp.right[0] * sign * 0.96, this.pos[1] + 0.45, this.pos[2] + sp.right[2] * sign * 0.96];
            for (let k = 0; k < 4; k++) {
              renderer.spawnParticle(
                sparkPos,
                [(Math.random() - 0.5) * 8 - this.vx * 0.14, 2.2 + Math.random() * 5.2, (Math.random() - 0.5) * 8 - this.vz * 0.14],
                [1.0, 0.72 + Math.random() * 0.25, 0.20, 1.0],
                0.24, 0.34 + Math.random() * 0.25, -18
              );
            }
          }
          if (callbacks && callbacks.onWallScrape) callbacks.onWallScrape(Math.abs(dampedAlong));
        }
        this.lateral = clampedLat;
      } else {
        this.lateral = proj.lateral;
      }

      // Compute Longitudinal & Lateral G-Forces for Real Weight-Transfer Pitch & Roll!
      const accelG = MathUtil.clamp((vFwd - this.prevForwardSpeed) / Math.max(0.005, dt) / 28, -1.2, 1.4);
      this.prevForwardSpeed = vFwd;
      this.longG = MathUtil.damp(this.longG, accelG, 10, dt);
      const rawLatG = MathUtil.clamp((this.yawRate * vFwd) / 34, -1.4, 1.4);
      this.latG = MathUtil.damp(this.latG, rawLatG, 9, dt);

      const slopePitch = onRamp ? -0.18 : -Math.asin(MathUtil.clamp(sp.tangent[1], -0.4, 0.4));
      const weightPitch = -this.longG * 0.055 + (this.nitroActive ? -0.025 : 0);
      const targetPitch = this.grounded ? (slopePitch + weightPitch) : MathUtil.clamp(-this.vy * 0.030, -0.34, 0.26);
      const targetRoll = sp.bank - this.latG * 0.072 + this.driftAngle * 0.08;
      this.pitch = MathUtil.damp(this.pitch, targetPitch, 11, dt);
      this.roll = MathUtil.damp(this.roll, targetRoll, 11, dt);

      // Wheel Spin, 6-Speed Sequential Gearbox & RPM
      this.wheelSpin += (this.speed / 0.36) * dt;
      const kmh = Math.abs(this.speed * 3.6);
      const gearThresholds = [0, 68, 122, 178, 236, 294, 365];
      let newGear = 1;
      for (let g = 1; g <= 6; g++) {
        if (kmh >= gearThresholds[g - 1]) newGear = g;
      }
      if (newGear > this.gear) {
        this.backfireTimer = 0.13; // Crisp turbo exhaust pop on upshift!
        if (audio) audio.playGearShift();
      }
      this.gear = newGear;
      const gLow = gearThresholds[this.gear - 1];
      const gHigh = gearThresholds[this.gear] || 420;
      const gFrac = MathUtil.clamp((kmh - gLow) / Math.max(1, gHigh - gLow), 0, 1);
      this.rpm = MathUtil.damp(this.rpm, 2200 + gFrac * 6500 + (this.nitroActive ? 650 : 0), 15, dt);

      // Track Distance & Lap Counter
      let ds = proj.s - this.prevS;
      const L = spline.totalLength;
      if (ds < -L * 0.5) {
        ds += L;
        this.lap += 1;
        if (callbacks && callbacks.onLapComplete) callbacks.onLapComplete(this.lap);
      } else if (ds > L * 0.5) {
        ds -= L;
      }
      this.totalDistance += ds;
      this.prevS = proj.s;
      this.s = proj.s;

      // VFX: Tire Skid Marks, Rain Water-Spray Mist, Drift Smoke, Nitro Sparks & Glowing LED Taillight Ribbons!
      const rearCenter = [this.pos[0] - fwd2[0] * 1.45, this.pos[1], this.pos[2] - fwd2[2] * 1.45];
      const rearL = [rearCenter[0] - right2[0] * 0.88, rearCenter[1], rearCenter[2] - right2[2] * 0.88];
      const rearR = [rearCenter[0] + right2[0] * 0.88, rearCenter[1], rearCenter[2] + right2[2] * 0.88];

      // Rain tire water spray mist at high speed on soaked roads!
      if (this.grounded && kmh > 85 && renderer.env && renderer.env.rain > 0.2 && Math.random() < 0.72) {
        for (const tp of [rearL, rearR]) {
          renderer.spawnParticle(
            [tp[0], tp[1] + 0.22, tp[2]],
            [-fwd2[0] * 4 + (Math.random() - 0.5) * 2.5, 1.2 + Math.random() * 1.8, -fwd2[2] * 4 + (Math.random() - 0.5) * 2.5],
            [0.62, 0.74, 0.88, 0.22],
            0.95 + Math.random() * 0.65,
            0.40 + Math.random() * 0.25,
            -1.2
          );
        }
      }

      // Drift Skid Marks & Thick Tire Smoke
      if (this.grounded && (this.isDrifting || Math.abs(this.slipAngle) > 0.22 || (braking && kmh > 90))) {
        if (this.lastLeftTire && Vec3.dist(this.lastLeftTire, rearL) < 7) {
          renderer.addSkidSegment(this.lastLeftTire, rearL, right2, 0.30);
          renderer.addSkidSegment(this.lastRightTire, rearR, right2, 0.30);
        }
        this.lastLeftTire = rearL;
        this.lastRightTire = rearR;
        if (Math.random() < 0.88) {
          for (const tp of [rearL, rearR]) {
            renderer.spawnParticle(
              [tp[0], tp[1] + 0.20, tp[2]],
              [(Math.random() - 0.5) * 2.6, 1.0 + Math.random() * 1.5, (Math.random() - 0.5) * 2.6],
              [0.74, 0.78, 0.86, 0.32],
              0.85 + Math.random() * 0.65,
              0.55 + Math.random() * 0.35,
              0.5
            );
          }
        }
      } else {
        this.lastLeftTire = null;
        this.lastRightTire = null;
      }

      // Glowing Red LED Taillight Ribbons at high speed (iconic NFS / Asphalt look!)
      if (renderer.addTaillightRibbon && kmh > 105) {
        const tailBase = [this.pos[0] - fwd2[0] * 2.30, this.pos[1] + 0.74 + this.suspOffset, this.pos[2] - fwd2[2] * 2.30];
        const tL = [tailBase[0] - right2[0] * 0.66, tailBase[1], tailBase[2] - right2[2] * 0.66];
        const tR = [tailBase[0] + right2[0] * 0.66, tailBase[1], tailBase[2] + right2[2] * 0.66];
        if (this.lastTailL && Vec3.dist(this.lastTailL, tL) < 12) {
          const ribCol = this.nitroActive
            ? [0.18, 0.78, 1.0, 0.75]
            : (this.isBraking ? [1.0, 0.08, 0.05, 0.92] : [1.0, 0.06, 0.05, 0.55]);
          const ribW = this.isBraking || this.nitroActive ? 0.16 : 0.10;
          renderer.addTaillightRibbon(this.lastTailL, tL, ribCol, ribW);
          renderer.addTaillightRibbon(this.lastTailR, tR, ribCol, ribW);
        }
        this.lastTailL = tL;
        this.lastTailR = tR;
      } else {
        this.lastTailL = null;
        this.lastTailR = null;
      }

      // Nitrous blue plasma exhaust sparks
      if (this.nitroActive) {
        for (let k = 0; k < 2; k++) {
          const ex = [rearCenter[0] + right2[0] * (k === 0 ? -0.48 : 0.48), this.pos[1] + 0.28, rearCenter[2] + right2[2] * (k === 0 ? -0.48 : 0.48)];
          renderer.spawnParticle(
            ex,
            [-fwd2[0] * 14 + (Math.random() - 0.5) * 2.0, 0.3 + Math.random() * 0.8, -fwd2[2] * 14 + (Math.random() - 0.5) * 2.0],
            [0.18, 0.82, 1.0, 0.95],
            0.38 + Math.random() * 0.26,
            0.18 + Math.random() * 0.12,
            0
          );
        }
      }
    }
  }

  MW.PlayerVehicle = PlayerVehicle;
})(window.MW);
