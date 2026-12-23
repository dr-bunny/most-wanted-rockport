window.MW = window.MW || {};

(function (MW) {
  'use strict';

  const { Vec3, MathUtil, Data } = MW;

  class AIVehicle {
    constructor(opts) {
      this.kind = opts.kind; // 'rival' | 'police' | 'traffic'
      this.name = opts.name || '';
      this.carId = opts.carId || 'm3_gtr';
      this.archetype = opts.archetype || 'coupe_gt';
      this.paintHex = opts.paintHex || '#c81d25';
      this.paintRgb = MathUtil.hexToRgb(this.paintHex);
      this.liveryId = opts.liveryId || 'clean';
      this.policeTier = opts.policeTier || 0; // 1=Cruiser, 2=Rhino SUV, 3=Interceptor

      this.s = opts.s || 0;
      this.prevS = this.s;
      this.lateral = opts.lateral || 0;
      this.targetLateral = this.lateral;
      this.speed = opts.speed || 25;
      this.baseSpeed = opts.baseSpeed || 62;
      this.skill = opts.skill || 0.85;
      this.direction = opts.direction || 1; // +1 forward, -1 oncoming
      this.lap = 1;
      this.totalDistance = opts.s || 0;

      this.pos = [0, 0, 0];
      this.yaw = 0;
      this.pitch = 0;
      this.roll = 0;
      this.wheelSpin = 0;
      this.nitroActive = false;
      this.wrecked = false;
      this.wreckTimer = 0;
      this.wreckVel = [0, 0, 0];
      this.wreckSpin = 0;
      this.isRoadblock = !!opts.isRoadblock;
      this.nearMissed = false;
      this.laneTimer = 1 + Math.random() * 3;
      this.mass = opts.mass || (this.policeTier === 2 ? 1.85 : 1.0);
    }
  }

  class WorldAISystem {
    constructor(track, mode, config) {
      this.track = track;
      this.mode = mode; // 'blacklist' | 'quick_race' | 'pursuit'
      this.config = config || {};

      this.rivals = [];
      this.traffic = [];
      this.police = [];
      this.roadblocks = [];

      // Pursuit state
      this.pursuitActive = (mode === 'pursuit');
      this.heat = config.startHeat || (mode === 'pursuit' ? 2 : 1);
      this.heatProgress = 0;
      this.bounty = 0;
      this.copWrecks = 0;
      this.breakersHit = 0;
      this.bustedMeter = 0; // 0..100
      this.cooldownMeter = 0; // 0..100
      this.inCooldown = false;
      this.inHidingSpot = false;
      this.pursuitTime = 0;
      this.roadblockTimer = 14;
      this.copSpawnTimer = 2.0;

      this._initTraffic();
      this._initRivals();
      if (this.pursuitActive) {
        this.spawnPoliceWave(2);
      }
    }

    _initTraffic() {
      const L = this.track.spline.totalLength;
      const colors = ['#cbd5e1', '#64748b', '#991b1b', '#1d4ed8', '#a16207', '#334155', '#e2e8f0'];
      const count = 9;
      for (let i = 0; i < count; i++) {
        const s = (L * (i + 0.65) / count) % L;
        const oncoming = i % 2 === 1;
        const lane = oncoming ? -4.8 : 4.8;
        const car = new AIVehicle({
          kind: 'traffic',
          archetype: 'traffic',
          paintHex: colors[i % colors.length],
          liveryId: 'clean',
          s,
          lateral: lane,
          speed: 20 + Math.random() * 8,
          baseSpeed: 22 + Math.random() * 8,
          direction: oncoming ? -1 : 1,
          mass: 1.1
        });
        this._syncFromSpline(car);
        this.traffic.push(car);
      }
    }

    _initRivals() {
      if (this.mode === 'pursuit') return;
      if (this.mode === 'blacklist' && this.config.rival) {
        const r = this.config.rival;
        const carDef = Data.CARS.find(c => c.id === r.carId) || Data.CARS[0];
        const paintObj = Data.PAINTS.find(p => p.id === r.paint) || Data.PAINTS[2];
        const boss = new AIVehicle({
          kind: 'rival',
          name: r.name,
          carId: r.carId,
          archetype: carDef.archetype,
          paintHex: paintObj.hex,
          liveryId: r.livery || 'blacklist_slash',
          s: 12,
          lateral: 2.8,
          speed: 0,
          baseSpeed: 64 + r.skill * 24,
          skill: r.skill
        });
        this._syncFromSpline(boss);
        this.rivals.push(boss);
      } else {
        // Quick Race: 3 distinct rivals on starting grid
        const picks = [
          { name: 'VEX',   carId: 'jdm_tuner',   paint: '#1c5ed6', livery: 'dual_stripe',     s: 8,  lat:  3.0, skill: 0.84 },
          { name: 'KIRA',  carId: 'v10_exotic',  paint: '#e0a81e', livery: 'carbon_hood',     s: 15, lat: -2.8, skill: 0.90 },
          { name: 'AXEL',  carId: 'muscle_boss', paint: '#c81d25', livery: 'blacklist_slash', s: 22, lat:  3.0, skill: 0.87 }
        ];
        picks.forEach(p => {
          const carDef = Data.CARS.find(c => c.id === p.carId) || Data.CARS[0];
          const rv = new AIVehicle({
            kind: 'rival',
            name: p.name,
            carId: p.carId,
            archetype: carDef.archetype,
            paintHex: p.paint,
            liveryId: p.livery,
            s: p.s,
            lateral: p.lat,
            speed: 0,
            baseSpeed: 62 + p.skill * 22,
            skill: p.skill
          });
          this._syncFromSpline(rv);
          this.rivals.push(rv);
        });
      }
    }

    _syncFromSpline(v) {
      const sp = this.track.spline.sample(v.s);
      v.pos = Vec3.add(sp.pos, Vec3.scale(sp.right, v.lateral));
      v.pos[1] += 0.05;
      v.yaw = v.direction >= 0 ? sp.yaw : sp.yaw + Math.PI;
      v.pitch = -Math.asin(MathUtil.clamp(sp.tangent[1] * v.direction, -0.35, 0.35));
      v.roll = sp.bank * v.direction;
    }

    triggerPursuit(player, notify) {
      if (this.pursuitActive) return;
      this.pursuitActive = true;
      this.inCooldown = false;
      this.cooldownMeter = 0;
      this.bustedMeter = 0;
      this.spawnPoliceWave(2, player);
      if (notify) notify('POLICE PURSUIT INITIATED!', 'HEAT LEVEL ' + this.heat + ' // EVADE OR WRECK UNITS', 'alert');
    }

    spawnPoliceWave(count, player) {
      const L = this.track.spline.totalLength;
      const baseS = player ? player.s : 0;
      const maxActive = Math.min(6, 2 + this.heat);
      for (let i = 0; i < count; i++) {
        if (this.police.filter(p => !p.wrecked && !p.isRoadblock).length >= maxActive) break;
        let tier = 1;
        let archetype = 'police_cruiser';
        let livery = 'police_rpd';
        let baseSpeed = 76;
        let paintHex = '#ffffff';

        if (this.heat >= 4 && Math.random() < 0.55) {
          tier = 3;
          archetype = 'exotic';
          livery = 'police_interceptor';
          baseSpeed = 94;
          paintHex = '#e2e8f0';
        } else if (this.heat >= 3 && Math.random() < 0.45) {
          tier = 2;
          archetype = 'suv_rhino';
          livery = 'police_rhino';
          baseSpeed = 79;
          paintHex = '#1e242d';
        }

        // Rhinos can charge head-on, others pursue from behind or ahead!
        const ahead = (tier === 2 && Math.random() < 0.6);
        const spawnS = (baseS + (ahead ? 125 + i * 25 : -42 - i * 18) + L) % L;
        const cop = new AIVehicle({
          kind: 'police',
          name: tier === 3 ? 'INTERCEPTOR' : (tier === 2 ? 'RHINO SUV' : 'RPD CRUISER'),
          archetype,
          paintHex,
          liveryId: livery,
          policeTier: tier,
          s: spawnS,
          lateral: (Math.random() - 0.5) * 8,
          speed: player ? Math.max(38, player.speed * 0.92) : 45,
          baseSpeed,
          direction: ahead ? -1 : 1
        });
        this._syncFromSpline(cop);
        this.police.push(cop);
      }
    }

    spawnRoadblock(player, notify) {
      const L = this.track.spline.totalLength;
      const rbS = (player.s + 170) % L;
      const sp = this.track.spline.sample(rbS);
      const hasSpike = this.heat >= 4;
      const gapSide = Math.random() < 0.5 ? -1 : 1; // Leave a navigable gap on one side
      const gapLat = gapSide * (sp.width * 0.28);

      // Remove old distant roadblocks
      this.roadblocks = this.roadblocks.filter(rb => {
        const d = Vec3.dist2D(rb.pos, player.pos);
        return d < 280;
      });

      const units = [];
      const positions = [-sp.width * 0.30, 0, sp.width * 0.30];
      positions.forEach(lat => {
        if (Math.abs(lat - gapLat) < 3.5) return; // Leave gap!
        const u = new AIVehicle({
          kind: 'police',
          name: 'ROADBLOCK',
          archetype: this.heat >= 3 ? 'suv_rhino' : 'police_cruiser',
          paintHex: this.heat >= 3 ? '#1e242d' : '#ffffff',
          liveryId: this.heat >= 3 ? 'police_rhino' : 'police_rpd',
          policeTier: this.heat >= 3 ? 2 : 1,
          s: rbS,
          lateral: lat,
          speed: 0,
          direction: 1,
          isRoadblock: true
        });
        this._syncFromSpline(u);
        // Angle roadblock cars diagonally across the highway
        u.yaw += 1.25;
        units.push(u);
        this.police.push(u);
      });

      this.roadblocks.push({
        s: rbS,
        pos: sp.pos,
        yaw: sp.yaw,
        gapLat,
        spikeLat: hasSpike ? gapLat * 0.55 : null,
        hasSpike,
        cleared: false
      });

      if (notify) {
        notify(
          hasSpike ? 'ROADBLOCK & SPIKE STRIP AHEAD!' : 'POLICE ROADBLOCK AHEAD!',
          hasSpike ? 'USE SPEEDBREAKER TO THREAD THE GAP!' : 'AIM FOR THE OPEN SHOULDER OR SMASH THROUGH!',
          'warning'
        );
      }
    }

    update(dt, player, renderer, audio, notify, onHaptic) {
      const spline = this.track.spline;
      const L = spline.totalLength;

      // Auto-trigger pursuit during races once player hits high speed or passes 18% track
      if (!this.pursuitActive && this.mode !== 'pursuit' && player.totalDistance > 360 && player.speed > 42) {
        this.triggerPursuit(player, notify);
      }

      // Update Traffic
      for (let i = 0; i < this.traffic.length; i++) {
        const t = this.traffic[i];
        if (t.wrecked) {
          this._updateWrecked(t, dt);
          if (t.wreckTimer <= 0) {
            t.wrecked = false;
            t.s = (player.s + 220 + Math.random() * 200) % L;
            t.speed = t.baseSpeed;
            this._syncFromSpline(t);
          }
          continue;
        }
        t.s = spline.wrapS(t.s + t.speed * t.direction * dt);
        t.wheelSpin += (t.speed / 0.35) * dt;
        this._syncFromSpline(t);

        // Near-miss check for Asphalt-style bonus nitro & bounty
        const dist = Vec3.dist2D(t.pos, player.pos);
        if (dist < 4.8 && dist > 2.2 && player.speed > 44 && !t.nearMissed && player.nearMissCooldown <= 0) {
          t.nearMissed = true;
          player.nearMissCooldown = 0.85;
          player.addNitro(14);
          this.bounty += 250 * this.heat;
          if (notify) notify('NEAR MISS!', '+' + (250 * this.heat) + ' BOUNTY  //  +NITRO', 'bonus');
        } else if (dist > 20) {
          t.nearMissed = false;
        }
      }

      // Update Rivals
      for (let i = 0; i < this.rivals.length; i++) {
        const r = this.rivals[i];
        // Subtle rubber-banding relative to player
        const distAhead = r.totalDistance - player.totalDistance;
        let rbMult = 1.0;
        if (distAhead > 110) rbMult = 0.88;
        else if (distAhead < -95) rbMult = 1.12;

        const spAhead = spline.sample(r.s + 38);
        const curveSlow = 1.0 - MathUtil.clamp(Math.abs(spAhead.curvature) * 18, 0, 0.28);
        const targetSpd = r.baseSpeed * rbMult * curveSlow;
        r.speed = MathUtil.damp(r.speed, targetSpd, 1.8, dt);
        r.nitroActive = (distAhead < -35 && Math.abs(spAhead.curvature) < 0.008);
        if (r.nitroActive) r.speed = Math.min(r.baseSpeed * 1.24, r.speed + 12 * dt);

        r.laneTimer -= dt;
        if (r.laneTimer <= 0) {
          r.laneTimer = 1.5 + Math.random() * 2.5;
          r.targetLateral = (Math.random() - 0.5) * (spAhead.width * 0.55);
        }
        r.lateral = MathUtil.damp(r.lateral, r.targetLateral, 2.4, dt);

        const prevS = r.s;
        r.s = spline.wrapS(r.s + r.speed * dt);
        let ds = r.s - prevS;
        if (ds < -L * 0.5) { ds += L; r.lap += 1; }
        r.totalDistance += ds;
        r.wheelSpin += (r.speed / 0.36) * dt;
        this._syncFromSpline(r);
      }

      // Update Destructible Pursuit Breakers
      for (let i = 0; i < this.track.pursuitBreakers.length; i++) {
        const pb = this.track.pursuitBreakers[i];
        if (!pb.triggered) {
          const d = Vec3.dist2D(pb.pos, player.pos);
          if (d < 6.8) {
            pb.triggered = true;
            pb.collapseTime = 0.01;
            pb.respawnTimer = 45;
            this.breakersHit++;
            player.addNitro(45);
            renderer.fx.takedownFlash = 1.0;
            if (audio) audio.playExplosion();
            if (onHaptic) onHaptic(180, 255);

            // Explosion particles
            for (let k = 0; k < 48; k++) {
              renderer.spawnParticle(
                [pb.pos[0] + (Math.random() - 0.5) * 6, pb.pos[1] + 2 + Math.random() * 5, pb.pos[2] + (Math.random() - 0.5) * 6],
                [(Math.random() - 0.5) * 20, 5 + Math.random() * 14, (Math.random() - 0.5) * 20],
                k % 2 === 0 ? [1.0, 0.55, 0.12, 1.0] : [1.0, 0.90, 0.45, 1.0],
                1.4 + Math.random() * 1.4,
                0.75 + Math.random() * 0.65,
                -15
              );
            }

            // Wreck all police units within blast radius (42m)
            let wreckedCount = 0;
            this.police.forEach(cop => {
              if (!cop.wrecked && Vec3.dist2D(cop.pos, pb.pos) < 44) {
                this._wreckCop(cop, player, renderer, 3500 * this.heat);
                wreckedCount++;
              }
            });
            const bonus = 4000 * this.heat + wreckedCount * 3500 * this.heat;
            this.bounty += bonus;
            if (notify) {
              notify(
                'PURSUIT BREAKER!',
                wreckedCount > 0 ? `${wreckedCount} POLICE UNITS WRECKED! +${bonus.toLocaleString()} BOUNTY` : `STRUCTURE COLLAPSED! +${bonus.toLocaleString()} BOUNTY`,
                'takedown'
              );
            }
          }
        } else {
          pb.collapseTime = Math.min(1.0, pb.collapseTime + dt * 1.6);
          pb.respawnTimer -= dt;
          if (pb.respawnTimer <= 0) {
            pb.triggered = false;
            pb.collapseTime = 0;
          }
        }
      }

      // Update Police Pursuit Logic
      let closestCopDist = Infinity;
      let closestCop = null;
      let closeBoxingCops = 0;

      if (this.pursuitActive) {
        this.pursuitTime += dt;
        this.bounty += dt * 95 * this.heat;
        this.heatProgress += dt * 3.2;

        // Heat Level Escalation (1 -> 5)
        if (this.heat < 5 && this.heatProgress >= 100) {
          this.heat++;
          this.heatProgress = 0;
          this.spawnPoliceWave(2, player);
          const unitLabel = this.heat === 2 ? 'ROLLING ROADBLOCKS ACTIVE' :
                            this.heat === 3 ? 'HEAVY RHINO SUVS DEPLOYED' :
                            this.heat === 4 ? 'FEDERAL INTERCEPTORS & SPIKE STRIPS' :
                                              'MAXIMUM HEAT // FULL ROCKPORT MANHUNT';
          if (notify) notify('HEAT LEVEL ' + this.heat + '!', unitLabel, 'alert');
        }

        // Spawn reinforcements if active count drops
        this.copSpawnTimer -= dt;
        if (this.copSpawnTimer <= 0 && !this.inCooldown) {
          this.copSpawnTimer = Math.max(4.5, 11 - this.heat * 1.4);
          this.spawnPoliceWave(1, player);
        }

        // Roadblocks at Heat >= 2
        if (this.heat >= 2 && !this.inCooldown) {
          this.roadblockTimer -= dt;
          if (this.roadblockTimer <= 0) {
            this.roadblockTimer = Math.max(13, 24 - this.heat * 2.2);
            this.spawnRoadblock(player, notify);
          }
        }

        // Check spike strips in roadblocks
        for (let i = 0; i < this.roadblocks.length; i++) {
          const rb = this.roadblocks[i];
          if (rb.hasSpike && !rb.cleared) {
            let ds = player.s - rb.s;
            if (ds > L * 0.5) ds -= L;
            if (ds < -L * 0.5) ds += L;
            if (Math.abs(ds) < 2.2 && Math.abs(player.lateral - rb.spikeLat) < 2.6 && player.grounded) {
              rb.cleared = true;
              player.spikePenaltyTimer = 4.0;
              player.speed *= 0.55;
              renderer.fx.damageFlash = 1.0;
              if (audio) audio.playCrash(1.0);
              if (onHaptic) onHaptic(220, 255);
              if (notify) notify('SPIKE STRIP HIT!', 'TIRES SHREDDED — SPEED REDUCED!', 'alert');
            }
          }
        }
      }

      // Update each Police Unit
      for (let i = this.police.length - 1; i >= 0; i--) {
        const c = this.police[i];
        if (c.wrecked) {
          this._updateWrecked(c, dt);
          if (c.wreckTimer <= 0) {
            this.police.splice(i, 1);
          }
          continue;
        }
        if (c.isRoadblock) {
          const d = Vec3.dist2D(c.pos, player.pos);
          if (d < closestCopDist) { closestCopDist = d; closestCop = c; }
          if (d > 290) this.police.splice(i, 1);
          continue;
        }

        // Active pursuit steering towards player along spline
        let ds = player.s - c.s;
        if (ds > L * 0.5) ds -= L;
        if (ds < -L * 0.5) ds += L;

        if (c.direction < 0) {
          // Oncoming Rhino SUV charges player's lane!
          c.speed = MathUtil.damp(c.speed, c.baseSpeed * 0.88, 2.0, dt);
          c.targetLateral = MathUtil.clamp(player.lateral, -8, 8);
          c.lateral = MathUtil.damp(c.lateral, c.targetLateral, 2.8, dt);
          c.s = spline.wrapS(c.s - c.speed * dt);
          if (ds > 45) {
            // Passed player -> turn around and pursue!
            c.direction = 1;
          }
        } else {
          // Catch-up & PIT maneuver
          let desiredSpeed = c.baseSpeed;
          if (ds > 25) desiredSpeed = Math.max(c.baseSpeed * 1.15, player.speed + 16);
          else if (ds < -14) desiredSpeed = Math.max(22, player.speed - 14);
          else desiredSpeed = player.speed + 5;

          c.speed = MathUtil.damp(c.speed, Math.min(desiredSpeed, 108), 3.0, dt);
          c.targetLateral = MathUtil.clamp(player.lateral + (i % 2 === 0 ? 1.9 : -1.9), -9, 9);
          c.lateral = MathUtil.damp(c.lateral, c.targetLateral, 3.8, dt);
          c.s = spline.wrapS(c.s + c.speed * dt);
        }

        c.wheelSpin += (c.speed / 0.36) * dt;
        this._syncFromSpline(c);

        const d = Vec3.dist2D(c.pos, player.pos);
        if (d < closestCopDist) { closestCopDist = d; closestCop = c; }
        if (d < 13.5) closeBoxingCops++;
      }

      // Check Hiding Spots & Cooldown / Busted state
      this.inHidingSpot = false;
      for (let i = 0; i < this.track.hidingSpots.length; i++) {
        if (Vec3.dist2D(this.track.hidingSpots[i].pos, player.pos) < this.track.hidingSpots[i].radius) {
          this.inHidingSpot = true;
          break;
        }
      }

      let bustedTriggered = false;
      let evadedTriggered = false;

      if (this.pursuitActive) {
        if (closestCopDist > 105 || this.police.filter(p => !p.wrecked).length === 0) {
          this.inCooldown = true;
          const rate = this.inHidingSpot ? 28 : 9.5;
          this.cooldownMeter = Math.min(100, this.cooldownMeter + dt * rate);
          this.bustedMeter = Math.max(0, this.bustedMeter - dt * 35);
          if (this.cooldownMeter >= 100) {
            evadedTriggered = true;
            this.pursuitActive = false;
            this.inCooldown = false;
            this.cooldownMeter = 0;
            this.police.length = 0;
            this.roadblocks.length = 0;
          }
        } else {
          this.inCooldown = false;
          this.cooldownMeter = Math.max(0, this.cooldownMeter - dt * 20);
          // Busted meter fills when pinned at low speed near cops
          if (closeBoxingCops > 0 && Math.abs(player.speed * 3.6) < 34) {
            this.bustedMeter = Math.min(100, this.bustedMeter + dt * (22 + closeBoxingCops * 10));
            if (this.bustedMeter >= 100) {
              bustedTriggered = true;
            }
          } else {
            this.bustedMeter = Math.max(0, this.bustedMeter - dt * 28);
          }
        }
      }

      // Vehicle-to-Vehicle Collisions (Player vs Police, Rivals, Traffic)
      const allOthers = this.police.concat(this.rivals, this.traffic);
      for (let i = 0; i < allOthers.length; i++) {
        const v = allOthers[i];
        if (v.wrecked) continue;
        const dx = player.pos[0] - v.pos[0];
        const dz = player.pos[2] - v.pos[2];
        const dist = Math.hypot(dx, dz);
        const minDist = 2.65;
        if (dist < minDist && dist > 0.001 && Math.abs(player.pos[1] - v.pos[1]) < 2.2) {
          const nx = dx / dist, nz = dz / dist;
          const overlap = minDist - dist;
          player.pos[0] += nx * overlap * 0.65;
          player.pos[2] += nz * overlap * 0.65;
          v.lateral -= (nx * Math.cos(player.yaw) - nz * Math.sin(player.yaw)) * 1.4;

          const impactSpeed = Math.abs(player.speed - v.speed * v.direction);
          // Sparks burst
          for (let k = 0; k < 14; k++) {
            renderer.spawnParticle(
              [(player.pos[0] + v.pos[0]) * 0.5, player.pos[1] + 0.65, (player.pos[2] + v.pos[2]) * 0.5],
              [(Math.random() - 0.5) * 14, 3 + Math.random() * 8, (Math.random() - 0.5) * 14],
              [1.0, 0.78, 0.25, 1.0],
              0.35, 0.42 + Math.random() * 0.3, -18
            );
          }
          if (audio) audio.playCrash(MathUtil.clamp(impactSpeed / 45, 0.35, 1.0));
          if (onHaptic) onHaptic(90, 210);

          // Hybrid Asphalt Takedown: smashing police at high speed / Nitrous / Speedbreaker wrecks them!
          const takedownPower = (player.speed * 3.6) * (player.nitroActive ? 1.45 : 1.0) * (player.speedbreakerActive ? 1.35 : 1.0) * player.spec.mass;
          if (v.kind === 'police' && (takedownPower > 145 || (v.isRoadblock && takedownPower > 115))) {
            const reward = (v.policeTier === 3 ? 5000 : v.policeTier === 2 ? 4000 : 2500) * this.heat;
            this._wreckCop(v, player, renderer, reward);
            this.bounty += reward;
            this.heatProgress += 26;
            player.addNitro(32);
            renderer.fx.takedownFlash = 1.0;
            if (notify) notify('COP TAKEDOWN!', `${v.name} WRECKED! +${reward.toLocaleString()} BOUNTY  //  +NITRO`, 'takedown');
            player.speed *= 0.92;
          } else if (v.kind === 'traffic' && takedownPower > 160) {
            v.wrecked = true;
            v.wreckTimer = 3.5;
            v.wreckVel = [-nx * 18 + player.vel[0] * 0.6, 5.5, -nz * 18 + player.vel[2] * 0.6];
            v.wreckSpin = (Math.random() - 0.5) * 10;
            player.speed *= 0.78;
            renderer.fx.damageFlash = 0.7;
          } else {
            player.speed *= (v.policeTier === 2 ? 0.74 : 0.86);
            renderer.fx.damageFlash = 0.55;
          }
        }
      }

      return {
        closestCop,
        closestCopDist,
        bustedTriggered,
        evadedTriggered
      };
    }

    _wreckCop(cop, player, renderer, reward) {
      cop.wrecked = true;
      cop.wreckTimer = 3.2;
      this.copWrecks++;
      const dir = Vec3.normalize(Vec3.sub(cop.pos, player.pos));
      cop.wreckVel = [dir[0] * 24 + player.vel[0] * 0.5, 7.5, dir[2] * 24 + player.vel[2] * 0.5];
      cop.wreckSpin = (Math.random() > 0.5 ? 1 : -1) * (6 + Math.random() * 6);
      for (let k = 0; k < 24; k++) {
        renderer.spawnParticle(
          [cop.pos[0], cop.pos[1] + 0.8, cop.pos[2]],
          [(Math.random() - 0.5) * 18, 4 + Math.random() * 11, (Math.random() - 0.5) * 18],
          k % 2 === 0 ? [1.0, 0.62, 0.15, 1.0] : [0.25, 0.75, 1.0, 1.0],
          0.65 + Math.random() * 0.6,
          0.55 + Math.random() * 0.4,
          -18
        );
      }
    }

    _updateWrecked(v, dt) {
      v.wreckTimer -= dt;
      v.wreckVel[1] -= 22 * dt;
      v.pos[0] += v.wreckVel[0] * dt;
      v.pos[1] = Math.max(0.2, v.pos[1] + v.wreckVel[1] * dt);
      v.pos[2] += v.wreckVel[2] * dt;
      v.yaw += v.wreckSpin * dt;
      v.roll += v.wreckSpin * 0.65 * dt;
    }

    getPlayerRank(player) {
      let rank = 1;
      for (let i = 0; i < this.rivals.length; i++) {
        if (this.rivals[i].totalDistance > player.totalDistance) rank++;
      }
      return rank;
    }
  }

  MW.AIVehicle = AIVehicle;
  MW.WorldAISystem = WorldAISystem;
})(window.MW);
