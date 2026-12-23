window.MW = window.MW || {};

(function (MW) {
  'use strict';

  class ProceduralAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.musicEnabled = true;
      this.started = false;
      this.noiseBuf = null;
      this.sirenPhase = 0;

      // Streamed 48kHz WAV soundtrack & rain storm ambience (used in Android APK with >530MB asset packs)
      this.musicEl = null;
      this.rainEl = null;
      this.currentTrackUrl = '';
    }

    _hasPacks() {
      return !!(window.AndroidBridge && typeof window.AndroidBridge.hasHighResPacks === 'function' && window.AndroidBridge.hasHighResPacks());
    }

    init() {
      if (this.started || !this.enabled) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.38;
        this.master.connect(this.ctx.destination);

        const sr = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, sr * 2, sr);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

        // Multi-harmonic V8/Turbo Engine Synth + Turbo Spool Whine
        this.engOsc1 = this.ctx.createOscillator();
        this.engOsc2 = this.ctx.createOscillator();
        this.turboOsc = this.ctx.createOscillator();
        this.engOsc1.type = 'sawtooth';
        this.engOsc2.type = 'triangle';
        this.turboOsc.type = 'sine';
        this.engFilter = this.ctx.createBiquadFilter();
        this.engFilter.type = 'lowpass';
        this.engFilter.frequency.value = 340;
        this.engGain = this.ctx.createGain();
        this.engGain.gain.value = 0.0;
        this.turboGain = this.ctx.createGain();
        this.turboGain.gain.value = 0.0;

        this.engOsc1.connect(this.engFilter);
        this.engOsc2.connect(this.engFilter);
        this.engFilter.connect(this.engGain);
        this.engGain.connect(this.master);
        this.turboOsc.connect(this.turboGain);
        this.turboGain.connect(this.master);

        this.engOsc1.start();
        this.engOsc2.start();
        this.turboOsc.start();

        // Drift Tire Screech
        this.screechSrc = this.ctx.createBufferSource();
        this.screechSrc.buffer = this.noiseBuf;
        this.screechSrc.loop = true;
        this.screechFilter = this.ctx.createBiquadFilter();
        this.screechFilter.type = 'bandpass';
        this.screechFilter.frequency.value = 1480;
        this.screechFilter.Q.value = 6.5;
        this.screechGain = this.ctx.createGain();
        this.screechGain.gain.value = 0.0;
        this.screechSrc.connect(this.screechFilter);
        this.screechFilter.connect(this.screechGain);
        this.screechGain.connect(this.master);
        this.screechSrc.start();

        // Rain Ambience Hiss (procedural fallback when not streaming WAV)
        this.rainSrc = this.ctx.createBufferSource();
        this.rainSrc.buffer = this.noiseBuf;
        this.rainSrc.loop = true;
        this.rainFilter = this.ctx.createBiquadFilter();
        this.rainFilter.type = 'bandpass';
        this.rainFilter.frequency.value = 2600;
        this.rainFilter.Q.value = 0.7;
        this.rainGain = this.ctx.createGain();
        this.rainGain.gain.value = 0.0;
        this.rainSrc.connect(this.rainFilter);
        this.rainFilter.connect(this.rainGain);
        this.rainGain.connect(this.master);
        this.rainSrc.start();

        // Nitrous Jet Roar
        this.nitroSrc = this.ctx.createBufferSource();
        this.nitroSrc.buffer = this.noiseBuf;
        this.nitroSrc.loop = true;
        this.nitroFilter = this.ctx.createBiquadFilter();
        this.nitroFilter.type = 'bandpass';
        this.nitroFilter.frequency.value = 540;
        this.nitroFilter.Q.value = 1.5;
        this.nitroGain = this.ctx.createGain();
        this.nitroGain.gain.value = 0.0;
        this.nitroSrc.connect(this.nitroFilter);
        this.nitroFilter.connect(this.nitroGain);
        this.nitroGain.connect(this.master);
        this.nitroSrc.start();

        // Police Siren
        this.sirenOsc = this.ctx.createOscillator();
        this.sirenOsc.type = 'sawtooth';
        this.sirenFilter = this.ctx.createBiquadFilter();
        this.sirenFilter.type = 'bandpass';
        this.sirenFilter.frequency.value = 960;
        this.sirenGain = this.ctx.createGain();
        this.sirenGain.gain.value = 0.0;
        this.sirenOsc.connect(this.sirenFilter);
        this.sirenFilter.connect(this.sirenGain);
        this.sirenGain.connect(this.master);
        this.sirenOsc.start();

        this.started = true;
      } catch (_) {}
    }

    playMusicTrack(trackKey) {
      if (!this.musicEnabled || !this._hasPacks()) return;
      const url = `packs/audio/ost_${trackKey}.wav`;
      if (this.currentTrackUrl === url && this.musicEl && !this.musicEl.paused) return;
      this.currentTrackUrl = url;
      try {
        if (!this.musicEl) {
          this.musicEl = new Audio();
          this.musicEl.loop = true;
          this.musicEl.volume = 0.42;
        }
        this.musicEl.src = url;
        this.musicEl.play().catch(() => {});
      } catch (_) {}
    }

    setRainAmbience(active) {
      if (this._hasPacks() && this.enabled) {
        try {
          if (!this.rainEl) {
            this.rainEl = new Audio('packs/audio/rain_storm_loop.wav');
            this.rainEl.loop = true;
            this.rainEl.volume = 0.28;
          }
          if (active) this.rainEl.play().catch(() => {});
          else this.rainEl.pause();
        } catch (_) {}
      } else if (this.started && this.ctx && this.rainGain) {
        this.rainGain.gain.setTargetAtTime(active && this.enabled ? 0.045 : 0.0, this.ctx.currentTime, 0.25);
      }
    }

    resume() {
      if (!this.enabled) return;
      if (!this.started) this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      if (this.musicEl && this.musicEnabled && this.currentTrackUrl && this.musicEl.paused) {
        this.musicEl.play().catch(() => {});
      }
    }

    setEnabled(flag) {
      this.enabled = !!flag;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.enabled ? 0.38 : 0.0, this.ctx.currentTime, 0.05);
      }
      if (!this.enabled && this.rainEl) this.rainEl.pause();
    }

    setMusicEnabled(flag) {
      this.musicEnabled = !!flag;
      if (this.musicEl) {
        if (this.musicEnabled && this.currentTrackUrl) this.musicEl.play().catch(() => {});
        else this.musicEl.pause();
      }
    }

    silenceContinuous() {
      if (this.rainEl) this.rainEl.pause();
      if (!this.started || !this.ctx) return;
      const t = this.ctx.currentTime;
      this.engGain.gain.setTargetAtTime(0.0, t, 0.08);
      this.turboGain.gain.setTargetAtTime(0.0, t, 0.08);
      this.screechGain.gain.setTargetAtTime(0.0, t, 0.06);
      this.nitroGain.gain.setTargetAtTime(0.0, t, 0.06);
      this.sirenGain.gain.setTargetAtTime(0.0, t, 0.08);
      this.rainGain.gain.setTargetAtTime(0.0, t, 0.12);
    }

    updateDrive(dt, rpm, pitchMult, isDrifting, nitroActive, speedbreakerActive, sirenProximity) {
      if (!this.started || !this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const timeWarp = speedbreakerActive ? 0.56 : 1.0;

      const rpmNorm = Math.max(0, Math.min(1, (rpm - 1400) / 7600));
      const baseHz = (42 + rpmNorm * 172) * (pitchMult || 1.0) * timeWarp;
      this.engOsc1.frequency.setTargetAtTime(baseHz, t, 0.03);
      this.engOsc2.frequency.setTargetAtTime(baseHz * 1.502, t, 0.03);
      this.engFilter.frequency.setTargetAtTime((260 + rpmNorm * 1650) * timeWarp, t, 0.04);
      this.engGain.gain.setTargetAtTime(0.21 + (nitroActive ? 0.08 : 0), t, 0.05);

      // Subtle turbo spool whine at high RPM
      this.turboOsc.frequency.setTargetAtTime((1200 + rpmNorm * 2400) * timeWarp, t, 0.04);
      this.turboGain.gain.setTargetAtTime(rpmNorm > 0.45 ? (rpmNorm - 0.45) * 0.045 : 0.0, t, 0.05);

      this.screechGain.gain.setTargetAtTime(isDrifting ? 0.14 : 0.0, t, 0.04);
      this.screechFilter.frequency.setTargetAtTime((isDrifting ? 1580 : 1200) * timeWarp, t, 0.05);

      this.nitroGain.gain.setTargetAtTime(nitroActive ? 0.28 : 0.0, t, 0.05);
      this.nitroFilter.frequency.setTargetAtTime(nitroActive ? 700 * timeWarp : 320, t, 0.06);

      if (sirenProximity > 0.02) {
        this.sirenPhase += dt * (sirenProximity > 0.55 ? 5.2 : 2.1);
        const wail = 660 + Math.sin(this.sirenPhase) * 290;
        this.sirenOsc.frequency.setTargetAtTime(wail * timeWarp, t, 0.02);
        this.sirenGain.gain.setTargetAtTime(Math.min(0.16, sirenProximity * 0.17), t, 0.06);
      } else {
        this.sirenGain.gain.setTargetAtTime(0.0, t, 0.08);
      }
    }

    playGearShift() {
      if (!this.started || !this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      // Turbo blow-off flutter + crisp exhaust backfire pop!
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2150, t);
      osc.frequency.exponentialRampToValueAtTime(640, t + 0.11);
      g.gain.setValueAtTime(0.075, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 0.13);

      if (this.noiseBuf) {
        const pop = this.ctx.createBufferSource();
        pop.buffer = this.noiseBuf;
        const pf = this.ctx.createBiquadFilter();
        pf.type = 'lowpass'; pf.frequency.value = 340;
        const pg = this.ctx.createGain();
        pg.gain.setValueAtTime(0.18, t);
        pg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        pop.connect(pf); pf.connect(pg); pg.connect(this.master);
        pop.start(t); pop.stop(t + 0.10);
      }
    }

    playCrash(intensity = 0.7) {
      if (!this.started || !this.enabled || !this.ctx || !this.noiseBuf) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(880, t);
      filt.frequency.exponentialRampToValueAtTime(100, t + 0.36);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.46 * intensity, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.40);
      src.connect(filt); filt.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + 0.42);
    }

    playExplosion() {
      if (!this.started || !this.enabled || !this.ctx || !this.noiseBuf) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(440, t);
      filt.frequency.exponentialRampToValueAtTime(48, t + 0.88);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.78, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.92);
      src.connect(filt); filt.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + 0.94);
    }

    playUI(freq = 540) {
      if (!this.started || !this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.28, t + 0.06);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 0.08);
    }
  }

  MW.ProceduralAudio = ProceduralAudio;
})(window.MW);
