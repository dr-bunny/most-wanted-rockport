window.MW = window.MW || {};

(function (MW) {
  'use strict';

  const { Data, MathUtil } = MW;

  class UIController {
    constructor(app) {
      this.app = app;
      this.activeScreen = 'menu';
      this.garageTab = 'cars';
      this.selectMode = 'quick_race';
      this.selectedHeat = 2;
      this.bannerTimer = 0;

      // Input state (shared with physics)
      this.input = {
        left: false,
        right: false,
        drift: false,
        nitro: false,
        speedbreaker: false,
        brake: false,
        throttle: 1.0,
        tiltVal: 0,
        steer: 0
      };

      this.minimapCanvas = document.getElementById('minimap-canvas');
      this.minimapCtx = this.minimapCanvas.getContext('2d');

      this._bindButtons();
      this._bindControls();
    }

    _bindButtons() {
      const clickAudio = () => {
        this.app.audio.resume();
        this.app.audio.playUI(560);
      };

      document.getElementById('btn-blacklist').onclick = () => { clickAudio(); this.showBlacklist(); };
      document.getElementById('btn-quickrace').onclick = () => { clickAudio(); this.showTrackSelect('quick_race'); };
      document.getElementById('btn-pursuit').onclick = () => { clickAudio(); this.showTrackSelect('pursuit'); };
      document.getElementById('btn-garage').onclick = () => { clickAudio(); this.showGarage(); };
      document.getElementById('btn-settings').onclick = () => { clickAudio(); this.openSettingsModal(); };

      document.getElementById('btn-garage-back').onclick = () => { clickAudio(); this.showMenu(); };
      document.getElementById('btn-bl-back').onclick = () => { clickAudio(); this.showMenu(); };
      document.getElementById('btn-select-back').onclick = () => { clickAudio(); this.showMenu(); };

      document.getElementById('btn-cam').onclick = () => {
        clickAudio();
        this.app.cycleCamera();
      };
      document.getElementById('btn-pause').onclick = () => {
        clickAudio();
        this.app.togglePause(true);
      };

      // Garage tabs
      document.querySelectorAll('#screen-garage .tab-btn').forEach(btn => {
        btn.onclick = () => {
          clickAudio();
          this.garageTab = btn.dataset.tab;
          document.querySelectorAll('#screen-garage .tab-btn').forEach(b => b.classList.toggle('active', b === btn));
          this.renderGarageTab();
        };
      });

      // Heat picker for Free Pursuit
      document.querySelectorAll('#heat-seg-group .seg-btn').forEach(btn => {
        btn.onclick = () => {
          clickAudio();
          this.selectedHeat = parseInt(btn.dataset.heat, 10) || 2;
          document.querySelectorAll('#heat-seg-group .seg-btn').forEach(b => b.classList.toggle('active', b === btn));
        };
      });
    }

    _bindControls() {
      // Multi-touch & pointer bindings for Android touchscreen HUD buttons
      const bindHold = (id, key) => {
        const el = document.getElementById(id);
        const set = (down, ev) => {
          if (ev) ev.preventDefault();
          this.app.audio.resume();
          this.input[key] = down;
          el.classList.toggle('pressed', down);
        };
        el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); set(true, e); });
        el.addEventListener('pointerup', e => set(false, e));
        el.addEventListener('pointercancel', e => set(false, e));
        el.addEventListener('lostpointercapture', () => set(false));
      };

      bindHold('btn-left', 'left');
      bindHold('btn-right', 'right');
      bindHold('btn-drift', 'drift');
      bindHold('btn-nitro', 'nitro');
      bindHold('btn-slow', 'speedbreaker');
      bindHold('btn-gas', 'gas');

      // Keyboard fallback for desktop testing
      window.addEventListener('keydown', e => {
        if (e.repeat) return;
        this.app.audio.resume();
        switch (e.code) {
          case 'ArrowLeft': case 'KeyA': this.input.left = true; break;
          case 'ArrowRight': case 'KeyD': this.input.right = true; break;
          case 'ArrowUp': case 'KeyW': this.input.gas = true; break;
          case 'ArrowDown': case 'KeyS': this.input.keyBrake = true; break;
          case 'Space': this.input.drift = true; break;
          case 'ShiftLeft': case 'ShiftRight': case 'KeyN': this.input.nitro = true; break;
          case 'KeyX': case 'KeyQ': this.input.speedbreaker = true; break;
          case 'KeyC': if (this.activeScreen === 'hud') this.app.cycleCamera(); break;
          case 'Escape': case 'KeyP':
            if (this.activeScreen === 'hud') this.app.togglePause();
            break;
        }
      });

      window.addEventListener('keyup', e => {
        switch (e.code) {
          case 'ArrowLeft': case 'KeyA': this.input.left = false; break;
          case 'ArrowRight': case 'KeyD': this.input.right = false; break;
          case 'ArrowUp': case 'KeyW': this.input.gas = false; break;
          case 'ArrowDown': case 'KeyS': this.input.keyBrake = false; break;
          case 'Space': this.input.drift = false; break;
          case 'ShiftLeft': case 'ShiftRight': case 'KeyN': this.input.nitro = false; break;
          case 'KeyX': case 'KeyQ': this.input.speedbreaker = false; break;
        }
      });

      // Drag-to-orbit camera on Canvas in Menu & Garage
      const canvas = document.getElementById('game-canvas');
      let dragging = false, lastX = 0;
      canvas.addEventListener('pointerdown', e => {
        if (this.activeScreen === 'menu' || this.activeScreen === 'garage') {
          dragging = true;
          lastX = e.clientX;
        }
      });
      window.addEventListener('pointermove', e => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        this.app.orbitGarage(dx * 0.008);
      });
      window.addEventListener('pointerup', () => { dragging = false; });
    }

    syncGasPedalVisibility() {
      const el = document.getElementById('btn-gas');
      if (el) el.style.display = this.app.save.settings.manualGas ? 'flex' : 'none';
    }

    computeInput() {
      let s = 0;
      if (this.input.left) s -= 1;
      if (this.input.right) s += 1;
      if (s === 0 && this.app.save.settings.tilt) {
        const tv = this.input.tiltVal;
        s = Math.abs(tv) > 0.08 ? MathUtil.clamp(tv, -1, 1) : 0;
      }
      this.input.steer = s;
      // When Manual Gas is enabled, require Gas button/W/Up; otherwise Auto-Accelerate
      this.input.throttle = this.app.save.settings.manualGas ? (this.input.gas ? 1.0 : 0.0) : 1.0;
      // Holding Brake/Drift while going straight acts as heavy braking; while steering initiates power-slide!
      this.input.brake = !!this.input.keyBrake || (this.input.drift && Math.abs(s) < 0.12);
      return this.input;
    }

    clearInputs() {
      this.input.left = this.input.right = this.input.drift = false;
      this.input.nitro = this.input.speedbreaker = this.input.brake = this.input.keyBrake = this.input.gas = false;
      this.input.steer = 0;
      ['btn-left', 'btn-right', 'btn-drift', 'btn-nitro', 'btn-slow', 'btn-gas'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove('pressed');
      });
    }

    setScreen(name) {
      this.activeScreen = name;
      document.querySelectorAll('.screen').forEach(el => el.classList.remove('active'));
      const target = document.getElementById('screen-' + name);
      if (target) target.classList.add('active');
      this.closeModal();
    }

    showMenu() {
      this.clearInputs();
      this.app.enterShowroom();
      this.setScreen('menu');
      this.refreshMenu();
    }

    refreshMenu() {
      const sv = this.app.save;
      document.getElementById('menu-cash').textContent = '$' + Math.floor(sv.cash).toLocaleString();
      document.getElementById('menu-bounty').textContent = Math.floor(sv.bounty).toLocaleString();
      const rank = Math.max(1, 6 - sv.defeatedRanks.length);
      document.getElementById('menu-rank').textContent = rank === 1 && sv.defeatedRanks.includes(1) ? '#1 KING' : '#' + rank;
      document.getElementById('menu-quality-tag').textContent = sv.settings.quality.toUpperCase();

      const spec = Data.getCarSpec(sv.selectedCar, sv);
      document.getElementById('spot-name').textContent = spec.base.name;
      document.getElementById('spot-class').textContent = spec.base.classLabel;
      document.getElementById('spot-spd').style.width = Math.min(100, spec.topSpeed * 0.88) + '%';
      document.getElementById('spot-acc').style.width = Math.min(100, spec.accel * 0.88) + '%';
      document.getElementById('spot-hnd').style.width = Math.min(100, spec.handling * 0.88) + '%';
    }

    showGarage() {
      this.app.enterShowroom();
      this.setScreen('garage');
      this.refreshGarageHeader();
      this.renderGarageTab();
    }

    refreshGarageHeader() {
      const sv = this.app.save;
      document.getElementById('garage-cash').textContent = '$' + Math.floor(sv.cash).toLocaleString();
      const carId = this.app.previewCarId || sv.selectedCar;
      const spec = Data.getCarSpec(carId, sv);
      const owned = sv.cars[carId].unlocked;

      document.getElementById('gar-car-name').textContent = spec.base.name;
      document.getElementById('gar-car-class').textContent = spec.base.classLabel + (owned ? ' • OWNED' : ' • LOCKED');
      document.getElementById('gar-spd').style.width = Math.min(100, spec.topSpeed * 0.88) + '%';
      document.getElementById('gar-acc').style.width = Math.min(100, spec.accel * 0.88) + '%';
      document.getElementById('gar-hnd').style.width = Math.min(100, spec.handling * 0.88) + '%';

      const buyWrap = document.getElementById('gar-buy-wrap');
      if (!owned) {
        const canAfford = sv.cash >= spec.base.cost;
        buyWrap.innerHTML = `<button class="btn primary small" id="btn-buy-car" style="width:100%"><span>BUY FOR $${spec.base.cost.toLocaleString()}</span></button>`;
        document.getElementById('btn-buy-car').onclick = () => {
          if (!canAfford) {
            this.showBanner('INSUFFICIENT CASH', 'WIN RACES OR EVADE POLICE FOR MORE CASH', 'alert', 1.8);
            return;
          }
          sv.cash -= spec.base.cost;
          sv.cars[carId].unlocked = true;
          sv.selectedCar = carId;
          Data.SaveStore.save(sv);
          this.app.audio.playUI(780);
          this.app.rebuildShowroomCar();
          this.refreshGarageHeader();
          this.renderGarageTab();
        };
      } else if (sv.selectedCar !== carId) {
        buyWrap.innerHTML = `<button class="btn primary small" id="btn-equip-car" style="width:100%"><span>SELECT THIS RIDE</span></button>`;
        document.getElementById('btn-equip-car').onclick = () => {
          sv.selectedCar = carId;
          Data.SaveStore.save(sv);
          this.app.audio.playUI(720);
          this.refreshGarageHeader();
          this.renderGarageTab();
        };
      } else {
        buyWrap.innerHTML = `<div class="req-ok" style="font-size:11px;letter-spacing:0.12em;">✓ EQUIPPED AS ACTIVE RIDE</div>`;
      }
    }

    renderGarageTab() {
      const body = document.getElementById('garage-tab-body');
      const sv = this.app.save;
      const carId = this.app.previewCarId || sv.selectedCar;
      const custom = sv.cars[carId];

      if (this.garageTab === 'cars') {
        let html = '<div class="section-lbl">CHOOSE YOUR MACHINE</div><div class="car-list">';
        Data.CARS.forEach(c => {
          const owned = sv.cars[c.id].unlocked;
          const active = c.id === carId;
          html += `
            <div class="opt-card ${active ? 'active' : ''}" data-car="${c.id}">
              <span>${c.name}</span>
              <span class="meta">${owned ? (sv.selectedCar === c.id ? 'EQUIPPED' : 'OWNED') : '$' + c.cost.toLocaleString()}</span>
            </div>`;
        });
        html += '</div>';
        body.innerHTML = html;
        body.querySelectorAll('[data-car]').forEach(el => {
          el.onclick = () => {
            const id = el.dataset.car;
            this.app.previewCarId = id;
            if (sv.cars[id].unlocked) {
              sv.selectedCar = id;
              Data.SaveStore.save(sv);
            }
            this.app.audio.playUI(620);
            this.app.rebuildShowroomCar();
            this.refreshGarageHeader();
            this.renderGarageTab();
          };
        });
      } else if (this.garageTab === 'visuals') {
        let html = '<div class="section-lbl">METALLIC / PEARL PAINT</div><div class="swatch-grid">';
        Data.PAINTS.forEach(p => {
          html += `<div class="swatch ${custom.paint === p.id ? 'active' : ''}" data-paint="${p.id}" title="${p.name}" style="background:${p.hex}"></div>`;
        });
        html += '</div><div class="section-lbl">VINYL LIVERY</div><div class="option-grid">';
        Data.LIVERIES.forEach(l => {
          html += `<div class="opt-card ${custom.livery === l.id ? 'active' : ''}" data-livery="${l.id}"><span>${l.name}</span></div>`;
        });
        html += '</div><div class="section-lbl">REAR SPOILER</div><div class="option-grid">';
        Data.SPOILERS.forEach(s => {
          html += `<div class="opt-card ${custom.spoiler === s.id ? 'active' : ''}" data-spoiler="${s.id}"><span>${s.name}</span></div>`;
        });
        html += '</div><div class="section-lbl">ALLOY RIMS</div><div class="option-grid">';
        Data.RIMS.forEach(r => {
          html += `<div class="opt-card ${custom.rim === r.id ? 'active' : ''}" data-rim="${r.id}"><span>${r.name}</span></div>`;
        });
        html += '</div><div class="section-lbl">NEON UNDERGLOW</div><div class="swatch-grid">';
        Data.UNDERGLOWS.forEach(u => {
          html += `<div class="swatch ${custom.underglow === u.id ? 'active' : ''}" data-ug="${u.id}" title="${u.name}" style="background:${u.id === 'none' ? '#1e293b' : u.hex}"></div>`;
        });
        html += '</div>';
        body.innerHTML = html;

        const applyVis = (prop, val) => {
          custom[prop] = val;
          Data.SaveStore.save(sv);
          this.app.audio.playUI(680);
          this.app.rebuildShowroomCar();
          this.renderGarageTab();
        };
        body.querySelectorAll('[data-paint]').forEach(el => el.onclick = () => applyVis('paint', el.dataset.paint));
        body.querySelectorAll('[data-livery]').forEach(el => el.onclick = () => applyVis('livery', el.dataset.livery));
        body.querySelectorAll('[data-spoiler]').forEach(el => el.onclick = () => applyVis('spoiler', el.dataset.spoiler));
        body.querySelectorAll('[data-rim]').forEach(el => el.onclick = () => applyVis('rim', el.dataset.rim));
        body.querySelectorAll('[data-ug]').forEach(el => el.onclick = () => applyVis('underglow', el.dataset.ug));
      } else {
        // Performance Tuning
        const cats = [
          { key: 'engine', name: 'V8 / Engine Block', desc: '+Top Speed & Torque' },
          { key: 'turbo',  name: 'Twin-Turbo Kit',    desc: '+Acceleration & Boost' },
          { key: 'nitro',  name: 'N2O Nitrous System',desc: '+Nitro Power & Tank' },
          { key: 'tires',  name: 'Slick Street Tires',desc: '+Cornering & Drift Control' },
          { key: 'brakes', name: 'Carbon-Ceramic Brakes', desc: '+Stopping & Handling' }
        ];
        let html = '<div class="section-lbl">PERFORMANCE UPGRADES</div>';
        cats.forEach(cat => {
          const lvl = custom.upgrades[cat.key] || 0;
          const nextCost = lvl < 3 ? Data.UPGRADE_COSTS[lvl + 1] : null;
          html += `
            <div class="upgrade-row">
              <div>
                <div style="font-size:12px;font-weight:800;">${cat.name}</div>
                <div style="font-size:10px;color:#94a3b8;">${cat.desc}</div>
                <div class="upgrade-pips">
                  <div class="pip ${lvl >= 1 ? 'on' : ''}"></div>
                  <div class="pip ${lvl >= 2 ? 'on' : ''}"></div>
                  <div class="pip ${lvl >= 3 ? 'on' : ''}"></div>
                </div>
              </div>
              ${nextCost !== null
                ? `<button class="btn primary small" data-upg="${cat.key}"><span>$${nextCost.toLocaleString()}</span></button>`
                : `<span class="req-ok" style="font-size:11px;">MAXED</span>`}
            </div>`;
        });
        body.innerHTML = html;
        body.querySelectorAll('[data-upg]').forEach(btn => {
          btn.onclick = () => {
            const k = btn.dataset.upg;
            const lvl = custom.upgrades[k] || 0;
            const cost = Data.UPGRADE_COSTS[lvl + 1];
            if (sv.cash < cost) {
              this.showBanner('NEED MORE CASH', 'EARN CASH IN RACES OR FREE PURSUITS', 'alert', 1.6);
              return;
            }
            sv.cash -= cost;
            custom.upgrades[k] = lvl + 1;
            Data.SaveStore.save(sv);
            this.app.audio.playUI(840);
            this.refreshGarageHeader();
            this.renderGarageTab();
          };
        });
      }
    }

    showBlacklist() {
      this.setScreen('blacklist');
      const sv = this.app.save;
      document.getElementById('bl-summary').textContent =
        `YOUR BOUNTY: ${Math.floor(sv.bounty).toLocaleString()}  •  COP WRECKS: ${sv.totalCopWrecks}  •  DEFEATED: ${sv.defeatedRanks.length}/5`;

      const wrap = document.getElementById('blacklist-cards');
      wrap.innerHTML = '';
      Data.BLACKLIST.forEach(r => {
        const defeated = sv.defeatedRanks.includes(r.rank);
        const bountyOk = sv.bounty >= r.reqBounty;
        const wrecksOk = sv.totalCopWrecks >= r.reqWrecks;
        const prevCleared = (r.rank === 5) || sv.defeatedRanks.includes(r.rank + 1);
        const ready = !defeated && bountyOk && wrecksOk && prevCleared;
        const track = Data.TRACKS.find(t => t.id === r.trackId);
        const car = Data.CARS.find(c => c.id === r.carId);

        const card = document.createElement('div');
        card.className = 'rival-card' + (defeated ? ' defeated' : (ready ? ' ready' : ''));
        card.innerHTML = `
          <div>
            <div class="rank-badge">BLACKLIST #${r.rank} ${defeated ? '✓ DEFEATED' : ''}</div>
            <h3 style="margin-top:8px;font-size:17px;font-style:italic;">${r.name}</h3>
            <div style="font-size:11px;color:#fbbf24;font-weight:700;margin-bottom:6px;">${car.name} • ${track.name}</div>
            <div class="rival-quote">${r.quote}</div>
          </div>
          <div class="req-list">
            <div class="${bountyOk ? 'req-ok' : ''}">${bountyOk ? '✓' : '○'} Bounty: ${r.reqBounty.toLocaleString()}</div>
            <div class="${wrecksOk ? 'req-ok' : ''}">${wrecksOk ? '✓' : '○'} Cop Wrecks: ${r.reqWrecks}</div>
            <div style="color:#38bdf8;">Reward: $${r.rewardCash.toLocaleString()} + ${r.rewardBounty.toLocaleString()} Bounty${r.unlockCarId ? ' + Car Unlock!' : ''}</div>
          </div>
          <button class="btn ${ready ? 'primary' : ''} small" ${(!ready && !defeated) ? 'style="opacity:0.55"' : ''}>
            <span>${defeated ? 'REMATCH DUEL' : (ready ? 'CHALLENGE RIVAL' : 'MILESTONES LOCKED')}</span>
          </button>
        `;
        card.querySelector('button').onclick = () => {
          this.app.audio.resume();
          if (!ready && !defeated) {
            this.showBanner('MILESTONES REQUIRED', 'RUN FREE PURSUIT OR QUICK RACE TO BUILD BOUNTY & COP WRECKS', 'alert', 2.2);
            return;
          }
          this.app.audio.playUI(720);
          this.app.startEvent('blacklist', r.trackId, { rival: r });
        };
        wrap.appendChild(card);
      });
    }

    showTrackSelect(mode) {
      this.selectMode = mode;
      this.setScreen('select');
      const isPursuit = mode === 'pursuit';
      document.getElementById('select-title').textContent = isPursuit ? 'FREE PURSUIT — OUTRUN RPD' : 'QUICK RACE — ROCKPORT CIRCUITS';
      document.getElementById('select-sub').textContent = isPursuit
        ? 'WRECK COPS, SMASH PURSUIT BREAKERS & ESCAPE IN COOLDOWN TO BANK BOUNTY'
        : 'RACE 3 RIVALS WHILE DODGING TRAFFIC & ACTIVE ROCKPORT POLICE';
      document.getElementById('heat-picker-bar').style.display = isPursuit ? 'flex' : 'none';

      const wrap = document.getElementById('track-cards');
      wrap.innerHTML = '';
      Data.TRACKS.forEach(t => {
        const card = document.createElement('div');
        card.className = 'track-card';
        card.innerHTML = `
          <div>
            <div class="rank-badge">${t.difficulty}</div>
            <h3 style="margin-top:8px;font-size:19px;font-style:italic;">${t.name}</h3>
            <p style="font-size:12px;color:#cbd5e1;margin-top:6px;line-height:1.4;">${t.subtitle}</p>
          </div>
          <div style="font-size:11px;color:#fbbf24;font-weight:700;">
            ${isPursuit ? 'UNLIMITED PURSUIT • 3 PURSUIT BREAKERS • 2 HIDING SPOTS' : t.laps + ' LAPS • RAMPS • PURSUIT BREAKERS'}
          </div>
          <button class="btn primary small"><span>${isPursuit ? 'LAUNCH PURSUIT' : 'START RACE'}</span></button>
        `;
        card.querySelector('button').onclick = () => {
          this.app.audio.resume();
          this.app.audio.playUI(760);
          this.app.startEvent(mode, t.id, { startHeat: this.selectedHeat });
        };
        wrap.appendChild(card);
      });
    }

    showBanner(title, sub = '', style = '', duration = 2.0) {
      const el = document.getElementById('hud-banner');
      document.getElementById('hud-banner-title').textContent = title;
      document.getElementById('hud-banner-sub').textContent = sub;
      el.className = 'show ' + style;
      this.bannerTimer = duration;
    }

    updateBanner(dt) {
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) {
          document.getElementById('hud-banner').className = '';
        }
      }
    }

    updateHUD(player, ai, track, mode, targetLaps) {
      const kmh = Math.round(Math.abs(player.speed * 3.6));
      document.getElementById('hud-speed').textContent = kmh;
      document.getElementById('hud-gear').textContent = player.speed < -0.5 ? 'R' : player.gear;
      document.getElementById('hud-rpm-txt').textContent = (player.rpm / 1000).toFixed(1) + 'K';
      document.getElementById('hud-rpm-bar').style.width = MathUtil.clamp(((player.rpm - 1400) / 7600) * 100, 5, 100) + '%';
      document.getElementById('hud-nitro-bar').style.width = MathUtil.clamp((player.nitro / player.nitroMax) * 100, 0, 100) + '%';
      document.getElementById('hud-sb-bar').style.width = MathUtil.clamp(player.speedbreaker, 0, 100) + '%';
      document.getElementById('hud-bounty').textContent = Math.floor(ai.bounty).toLocaleString();

      const posBox = document.getElementById('tel-pos-box');
      const lapBox = document.getElementById('tel-lap-box');
      if (mode === 'pursuit') {
        posBox.style.display = 'none';
        lapBox.style.display = 'none';
      } else {
        posBox.style.display = 'block';
        lapBox.style.display = 'block';
        const rank = ai.getPlayerRank(player);
        document.getElementById('hud-pos').textContent = rank + '/' + (ai.rivals.length + 1);
        document.getElementById('hud-lap').textContent = Math.min(player.lap, targetLaps) + '/' + targetLaps;
      }

      // Pursuit HUD
      const pHud = document.getElementById('pursuit-hud');
      if (ai.pursuitActive) {
        pHud.classList.add('visible');
        pHud.classList.toggle('cooldown', ai.inCooldown);
        document.getElementById('hud-heat').textContent = 'HEAT ' + ai.heat;
        const activeCops = ai.police.filter(c => !c.wrecked).length;
        document.getElementById('hud-cops-count').textContent = activeCops + ' UNIT' + (activeCops === 1 ? '' : 'S');
        if (ai.inCooldown) {
          document.getElementById('hud-pursuit-status').textContent = ai.inHidingSpot ? 'HIDING SPOT (3x COOLDOWN!)' : 'EVADING — COOLDOWN';
          document.getElementById('hud-pursuit-fill').style.width = ai.cooldownMeter + '%';
        } else {
          document.getElementById('hud-pursuit-status').textContent = ai.bustedMeter > 5 ? 'WARNING: BEING BUSTED!' : 'PURSUIT ACTIVE';
          document.getElementById('hud-pursuit-fill').style.width = (ai.bustedMeter > 2 ? ai.bustedMeter : ai.heatProgress) + '%';
        }
      } else {
        pHud.classList.remove('visible');
      }

      this._drawMinimap(player, ai, track);
    }

    _drawMinimap(player, ai, track) {
      const ctx = this.minimapCtx;
      const W = 160, H = 160;
      ctx.clearRect(0, 0, W, H);

      const mb = track.mapBounds;
      const toMap = p => [
        18 + ((p[0] - mb.minX + mb.padX) / mb.span) * (W - 36),
        18 + ((p[2] - mb.minZ + mb.padZ) / mb.span) * (H - 36)
      ];

      // Track loop polyline
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      const sArr = track.spline.samples;
      for (let i = 0; i < sArr.length; i += 3) {
        const [mx, my] = toMap(sArr[i].pos);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      ctx.closePath();
      ctx.stroke();

      // Hiding spots (emerald circles)
      track.hidingSpots.forEach(hs => {
        const [x, y] = toMap(hs.pos);
        ctx.fillStyle = '#10b981';
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
      });

      // Pursuit Breakers (yellow triangles)
      track.pursuitBreakers.forEach(pb => {
        if (pb.triggered) return;
        const [x, y] = toMap(pb.pos);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(x - 3, y - 3, 6, 6);
      });

      // Rivals (amber dots)
      ai.rivals.forEach(r => {
        const [x, y] = toMap(r.pos);
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
      });

      // Police (flashing red/blue dots)
      const flash = Math.floor(performance.now() * 0.01) % 2 === 0;
      ai.police.forEach(c => {
        if (c.wrecked) return;
        const [x, y] = toMap(c.pos);
        ctx.fillStyle = flash ? '#ef4444' : '#38bdf8';
        ctx.beginPath(); ctx.arc(x, y, 4.2, 0, Math.PI * 2); ctx.fill();
      });

      // Player directional arrow
      const [px, py] = toMap(player.pos);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-player.yaw + Math.PI);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(5, 6);
      ctx.lineTo(0, 3);
      ctx.lineTo(-5, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    openSettingsModal() {
      const sv = this.app.save;
      const box = document.getElementById('modal-box');
      box.innerHTML = `
        <h2>GRAPHICS &amp; CONTROLS</h2>
        <div class="setting-row">
          <span>Graphics Quality</span>
          <div class="seg-group" id="set-qual">
            ${['low', 'medium', 'high', 'ultra'].map(q =>
              `<button class="seg-btn ${sv.settings.quality === q ? 'active' : ''}" data-q="${q}">${q.toUpperCase()}</button>`
            ).join('')}
          </div>
        </div>
        <div class="setting-row">
          <span>Acceleration Mode</span>
          <div class="seg-group">
            <button class="seg-btn ${!sv.settings.manualGas ? 'active' : ''}" id="set-gas-auto">AUTO</button>
            <button class="seg-btn ${sv.settings.manualGas ? 'active' : ''}" id="set-gas-man">MANUAL</button>
          </div>
        </div>
        <div class="setting-row">
          <span>Android Gyro / Tilt Steer</span>
          <div class="seg-group">
            <button class="seg-btn ${sv.settings.tilt ? 'active' : ''}" id="set-tilt-on">ON</button>
            <button class="seg-btn ${!sv.settings.tilt ? 'active' : ''}" id="set-tilt-off">OFF</button>
          </div>
        </div>
        <div class="setting-row">
          <span>Soundtrack Music</span>
          <div class="seg-group">
            <button class="seg-btn ${sv.settings.music !== false ? 'active' : ''}" id="set-mus-on">ON</button>
            <button class="seg-btn ${sv.settings.music === false ? 'active' : ''}" id="set-mus-off">OFF</button>
          </div>
        </div>
        <div class="setting-row">
          <span>Engine &amp; Siren Audio</span>
          <div class="seg-group">
            <button class="seg-btn ${sv.settings.sfx ? 'active' : ''}" id="set-sfx-on">ON</button>
            <button class="seg-btn ${!sv.settings.sfx ? 'active' : ''}" id="set-sfx-off">OFF</button>
          </div>
        </div>
        <div class="setting-row">
          <span>Android Haptic Vibration</span>
          <div class="seg-group">
            <button class="seg-btn ${sv.settings.haptics ? 'active' : ''}" id="set-hap-on">ON</button>
            <button class="seg-btn ${!sv.settings.haptics ? 'active' : ''}" id="set-hap-off">OFF</button>
          </div>
        </div>
        <button class="btn primary small" id="set-close"><span>SAVE &amp; CLOSE</span></button>
      `;

      box.querySelectorAll('[data-q]').forEach(b => {
        b.onclick = () => {
          sv.settings.quality = b.dataset.q;
          this.app.renderer.setQuality(b.dataset.q);
          Data.SaveStore.save(sv);
          this.openSettingsModal();
          this.refreshMenu();
        };
      });
      const toggle = (key, val) => {
        sv.settings[key] = val;
        if (key === 'sfx') this.app.audio.setEnabled(val);
        if (key === 'music') this.app.audio.setMusicEnabled(val);
        if (key === 'manualGas') this.syncGasPedalVisibility();
        if (key === 'tilt' && window.AndroidBridge && window.AndroidBridge.setTiltEnabled) {
          window.AndroidBridge.setTiltEnabled(val);
        }
        Data.SaveStore.save(sv);
        this.openSettingsModal();
      };
      document.getElementById('set-gas-auto').onclick = () => toggle('manualGas', false);
      document.getElementById('set-gas-man').onclick = () => toggle('manualGas', true);
      document.getElementById('set-tilt-on').onclick = () => toggle('tilt', true);
      document.getElementById('set-tilt-off').onclick = () => toggle('tilt', false);
      document.getElementById('set-mus-on').onclick = () => toggle('music', true);
      document.getElementById('set-mus-off').onclick = () => toggle('music', false);
      document.getElementById('set-sfx-on').onclick = () => toggle('sfx', true);
      document.getElementById('set-sfx-off').onclick = () => toggle('sfx', false);
      document.getElementById('set-hap-on').onclick = () => toggle('haptics', true);
      document.getElementById('set-hap-off').onclick = () => toggle('haptics', false);
      document.getElementById('set-close').onclick = () => this.closeModal();

      document.getElementById('modal-backdrop').classList.add('active');
    }

    openPauseModal() {
      const box = document.getElementById('modal-box');
      box.innerHTML = `
        <h2>EVENT PAUSED</h2>
        <button class="btn primary" id="p-resume"><span>RESUME</span></button>
        <button class="btn" id="p-restart"><span>RESTART EVENT</span></button>
        <button class="btn" id="p-settings"><span>GRAPHICS &amp; CONTROLS</span></button>
        <button class="btn danger" id="p-quit"><span>RETURN TO SAFEHOUSE</span></button>
      `;
      document.getElementById('p-resume').onclick = () => this.app.togglePause(false);
      document.getElementById('p-restart').onclick = () => this.app.restartEvent();
      document.getElementById('p-settings').onclick = () => this.openSettingsModal();
      document.getElementById('p-quit').onclick = () => this.showMenu();
      document.getElementById('modal-backdrop').classList.add('active');
    }

    openResultsModal(summary) {
      const box = document.getElementById('modal-box');
      box.innerHTML = `
        <h2 style="color:${summary.win ? '#fbbf24' : '#f87171'}">${summary.title}</h2>
        <div style="font-size:13px;color:#cbd5e1;">${summary.subtitle}</div>
        <div class="result-grid">
          <div class="result-cell"><div class="pill-label">CASH EARNED</div><div class="pill-val amber">+$${Math.floor(summary.cashEarned).toLocaleString()}</div></div>
          <div class="result-cell"><div class="pill-label">BOUNTY BANKED</div><div class="pill-val cyan">+${Math.floor(summary.bountyEarned).toLocaleString()}</div></div>
          <div class="result-cell"><div class="pill-label">COP WRECKS</div><div class="pill-val">${summary.copWrecks}</div></div>
          <div class="result-cell"><div class="pill-label">PEAK HEAT</div><div class="pill-val">HEAT ${summary.peakHeat}</div></div>
        </div>
        ${summary.unlockNote ? `<div class="req-ok" style="font-size:12px;">★ ${summary.unlockNote}</div>` : ''}
        <button class="btn primary" id="res-again"><span>RACE AGAIN</span></button>
        <button class="btn" id="res-menu"><span>SAFEHOUSE MENU</span></button>
      `;
      document.getElementById('res-again').onclick = () => this.app.restartEvent();
      document.getElementById('res-menu').onclick = () => this.showMenu();
      document.getElementById('modal-backdrop').classList.add('active');
    }

    closeModal() {
      document.getElementById('modal-backdrop').classList.remove('active');
    }
  }

  MW.UIController = UIController;
})(window.MW);
