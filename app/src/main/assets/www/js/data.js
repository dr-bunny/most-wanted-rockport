window.MW = window.MW || {};

(function (MW) {
  'use strict';

  const PAINTS = [
    { id: 'silver',   name: 'Silver Bullet',    hex: '#d2d8e2', metalness: 0.88, roughness: 0.16, clearcoat: 1.0 },
    { id: 'cobalt',   name: 'Rockport Blue',    hex: '#1c5ed6', metalness: 0.84, roughness: 0.18, clearcoat: 1.0 },
    { id: 'crimson',  name: 'Viper Crimson',    hex: '#c81d25', metalness: 0.78, roughness: 0.17, clearcoat: 1.0 },
    { id: 'amber',    name: 'Sunset Copper',    hex: '#d96b18', metalness: 0.86, roughness: 0.19, clearcoat: 1.0 },
    { id: 'gold',     name: 'Blacklist Gold',   hex: '#e0a81e', metalness: 0.90, roughness: 0.15, clearcoat: 1.0 },
    { id: 'emerald',  name: 'Midnight Emerald', hex: '#0d7a52', metalness: 0.82, roughness: 0.18, clearcoat: 1.0 },
    { id: 'carbon',   name: 'Stealth Carbon',   hex: '#22262e', metalness: 0.50, roughness: 0.36, clearcoat: 0.45 },
    { id: 'white',    name: 'Pearl White',      hex: '#f1f4f8', metalness: 0.45, roughness: 0.16, clearcoat: 1.0 },
    { id: 'violet',   name: 'Phantom Violet',   hex: '#6d28d9', metalness: 0.86, roughness: 0.18, clearcoat: 1.0 },
    { id: 'gunmetal', name: 'Titanium Grey',    hex: '#5c6675', metalness: 0.88, roughness: 0.22, clearcoat: 0.9 }
  ];

  const LIVERIES = [
    { id: 'mw_hero',        name: 'Most Wanted Stripes', accent: '#1259d9' },
    { id: 'dual_stripe',    name: 'Twin Le Mans',        accent: '#f59e0b' },
    { id: 'blacklist_slash',name: 'Blacklist Slash',     accent: '#ef4444' },
    { id: 'tribal_flame',   name: 'Rockport Flame',      accent: '#f97316' },
    { id: 'carbon_hood',    name: 'Carbon Aero',         accent: '#181b20' },
    { id: 'clean',          name: 'Factory Clean',       accent: '#ffffff' }
  ];

  const RIMS = [
    { id: 'gt_multi',   name: 'GT Multi-Spoke', color: '#cfd6e0' },
    { id: 'deep_five',  name: '5-Spoke Dish',   color: '#1b1f26' },
    { id: 'bronze_mesh',name: 'Bronze Mesh',    color: '#b88642' },
    { id: 'gold_bbs',   name: 'Gold Forged',    color: '#e5b83b' }
  ];

  const SPOILERS = [
    { id: 'gt_wing',    name: 'GT Carbon Wing' },
    { id: 'carbon_big', name: 'Time-Attack Dual' },
    { id: 'ducktail',   name: 'Street Ducktail' },
    { id: 'none',       name: 'Wing Delete' }
  ];

  const UNDERGLOWS = [
    { id: 'none',    name: 'Off',          hex: '#000000', rgb: [0, 0, 0] },
    { id: 'cyan',    name: 'Nitro Cyan',   hex: '#00d4ff', rgb: [0.05, 0.78, 1.0] },
    { id: 'amber',   name: 'Rockport Gold',hex: '#ff9d00', rgb: [1.0, 0.58, 0.05] },
    { id: 'crimson', name: 'Heat Red',     hex: '#ff2233', rgb: [1.0, 0.12, 0.18] },
    { id: 'emerald', name: 'Street Green', hex: '#10e87a', rgb: [0.08, 0.92, 0.45] },
    { id: 'violet',  name: 'Ultraviolet',  hex: '#a855f7', rgb: [0.66, 0.25, 1.0] }
  ];

  const CARS = [
    {
      id: 'm3_gtr',
      name: 'Bavaria M3-R GTR',
      classLabel: 'HERO GT COUPE',
      cost: 0,
      unlockedByDefault: true,
      archetype: 'coupe_gt',
      defaultPaint: 'silver',
      defaultLivery: 'mw_hero',
      defaultRim: 'gt_multi',
      defaultSpoiler: 'gt_wing',
      defaultUnderglow: 'cyan',
      stats: { topSpeed: 90, accel: 86, handling: 88, mass: 1.05, nitroPower: 1.08 },
      enginePitch: 1.05,
      dimensions: { length: 4.65, width: 1.98, height: 1.28, wheelBase: 2.74, wheelRadius: 0.36 }
    },
    {
      id: 'awd_rally',
      name: 'Tarmac Evo-X Spec',
      classLabel: 'AWD STREET RALLY',
      cost: 0,
      unlockedByDefault: true,
      archetype: 'sedan_rally',
      defaultPaint: 'crimson',
      defaultLivery: 'carbon_hood',
      defaultRim: 'bronze_mesh',
      defaultSpoiler: 'gt_wing',
      defaultUnderglow: 'amber',
      stats: { topSpeed: 82, accel: 85, handling: 92, mass: 1.0, nitroPower: 1.02 },
      enginePitch: 1.18,
      dimensions: { length: 4.52, width: 1.90, height: 1.38, wheelBase: 2.66, wheelRadius: 0.35 }
    },
    {
      id: 'jdm_tuner',
      name: 'Kurogane GT-R34',
      classLabel: 'JDM TWIN-TURBO',
      cost: 28000,
      unlockedByDefault: false,
      archetype: 'jdm_coupe',
      defaultPaint: 'cobalt',
      defaultLivery: 'blacklist_slash',
      defaultRim: 'gold_bbs',
      defaultSpoiler: 'carbon_big',
      defaultUnderglow: 'cyan',
      stats: { topSpeed: 88, accel: 90, handling: 89, mass: 1.02, nitroPower: 1.14 },
      enginePitch: 1.24,
      dimensions: { length: 4.60, width: 1.92, height: 1.32, wheelBase: 2.68, wheelRadius: 0.35 }
    },
    {
      id: 'muscle_boss',
      name: 'Vanguard GT500',
      classLabel: 'SUPERCHARGED MUSCLE',
      cost: 52000,
      unlockedByDefault: false,
      archetype: 'muscle',
      defaultPaint: 'amber',
      defaultLivery: 'dual_stripe',
      defaultRim: 'deep_five',
      defaultSpoiler: 'ducktail',
      defaultUnderglow: 'crimson',
      stats: { topSpeed: 91, accel: 88, handling: 79, mass: 1.38, nitroPower: 1.12 },
      enginePitch: 0.78,
      dimensions: { length: 4.82, width: 2.02, height: 1.34, wheelBase: 2.78, wheelRadius: 0.37 }
    },
    {
      id: 'v10_exotic',
      name: 'Valiant V10 Corsa',
      classLabel: 'MID-ENGINE SUPERCAR',
      cost: 95000,
      unlockedByDefault: false,
      archetype: 'exotic',
      defaultPaint: 'gold',
      defaultLivery: 'clean',
      defaultRim: 'deep_five',
      defaultSpoiler: 'carbon_big',
      defaultUnderglow: 'amber',
      stats: { topSpeed: 98, accel: 96, handling: 93, mass: 0.96, nitroPower: 1.16 },
      enginePitch: 1.36,
      dimensions: { length: 4.58, width: 2.06, height: 1.14, wheelBase: 2.64, wheelRadius: 0.36 }
    }
  ];

  const TRACKS = [
    {
      id: 'rosewood',
      name: 'Rosewood Industrial',
      subtitle: 'Rain-soaked factory straights, amber floodlights & shortcut alleys',
      laps: 2,
      difficulty: 'HEAT 1-3',
      theme: 'industrial',
      env: {
        sunDir: [0.56, 0.14, -0.82],
        sunColor: [1.36, 0.78, 0.44],
        skyTop: [0.04, 0.06, 0.15],
        skyMid: [0.22, 0.12, 0.24],
        skyHorizon: [0.68, 0.28, 0.24],
        fogColor: [0.13, 0.09, 0.14],
        fogDensity: 0.0025,
        wetness: 0.92,
        rain: 0.90
      }
    },
    {
      id: 'camden',
      name: 'Camden Coastal Hwy',
      subtitle: 'Electric twilight storm cliffs, neon resort piers & big jump ramps',
      laps: 2,
      difficulty: 'HEAT 2-4',
      theme: 'coastal',
      env: {
        sunDir: [-0.60, 0.13, -0.78],
        sunColor: [1.38, 0.72, 0.50],
        skyTop: [0.03, 0.06, 0.18],
        skyMid: [0.20, 0.10, 0.32],
        skyHorizon: [0.62, 0.24, 0.38],
        fogColor: [0.10, 0.09, 0.18],
        fogDensity: 0.0022,
        wetness: 0.95,
        rain: 0.95
      }
    },
    {
      id: 'downtown',
      name: 'Downtown Expressway',
      subtitle: 'Neon skyscraper canyon, illuminated tunnel & mirror-drenched highway',
      laps: 2,
      difficulty: 'HEAT 3-5',
      theme: 'downtown',
      env: {
        sunDir: [0.44, 0.11, 0.89],
        sunColor: [1.26, 0.70, 0.56],
        skyTop: [0.025, 0.04, 0.12],
        skyMid: [0.14, 0.08, 0.26],
        skyHorizon: [0.46, 0.20, 0.36],
        fogColor: [0.08, 0.08, 0.16],
        fogDensity: 0.0026,
        wetness: 0.98,
        rain: 1.0
      }
    }
  ];

  const BLACKLIST = [
    {
      rank: 5,
      name: 'SONNY "APEX"',
      carId: 'awd_rally',
      paint: 'emerald',
      livery: 'dual_stripe',
      trackId: 'rosewood',
      reqBounty: 12000,
      reqWrecks: 1,
      rewardCash: 25000,
      rewardBounty: 18000,
      skill: 0.80,
      quote: '"You want on the Blacklist? Show me you can survive Rosewood in the rain."'
    },
    {
      rank: 4,
      name: 'IZZY "DRIFT"',
      carId: 'jdm_tuner',
      paint: 'violet',
      livery: 'tribal_flame',
      trackId: 'camden',
      reqBounty: 35000,
      reqWrecks: 3,
      rewardCash: 40000,
      rewardBounty: 30000,
      skill: 0.86,
      unlockCarId: 'jdm_tuner',
      quote: '"Wet Camden cliffs eat amateurs alive. Watch my red light trails."'
    },
    {
      rank: 3,
      name: 'WEBSTER "IRON"',
      carId: 'muscle_boss',
      paint: 'crimson',
      livery: 'blacklist_slash',
      trackId: 'downtown',
      reqBounty: 70000,
      reqWrecks: 5,
      rewardCash: 60000,
      rewardBounty: 45000,
      skill: 0.91,
      unlockCarId: 'muscle_boss',
      quote: '"RPD throws Rhinos at me for breakfast. Can you take the heat?"'
    },
    {
      rank: 2,
      name: 'MING "VORTEX"',
      carId: 'v10_exotic',
      paint: 'white',
      livery: 'carbon_hood',
      trackId: 'camden',
      reqBounty: 120000,
      reqWrecks: 8,
      rewardCash: 90000,
      rewardBounty: 65000,
      skill: 0.96,
      unlockCarId: 'v10_exotic',
      quote: '"Ten cylinders on soaked tarmac. Catch me if you can."'
    },
    {
      rank: 1,
      name: 'RAZOR "MOST WANTED"',
      carId: 'm3_gtr',
      paint: 'carbon',
      livery: 'mw_hero',
      trackId: 'downtown',
      reqBounty: 180000,
      reqWrecks: 12,
      rewardCash: 150000,
      rewardBounty: 120000,
      skill: 1.02,
      quote: '"Number One on the Blacklist. Take the crown — if RPD doesn\'t bust you first."'
    }
  ];

  const UPGRADE_COSTS = [0, 8000, 18000, 34000];

  function createDefaultSave() {
    const ownedCars = {};
    CARS.forEach(c => {
      ownedCars[c.id] = {
        unlocked: !!c.unlockedByDefault,
        paint: c.defaultPaint,
        livery: c.defaultLivery,
        rim: c.defaultRim,
        spoiler: c.defaultSpoiler,
        underglow: c.defaultUnderglow,
        upgrades: { engine: 0, turbo: 0, nitro: 0, tires: 0, brakes: 0 }
      };
    });
    return {
      cash: 22000,
      bounty: 15000,
      totalCopWrecks: 1,
      totalPursuitBreakers: 0,
      highestHeat: 1,
      selectedCar: 'm3_gtr',
      selectedTrack: 'rosewood',
      defeatedRanks: [],
      settings: {
        quality: 'high',
        tilt: false,
        manualGas: false,
        sfx: true,
        music: true,
        haptics: true
      },
      cars: ownedCars
    };
  }

  const SaveStore = {
    KEY: 'mw_rockport_save_v1',
    load() {
      const def = createDefaultSave();
      try {
        let raw = '';
        if (window.AndroidBridge && typeof window.AndroidBridge.loadData === 'function') {
          raw = window.AndroidBridge.loadData(this.KEY) || '';
        }
        if (!raw && window.localStorage) {
          raw = localStorage.getItem(this.KEY) || '';
        }
        if (!raw) return def;
        const parsed = JSON.parse(raw);
        const merged = Object.assign({}, def, parsed);
        merged.settings = Object.assign({}, def.settings, parsed.settings || {});
        merged.cars = Object.assign({}, def.cars);
        if (parsed.cars) {
          for (const k of Object.keys(def.cars)) {
            if (parsed.cars[k]) {
              merged.cars[k] = Object.assign({}, def.cars[k], parsed.cars[k]);
              merged.cars[k].upgrades = Object.assign({}, def.cars[k].upgrades, parsed.cars[k].upgrades || {});
            }
          }
        }
        return merged;
      } catch (e) {
        return def;
      }
    },
    save(state) {
      try {
        const raw = JSON.stringify(state);
        if (window.AndroidBridge && typeof window.AndroidBridge.saveData === 'function') {
          window.AndroidBridge.saveData(this.KEY, raw);
        }
        if (window.localStorage) {
          localStorage.setItem(this.KEY, raw);
        }
      } catch (_) {}
    }
  };

  function getCarSpec(carId, saveState) {
    const base = CARS.find(c => c.id === carId) || CARS[0];
    const custom = (saveState && saveState.cars && saveState.cars[base.id]) || {
      paint: base.defaultPaint,
      livery: base.defaultLivery,
      rim: base.defaultRim,
      spoiler: base.defaultSpoiler,
      underglow: base.defaultUnderglow,
      upgrades: { engine: 0, turbo: 0, nitro: 0, tires: 0, brakes: 0 }
    };
    const u = custom.upgrades;
    return {
      base,
      custom,
      topSpeed: Math.min(115, base.stats.topSpeed + u.engine * 4.5 + u.turbo * 2.5),
      accel: Math.min(115, base.stats.accel + u.engine * 3.0 + u.turbo * 5.0),
      handling: Math.min(115, base.stats.handling + u.tires * 5.0 + u.brakes * 2.0),
      braking: 1.0 + u.brakes * 0.14,
      nitroPower: base.stats.nitroPower + u.nitro * 0.08,
      nitroCap: 100 + u.nitro * 18,
      mass: base.stats.mass
    };
  }

  MW.Data = {
    PAINTS,
    LIVERIES,
    RIMS,
    SPOILERS,
    UNDERGLOWS,
    CARS,
    TRACKS,
    BLACKLIST,
    UPGRADE_COSTS,
    SaveStore,
    getCarSpec
  };
})(window.MW);
