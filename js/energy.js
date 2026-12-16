/* EnergyLab maths: electricity bills on slab tariffs, rooftop solar, battery backup and running-cost
   comparison. No page code here, so it can be tested on its own with Node. */
(function (root) {
  'use strict';

  var DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var CO2 = { grid: 0.72, petrol: 2.31, diesel: 2.68, solar: 0, none: 0 }; // kg CO2 per kWh or per litre

  function fin(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  // ---------- tariff ----------
  // t = { slabs: [{ upto: number|null, rate, fixed }], teleUpTo: number|null, fixedPerKW, kW, dutyPct, fuel, other }
  // Up to teleUpTo units a month the slabs add up (telescopic). Above it, every unit is charged at the
  // rate of the band the month's total falls in (non-telescopic). teleUpTo null means always telescopic.
  function sortedSlabs(t) {
    var s = (t.slabs || []).filter(function (x) { return x && isFinite(x.rate); }).slice();
    s.sort(function (a, b) { return (a.upto == null ? Infinity : a.upto) - (b.upto == null ? Infinity : b.upto); });
    if (!s.length) s = [{ upto: null, rate: 0, fixed: 0 }];
    return s;
  }
  function bill(units, t) {
    units = Math.max(0, fin(units, 0));
    var slabs = sortedSlabs(t), energy = 0, band = slabs[slabs.length - 1];
    for (var i = 0; i < slabs.length; i++) {
      var top = slabs[i].upto == null ? Infinity : slabs[i].upto;
      if (units <= top + 1e-9) { band = slabs[i]; break; }
    }
    var tele = t.teleUpTo == null || units <= t.teleUpTo + 1e-9;
    if (tele) {
      var prev = 0;
      for (var j = 0; j < slabs.length; j++) {
        var hi = slabs[j].upto == null ? Infinity : slabs[j].upto;
        var q = Math.min(units, hi) - prev;
        if (q > 0) energy += q * slabs[j].rate;
        prev = hi;
        if (units <= hi) break;
      }
    } else energy = units * band.rate;
    var kW = Math.max(0, fin(t.kW, 0));
    var fixed = fin(band.fixed, 0) + fin(t.fixedPerKW, 0) * Math.ceil(kW - 1e-9) + fin(t.other, 0);
    var duty = energy * fin(t.dutyPct, 0) / 100, fuel = units * fin(t.fuel, 0);
    var total = energy + fixed + duty + fuel;
    return { units: units, energy: energy, fixed: fixed, duty: duty, fuel: fuel, total: total, rate: band.rate, tele: tele, band: band };
  }
  function marginal(units, t) { return bill(units + 1, t).total - bill(units, t).total; }

  // ---------- money ----------
  function npv(rate, flows) { var s = 0; for (var i = 0; i < flows.length; i++) s += flows[i] / Math.pow(1 + rate, i); return s; }
  function irr(flows) {
    var lo = -0.95, hi = 1.5, flo = npv(lo, flows), fhi = npv(hi, flows);
    if (!(flo * fhi < 0)) return NaN;
    for (var k = 0; k < 200; k++) {
      var mid = (lo + hi) / 2, fm = npv(mid, flows);
      if (fm * flo > 0) { lo = mid; flo = fm; } else { hi = mid; }
    }
    return (lo + hi) / 2;
  }
  // Years until the running total of flows (flow 0 at time 0) turns positive, interpolated within the year.
  function payback(flows) {
    var cum = flows[0];
    if (cum >= 0) return 0;
    for (var i = 1; i < flows.length; i++) {
      var next = cum + flows[i];
      if (next >= 0) return i - 1 + (flows[i] > 0 ? -cum / flows[i] : 1);
      cum = next;
    }
    return Infinity;
  }
  function discounted(rate, flows) { return flows.map(function (f, i) { return f / Math.pow(1 + rate, i); }); }

  // ---------- solar ----------
  // PM Surya Ghar central subsidy for homes: Rs 30,000 per kW for the first 2 kW, Rs 18,000 for the third kW, at most Rs 78,000.
  function pmsg(kWp) {
    kWp = Math.max(0, kWp);
    return Math.min(78000, Math.min(kWp, 2) * 30000 + Math.max(0, Math.min(kWp, 3) - 2) * 18000);
  }
  function subsidyFor(p, kWp) {
    if (p.subsidyMode === 'pmsg') return pmsg(kWp);
    if (p.subsidyMode === 'amount') return Math.max(0, fin(p.subsidyAmount, 0));
    if (p.subsidyMode === 'pct') return Math.max(0, fin(p.subsidyPct, 0)) / 100 * kWp * p.costPerKW;
    return 0;
  }
  function yieldYear(yieldDay) { var s = 0; for (var m = 0; m < 12; m++) s += yieldDay[m] * DAYS[m]; return s; }

  // p = { use: [12 monthly units], kWp, costPerKW, subsidyMode, subsidyAmount, subsidyPct, yieldDay: [12],
  //       deg, years, esc, om, omEsc, invYear, invCostPerKW, exportRate, metering: 'net'|'billing', dayShare,
  //       discount, tariff, startMonth, co2 }
  function solar(p) {
    var kWp = Math.max(0, fin(p.kWp, 0)), years = Math.max(1, Math.min(40, Math.round(fin(p.years, 25))));
    var cost = kWp * fin(p.costPerKW, 0), sub = Math.min(cost, subsidyFor(p, kWp)), net = cost - sub;
    var deg = fin(p.deg, 0.005), esc = fin(p.esc, 0), disc = fin(p.discount, 0.07), start = fin(p.startMonth, 3);
    var dayShare = Math.min(1, Math.max(0, fin(p.dayShare, 0.3))), exportRate = fin(p.exportRate, 0);
    var flows = [-net], rows = [], months = [], totGen = 0, totPV = 0, genPV = 0;
    for (var y = 1; y <= years; y++) {
      var f = Math.pow(1 - deg, y - 1), e = Math.pow(1 + esc, y - 1), bank = 0;
      var before = 0, after = 0, gen = 0, imp = 0, exp = 0, selfU = 0, credit = 0, use = 0;
      for (var k = 0; k < 12; k++) {
        var m = (start + k) % 12, g = kWp * p.yieldDay[m] * DAYS[m] * f, u = Math.max(0, fin(p.use[m], 0));
        var b0 = bill(u, p.tariff).total * e, b1, imports, s = Math.min(g, u * dayShare);
        if (p.metering === 'billing') {
          imports = u - s;
          var ex = g - s;
          exp += ex; credit += ex * exportRate;
          b1 = bill(imports, p.tariff).total * e;
        } else {
          var avail = g + bank;
          if (avail >= u) { bank = avail - u; imports = 0; } else { imports = u - avail; bank = 0; }
          b1 = bill(imports, p.tariff).total * e;
        }
        before += b0; after += b1; gen += g; imp += imports; selfU += s; use += u;
        if (y === 1) months.push({ m: m, name: MONTHS[m], use: u, gen: g, imports: imports, before: b0, after: b1, bank: p.metering === 'billing' ? 0 : bank });
      }
      if (p.metering !== 'billing') { exp = bank; credit = bank * exportRate; }
      var om = fin(p.om, 0) * kWp * Math.pow(1 + fin(p.omEsc, 0), y - 1);
      var repl = (y === Math.round(fin(p.invYear, 0)) && y < years + 1) ? fin(p.invCostPerKW, 0) * kWp : 0;
      var saving = before - (after - credit) - om - repl;
      flows.push(saving);
      totGen += gen; genPV += gen / Math.pow(1 + disc, y); totPV += (om + repl) / Math.pow(1 + disc, y);
      rows.push({ year: y, gen: gen, use: use, imports: imp, exported: exp, selfUse: selfU, before: before, after: after - credit, credit: credit, om: om, repl: repl, saving: saving });
    }
    var cum = [], c = 0;
    flows.forEach(function (v) { c += v; cum.push(c); });
    var dflows = discounted(disc, flows), y1 = rows[0];
    var useYear = 0; for (var mm = 0; mm < 12; mm++) useYear += Math.max(0, fin(p.use[mm], 0));
    return {
      kWp: kWp, cost: cost, subsidy: sub, net: net, years: years, rows: rows, months: months, flows: flows, cum: cum,
      y1: y1, useYear: useYear, genYear1: y1.gen, cover: useYear > 0 ? y1.gen / useYear : NaN,
      payback: payback(flows), dpayback: payback(dflows), npv: npv(disc, flows), irr: irr(flows),
      totalSaving: c, lcoe: genPV > 0 ? (net + totPV) / genPV : NaN, co2Year: y1.gen * fin(p.co2, CO2.grid) / 1000,
      co2Life: totGen * fin(p.co2, CO2.grid) / 1000, totGen: totGen, roi: net > 0 ? y1.saving / net : NaN
    };
  }
  // System size whose yearly output matches yearly use, to the nearest half kW.
  function matchSize(useYear, yieldDay) {
    var y = yieldYear(yieldDay);
    return y > 0 ? Math.max(0.5, Math.round(useYear / y * 2) / 2) : 0;
  }
  function sizeScan(p, maxKW) {
    var out = [];
    for (var k = 0.5; k <= maxKW + 1e-9; k += 0.5) {
      var r = solar(Object.assign({}, p, { kWp: k }));
      out.push({ kWp: k, npv: r.npv, payback: r.payback, saving1: r.y1.saving, net: r.net });
    }
    return out;
  }
  // One factor at a time, low and high, for a tornado chart on payback and on net present value.
  function solarSensitivity(p) {
    var base = solar(p);
    function run(ch) { var q = Object.assign({}, p, ch); return solar(q); }
    function scaleTariff(f) {
      var t = Object.assign({}, p.tariff);
      t.slabs = p.tariff.slabs.map(function (s) { return { upto: s.upto, rate: s.rate * f, fixed: s.fixed }; });
      return t;
    }
    var items = [
      { name: 'System cost ±20%', lo: run({ costPerKW: p.costPerKW * 0.8 }), hi: run({ costPerKW: p.costPerKW * 1.2 }), loText: '20% cheaper', hiText: '20% dearer' },
      { name: 'Solar output ±15%', lo: run({ yieldDay: p.yieldDay.map(function (v) { return v * 0.85; }) }), hi: run({ yieldDay: p.yieldDay.map(function (v) { return v * 1.15; }) }), loText: '15% less', hiText: '15% more' },
      { name: 'Electricity use ±20%', lo: run({ use: p.use.map(function (v) { return v * 0.8; }) }), hi: run({ use: p.use.map(function (v) { return v * 1.2; }) }), loText: '20% less', hiText: '20% more' },
      { name: 'Tariff rates ±15%', lo: run({ tariff: scaleTariff(0.85) }), hi: run({ tariff: scaleTariff(1.15) }), loText: '15% lower', hiText: '15% higher' },
      { name: 'Yearly tariff rise ±2 points', lo: run({ esc: Math.max(0, fin(p.esc, 0) - 0.02) }), hi: run({ esc: fin(p.esc, 0) + 0.02 }), loText: 'slower rise', hiText: 'faster rise' },
      { name: 'Export rate ±₹1', lo: run({ exportRate: Math.max(0, p.exportRate - 1) }), hi: run({ exportRate: p.exportRate + 1 }), loText: '₹1 less', hiText: '₹1 more' }
    ];
    return { base: base, items: items };
  }

  // ---------- battery backup ----------
  // p = { loadW, battV, nSeries, nParallel, ah, chem: 'lead'|'li', dod, eff, k (Peukert), age, invVA, pf, chargeA, targetH }
  function runtime(loadW, C, sysV, p) {
    if (!(loadW > 0) || !(C > 0) || !(sysV > 0)) return Infinity;
    var Pdc = loadW / Math.max(0.3, fin(p.eff, 0.85)), I = Pdc / sysV, use = fin(p.dod, 0.8) * fin(p.age, 1);
    if (p.chem === 'lead') {
      var H = 20, k = Math.max(1, fin(p.k, 1.2));
      return use * H * Math.pow(C / (I * H), k);
    }
    return use * C * sysV / Pdc;
  }
  function ahFor(hours, loadW, sysV, p) {
    var Pdc = loadW / Math.max(0.3, fin(p.eff, 0.85)), I = Pdc / sysV, use = fin(p.dod, 0.8) * fin(p.age, 1);
    if (p.chem === 'lead') {
      var H = 20, k = Math.max(1, fin(p.k, 1.2));
      return I * H * Math.pow(hours / (use * H), 1 / k);
    }
    return hours * Pdc / (use * sysV);
  }
  var INVERTERS = [600, 700, 900, 1100, 1500, 2000, 2500, 3500, 5000, 7500, 10000];
  function backup(p) {
    var sysV = fin(p.battV, 12) * Math.max(1, Math.round(fin(p.nSeries, 1)));
    var C = fin(p.ah, 150) * Math.max(1, Math.round(fin(p.nParallel, 1)));
    var loadW = Math.max(0, fin(p.loadW, 0)), eff = Math.max(0.3, fin(p.eff, 0.85));
    var hours = runtime(loadW, C, sysV, p);
    var Pdc = loadW / eff, I = sysV > 0 ? Pdc / sysV : 0;
    var usableWh = fin(p.dod, 0.8) * fin(p.age, 1) * C * sysV;
    var pf = fin(p.pf, 0.8), maxW = fin(p.invVA, 0) * pf, loadVA = loadW / pf;
    var invOk = loadW <= maxW + 1e-9;
    var invNeed = INVERTERS.filter(function (v) { return v * pf >= loadW * 1.25; })[0] || null;
    var drawnAh = Math.min(C * fin(p.dod, 0.8) * fin(p.age, 1), hours * I);
    var chargeEff = p.chem === 'lead' ? 0.8 : 0.95;
    var rechargeH = fin(p.chargeA, 0) > 0 ? drawnAh / chargeEff / p.chargeA * (p.chem === 'lead' ? 1.15 : 1) : Infinity;
    var rechargeUnits = drawnAh * sysV / chargeEff / 1000;
    var target = fin(p.targetH, 0), needAh = target > 0 && loadW > 0 ? ahFor(target, loadW, sysV, p) : NaN;
    var sizes = p.chem === 'lead' ? [100, 120, 150, 180, 200, 220, 260] : [50, 75, 100, 150, 200, 280];
    var bySize = sizes.map(function (ah) { return { ah: ah, hours: runtime(loadW, ah * Math.max(1, Math.round(fin(p.nParallel, 1))), sysV, p) }; });
    var curve = [];
    var maxLoad = Math.max(loadW * 2, 200);
    for (var i = 1; i <= 24; i++) { var w = maxLoad * i / 24; curve.push({ w: w, hours: runtime(w, C, sysV, p) }); }
    return {
      sysV: sysV, C: C, loadW: loadW, Pdc: Pdc, I: I, hours: hours, usableWh: usableWh, bankWh: C * sysV, maxW: maxW, loadVA: loadVA,
      invOk: invOk, invNeed: invNeed, drawnAh: drawnAh, rechargeH: rechargeH, rechargeUnits: rechargeUnits, target: target, needAh: needAh,
      bySize: bySize, curve: curve, cRate: C > 0 ? I / C : 0
    };
  }

  // ---------- running-cost comparison ----------
  // p = { perDay, days, years, discount, elecMode: 'flat'|'tariff', elecRate, baseUnits, petrol, diesel, escElec, escFuel, tariff,
  //       options: [{ name, buy, subsidy, source: 'grid'|'petrol'|'diesel'|'solar'|'none', eff, effMode: 'per'|'inv', maint, other, replCost, replEvery }] }
  function energyPerUnit(o) {
    var e = fin(o.eff, 0);
    if (o.source === 'solar' || o.source === 'none') return 0;
    if (o.effMode === 'inv') return e > 0 ? 1 / e : NaN;
    return e;
  }
  function compare(p) {
    var usage = Math.max(0, fin(p.perDay, 0)) * Math.max(0, fin(p.days, 0));
    var years = Math.max(1, Math.min(30, Math.round(fin(p.years, 10)))), disc = fin(p.discount, 0.07);
    var opts = (p.options || []).map(function (o, idx) {
      var epu = energyPerUnit(o), energy = usage * epu, price, cost1;
      if (o.source === 'grid') {
        if (p.elecMode === 'tariff') {
          var base = Math.max(0, fin(p.baseUnits, 0)), extra = energy / 12;
          cost1 = 12 * (bill(base + extra, p.tariff).total - (base > 0 ? bill(base, p.tariff).total : 0));
          price = energy > 0 ? cost1 / energy : marginal(base, p.tariff);
        } else { price = fin(p.elecRate, 0); cost1 = energy * price; }
      } else if (o.source === 'petrol') { price = fin(p.petrol, 0); cost1 = energy * price; }
      else if (o.source === 'diesel') { price = fin(p.diesel, 0); cost1 = energy * price; }
      else { price = 0; cost1 = 0; }
      var esc = o.source === 'grid' ? fin(p.escElec, 0) : (o.source === 'petrol' || o.source === 'diesel') ? fin(p.escFuel, 0) : 0;
      var up = Math.max(0, fin(o.buy, 0) - fin(o.subsidy, 0)), cum = [up], flows = [up], c = up, yearly = [];
      for (var y = 1; y <= years; y++) {
        var fuel = cost1 * Math.pow(1 + esc, y - 1), maint = fin(o.maint, 0) + fin(o.other, 0);
        var every = Math.round(fin(o.replEvery, 0)), repl = every > 0 && y % every === 0 && y < years ? fin(o.replCost, 0) : 0;
        var t = fuel + maint + repl;
        yearly.push({ year: y, fuel: fuel, maint: maint, repl: repl, total: t });
        c += t; cum.push(c); flows.push(t);
      }
      var running1 = cost1 + fin(o.maint, 0) + fin(o.other, 0);
      return {
        i: idx, name: o.name || ('Option ' + (idx + 1)), source: o.source, upfront: up, energyPerUnit: epu, energy: energy, price: price,
        fuel1: cost1, running1: running1, perUnit: usage > 0 ? cost1 / usage : NaN, perUnitAll: usage > 0 ? running1 / usage : NaN,
        perMonth: running1 / 12, total: c, pv: npv(disc, flows), cum: cum, yearly: yearly,
        lifePerUnit: usage > 0 ? c / (usage * years) : NaN, co2: energy * (CO2[o.source] || 0) / 1000
      };
    });
    var cheapest = null;
    opts.forEach(function (o) { if (!cheapest || o.total < cheapest.total) cheapest = o; });
    // When does a dearer-to-buy option catch up with the cheapest-to-buy one?
    var cheapBuy = null;
    opts.forEach(function (o) { if (!cheapBuy || o.upfront < cheapBuy.upfront) cheapBuy = o; });
    var breakEvens = opts.filter(function (o) { return o !== cheapBuy; }).map(function (o) { return { a: cheapBuy, b: o, years: crossing(cheapBuy.cum, o.cum) }; });
    return { usage: usage, years: years, options: opts, cheapest: cheapest, cheapBuy: cheapBuy, breakEvens: breakEvens };
  }
  // First time (in years, interpolated) when cumulative cost b drops to or below a. a starts lower.
  function crossing(a, b) {
    if (b[0] <= a[0]) return 0;
    for (var i = 1; i < a.length; i++) {
      var d0 = b[i - 1] - a[i - 1], d1 = b[i] - a[i];
      if (d1 <= 0) return i - 1 + d0 / (d0 - d1);
    }
    // keep going at the last year's pace to say roughly when it would
    var n = a.length - 1, slope = (b[n] - b[n - 1]) - (a[n] - a[n - 1]);
    if (slope < 0) return n + (b[n] - a[n]) / -slope;
    return Infinity;
  }
  // Break-even of each option against the cheapest-to-buy one as daily use changes.
  function usageScan(p, values) {
    return values.map(function (v) {
      var r = compare(Object.assign({}, p, { perDay: v, years: 60 }));
      return { perDay: v, breakEvens: r.breakEvens.map(function (b) { return { name: b.b.name, years: b.years }; }), options: r.options.map(function (o) { return o.running1; }) };
    });
  }

  var api = {
    DAYS: DAYS, MONTHS: MONTHS, CO2: CO2, bill: bill, marginal: marginal, npv: npv, irr: irr, payback: payback, pmsg: pmsg,
    solar: solar, yieldYear: yieldYear, matchSize: matchSize, sizeScan: sizeScan, solarSensitivity: solarSensitivity,
    runtime: runtime, ahFor: ahFor, backup: backup, INVERTERS: INVERTERS, compare: compare, crossing: crossing, usageScan: usageScan
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ELMaths = api;
})(this);
