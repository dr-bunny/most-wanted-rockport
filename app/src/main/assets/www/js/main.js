window.MW = window.MW || {};

(function (MW) {
  'use strict';

  const {
    Mat4, Vec3, MathUtil, Data, Renderer, ProceduralAudio,
    CarGen, TrackGen, PlayerVehicle, WorldAISystem, UIController
  } = MW;

  class MostWantedApp {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.save = Data.SaveStore.load();
      this.renderer = new Renderer(this.canvas);
      this.renderer.setQuality(this.save.settings.quality || 'high');
      this.audio = new ProceduralAudio();
      this.audio.setEnabled(this.save.settings.sfx !== false);
      this.audio.setMusicEnabled(this.save.settings.music !== false);

      this.state = 'showroom';
      this.previewCarId = this.save.selectedCar;
      this.garageYaw = 0.65;
      this.camMode = 0; // 0: Dynamic Apex Chase, 1: Hood/Bumper, 2: Wide Cinematic
      this.camPos = [0, 4, -10];
      this.camTarget = [0, 1, 0];
      this.camShake = 0;
      this.camDriftLag = 0;
      this.lightningTimer = 7 + Math.random() * 10;

      this.bodyCache = {};
      this.wheelCache = {};
      this.liveryCache = {};

      this.showroomMesh = CarGen.buildGarageShowroom(this.renderer.gl);
      this.spikeMesh = this._buildSpikeStripMesh(this.renderer.gl);

      this.track = null;
      this.player = null;
      this.ai = null;
      this.eventMode = 'quick_race';
      this.eventTrackId = 'rosewood';
      this.eventConfig = {};
      this.targetLaps = 2;
      this.countdownTimer = 0;
      this.lastCountdownNum = 4;

      this.ui = new UIController(this);
      this._bindAndroidHooks();
      this.ui.showMenu();

      window.addEventListener('resize', () => this.renderer.resize());
      this.lastFrameTime = performance.now();
      requestAnimationFrame(t => this._loop(t));
    }

    _buildSpikeStripMesh(gl) {
      const mb = new MW.MeshBuilder();
      mb.addBox(0, 0.08, 0, 5.2, 0.14, 0.55, [0.98, 0.14, 0.10], 0.90);
      for (let x = -2.2; x <= 2.2; x += 0.55) {
        mb.addBox(x, 0.22, 0, 0.10, 0.24, 0.10, [1.0, 0.88, 0.20], 0.94);
      }
      return mb.upload(gl);
    }

    _bindAndroidHooks() {
      window.MW_ON_TILT = val => { this.ui.input.tiltVal = val; };
      window.MW_ON_PAUSE = () => {
        if (this.state === 'playing') this.togglePause(true);
        this.audio.silenceContinuous();
      };
      window.MW_ON_BACK = () => {
        if (this.state === 'playing') { this.togglePause(true); return true; }
        if (this.state === 'paused') { this.togglePause(false); return true; }
        if (this.ui.activeScreen !== 'menu') { this.ui.showMenu(); return true; }
        return false;
      };
      if (this.save.settings.tilt && window.AndroidBridge && window.AndroidBridge.setTiltEnabled) {
        window.AndroidBridge.setTiltEnabled(true);
      }
    }

    haptic(ms, amp = 180) {
      if (!this.save.settings.haptics) return;
      if (window.AndroidBridge && typeof window.AndroidBridge.vibrate === 'function') {
        window.AndroidBridge.vibrate(ms, amp);
      } else if (navigator.vibrate) {
        navigator.vibrate(ms);
      }
    }

    getBodyAssets(archetype, spoilerId, isPolice = false, policeTier = 0) {
      const key = `${archetype}|${spoilerId}|${isPolice ? 1 : 0}|${policeTier}`;
      if (!this.bodyCache[key]) {
        this.bodyCache[key] = CarGen.buildCarMeshes(this.renderer.gl, archetype, spoilerId, isPolice, policeTier);
      }
      return this.bodyCache[key];
    }

    getWheelMesh(rimId, radius = 0.36) {
      const key = `${rimId}|${radius.toFixed(2)}`;
      if (!this.wheelCache[key]) {
        this.wheelCache[key] = CarGen.buildWheelMesh(this.renderer.gl, rimId, radius, 0.30);
      }
      return this.wheelCache[key];
    }

    getLiveryTex(liveryId) {
      if (!liveryId || liveryId === 'clean') return null;
      if (!this.liveryCache[liveryId]) {
        this.liveryCache[liveryId] = CarGen.createLiveryTexture(this.renderer.gl, this.renderer, liveryId);
      }
      return this.liveryCache[liveryId];
    }

    enterShowroom() {
      this.state = 'showroom';
      this.audio.silenceContinuous();
      this.audio.setRainAmbience(false);
      this.audio.playMusicTrack('menu');
      this.previewCarId = this.save.selectedCar;
      this.renderer.clearVFX();
      this.renderer.fx.nitro = 0;
      this.renderer.fx.speedRatio = 0;
      this.renderer.fx.speedbreaker = 0;
      this.renderer.fx.lightning = 0;
      this.renderer.sirenPower = 0;
      this.renderer.env = {
        sunDir: Vec3.normalize([0.55, 0.44, -0.70]),
        sunColor: [1.30, 0.92, 0.72],
        skyTop: [0.04, 0.06, 0.14],
        skyMid: [0.14, 0.10, 0.24],
        skyHorizon: [0.42, 0.22, 0.30],
        fogColor: [0.06, 0.07, 0.11],
        fogDensity: 0.011,
        wetness: 0.88,
        rain: 0.0
      };
      this.rebuildShowroomCar();
    }

    rebuildShowroomCar() {
      const spec = Data.getCarSpec(this.previewCarId || this.save.selectedCar, this.save);
      this.showroomSpec = spec;
      this.showroomAssets = this.getBodyAssets(spec.base.archetype, spec.custom.spoiler, false, 0);
      this.showroomWheel = this.getWheelMesh(spec.custom.rim, spec.base.dimensions.wheelRadius);
      this.showroomLivery = this.getLiveryTex(spec.custom.livery);
    }

    orbitGarage(deltaYaw) { this.garageYaw += deltaYaw; }

    cycleCamera() {
      this.camMode = (this.camMode + 1) % 3;
      const labels = ['DYNAMIC APEX CHASE', 'HOOD / BUMPER CAM', 'WIDE CINEMATIC CAM'];
      this.ui.showBanner(labels[this.camMode], '', '', 1.0);
    }

    startEvent(mode, trackId, config = {}) {
      this.eventMode = mode;
      this.eventTrackId = trackId;
      this.eventConfig = config;

      if (this.track) { this.track.dispose(); this.track = null; }
      this.track = TrackGen.buildTrack(this.renderer.gl, trackId);
      this.renderer.env = Object.assign({}, this.track.def.env, {
        sunDir: Vec3.normalize(this.track.def.env.sunDir)
      });
      this.renderer.streamHighResPack(trackId);
      this.renderer.clearVFX();

      const spec = Data.getCarSpec(this.save.selectedCar, this.save);
      this.player = new PlayerVehicle(spec, this.track);
      this.playerAssets = this.getBodyAssets(spec.base.archetype, spec.custom.spoiler, false, 0);
      this.playerWheel = this.getWheelMesh(spec.custom.rim, spec.base.dimensions.wheelRadius);
      this.playerLivery = this.getLiveryTex(spec.custom.livery);
      this.targetLaps = this.track.def.laps || 2;

      this.ai = new WorldAISystem(this.track, mode, config);

      const fwd = this.player.getForward();
      this.camPos = [this.player.pos[0] - fwd[0] * 8.2, this.player.pos[1] + 2.9, this.player.pos[2] - fwd[2] * 8.2];
      this.camTarget = [this.player.pos[0] + fwd[0] * 7, this.player.pos[1] + 1.15, this.player.pos[2] + fwd[2] * 7];
      this.camDriftLag = 0;

      this.ui.clearInputs();
      this.ui.syncGasPedalVisibility();
      this.ui.setScreen('hud');
      this.state = 'countdown';
      this.countdownTimer = 2.6;
      this.lastCountdownNum = 4;
      this.audio.resume();
      this.audio.playMusicTrack(trackId);
      this.audio.setRainAmbience(true);
    }

    restartEvent() {
      this.ui.closeModal();
      this.startEvent(this.eventMode, this.eventTrackId, this.eventConfig);
    }

    togglePause(forceState) {
      const shouldPause = forceState !== undefined ? forceState : (this.state === 'playing');
      if (shouldPause && (this.state === 'playing' || this.state === 'countdown')) {
        this.prevStateBeforePause = this.state;
        this.state = 'paused';
        this.audio.silenceContinuous();
        this.ui.openPauseModal();
      } else if (!shouldPause && this.state === 'paused') {
        this.state = this.prevStateBeforePause || 'playing';
        this.audio.setRainAmbience(true);
        this.ui.closeModal();
      }
    }

    finishEvent(win, title, subtitle) {
      if (this.state === 'results') return;
      this.state = 'results';
      this.audio.silenceContinuous();
      this.ui.clearInputs();

      const sv = this.save;
      let cashEarned = 0;
      let bountyEarned = Math.floor(this.ai.bounty);
      let unlockNote = '';

      if (win) {
        if (this.eventMode === 'blacklist' && this.eventConfig.rival) {
          const r = this.eventConfig.rival;
          cashEarned = r.rewardCash;
          bountyEarned += r.rewardBounty;
          if (!sv.defeatedRanks.includes(r.rank)) {
            sv.defeatedRanks.push(r.rank);
            if (r.unlockCarId && sv.cars[r.unlockCarId] && !sv.cars[r.unlockCarId].unlocked) {
              sv.cars[r.unlockCarId].unlocked = true;
              const unlockedDef = Data.CARS.find(c => c.id === r.unlockCarId);
              unlockNote = `PINK SLIP REWARD: ${unlockedDef.name} UNLOCKED IN GARAGE!`;
            } else if (r.rank === 1) {
              unlockNote = 'YOU ARE NOW #1 MOST WANTED IN ROCKPORT!';
            }
          }
        } else if (this.eventMode === 'pursuit') {
          cashEarned = Math.floor(bountyEarned * 0.45) + this.ai.copWrecks * 1500;
        } else {
          const rank = this.ai.getPlayerRank(this.player);
          cashEarned = rank === 1 ? 18000 : (rank === 2 ? 11000 : 6000);
          bountyEarned += rank === 1 ? 6500 : 2500;
        }
      } else {
        cashEarned = title.includes('BUSTED') ? 0 : 4000;
        bountyEarned = title.includes('BUSTED') ? 0 : Math.floor(bountyEarned * 0.5);
      }

      sv.cash += cashEarned;
      sv.bounty += bountyEarned;
      sv.totalCopWrecks += this.ai.copWrecks;
      sv.totalPursuitBreakers += this.ai.breakersHit;
      sv.highestHeat = Math.max(sv.highestHeat, this.ai.heat);
      Data.SaveStore.save(sv);

      this.ui.openResultsModal({
        win, title, subtitle, cashEarned, bountyEarned,
        copWrecks: this.ai.copWrecks, peakHeat: this.ai.heat, unlockNote
      });
    }

    _pushCarDraws(drawList, shadowList, glassList, carGroundMatrices, pos, yaw, pitch, roll, steerAngle, wheelSpin, assets, wheelMesh, paintObj, liveryTex, underglowRgb, nitroActive, backfireActive, isPolice, strobePhase, showBeams) {
      const m = Mat4.fromTRS(Mat4.create(), pos, yaw, pitch, roll);
      const bodyEntry = {
        mesh: assets.bodyMesh,
        matrix: m,
        metalness: paintObj.metalness,
        roughness: paintObj.roughness,
        clearcoat: paintObj.clearcoat,
        paintTint: paintObj.rgb,
        liveryTex,
        underglow: underglowRgb
      };
      drawList.push(bodyEntry);
      shadowList.push(bodyEntry);

      // Translucent Mirror-Fresnel Glass Cabin Pass
      if (assets.glassMesh) {
        glassList.push({
          mesh: assets.glassMesh,
          matrix: m,
          metalness: 0.15,
          roughness: 0.05,
          clearcoat: 1.0,
          alpha: 0.42,
          paintTint: [1, 1, 1],
          noCull: true
        });
      }

      // Grounded Contact AO Shadow & Volumetric Headlight Beams
      const aoMat = Mat4.fromTRS(Mat4.create(), [pos[0], pos[1] + 0.045, pos[2]], yaw, 0, 0);
      carGroundMatrices.push({ aoMat, carMat: m, beams: !!showBeams });

      // 4 Smooth-Shaded Spinning & Steering Wheels with Brembo Brakes
      for (let i = 0; i < assets.wheelOffsets.length; i++) {
        const wo = assets.wheelOffsets[i];
        const isFront = i < 2;
        const wm = Mat4.fromTRS(Mat4.create(), wo, isFront ? -steerAngle : 0, wheelSpin, 0);
        drawList.push({
          mesh: wheelMesh,
          matrix: Mat4.multiply(Mat4.create(), m, wm),
          metalness: 0.78,
          roughness: 0.24,
          clearcoat: 0.35,
          paintTint: [1, 1, 1]
        });
      }

      // Nitrous Plasma Exhaust Cones
      if (nitroActive && assets.nitroMesh) {
        const pulse = 0.85 + Math.random() * 0.48;
        const nm = Mat4.fromTRS(Mat4.create(), [0, 0, 0], 0, 0, 0, 1, 1, pulse);
        drawList.push({
          mesh: assets.nitroMesh,
          matrix: Mat4.multiply(Mat4.create(), m, nm),
          metalness: 0, roughness: 0.5, clearcoat: 0, emissiveBoost: 1.65, noCull: true
        });
      } else if (backfireActive && assets.backfireMesh) {
        drawList.push({
          mesh: assets.backfireMesh,
          matrix: m,
          metalness: 0, roughness: 0.5, clearcoat: 0, emissiveBoost: 1.8, noCull: true
        });
      }

      // Alternating Police Red/Blue Strobe Lightbar
      if (isPolice && assets.strobeLeftMesh && assets.strobeRightMesh) {
        drawList.push({
          mesh: strobePhase === 0 ? assets.strobeLeftMesh : assets.strobeRightMesh,
          matrix: m,
          metalness: 0, roughness: 0.2, clearcoat: 0, emissiveBoost: 2.0
        });
      }
    }

    _loop(now) {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      const timeSec = now * 0.001;

      if (this.state === 'showroom') {
        this._updateShowroom(rawDt, timeSec);
      } else if (this.state === 'countdown' || this.state === 'playing') {
        this._updateGameplay(rawDt, timeSec);
      } else if (this.state === 'paused' || this.state === 'results') {
        this._renderGameplayScene(timeSec);
      }

      requestAnimationFrame(t => this._loop(t));
    }

    _updateShowroom(dt, timeSec) {
      this.garageYaw += dt * 0.26;
      const camDist = this.ui.activeScreen === 'garage' ? 6.8 : 6.2;
      const offsetX = this.ui.activeScreen === 'garage' ? 1.45 : -0.85;
      this.renderer.camPos = [
        Math.sin(this.garageYaw) * camDist + offsetX,
        2.15 + Math.sin(timeSec * 0.55) * 0.12,
        Math.cos(this.garageYaw) * camDist
      ];
      this.renderer.camTarget = [offsetX * 0.55, 0.72, 0];
      this.renderer.fov = 48 * Math.PI / 180;

      const spec = this.showroomSpec;
      const paintDef = Data.PAINTS.find(p => p.id === spec.custom.paint) || Data.PAINTS[0];
      const ugDef = Data.UNDERGLOWS.find(u => u.id === spec.custom.underglow) || Data.UNDERGLOWS[0];
      this.renderer.underglowColor = ugDef.rgb;
      this.renderer.playerPos = [0, 0, 0];
      this.renderer.playerFwd = [0, 0, 1];

      const drawList = [], shadowList = [], glassList = [], carGroundMatrices = [];
      drawList.push({
        mesh: this.showroomMesh,
        matrix: Mat4.create(),
        metalness: 0.42, roughness: 0.34, clearcoat: 0.28, paintTint: [1, 1, 1]
      });

      this._pushCarDraws(
        drawList, shadowList, glassList, carGroundMatrices,
        [0, 0.02, 0], 0.25, 0, 0, 0.28, timeSec * 1.4,
        this.showroomAssets, this.showroomWheel,
        { metalness: paintDef.metalness, roughness: paintDef.roughness, clearcoat: paintDef.clearcoat, rgb: MathUtil.hexToRgb(paintDef.hex) },
        this.showroomLivery, ugDef.rgb, false, false, false, 0, true
      );

      this.renderer.renderFrame(timeSec, drawList, shadowList, null, glassList, carGroundMatrices);
    }

    _updateGameplay(rawDt, timeSec) {
      this.ui.updateBanner(rawDt);

      this.renderer.fx.damageFlash = Math.max(0, this.renderer.fx.damageFlash - rawDt * 2.4);
      this.renderer.fx.takedownFlash = Math.max(0, this.renderer.fx.takedownFlash - rawDt * 2.2);
      this.camShake = Math.max(0, this.camShake - rawDt * 3.8);

      // Periodic distant Rainy Dusk lightning flash illuminating storm clouds
      this.lightningTimer -= rawDt;
      if (this.lightningTimer <= 0) {
        this.renderer.fx.lightning = 1.0;
        this.lightningTimer = 9 + Math.random() * 14;
      } else {
        this.renderer.fx.lightning = Math.max(0, this.renderer.fx.lightning - rawDt * 5.2);
      }

      if (this.state === 'countdown') {
        this.countdownTimer -= rawDt;
        const num = Math.ceil(this.countdownTimer);
        if (num < this.lastCountdownNum && num >= 1) {
          this.lastCountdownNum = num;
          this.ui.showBanner(String(num), this.eventMode === 'pursuit' ? 'RPD UNITS INBOUND' : 'ENGINES HOT', '', 0.9);
          this.audio.playUI(440 + (3 - num) * 90);
        }
        if (this.countdownTimer <= 0) {
          this.state = 'playing';
          this.ui.showBanner('GO!', this.eventMode === 'pursuit' ? 'OUTRUN ROCKPORT PD!' : 'BURN THE RAIN!', 'takedown', 1.1);
          this.audio.playUI(880);
          this.haptic(80, 220);
        }
      } else {
        const input = this.ui.computeInput();
        const timeScale = this.player.speedbreakerActive ? 0.42 : 1.0;
        const dt = rawDt * timeScale;

        const notify = (t, s, st) => this.ui.showBanner(t, s, st, 2.0);
        const onHaptic = (ms, amp) => this.haptic(ms, amp);

        this.player.update(dt, input, this.renderer, this.audio, {
          onDriftComplete: dur => {
            const pts = Math.round(dur * 380);
            this.ai.bounty += pts;
            if (dur > 1.0) notify('DRIFT EXIT BOOST!', `+${pts} BOUNTY  //  NITRO CHARGED`, 'bonus');
          },
          onRampLaunch: () => {
            notify('AIRTIME JUMP!', '+12 NITRO BOOST', 'takedown');
            this.haptic(60, 180);
          },
          onLanding: air => {
            this.camShake = Math.min(1.0, this.camShake + 0.48);
            this.ai.bounty += Math.round(air * 650);
            this.player.addNitro(12);
          },
          onWallScrape: () => {
            this.camShake = Math.min(0.6, this.camShake + 0.25);
            this.haptic(30, 120);
          },
          onLapComplete: newLap => {
            if (this.eventMode !== 'pursuit') {
              if (newLap > this.targetLaps) {
                const rank = this.ai.getPlayerRank(this.player);
                const won = rank === 1;
                if (this.eventMode === 'blacklist') {
                  this.finishEvent(
                    won,
                    won ? `BLACKLIST #${this.eventConfig.rival.rank} DEFEATED!` : 'RIVAL ESCAPED',
                    won ? `You smoked ${this.eventConfig.rival.name} and climbed the Blacklist!` : `${this.eventConfig.rival.name} beat you to the line.`
                  );
                } else {
                  this.finishEvent(
                    won,
                    won ? '1ST PLACE VICTORY!' : `FINISHED #${rank}`,
                    won ? 'You dominated the Rainy Neon Rockport circuit!' : 'Tune your ride in the 3D Garage and rematch!'
                  );
                }
              } else {
                notify(`FINAL LAP (${newLap}/${this.targetLaps})`, 'PUSH IT TO THE REDLINE!', 'takedown');
              }
            }
          }
        });

        const aiStatus = this.ai.update(dt, this.player, this.renderer, this.audio, notify, onHaptic);

        if (aiStatus.bustedTriggered) {
          this.haptic(350, 255);
          this.finishEvent(false, 'BUSTED BY ROCKPORT PD!', 'Police boxed you in and impounded your bounty.');
          return;
        }
        if (aiStatus.evadedTriggered) {
          this.haptic(140, 220);
          if (this.eventMode === 'pursuit') {
            this.finishEvent(true, 'PURSUIT EVADED!', `Outran Heat Level ${this.ai.heat} and banked all Bounty!`);
            return;
          } else {
            notify('PURSUIT EVADED!', 'BOUNTY SECURED — FINISH THE RACE!', 'takedown');
          }
        }

        const sirenProx = (this.ai.pursuitActive && aiStatus.closestCopDist < 125)
          ? MathUtil.clamp(1.0 - aiStatus.closestCopDist / 125, 0, 1)
          : 0;
        this.audio.updateDrive(
          rawDt, this.player.rpm, this.player.spec.base.enginePitch,
          this.player.isDrifting || Math.abs(this.player.slipAngle) > 0.25,
          this.player.nitroActive, this.player.speedbreakerActive, sirenProx
        );

        if (aiStatus.closestCop && aiStatus.closestCopDist < 105) {
          const strobe = Math.floor(timeSec * 10) % 2;
          this.renderer.sirenPos = [aiStatus.closestCop.pos[0], aiStatus.closestCop.pos[1] + 2.0, aiStatus.closestCop.pos[2]];
          this.renderer.sirenColor = strobe === 0 ? [1.0, 0.06, 0.08] : [0.06, 0.48, 1.0];
          this.renderer.sirenPower = MathUtil.clamp(1.0 - aiStatus.closestCopDist / 105, 0.12, 1.0);
        } else {
          this.renderer.sirenPower = 0;
        }

        this.renderer.updateParticles(dt);
        this.ui.updateHUD(this.player, this.ai, this.track, this.eventMode, this.targetLaps);
      }

      this.renderer.fx.nitro = MathUtil.damp(this.renderer.fx.nitro, this.player.nitroActive ? 1.0 : 0.0, 8, rawDt);
      this.renderer.fx.speedRatio = MathUtil.clamp((this.player.speed * 3.6) / 315, 0, 1.25);
      this.renderer.fx.speedbreaker = MathUtil.damp(this.renderer.fx.speedbreaker, this.player.speedbreakerActive ? 1.0 : 0.0, 10, rawDt);

      this._updateDynamicApexCamera(rawDt);
      this._renderGameplayScene(timeSec);
    }

    // Dynamic Apex Chase Camera (NFS MW / Asphalt signature: swings laterally during drifts, drops low under Nitrous!)
    _updateDynamicApexCamera(dt) {
      const p = this.player;
      // Camera lags behind rapid drift yaw so you see your glossy side bodywork & smoke!
      this.camDriftLag = MathUtil.damp(this.camDriftLag, p.slipAngle * 0.52 + p.smoothSteer * 0.14, 5.5, dt);
      const camYaw = p.yaw + this.camDriftLag;
      const fwd = [Math.sin(camYaw), 0, Math.cos(camYaw)];
      const right = [-Math.cos(camYaw), 0, Math.sin(camYaw)];

      let desiredPos, desiredTarget, desiredFov;
      if (this.camMode === 1) {
        const pf = p.getForward();
        desiredPos = [p.pos[0] + pf[0] * 0.60, p.pos[1] + 1.32 + p.suspOffset * 0.4, p.pos[2] + pf[2] * 0.60];
        desiredTarget = [p.pos[0] + pf[0] * 26, p.pos[1] + 1.15, p.pos[2] + pf[2] * 26];
        desiredFov = 70 + (p.nitroActive ? 15 : 0);
      } else {
        const speedNorm = MathUtil.clamp((p.speed * 3.6) / 300, 0, 1.2);
        const dist = (this.camMode === 2 ? 9.8 : 7.0) + (p.nitroActive ? 1.15 : 0) + speedNorm * 0.85;
        const height = (this.camMode === 2 ? 3.5 : 2.35) - (p.nitroActive ? 0.28 : 0) + (p.grounded ? 0 : 0.65);
        const latSwing = -this.camDriftLag * 2.1;
        desiredPos = [
          p.pos[0] - fwd[0] * dist + right[0] * latSwing,
          p.pos[1] + height,
          p.pos[2] - fwd[2] * dist + right[2] * latSwing
        ];
        desiredTarget = [
          p.pos[0] + fwd[0] * 11,
          p.pos[1] + 1.12,
          p.pos[2] + fwd[2] * 11
        ];
        desiredFov = 60 + speedNorm * 13 + (p.nitroActive ? 12 : 0) + (p.driftExitBoostTimer > 0 ? 5 : 0);
      }

      const snap = this.camMode === 1 ? 28 : 12;
      this.camPos[0] = MathUtil.damp(this.camPos[0], desiredPos[0], snap, dt);
      this.camPos[1] = MathUtil.damp(this.camPos[1], desiredPos[1], snap, dt);
      this.camPos[2] = MathUtil.damp(this.camPos[2], desiredPos[2], snap, dt);
      this.camTarget[0] = MathUtil.damp(this.camTarget[0], desiredTarget[0], 17, dt);
      this.camTarget[1] = MathUtil.damp(this.camTarget[1], desiredTarget[1], 17, dt);
      this.camTarget[2] = MathUtil.damp(this.camTarget[2], desiredTarget[2], 17, dt);

      const shake = this.camShake * 0.36 + (p.nitroActive ? 0.045 : 0);
      this.renderer.camPos = [
        this.camPos[0] + (Math.random() - 0.5) * shake,
        this.camPos[1] + (Math.random() - 0.5) * shake,
        this.camPos[2] + (Math.random() - 0.5) * shake
      ];
      this.renderer.camTarget = this.camTarget;
      this.renderer.fov = MathUtil.damp(this.renderer.fov, desiredFov * Math.PI / 180, 7.5, dt);
    }

    _renderGameplayScene(timeSec) {
      if (!this.track || !this.player) return;

      const drawList = [], shadowList = [], glassList = [], carGroundMatrices = [];
      const strobePhase = Math.floor(timeSec * 10) % 2;

      drawList.push({
        mesh: this.track.sceneryMesh,
        matrix: Mat4.create(),
        metalness: 0.25, roughness: 0.45, clearcoat: 0.15, paintTint: [1, 1, 1]
      });

      // Destructible Pursuit Breakers
      for (let i = 0; i < this.track.pursuitBreakers.length; i++) {
        const pb = this.track.pursuitBreakers[i];
        const ct = pb.collapseTime;
        const m = Mat4.fromTRS(Mat4.create(), [pb.pos[0], pb.pos[1] - ct * 4.5, pb.pos[2]], pb.yaw, ct * 0.35, ct * 1.18);
        const item = { mesh: pb.mesh, matrix: m, metalness: 0.35, roughness: 0.45, clearcoat: 0.0, paintTint: [1, 1, 1] };
        drawList.push(item);
        if (!pb.triggered) shadowList.push(item);
      }

      // Roadblock Spike Strips
      for (let i = 0; i < this.ai.roadblocks.length; i++) {
        const rb = this.ai.roadblocks[i];
        if (rb.hasSpike && !rb.cleared) {
          const sp = this.track.spline.sample(rb.s);
          const spos = Vec3.add(sp.pos, Vec3.scale(sp.right, rb.spikeLat));
          drawList.push({
            mesh: this.spikeMesh,
            matrix: Mat4.fromTRS(Mat4.create(), spos, rb.yaw),
            metalness: 0.6, roughness: 0.3, clearcoat: 0, paintTint: [1, 1, 1]
          });
        }
      }

      // Player Car (with live 4-wheel suspension vertical travel + backfire flames + volumetric beams!)
      const p = this.player;
      const paintDef = Data.PAINTS.find(pt => pt.id === p.spec.custom.paint) || Data.PAINTS[0];
      const ugDef = Data.UNDERGLOWS.find(u => u.id === p.spec.custom.underglow) || Data.UNDERGLOWS[0];
      this.renderer.playerPos = p.pos;
      this.renderer.playerFwd = p.getForward();
      this.renderer.underglowColor = ugDef.rgb;

      const bodyPos = [p.pos[0], p.pos[1] + p.suspOffset, p.pos[2]];
      this._pushCarDraws(
        drawList, shadowList, glassList, carGroundMatrices,
        bodyPos, p.yaw, p.pitch, p.roll,
        p.steerAngle, p.wheelSpin,
        this.playerAssets, this.playerWheel,
        { metalness: paintDef.metalness, roughness: paintDef.roughness, clearcoat: paintDef.clearcoat, rgb: MathUtil.hexToRgb(paintDef.hex) },
        this.playerLivery, ugDef.rgb, p.nitroActive, p.backfireTimer > 0, false, 0, true
      );

      // Rivals, Police & Traffic
      const allAI = this.ai.rivals.concat(this.ai.police, this.ai.traffic);
      for (let i = 0; i < allAI.length; i++) {
        const v = allAI[i];
        const dist = Vec3.dist2D(v.pos, p.pos);
        if (dist > 390) continue;
        const isPol = v.kind === 'police';
        const assets = this.getBodyAssets(v.archetype, v.kind === 'rival' ? 'gt_wing' : 'none', isPol, v.policeTier);
        const wMesh = this.getWheelMesh(isPol ? 'deep_five' : 'gt_multi', v.archetype === 'suv_rhino' ? 0.45 : 0.35);
        const liv = this.getLiveryTex(v.liveryId);
        this._pushCarDraws(
          drawList, shadowList, glassList, carGroundMatrices,
          v.pos, v.yaw, v.pitch, v.roll,
          0, v.wheelSpin,
          assets, wMesh,
          { metalness: isPol ? 0.68 : 0.84, roughness: 0.18, clearcoat: 1.0, rgb: v.paintRgb },
          liv, [0, 0, 0], v.nitroActive, false, isPol && !v.wrecked, (strobePhase + i) % 2, dist < 130 && !v.wrecked
        );
      }

      this.renderer.renderFrame(timeSec, drawList, shadowList, this.track.roadMesh, glassList, carGroundMatrices);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.MW_APP = new MostWantedApp();
  });
})(window.MW);
