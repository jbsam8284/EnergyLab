/* EnergyLab tariffs, sunshine data, appliance list and the ready-made examples.
   Figures are realistic Indian values checked in December 2026; every one can be edited in the app. */
(function (root) {
  'use strict';

  // KSEB rates from 1 April 2025 to 31 March 2027 (KSERC schedule of tariff, order dated 5 December 2024).
  // Rates exclude electricity duty (10% of the energy charge, KSEB) and fuel surcharge (changes month to month).
  var TARIFFS = {
    'kseb-dom-1': {
      name: 'KSEB domestic (LT-I), single phase', teleUpTo: 250, fixedPerKW: 0, dutyPct: 10, fuel: 0.10, other: 6,
      slabs: [[50, 3.35, 50], [100, 4.25, 85], [150, 5.35, 105], [200, 7.20, 140], [250, 8.50, 160],
        [300, 6.75, 220], [350, 7.60, 240], [400, 7.95, 260], [500, 8.25, 285], [null, 9.20, 310]]
    },
    'kseb-dom-3': {
      name: 'KSEB domestic (LT-I), three phase', teleUpTo: 250, fixedPerKW: 0, dutyPct: 10, fuel: 0.10, other: 15,
      slabs: [[50, 3.35, 130], [100, 4.25, 175], [150, 5.35, 205], [200, 7.20, 215], [250, 8.50, 235],
        [300, 6.75, 240], [350, 7.60, 250], [400, 7.95, 260], [500, 8.25, 285], [null, 9.20, 310]]
    },
    'kseb-com-1': {
      name: 'KSEB commercial (LT-VII A), single phase', teleUpTo: 0, fixedPerKW: 95, dutyPct: 10, fuel: 0.10, other: 6,
      slabs: [[100, 6.05, 0], [200, 6.80, 0], [300, 7.50, 0], [500, 8.15, 0], [null, 9.40, 0]]
    },
    'kseb-com-3': {
      name: 'KSEB commercial (LT-VII A), three phase', teleUpTo: 0, fixedPerKW: 190, dutyPct: 10, fuel: 0.10, other: 15,
      slabs: [[100, 6.05, 0], [200, 6.80, 0], [300, 7.50, 0], [500, 8.15, 0], [null, 9.40, 0]]
    },
    'kseb-agri': {
      name: 'KSEB agriculture (LT-V A), pumping for coconut, areca nut, pepper and similar crops', teleUpTo: null, fixedPerKW: 20, dutyPct: 10, fuel: 0.10, other: 15,
      slabs: [[null, 2.40, 0]]
    },
    'flat': {
      name: 'One rate for every unit (any state or board)', teleUpTo: null, fixedPerKW: 0, dutyPct: 0, fuel: 0, other: 100,
      slabs: [[null, 7, 0]]
    }
  };
  var TARIFF_ORDER = ['kseb-dom-1', 'kseb-dom-3', 'kseb-com-1', 'kseb-com-3', 'kseb-agri', 'flat'];

  // Solar output in units (kWh) per kW of panels per day, month by month.
  var SUN = {
    'tvm': { name: 'Kerala (Thiruvananthapuram, PVGIS-ERA5, 10° tilt, 14% losses)', days: [4.7, 5.0, 4.9, 4.4, 3.9, 3.6, 3.6, 3.9, 4.0, 3.9, 3.6, 4.0] },
    'flat4': { name: 'Same every month: 4 units per kW per day', days: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4] }
  };

  // Typical running watts, for the quick-add list.
  var APPLIANCES = [
    ['LED bulb', 9, 6], ['LED tube light', 20, 6], ['Ceiling fan', 75, 10], ['BLDC ceiling fan', 30, 10], ['Television', 80, 5],
    ['Refrigerator (average running)', 60, 24], ['Air conditioner 1.5 ton', 1500, 6], ['Inverter AC 1.5 ton (average)', 900, 6],
    ['Washing machine', 500, 1], ['Mixer grinder', 500, 0.3], ['Electric iron', 1000, 0.3], ['Water heater (geyser)', 2000, 0.5],
    ['Water pump 1 HP', 750, 1], ['Induction cooktop', 1800, 1], ['Microwave oven', 1200, 0.3], ['Laptop', 65, 6], ['Desktop computer', 150, 8],
    ['Wi-Fi router', 12, 24], ['Mobile charger', 10, 3], ['CCTV system', 40, 24], ['Printer', 50, 1], ['Display cooler', 200, 24]
  ];

  function L(name, w, qty, h, days, cut) { return { name: name, w: w, qty: qty, h: h, days: days || 30, cut: cut || 0 }; }

  var DEFAULTS = {
    sections: { use: true, bill: true, solar: false, backup: false, compare: false },
    use: { mode: 'loads', units: 300, period: 1, loads: [] },
    tariffPreset: 'kseb-dom-1', kW: 3, kWAuto: true,
    solar: {
      kWp: 3, costPerKW: 62000, subsidyMode: 'pmsg', subsidyAmount: 0, subsidyPct: 0, sun: 'tvm', yieldDay: SUN.tvm.days.slice(),
      deg: 0.5, years: 25, esc: 3, om: 500, omEsc: 3, invYear: 12, invCostPerKW: 7000, exportRate: 2.79, metering: 'net', dayShare: 30,
      discount: 7, co2: 0.72, panelW: 540, areaPerKW: 10
    },
    backup: { loadMode: 'list', loadW: 300, chem: 'lead', battV: 12, nSeries: 1, nParallel: 1, ah: 150, dod: 80, eff: 85, k: 1.2, age: 100, invVA: 1100, pf: 0.8, chargeA: 15, targetH: 4 },
    compare: {
      unit: 'km', perDay: 30, days: 300, years: 8, discount: 7, elecMode: 'flat', elecRate: 7, baseUnits: 200, petrol: 108.6, diesel: 96, escElec: 3, escFuel: 3,
      options: [
        { name: 'Option A', source: 'grid', buy: 0, subsidy: 0, eff: 1, effMode: 'per', maint: 0, other: 0, replCost: 0, replEvery: 0 },
        { name: 'Option B', source: 'petrol', buy: 0, subsidy: 0, eff: 1, effMode: 'inv', maint: 0, other: 0, replCost: 0, replEvery: 0 }
      ]
    }
  };

  var TEMPLATES = [
    {
      id: 'rooftop', mark: '☀', title: 'Rooftop solar for a home',
      blurb: 'Panel size for your home, the cost after the PM Surya Ghar subsidy, savings on the KSEB bill and how soon it pays back with net metering.',
      sections: { use: true, bill: true, solar: true },
      use: { mode: 'units', units: 600, period: 2, loads: [] },
      tariffPreset: 'kseb-dom-1', kWAuto: false, kW: 4,
      solar: { kWp: 3, costPerKW: 62000, subsidyMode: 'pmsg', dayShare: 30, metering: 'net' }
    },
    {
      id: 'backup', mark: '⚡', title: 'Inverter backup in a power cut',
      blurb: 'How many hours your inverter battery keeps the lights, fans, TV and Wi-Fi going, and what battery you need for a longer cut.',
      sections: { use: true, bill: false, backup: true },
      use: {
        mode: 'loads', loads: [
          L('LED bulb', 9, 6, 6, 30, 4), L('Ceiling fan', 75, 4, 10, 30, 2), L('Television', 80, 1, 5, 30, 1), L('Wi-Fi router', 12, 1, 24, 30, 1),
          L('Mobile charger', 10, 3, 3, 30, 2), L('Refrigerator (average running)', 60, 1, 24, 30, 0), L('Mixer grinder', 500, 1, 0.3, 30, 0), L('Water pump 1 HP', 750, 1, 1, 30, 0)
        ]
      },
      backup: { loadMode: 'list', chem: 'lead', ah: 150, invVA: 1100, targetH: 4 }
    },
    {
      id: 'shop', mark: '🏪', title: 'Shop or office: bill and solar',
      blurb: 'The monthly bill on the KSEB commercial tariff from your lights, fans, AC and computers, and whether rooftop solar is worth it.',
      sections: { use: true, bill: true, solar: true },
      use: {
        mode: 'loads', loads: [
          L('LED tube light', 20, 8, 10, 26), L('Ceiling fan', 75, 4, 10, 26), L('Air conditioner 1.5 ton', 1500, 1, 6, 26), L('Desktop computer', 150, 2, 9, 26),
          L('Printer', 50, 1, 2, 26), L('Display cooler', 200, 1, 24, 30), L('CCTV system', 40, 1, 24, 30), L('Billing machine', 30, 1, 10, 26)
        ]
      },
      tariffPreset: 'kseb-com-1', kWAuto: true,
      solar: { kWp: 5, costPerKW: 58000, subsidyMode: 'none', dayShare: 75, metering: 'net' }
    },
    {
      id: 'scooter', mark: '🛵', title: 'Electric scooter or petrol scooter',
      blurb: 'Running cost per km and per month, charging on your home tariff, and how soon the electric scooter makes up its higher price.',
      sections: { use: false, bill: false, compare: true },
      tariffPreset: 'kseb-dom-1', kWAuto: false, kW: 4,
      compare: {
        unit: 'km', perDay: 35, days: 300, years: 8, elecMode: 'tariff', baseUnits: 200, petrol: 108.6, escElec: 3, escFuel: 3,
        options: [
          { name: 'Electric scooter (2.3 kWh battery)', source: 'grid', buy: 125000, subsidy: 0, eff: 35, effMode: 'inv', maint: 1500, other: 0, replCost: 0, replEvery: 0 },
          { name: 'Petrol scooter (110 cc)', source: 'petrol', buy: 101473, subsidy: 0, eff: 47, effMode: 'inv', maint: 4000, other: 0, replCost: 0, replEvery: 0 }
        ]
      }
    },
    {
      id: 'pump', mark: '💧', title: 'Farm pump: electric or solar',
      blurb: 'What your 5 HP electric pump costs to run on the farm tariff, against a solar pump under PM-KUSUM, and when the solar pump pays for itself.',
      sections: { use: false, bill: false, compare: true },
      tariffPreset: 'kseb-agri', kWAuto: false, kW: 5,
      compare: {
        unit: 'hours', perDay: 6, days: 180, years: 20, elecMode: 'tariff', baseUnits: 0, escElec: 3, escFuel: 3,
        options: [
          { name: 'Electric pump, 5 HP (already installed)', source: 'grid', buy: 0, subsidy: 0, eff: 4.5, effMode: 'per', maint: 2500, other: 0, replCost: 0, replEvery: 0 },
          { name: 'Solar pump, 5 HP (PM-KUSUM)', source: 'solar', buy: 290000, subsidy: 174000, eff: 0, effMode: 'per', maint: 2000, other: 0, replCost: 25000, replEvery: 10 }
        ]
      }
    },
    {
      id: 'custom', mark: '+', title: 'Start your own',
      blurb: 'A blank study. List your appliances and tariff, then turn on solar, battery backup or a running-cost comparison as you need.',
      sections: { use: true, bill: true },
      use: { mode: 'loads', loads: [L('LED bulb', 9, 4, 6, 30, 0), L('Ceiling fan', 75, 2, 10, 30, 0)] },
      tariffPreset: 'kseb-dom-1'
    }
  ];

  root.ELData = { TARIFFS: TARIFFS, TARIFF_ORDER: TARIFF_ORDER, SUN: SUN, APPLIANCES: APPLIANCES, DEFAULTS: DEFAULTS, TEMPLATES: TEMPLATES };
})(this);
