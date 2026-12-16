/* JB Energy app: screens, saving and reports. The maths lives in energy.js, the data in templates.js. */
(function () {
  'use strict';

  var E = window.ELMaths, D = window.ELData, C = window.ELCharts, esc = C.esc;
  var STORE = 'el-studies-v1', THEME = 'el-theme';
  var main = document.getElementById('main');

  var SECTIONS = [['use', 'Use'], ['bill', 'Bill'], ['solar', 'Solar'], ['backup', 'Backup'], ['compare', 'Compare']];
  var SECTION_NAMES = { use: 'Electricity use', bill: 'Monthly bill', solar: 'Rooftop solar', backup: 'Battery backup', compare: 'Running-cost comparison' };
  var SOURCES = [['grid', 'Electricity from the grid'], ['petrol', 'Petrol'], ['diesel', 'Diesel'], ['solar', 'Solar (no fuel)'], ['none', 'No fuel or power']];
  var MAX_LOADS = 40, MAX_SLABS = 15, MAX_OPTS = 4;

  // ---------- saving ----------
  var items = load();
  function load() {
    try {
      var a = JSON.parse(localStorage.getItem(STORE) || '[]');
      return Array.isArray(a) ? a.map(clean).filter(Boolean) : [];
    } catch (e) { return []; }
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(items)); }
    catch (e) { toast('This device would not save your work. Save a file to keep it.'); }
  }
  var saveTimer = null;
  function touch(d) { d.updated = new Date().toISOString(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 250); }
  function find(id) { for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i]; return null; }
  function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4); }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  function str(v, max, d) { return typeof v === 'string' ? v.slice(0, max) : (d || ''); }
  function num(v, d, lo, hi) {
    if (typeof v !== 'number' || !isFinite(v)) return d;
    if (lo != null && v < lo) v = lo;
    if (hi != null && v > hi) v = hi;
    return v;
  }
  function pick(v, list, d) { return list.indexOf(v) >= 0 ? v : d; }

  function tariffFromPreset(key) {
    var t = D.TARIFFS[key] || D.TARIFFS['kseb-dom-1'];
    return {
      preset: D.TARIFFS[key] ? key : 'kseb-dom-1', name: t.name, teleUpTo: t.teleUpTo, fixedPerKW: t.fixedPerKW, dutyPct: t.dutyPct, fuel: t.fuel, other: t.other,
      slabs: t.slabs.map(function (s) { return { upto: s[0], rate: s[1], fixed: s[2] }; }), kW: 3, kWAuto: true
    };
  }

  // Bring any stored or opened study into a safe, complete shape.
  function clean(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var Df = D.DEFAULTS, d = {};
    d.id = typeof raw.id === 'string' && /^[a-z0-9]{4,20}$/.test(raw.id) ? raw.id : uid();
    d.title = str(raw.title, 120, 'Energy study') || 'Energy study';
    d.template = str(raw.template, 20, 'custom');
    d.created = str(raw.created, 40, new Date().toISOString());
    d.updated = str(raw.updated, 40, d.created);
    d.example = !!raw.example; d.hideExample = !!raw.hideExample;
    var s = raw.sections || {};
    d.sections = {};
    SECTIONS.forEach(function (x) { d.sections[x[0]] = typeof s[x[0]] === 'boolean' ? s[x[0]] : !!Df.sections[x[0]]; });

    var u = raw.use || {};
    d.use = {
      mode: pick(u.mode, ['loads', 'units'], 'loads'), units: num(u.units, Df.use.units, 0, 1e6), period: pick(u.period, [1, 2], 1),
      loads: (Array.isArray(u.loads) ? u.loads : []).slice(0, MAX_LOADS).map(function (l) {
        l = l || {};
        return { id: str(l.id, 20) || uid(), name: str(l.name, 60), w: num(l.w, 0, 0, 1e6), qty: num(l.qty, 1, 0, 1000), h: num(l.h, 0, 0, 24), days: num(l.days, 30, 0, 31), cut: num(l.cut, 0, 0, 1000) };
      })
    };

    var t = raw.tariff || {}, base = tariffFromPreset(pick(t.preset, D.TARIFF_ORDER.concat(['own']), 'kseb-dom-1') === 'own' ? 'kseb-dom-1' : t.preset);
    d.tariff = {
      preset: pick(t.preset, D.TARIFF_ORDER.concat(['own']), base.preset), name: str(t.name, 120, base.name) || base.name,
      teleUpTo: t.teleUpTo === null ? null : num(t.teleUpTo, base.teleUpTo, 0, 1e6),
      fixedPerKW: num(t.fixedPerKW, base.fixedPerKW, 0, 1e5), dutyPct: num(t.dutyPct, base.dutyPct, 0, 100), fuel: num(t.fuel, base.fuel, 0, 100), other: num(t.other, base.other, 0, 1e6),
      kW: num(t.kW, 3, 0, 1e4), kWAuto: typeof t.kWAuto === 'boolean' ? t.kWAuto : true,
      slabs: Array.isArray(t.slabs) && t.slabs.length ? t.slabs.slice(0, MAX_SLABS).map(function (x) {
        x = x || {};
        return { upto: x.upto === null || x.upto === undefined ? null : num(x.upto, null, 0, 1e7), rate: num(x.rate, 0, 0, 1e4), fixed: num(x.fixed, 0, 0, 1e6) };
      }) : base.slabs
    };

    var so = raw.solar || {}, sd = Df.solar;
    d.solar = {};
    ['kWp', 'costPerKW', 'subsidyAmount', 'subsidyPct', 'deg', 'years', 'esc', 'om', 'omEsc', 'invYear', 'invCostPerKW', 'exportRate', 'dayShare', 'discount', 'co2', 'panelW', 'areaPerKW'].forEach(function (k) {
      d.solar[k] = num(so[k], sd[k], k === 'esc' || k === 'omEsc' || k === 'discount' ? -50 : 0, 1e7);
    });
    d.solar.years = Math.round(Math.min(40, Math.max(1, d.solar.years)));
    d.solar.dayShare = Math.min(100, d.solar.dayShare);
    d.solar.subsidyMode = pick(so.subsidyMode, ['pmsg', 'amount', 'pct', 'none'], sd.subsidyMode);
    d.solar.metering = pick(so.metering, ['net', 'billing'], sd.metering);
    d.solar.sun = pick(so.sun, Object.keys(D.SUN).concat(['own']), sd.sun);
    d.solar.yieldDay = Array.isArray(so.yieldDay) && so.yieldDay.length === 12 ? so.yieldDay.map(function (v, i) { return num(v, sd.yieldDay[i], 0, 12); }) : sd.yieldDay.slice();

    var b = raw.backup || {}, bd = Df.backup;
    d.backup = {};
    ['loadW', 'battV', 'nSeries', 'nParallel', 'ah', 'dod', 'eff', 'k', 'age', 'invVA', 'pf', 'chargeA', 'targetH'].forEach(function (k) { d.backup[k] = num(b[k], bd[k], 0, 1e6); });
    d.backup.loadMode = pick(b.loadMode, ['list', 'watts'], bd.loadMode);
    d.backup.chem = pick(b.chem, ['lead', 'li'], bd.chem);

    var c = raw.compare || {}, cd = Df.compare;
    d.compare = {};
    ['perDay', 'days', 'years', 'discount', 'elecRate', 'baseUnits', 'petrol', 'diesel', 'escElec', 'escFuel'].forEach(function (k) { d.compare[k] = num(c[k], cd[k], k.indexOf('esc') === 0 || k === 'discount' ? -50 : 0, 1e7); });
    d.compare.days = Math.min(366, d.compare.days);
    d.compare.years = Math.round(Math.min(30, Math.max(1, d.compare.years)));
    d.compare.unit = str(c.unit, 20, cd.unit) || 'km';
    d.compare.elecMode = pick(c.elecMode, ['flat', 'tariff'], cd.elecMode);
    d.compare.options = (Array.isArray(c.options) && c.options.length >= 1 ? c.options : cd.options).slice(0, MAX_OPTS).map(function (o, i) {
      o = o || {};
      return {
        id: str(o.id, 20) || uid(), name: str(o.name, 80, 'Option ' + (i + 1)) || ('Option ' + (i + 1)), source: pick(o.source, ['grid', 'petrol', 'diesel', 'solar', 'none'], 'grid'),
        buy: num(o.buy, 0, 0, 1e9), subsidy: num(o.subsidy, 0, 0, 1e9), eff: num(o.eff, 0, 0, 1e6), effMode: pick(o.effMode, ['per', 'inv'], 'per'),
        maint: num(o.maint, 0, 0, 1e8), other: num(o.other, 0, 0, 1e8), replCost: num(o.replCost, 0, 0, 1e9), replEvery: num(o.replEvery, 0, 0, 50)
      };
    });
    return d;
  }

  function fromTemplate(t) {
    var Df = D.DEFAULTS, now = new Date().toISOString();
    var tariff = tariffFromPreset(t.tariffPreset || Df.tariffPreset);
    tariff.kWAuto = t.kWAuto != null ? t.kWAuto : Df.kWAuto;
    tariff.kW = t.kW != null ? t.kW : Df.kW;
    var raw = {
      id: uid(), title: t.id === 'custom' ? 'New energy study' : t.title, template: t.id, created: now, updated: now, example: t.id !== 'custom',
      sections: Object.assign({}, Df.sections, t.sections),
      use: Object.assign(copy(Df.use), copy(t.use || {})),
      tariff: tariff,
      solar: Object.assign(copy(Df.solar), copy(t.solar || {})),
      backup: Object.assign(copy(Df.backup), copy(t.backup || {})),
      compare: Object.assign(copy(Df.compare), copy(t.compare || {}))
    };
    return clean(raw);
  }

  // ---------- model ----------
  function loadUnits(l) { return l.w * l.qty * l.h * l.days / 1000; }
  function monthlyUnits(d) {
    if (d.use.mode === 'units') return d.use.units / (d.use.period || 1);
    return d.use.loads.reduce(function (s, l) { return s + loadUnits(l); }, 0);
  }
  function connectedKW(d) { return d.use.loads.reduce(function (s, l) { return s + l.w * l.qty; }, 0) / 1000; }
  function kWUsed(d) { return d.tariff.kWAuto && d.use.mode === 'loads' && d.use.loads.length ? connectedKW(d) : d.tariff.kW; }
  function tariffOf(d) {
    var t = d.tariff;
    return { slabs: t.slabs, teleUpTo: t.teleUpTo, fixedPerKW: t.fixedPerKW, kW: kWUsed(d), dutyPct: t.dutyPct, fuel: t.fuel, other: t.other };
  }
  function useArray(d) { var m = monthlyUnits(d), a = []; for (var i = 0; i < 12; i++) a.push(m); return a; }
  function solarParams(d, kWp) {
    var s = d.solar;
    return {
      use: useArray(d), kWp: kWp != null ? kWp : s.kWp, costPerKW: s.costPerKW, subsidyMode: s.subsidyMode, subsidyAmount: s.subsidyAmount, subsidyPct: s.subsidyPct,
      yieldDay: s.yieldDay, deg: s.deg / 100, years: s.years, esc: s.esc / 100, om: s.om, omEsc: s.omEsc / 100, invYear: s.invYear, invCostPerKW: s.invCostPerKW,
      exportRate: s.exportRate, metering: s.metering, dayShare: s.dayShare / 100, discount: s.discount / 100, tariff: tariffOf(d), startMonth: 3, co2: s.co2
    };
  }
  function cutLoads(d) { return d.use.loads.filter(function (l) { return l.cut > 0 && l.w > 0; }); }
  function backupLoadW(d) {
    if (d.backup.loadMode === 'watts' || d.use.mode !== 'loads') return d.backup.loadW;
    return cutLoads(d).reduce(function (s, l) { return s + l.w * Math.min(l.cut, l.qty || l.cut); }, 0);
  }
  function backupParams(d) {
    var b = d.backup;
    return {
      loadW: backupLoadW(d), battV: b.battV, nSeries: b.nSeries, nParallel: b.nParallel, ah: b.ah, chem: b.chem, dod: b.dod / 100, eff: b.eff / 100,
      k: b.k, age: b.age / 100, invVA: b.invVA, pf: b.pf, chargeA: b.chargeA, targetH: b.targetH
    };
  }
  function compareParams(d) {
    var c = d.compare;
    return {
      perDay: c.perDay, days: c.days, years: c.years, discount: c.discount / 100, elecMode: c.elecMode, elecRate: c.elecRate, baseUnits: c.baseUnits,
      petrol: c.petrol, diesel: c.diesel, escElec: c.escElec / 100, escFuel: c.escFuel / 100, tariff: tariffOf(d), options: c.options
    };
  }
  function usesTariff(d) {
    return d.sections.bill || d.sections.solar || (d.sections.compare && d.compare.elecMode === 'tariff' && d.compare.options.some(function (o) { return o.source === 'grid'; }));
  }
  function activeSteps(d) {
    var s = [['overview', 'Overview']];
    SECTIONS.forEach(function (x) { if (d.sections[x[0]]) s.push(x); });
    s.push(['report', 'Report']);
    return s;
  }

  // ---------- formatting ----------
  function go(h) { if (location.hash === h) route(); else location.hash = h; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function parseNum(s) {
    s = String(s).trim().replace(/[,\s₹]/g, '').replace(/[−–]/g, '-');
    if (s === '') return null;
    var v = Number(s);
    return isFinite(v) ? v : NaN;
  }
  function inr(v) { return Math.round(Math.abs(v)).toLocaleString('en-IN'); }
  function rs(v) { if (!isFinite(v)) return '–'; return (v < -0.5 ? '−' : '') + '₹' + inr(v); }
  function rs2(v) { if (!isFinite(v)) return '–'; return (v < 0 ? '−' : '') + '₹' + Math.abs(v).toFixed(2); }
  function rsWords(v) {
    if (!isFinite(v)) return '–';
    var a = Math.abs(v), s = v < 0 ? 'minus ' : '';
    if (a >= 1e7) return s + '₹' + Number((a / 1e7).toFixed(2)) + ' crore';
    if (a >= 1e5) return s + '₹' + Number((a / 1e5).toFixed(2)) + ' lakh';
    if (a >= 1000) return s + '₹' + (Math.round(a / 100) * 100).toLocaleString('en-IN');
    return s + '₹' + Math.round(a);
  }
  function n0(v) { return isFinite(v) ? Math.round(v).toLocaleString('en-IN') : '–'; }
  function n1(v) { return isFinite(v) ? (Math.round(v * 10) / 10).toLocaleString('en-IN', { maximumFractionDigits: 1 }) : '–'; }
  function n2(v) { return isFinite(v) ? Number(v.toFixed(2)).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '–'; }
  function pct(v, dp) { return isFinite(v) ? (Math.round(v * 100 * Math.pow(10, dp || 0)) / Math.pow(10, dp || 0)) + '%' : '–'; }
  function years(v, horizon) {
    if (v === 0) return 'at once';
    if (!isFinite(v)) return horizon ? 'not within ' + horizon + ' years' : 'never';
    if (v < 1) { var m = Math.max(1, Math.round(v * 12)); return plural(m, 'month', 'months'); }
    if (v < 10) return n1(v) + ' years';
    return Math.round(v) + ' years';
  }
  function hours(v) {
    if (!isFinite(v)) return 'no load';
    var h = Math.floor(v), m = Math.round((v - h) * 60);
    if (m === 60) { h++; m = 0; }
    if (h === 0) return plural(m, 'minute', 'minutes');
    return plural(h, 'hour', 'hours') + (m ? ' ' + plural(m, 'minute', 'minutes') : '');
  }
  function niceNum(v) { return v == null || !isFinite(v) ? '' : String(Number(Number(v).toPrecision(10))); }
  function lc(s) { s = String(s || ''); return /^[A-Z][a-z]+(\s|$)/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
  // "the electric scooter", "The petrol scooter"; leaves "my car" or a proper name alone
  function the(s, cap) {
    s = String(s || '');
    var low = lc(s);
    if (/^(my|our|your|the|a|an)\s/i.test(s)) return cap ? s.charAt(0).toUpperCase() + s.slice(1) : low;
    return (cap ? 'The ' : 'the ') + low;
  }
  function slug(s) { return (s || 'energy-study').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'energy-study'; }
  function dateText(iso) { try { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } }
  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 3200);
  }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }
  function isNarrow() { return window.innerWidth < 600; }
  function unitWord(d) { return d.compare.unit || 'km'; }
  function per(d) { var w = perUnitWord(d); return (/^(hour|honest|[aeio]|un)/i.test(w) ? 'an ' : 'a ') + w; }
  function perUnitWord(d) { var u = unitWord(d); return u === 'hours' ? 'hour' : u === 'km' ? 'km' : u.replace(/s$/, ''); }

  // ---------- form pieces ----------
  function inputNum(path, v, o) {
    o = o || {};
    return '<input class="num-in' + (o.cls ? ' ' + o.cls : '') + '" data-path="' + path + '" data-kind="num" inputmode="decimal" value="' + esc(v == null ? '' : niceNum(v)) + '"' +
      (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : '') + (o.allowBlank ? ' data-blank="1"' : '') + ' aria-label="' + esc(o.aria || '') + '">';
  }
  function field(label, path, v, o) {
    o = o || {};
    return '<label class="field' + (o.wide ? ' wide' : '') + '"><span>' + esc(label) + '</span><span class="in-unit">' + inputNum(path, v, { aria: label, placeholder: o.placeholder, allowBlank: o.allowBlank }) +
      (o.unit ? '<span class="u">' + esc(o.unit) + '</span>' : '') + '</span>' + (o.help ? '<small class="muted">' + esc(o.help) + '</small>' : '') + '</label>';
  }
  function textField(label, path, v, o) {
    o = o || {};
    return '<label class="field' + (o.wide ? ' wide' : '') + '"><span>' + esc(label) + '</span><input data-path="' + path + '" data-kind="text" value="' + esc(v) + '" maxlength="' + (o.max || 80) + '"></label>';
  }
  function seg(path, cur, opts, kind) {
    return '<div class="seg" role="group">' + opts.map(function (o) {
      return '<button type="button" data-act="set" data-path="' + path + '" data-val="' + esc(String(o[0])) + '" data-kind="' + (kind || 'text') + '" aria-pressed="' + (String(cur) === String(o[0])) + '">' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
  }
  function selectEl(path, cur, opts, o) {
    o = o || {};
    return '<select data-path="' + path + '" data-kind="' + (o.kind || 'text') + '"' + (o.act ? ' data-act="' + o.act + '"' : '') + ' aria-label="' + esc(o.aria || '') + '">' + opts.map(function (x) {
      return '<option value="' + esc(String(x[0])) + '"' + (String(cur) === String(x[0]) ? ' selected' : '') + '>' + esc(x[1]) + '</option>';
    }).join('') + '</select>';
  }
  function check(path, on, label) {
    return '<label class="check"><input type="checkbox" data-path="' + path + '" data-kind="bool"' + (on ? ' checked' : '') + '> ' + esc(label) + '</label>';
  }
  function tiles(list) {
    return '<div class="tiles">' + list.map(function (t) {
      return '<div class="tile' + (t.cls ? ' ' + t.cls : '') + '"><span class="t-label">' + t.label + '</span><span class="t-value">' + t.value + '</span>' + (t.sub ? '<span class="t-sub">' + t.sub + '</span>' : '') + '</div>';
    }).join('') + '</div>';
  }
  function plainBox(text) { return text ? '<div class="plain-words"><p class="eyebrow">In plain words</p>' + text + '</div>' : ''; }
  function para(list) { return list.filter(Boolean).map(function (s) { return '<p>' + esc(s) + '</p>'; }).join(''); }

  // ---------- results: use ----------
  function useResult(d) {
    var m = monthlyUnits(d), list = d.use.loads.map(function (l) { return { name: l.name || 'Unnamed', units: loadUnits(l) }; }).filter(function (x) { return x.units > 0; });
    list.sort(function (a, b) { return b.units - a.units; });
    return { monthly: m, daily: m * 12 / 365, yearly: m * 12, kW: connectedKW(d), list: list };
  }
  function useWords(d, r) {
    var out = [];
    if (!(r.monthly > 0)) return [d.use.mode === 'loads' ? 'Add your appliances with their watts and hours to see how many units they use.' : 'Enter the units from your electricity bill.'];
    out.push('This ' + (d.template === 'shop' ? 'shop' : 'home') + ' uses about ' + n0(r.monthly) + ' units of electricity a month, about ' + n1(r.daily) + ' a day and ' + n0(r.yearly) + ' a year' +
      (d.use.mode === 'units' && d.use.period === 2 ? ', from the ' + n0(d.use.units) + ' units on a two-month bill.' : '. A KSEB bill for two months would show about ' + n0(r.monthly * 2) + ' units.'));
    if (d.use.mode === 'loads' && r.list.length > 1) {
      var top = r.list[0], share = top.units / r.monthly;
      out.push(the(top.name, true) + ' uses the most, ' + pct(share) + ' of the total' + (r.list[1] ? ', followed by ' + the(r.list[1].name) + ' at ' + pct(r.list[1].units / r.monthly) + '.' : '.') +
        (share > 0.35 ? ' Cutting its hours, or a more efficient model, makes the biggest difference.' : ''));
    }
    return out;
  }

  // ---------- results: bill ----------
  function billResult(d, units) {
    var t = tariffOf(d), u = units != null ? units : monthlyUnits(d), b = E.bill(u, t);
    var step = Math.min(10, u), saved = step > 0 ? (b.total - E.bill(u - step, t).total) / step : E.marginal(0, t);
    // The next band edge where the whole bill steps up (non-telescopic tariffs charge every unit at the new band's rate).
    var edge = null;
    t.slabs.forEach(function (x) {
      if (x.upto == null || x.upto < u - 1e-9 || edge) return;
      var jump = E.bill(x.upto + 1, t).total - E.bill(x.upto, t).total;
      if (jump > 3 * Math.max(saved, 1)) edge = { at: x.upto, jump: jump };
    });
    return { units: u, bill: b, t: t, avg: u > 0 ? b.total / u : NaN, saved: saved, edge: edge, two: b.total * 2 };
  }
  function billWords(d, r) {
    var out = [], t = r.t, u = r.units;
    if (!(u > 0)) return ['Enter your electricity use to see the bill.'];
    out.push('At ' + n0(u) + ' units a month the bill comes to about ' + rs(r.bill.total) + ' a month' + (d.tariff.preset.indexOf('kseb-dom') === 0 ? ' (' + rs(r.two) + ' on a two-month KSEB bill)' : '') +
      '. That is ' + rs2(r.avg) + ' a unit on average, including ' + rs(r.bill.fixed) + ' of fixed charges' + (r.bill.duty > 0 ? ' and ' + rs(r.bill.duty) + ' electricity duty' : '') + '.');
    out.push('Each unit you save takes about ' + rs2(r.saved) + ' off the bill.');
    if (r.edge && r.edge.at - u < 30) {
      out.push((r.edge.at - u < 0.5 ? 'You are right at ' + n0(r.edge.at) + ' units. ' : 'You are ' + n0(r.edge.at - u) + ' units below ' + n0(r.edge.at) + '. ') +
        'Going over it moves every unit in the month to a higher rate, so the next unit adds about ' + rs(r.edge.jump) + ' to the bill at once. Keeping the month at ' + n0(r.edge.at) + ' units or less matters.');
    }
    if (t.teleUpTo != null && t.teleUpTo > 0 && u > t.teleUpTo && u < t.teleUpTo + 40) {
      var save = E.bill(u, t).total - E.bill(t.teleUpTo, t).total;
      out.push('You are ' + n0(u - t.teleUpTo) + ' units above ' + t.teleUpTo + '. Bringing the month down to ' + t.teleUpTo + ' units would cut the bill by about ' + rs(save) + ', far more than the units themselves, because the whole month goes back to the cheaper slabs that add up.');
    }
    return out;
  }

  // ---------- results: solar ----------
  var cache = { key: null, val: null };
  function solarAll(d) {
    var key = JSON.stringify([d.solar, d.tariff, d.use, kWUsed(d)]);
    if (cache.key === key) return cache.val;
    var p = solarParams(d), r = E.solar(p), match = E.matchSize(r.useYear, d.solar.yieldDay);
    var maxKW = Math.max(6, Math.ceil(Math.max(match, d.solar.kWp) * 2));
    var scan = E.sizeScan(p, Math.min(maxKW, 50)), best = null, fastest = null;
    scan.forEach(function (x) {
      if (!best || x.npv > best.npv + 1) best = x;
      if (isFinite(x.payback) && (!fastest || x.payback < fastest.payback - 1e-6)) fastest = x;
    });
    var val = { p: p, r: r, match: match, scan: scan, best: best, fastest: fastest, sens: E.solarSensitivity(p) };
    cache = { key: key, val: val };
    return val;
  }
  function verdict(pb, yrs) {
    if (!isFinite(pb) || pb > yrs) return { word: 'not worth it on these figures', cls: 'bad' };
    if (pb <= yrs / 4) return { word: 'well worth it', cls: 'good' };
    if (pb <= yrs / 2) return { word: 'worth it', cls: 'good' };
    return { word: 'only just worth it: it pays back slowly', cls: 'warn' };
  }
  function solarWords(d, a) {
    var r = a.r, s = d.solar, out = [];
    if (!(r.kWp > 0)) return ['Enter a system size to see the savings.'];
    if (!(r.useYear > 0)) return ['Enter your electricity use on the Use tab first; the savings depend on it.'];
    var v = verdict(r.payback, r.years);
    out.push('A ' + n1(r.kWp) + ' kW rooftop system costs about ' + rsWords(r.cost) + (r.subsidy > 0 ? ', or ' + rsWords(r.net) + ' after the ' + rsWords(r.subsidy) + ' subsidy' : '') + '. On these figures it is ' + v.word + '.');
    out.push('It makes about ' + n0(r.genYear1) + ' units in the first year, ' + pct(r.cover) + ' of what you use, and cuts the electricity bill from about ' + rs(r.y1.before) + ' to ' + rs(Math.max(0, r.y1.after)) + ' a year' +
      (r.y1.after < 0 ? ' (the export credit is larger than the fixed charges)' : '') + '.');
    out.push('It pays for itself in about ' + years(r.payback, r.years) + ' and saves about ' + rsWords(r.totalSaving) + ' over ' + r.years + ' years after upkeep and an inverter replacement. ' +
      (isFinite(r.irr) ? 'That is like earning ' + pct(r.irr, 0) + ' a year on the money, ' + (r.irr > 0.07 ? 'well above a bank deposit.' : 'not much better than a bank deposit.') : ''));
    if (a.best && Math.abs(a.best.kWp - r.kWp) >= 0.5) {
      if (a.best.kWp < r.kWp && r.cover > 1.05) out.push('The panels make more than you use. Extra units earn only ' + rs2(s.exportRate) + ' each, so a ' + n1(a.best.kWp) + ' kW system gives the best return over the years (payback ' + years(a.best.payback, r.years) + ').');
      else if (a.best.kWp > r.kWp) out.push('A larger ' + n1(a.best.kWp) + ' kW system would give a bigger total return over the years, if the roof has room.');
    }
    out.push('It needs about ' + n0(r.kWp * s.areaPerKW) + ' square metres of shade-free roof (about ' + n0(Math.ceil(r.kWp * 1000 / s.panelW)) + ' panels of ' + s.panelW + ' W) and avoids about ' + n1(r.co2Year) + ' tonnes of carbon dioxide a year.');
    return out;
  }

  // ---------- results: backup ----------
  function backupWords(d, r) {
    var b = d.backup, out = [];
    if (!(r.loadW > 0)) return [d.use.mode === 'loads' && b.loadMode === 'list' ? 'In the appliance list on the Use tab, enter how many of each run during a power cut.' : 'Enter the load that runs during a power cut.'];
    var list = d.use.mode === 'loads' && b.loadMode === 'list' ? cutLoads(d).map(function (l) { var q = Math.min(l.cut, l.qty || l.cut); return (q > 1 ? q + ' ' : '') + lc(l.name) + (q > 1 && !/s$/.test(l.name) ? 's' : ''); }) : [];
    out.push('With ' + n0(r.loadW) + ' W running' + (list.length ? ' (' + list.join(', ') + ')' : '') + ', a ' + (b.nParallel > 1 ? b.nParallel + ' × ' : '') + n0(b.ah) + ' Ah ' + n0(r.sysV) + ' V ' +
      (b.chem === 'lead' ? 'tubular battery' : 'lithium battery') + ' lasts about ' + hours(r.hours) + '.');
    if (r.target > 0) {
      if (r.hours >= r.target) out.push('That covers your ' + hours(r.target) + ' power cut with ' + hours(r.hours - r.target) + ' to spare.');
      else {
        var std = r.bySize.filter(function (x) { return x.ah * Math.max(1, b.nParallel) >= r.needAh; })[0];
        out.push('For a cut of ' + hours(r.target) + ' you need about ' + n0(r.needAh) + ' Ah at ' + n0(r.sysV) + ' V' + (std ? ', so a ' + std.ah + ' Ah battery' + (b.nParallel > 1 ? ' bank' : '') : '') +
          ', or fewer things running: switching off one fan or the TV buys the most time.');
      }
    }
    if (r.invOk) out.push('Your ' + n0(b.invVA) + ' VA inverter can carry up to about ' + n0(r.maxW) + ' W, so this load is fine.');
    else out.push('Your ' + n0(b.invVA) + ' VA inverter can carry only about ' + n0(r.maxW) + ' W, less than the ' + n0(r.loadW) + ' W load. It will trip; ' + (r.invNeed ? 'a ' + n0(r.invNeed) + ' VA inverter is the size to look for.' : 'a larger inverter is needed.'));
    if (isFinite(r.rechargeH)) out.push('After a full cut, recharging takes about ' + hours(r.rechargeH) + ' at ' + n0(b.chargeA) + ' A and about ' + n1(r.rechargeUnits) + ' units from the grid.');
    if (b.chem === 'lead' && r.cRate > 0.2) out.push('The battery is being drained fast for its size, which wastes capacity; a bigger battery would give more than proportionally longer backup.');
    return out;
  }

  // ---------- results: compare ----------
  function compareWords(d, r) {
    var c = d.compare, out = [], unit = unitWord(d), pu = perUnitWord(d);
    if (!(r.usage > 0)) return ['Enter how much you use it each day and on how many days a year.'];
    var opts = r.options, a = r.cheapBuy;
    var byRun = opts.slice().sort(function (x, y) { return x.running1 - y.running1; });
    var lo = byRun[0], hi = byRun[byRun.length - 1];
    if (opts.length >= 2) {
      out.push(the(lo.name, true) + (lo.perUnit < 0.005 ? ' costs almost nothing ' + per(d) + ' to run, against ' : ' costs ' + rs2(lo.perUnit) + ' ' + per(d) + ' to run against ') + rs2(hi.perUnit) + ' for ' + the(hi.name) + '. At ' + n1(c.perDay) + ' ' + unit + ' a day on ' + n0(c.days) +
        ' days a year, that is about ' + rs(hi.running1 - lo.running1) + ' a year less to run, counting upkeep.');
    }
    r.breakEvens.forEach(function (be) {
      var extra = be.b.upfront - be.a.upfront;
      if (!isFinite(be.years)) out.push(the(be.b.name, true) + ' costs ' + rsWords(extra) + ' more to buy and does not make it up within ' + r.years + ' years at this use.');
      else if (be.years <= r.years) out.push(the(be.b.name, true) + ' costs ' + rsWords(extra) + ' more to buy and makes it up in about ' + years(be.years) + (unit === 'km' ? ' (about ' + n0(be.years * r.usage) + ' km)' : '') + '.');
      else out.push(the(be.b.name, true) + ' costs ' + rsWords(extra) + ' more to buy and would take about ' + years(be.years) + ' to make it up, longer than the ' + r.years + ' years you are looking at.');
    });
    if (opts.length >= 2) {
      var best = r.cheapest, others = opts.filter(function (o) { return o !== best; });
      var second = others.slice().sort(function (x, y) { return x.total - y.total; })[0];
      out.push('Over ' + r.years + ' years, ' + the(best.name) + ' is the cheapest in total, ' + rsWords(best.total) + ' against ' + rsWords(second.total) + ' for ' + the(second.name) + ', a saving of ' + rsWords(second.total - best.total) + '.');
    }
    var grid = opts.filter(function (o) { return o.source === 'grid' && o.energy > 0; })[0];
    if (grid && c.elecMode === 'tariff') {
      var extraM = grid.energy / 12;
      if (c.baseUnits > 0) {
        out.push('Charging adds about ' + n0(extraM) + ' units a month to the home bill. With the home already at ' + n0(c.baseUnits) + ' units a month, each of those units really costs ' + rs2(grid.price) +
          (d.tariff.teleUpTo && c.baseUnits <= d.tariff.teleUpTo && c.baseUnits + extraM > d.tariff.teleUpTo ? ', because it pushes the month over ' + d.tariff.teleUpTo + ' units, where every unit goes to the higher rate.' : '.'));
      } else out.push('The electricity costs ' + rs2(grid.price) + ' a unit on the tariff used, fixed charges included.');
    }
    var co2 = opts.filter(function (o) { return o.co2 > 0; });
    if (co2.length && opts.length >= 2) {
      var cmax = opts.slice().sort(function (x, y) { return y.co2 - x.co2; })[0], cmin = opts.slice().sort(function (x, y) { return x.co2 - y.co2; })[0];
      if (cmax.co2 - cmin.co2 > 0.05) out.push(the(cmin.name, true) + ' also avoids about ' + n1(cmax.co2 - cmin.co2) + ' tonnes of carbon dioxide a year.');
    }
    return out;
  }

  // ---------- screens ----------
  var current = { d: null, step: null };

  function route() {
    var parts = location.hash.replace(/^#\/?/, '').split('/');
    window.scrollTo(0, 0);
    if (parts[0] === 's' && parts[1]) {
      var d = find(parts[1]);
      if (!d) { go('#/'); return; }
      var steps = activeSteps(d), step = steps.some(function (s) { return s[0] === parts[2]; }) ? parts[2] : 'overview';
      renderItem(d, step);
    } else if (parts[0] === 'about') renderAbout();
    else renderHome();
  }

  function headline(d) {
    var bits = [];
    if (d.sections.solar) { var a = solarAll(d); if (a.r.kWp > 0 && a.r.useYear > 0) bits.push(n1(a.r.kWp) + ' kW solar pays back in ' + years(a.r.payback, a.r.years)); }
    if (d.sections.backup) { var b = E.backup(backupParams(d)); if (b.loadW > 0) bits.push(hours(b.hours) + ' of backup'); }
    if (d.sections.compare) {
      var c = E.compare(compareParams(d));
      if (c.breakEvens[0] && isFinite(c.breakEvens[0].years)) bits.push(c.breakEvens[0].b.name + ' pays back in ' + years(c.breakEvens[0].years));
      else if (c.cheapest) bits.push(c.cheapest.name + ' is cheapest');
    }
    if (!bits.length && d.sections.bill && monthlyUnits(d) > 0) bits.push(rs(billResult(d).bill.total) + ' a month');
    if (!bits.length && monthlyUnits(d) > 0) bits.push(n0(monthlyUnits(d)) + ' units a month');
    return bits.join(' · ');
  }

  function renderHome() {
    current.d = null;
    document.title = 'JB Energy';
    var list = items.slice().sort(function (a, b) { return a.updated < b.updated ? 1 : -1; });
    var html = [];
    html.push('<section class="hero"><h1>Electricity, solar and batteries, worked out in rupees.</h1>' +
      '<p>Work out your bill on the real slab tariff, size rooftop solar and see when it pays back, find how long an inverter battery lasts in a power cut, and compare the running cost of electric and petrol, or solar and grid.</p>' +
      '<div class="hero-actions"><button type="button" class="primary" data-act="new" data-t="custom">New energy study</button>' +
      '<button type="button" class="secondary" data-act="import">Open a study file</button></div></section>');
    html.push('<section class="install-banner" id="install-banner" hidden><div><strong>Install JB Energy</strong>' +
      '<p>Add it to your home screen. It works without internet, on a site visit too.</p></div>' +
      '<button type="button" class="primary" id="install-main">Install app</button></section>');
    if (list.length) {
      html.push('<h2 class="section-title">Your studies</h2><ul class="decision-list">');
      list.forEach(function (d) {
        var secs = SECTIONS.filter(function (x) { return d.sections[x[0]]; }).map(function (x) { return x[1]; }).join(', ');
        html.push('<li class="decision-card"><a href="#/s/' + esc(d.id) + '/overview"><strong>' + esc(d.title) + '</strong>' +
          '<span class="muted small">' + esc(secs || 'No sections') + ' · ' + esc(dateText(d.updated)) + '</span>' +
          '<span class="small res-line">' + esc(headline(d)) + '</span></a>' +
          '<button type="button" class="icon-btn" data-act="delete" data-id="' + esc(d.id) + '" aria-label="Delete ' + esc(d.title) + '" title="Delete">✕</button></li>');
      });
      html.push('</ul>');
    }
    html.push('<h2 class="section-title">Start from a real-life example</h2><ul class="template-grid">');
    D.TEMPLATES.forEach(function (t) {
      html.push('<li><button type="button" class="template" data-act="new" data-t="' + t.id + '"><span class="t-mark" aria-hidden="true">' + esc(t.mark) + '</span>' +
        '<strong>' + esc(t.title) + '</strong><span class="muted small">' + esc(t.blurb) + '</span></button></li>');
    });
    html.push('</ul><p class="footnote">Your studies are saved on this device only. Nothing is sent anywhere. Tariffs and prices are December 2026 values; check them against your own bill and quotes. <a href="#/about">How JB Energy works</a></p>');
    main.innerHTML = html.join('');
    refreshInstall();
  }

  function renderAbout() {
    current.d = null;
    document.title = 'How it works · JB Energy';
    main.innerHTML = '<article class="prose"><p><a href="#/" class="back">← All studies</a></p><h1>How JB Energy works</h1>' +
      '<h2>The bill</h2><p>A slab tariff charges each month’s units in bands. Up to a set number of units the bands add up (telescopic): with KSEB’s domestic tariff the first 50 units are charged at the lowest rate, the next 50 at the next rate, and so on up to 250. Above that limit the tariff is non-telescopic: every unit in the month is charged at the rate of the band the total falls in. That is why one unit over 250 can add hundreds of rupees. JB Energy adds the fixed charge for the band (or per kW of connected load), electricity duty as a percentage of the energy charge, a fuel surcharge per unit and meter rent. Every rate can be edited, so any state’s tariff can be entered.</p>' +
      '<h2>Rooftop solar</h2><p>Output is the panel size times the units each kW makes per day in each month, times the days in the month, falling by the yearly panel degradation. The default for Kerala comes from PVGIS (European Commission Joint Research Centre), ERA5 data, for Thiruvananthapuram with a 10° tilt and 14% system losses.</p>' +
      '<p>With <strong>net metering</strong>, each month’s output is set against that month’s use; any surplus is carried forward as banked units, and whatever is left at the end of the settlement year (April to March) is paid for at the export rate. With <strong>net billing</strong>, units used while the sun shines save the full tariff, and every exported unit is paid at the export rate with no banking; the share of use in daylight hours decides the split. The fixed charges stay in both cases.</p>' +
      '<p>Each year’s saving is the bill without solar less the bill with solar, less upkeep and, in the replacement year, a new inverter. Bills rise by the tariff increase you set. From these cash flows JB Energy works out the simple payback, the payback with money discounted at your rate, the net present value, the internal rate of return (the interest rate that would make the investment break even) and the cost of each solar unit over the system’s life (levelised cost). The PM Surya Ghar subsidy for homes is ₹30,000 per kW for the first 2 kW and ₹18,000 for the third kW, at most ₹78,000.</p>' +
      '<p>JB Energy also runs the whole calculation for every size from 0.5 kW upwards in half-kW steps to find the size with the best return, and changes one assumption at a time to show which matters most (the tornado chart).</p>' +
      '<h2>Battery backup</h2><p>The battery bank stores ampere-hours × volts. The inverter draws the load divided by its efficiency. For lithium batteries the backup is the usable share of the stored energy divided by that draw. Lead-acid batteries give less than their rated capacity when drained quickly; JB Energy uses Peukert’s law, <var>t</var> = <var>H</var>(<var>C</var>/(<var>I H</var>))<sup><var>k</var></sup>, with the 20-hour rating <var>H</var> and exponent <var>k</var> (about 1.1 to 1.3 for tubular batteries), times the usable depth of discharge and the battery’s health. The inverter can carry its VA rating times the power factor in watts. Recharging time is the ampere-hours drawn, divided by the charging efficiency (80% lead-acid, 95% lithium), divided by the charging current, with extra time for the slow final stage of a lead-acid battery.</p>' +
      '<h2>Running-cost comparison</h2><p>Each option has a price to buy, any subsidy, the energy it uses for each km or hour, upkeep and parts that need replacing. Fuel and electricity prices rise each year by the rate you set. The running totals show when a dearer-to-buy option catches up. When an electric option is charged at home, JB Energy can charge its units on your home tariff: the cost is the bill with the extra units less the bill without them, so a slab jump is counted.</p>' +
      '<h2>Carbon dioxide</h2><p>Grid electricity is counted at about 0.72 kg of CO₂ per unit (CEA CO₂ baseline database, which you can edit), petrol at 2.31 kg and diesel at 2.68 kg per litre.</p>' +
      '<p class="muted">JB Energy gives estimates from the figures you enter. Tariffs, subsidies and settlement rules change; check them with your electricity board and get quotations before you buy.</p></article>';
  }

  function itemHeader(d, step) {
    var tabs = activeSteps(d).map(function (s, i) {
      return '<a href="#/s/' + esc(d.id) + '/' + s[0] + '" class="tab' + (s[0] === step ? ' active' : '') + '"' + (s[0] === step ? ' aria-current="page"' : '') + '><span class="n">' + (i + 1) + '</span>' + s[1] + '</a>';
    }).join('');
    return '<div class="dhead"><a href="#/" class="back">← All studies</a>' +
      '<div class="title-row"><input class="title-input" data-path="title" data-kind="text" value="' + esc(d.title) + '" aria-label="Study name" maxlength="120">' +
      '<details class="menu"><summary aria-label="More actions">⋯</summary><div class="menu-list">' +
      '<button type="button" data-act="export">Save as a file</button><button type="button" data-act="csv">Download the figures (CSV)</button>' +
      '<button type="button" data-act="duplicate">Make a copy</button><button type="button" data-act="delete" data-id="' + esc(d.id) + '">Delete</button></div></details></div>' +
      '<nav class="tabs" aria-label="Steps">' + tabs + '</nav></div>' +
      (d.example && !d.hideExample ? '<div class="example-banner" role="note"><p>The figures here are realistic examples. Replace them with your own.</p><div><button type="button" class="link-btn" data-act="hide-example">Hide this</button></div></div>' : '');
  }
  function stepNav(d, step) {
    var steps = activeSteps(d), i = steps.findIndex(function (s) { return s[0] === step; }), prev = steps[i - 1], next = steps[i + 1];
    return '<div class="step-nav">' + (prev ? '<a class="secondary btn" href="#/s/' + esc(d.id) + '/' + prev[0] + '">← ' + prev[1] + '</a>' : '<span></span>') +
      (next ? '<a class="primary btn" href="#/s/' + esc(d.id) + '/' + next[0] + '">' + next[1] + ' →</a>' : '<span></span>') + '</div>';
  }
  function renderItem(d, step) {
    current.d = d; current.step = step;
    document.title = d.title + ' · JB Energy';
    main.innerHTML = itemHeader(d, step) + '<div id="step" class="step"></div>' + stepNav(d, step);
    renderStep();
    var act = main.querySelector('.tab.active');
    if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  var STEP_FN = {}, RESULT_FN = {};
  function renderStep() {
    var el = document.getElementById('step');
    if (!el) return;
    el.innerHTML = STEP_FN[current.step](current.d);
  }
  function refreshResults() {
    var d = current.d, el = document.getElementById('results');
    if (!d) return;
    if (el && RESULT_FN[current.step]) el.innerHTML = RESULT_FN[current.step](d);
    main.querySelectorAll('[data-live]').forEach(function (x) { x.textContent = liveText(d, x.getAttribute('data-live')); });
  }
  function liveText(d, key) {
    var m = key.match(/^load-(\d+)$/);
    if (m) { var l = d.use.loads[+m[1]]; return l ? n1(loadUnits(l)) : ''; }
    if (key === 'use-month') return n0(monthlyUnits(d));
    if (key === 'kw') return n2(connectedKW(d));
    if (key === 'cutw') return n0(backupLoadW(d));
    if (key === 'match') return n1(E.matchSize(monthlyUnits(d) * 12, d.solar.yieldDay));
    if (key === 'subsidy') return rs(Math.min(d.solar.kWp * d.solar.costPerKW, solarAll(d).r.subsidy));
    var o = key.match(/^opt-(\d+)$/);
    if (o) { var r = E.compare(compareParams(d)).options[+o[1]]; return r ? (r.source === 'solar' || r.source === 'none' ? 'No fuel cost' : 'Runs at ' + rs2(r.perUnit) + ' ' + per(d)) : ''; }
    return '';
  }

  // ---------- step: overview ----------
  STEP_FN.overview = function (d) {
    var toggles = SECTIONS.map(function (x) { return check('sections.' + x[0], d.sections[x[0]], SECTION_NAMES[x[0]]); }).join('');
    return '<section class="card"><h2>What this study covers</h2><p class="muted small">Turn sections on or off. Each one gets its own tab.</p><div class="toggles">' + toggles + '</div></section>' +
      '<div id="results">' + RESULT_FN.overview(d) + '</div>';
  };
  RESULT_FN.overview = function (d) { return overviewCards(d, false); };
  function overviewCards(d, forFile) {
    var out = [];
    function card(sec, title, tl, words) {
      out.push('<section class="card ov"><div class="ov-head"><h2>' + esc(title) + '</h2>' + (forFile ? '' : '<a class="link-btn" href="#/s/' + esc(d.id) + '/' + sec + '">Open →</a>') + '</div>' + tl + plainBox(para(words.slice(0, forFile ? 1 : 3))) + '</section>');
    }
    if (d.sections.use) {
      var u = useResult(d);
      card('use', SECTION_NAMES.use, tiles([{ label: 'Units a month', value: n0(u.monthly) }, { label: 'Units a year', value: n0(u.yearly) }, { label: 'Units a day', value: n1(u.daily) }]), useWords(d, u));
    }
    if (d.sections.bill) {
      var b = billResult(d);
      card('bill', SECTION_NAMES.bill, tiles([{ label: 'Bill a month', value: rs(b.bill.total) }, { label: 'Average per unit', value: rs2(b.avg) }, { label: 'Each unit saved', value: rs2(b.saved) }]), billWords(d, b));
    }
    if (d.sections.solar) {
      var a = solarAll(d), r = a.r;
      card('solar', SECTION_NAMES.solar, tiles([{ label: 'Cost after subsidy', value: rs(r.net) }, { label: 'Saving in year 1', value: rs(r.y1.saving) }, { label: 'Pays back in', value: years(r.payback, r.years), cls: verdict(r.payback, r.years).cls },
        { label: r.years + '-year saving', value: rsWords(r.totalSaving) }]), solarWords(d, a));
    }
    if (d.sections.backup) {
      var k = E.backup(backupParams(d));
      card('backup', SECTION_NAMES.backup, tiles([{ label: 'Backup time', value: hours(k.hours), cls: k.target > 0 ? (k.hours >= k.target ? 'good' : 'bad') : '' }, { label: 'Load in a power cut', value: n0(k.loadW) + ' W' },
        { label: 'Inverter', value: k.invOk ? 'Big enough' : 'Too small', cls: k.invOk ? 'good' : 'bad' }]), backupWords(d, k));
    }
    if (d.sections.compare) {
      var c = E.compare(compareParams(d)), be = c.breakEvens[0];
      card('compare', SECTION_NAMES.compare, tiles(c.options.slice(0, 2).map(function (o) { return { label: esc(o.name), value: rs2(o.perUnit), sub: esc(per(d)) + ' to run' }; })
        .concat(be ? [{ label: 'Extra price made up in', value: years(be.years, c.years) }] : [])), compareWords(d, c));
    }
    if (!out.length) out.push('<p class="muted">Turn on at least one section above.</p>');
    return out.join('');
  }

  // ---------- step: use ----------
  STEP_FN.use = function (d) {
    var u = d.use, html = '<section class="card"><h2>How much electricity</h2>' + seg('use.mode', u.mode, [['loads', 'List my appliances'], ['units', 'I know my units']]);
    if (u.mode === 'units') {
      html += '<div class="form-grid mt">' + field('Units on the bill', 'use.units', u.units, { unit: 'units' }) +
        '<div class="field"><span>Bill period</span>' + seg('use.period', u.period, [[1, 'One month'], [2, 'Two months (KSEB)']], 'num') + '</div></div>' +
        '<p class="small muted">That is <strong data-live="use-month">' + n0(monthlyUnits(d)) + '</strong> units a month. A KSEB domestic bill covers two months; use the total units printed on it.</p>';
    } else {
      var showCut = d.sections.backup;
      html += '<div class="table-wrap mt"><table class="data loads"><thead><tr><th>Appliance</th><th>Watts</th><th>How many</th><th>Hours a day</th><th>Days a month</th>' + (showCut ? '<th>Run in a power cut</th>' : '') + '<th class="num">Units a month</th><th><span class="sr">Remove</span></th></tr></thead><tbody>' +
        u.loads.map(function (l, i) {
          var p = 'use.loads.' + i + '.';
          return '<tr><td><input data-path="' + p + 'name" data-kind="text" value="' + esc(l.name) + '" maxlength="60" aria-label="Appliance name" class="name-in"></td>' +
            '<td>' + inputNum(p + 'w', l.w, { cls: 'short', aria: 'Watts' }) + '</td><td>' + inputNum(p + 'qty', l.qty, { cls: 'short', aria: 'How many' }) + '</td>' +
            '<td>' + inputNum(p + 'h', l.h, { cls: 'short', aria: 'Hours a day' }) + '</td><td>' + inputNum(p + 'days', l.days, { cls: 'short', aria: 'Days a month' }) + '</td>' +
            (showCut ? '<td>' + inputNum(p + 'cut', l.cut, { cls: 'short', aria: 'How many run in a power cut' }) + '</td>' : '') +
            '<td class="num" data-live="load-' + i + '">' + n1(loadUnits(l)) + '</td><td><button type="button" class="icon-btn" data-act="del-load" data-i="' + i + '" aria-label="Remove ' + esc(l.name) + '">✕</button></td></tr>';
        }).join('') + '</tbody><tfoot><tr><th colspan="' + (showCut ? 6 : 5) + '">Total</th><th class="num" data-live="use-month">' + n0(monthlyUnits(d)) + '</th><th></th></tr></tfoot></table></div>' +
        '<div class="btn-row"><button type="button" class="secondary small-btn" data-act="add-load"' + (u.loads.length >= MAX_LOADS ? ' disabled' : '') + '>Add an appliance</button>' +
        '<select data-act="quick-add" aria-label="Add a common appliance"><option value="">Add a common appliance…</option>' + D.APPLIANCES.map(function (a, i) { return '<option value="' + i + '">' + esc(a[0]) + ' (' + a[1] + ' W)</option>'; }).join('') + '</select></div>' +
        '<p class="small muted">Watts are on the appliance’s label. A refrigerator’s compressor runs on and off, so its average is shown. Connected load: <strong data-live="kw">' + n2(connectedKW(d)) + '</strong> kW.' + (showCut ? ' “Run in a power cut” is how many of each the inverter keeps going.' : '') + '</p>';
    }
    return html + '</section><div id="results">' + RESULT_FN.use(d) + '</div>';
  };
  RESULT_FN.use = function (d) { return useCard(d, false); };
  function useCard(d, forFile) {
    var r = useResult(d), html = '<section class="card"><h2>Where the units go</h2>' + plainBox(para(useWords(d, r)));
    if (d.use.mode === 'loads' && r.list.length) {
      html += C.hbars(r.list.slice(0, 10).map(function (x, i) { return { name: x.name, value: x.units, text: n1(x.units) + ' · ' + pct(x.units / r.monthly), cls: 's' + (i % 8 + 1) }; }));
      if (r.list.length > 10) html += '<p class="small muted">' + plural(r.list.length - 10, 'smaller item', 'smaller items') + ' not shown.</p>';
    }
    return html + '</section>';
  }

  // ---------- tariff editor (used on the Bill tab and in the comparison) ----------
  function tariffEditor(d) {
    var t = d.tariff, presets = D.TARIFF_ORDER.map(function (k) { return [k, D.TARIFFS[k].name]; });
    if (t.preset === 'own') presets.push(['own', 'My own changes: ' + t.name]);
    return '<label class="field wide"><span>Tariff</span>' + selectEl('tariff.preset', t.preset, presets, { act: 'preset', aria: 'Tariff' }) + '</label>' +
      '<div class="table-wrap"><table class="data slabs"><thead><tr><th>Up to<small>units a month</small></th><th>Rate<small>₹ a unit</small></th><th>Fixed charge<small>₹ a month</small></th><th><span class="sr">Remove</span></th></tr></thead><tbody>' +
      t.slabs.map(function (s, i) {
        var p = 'tariff.slabs.' + i + '.';
        return '<tr><td>' + inputNum(p + 'upto', s.upto, { cls: 'short', allowBlank: true, placeholder: 'above', aria: 'Up to units' }) + '</td><td>' + inputNum(p + 'rate', s.rate, { cls: 'short', aria: 'Rate' }) + '</td>' +
          '<td>' + inputNum(p + 'fixed', s.fixed, { cls: 'short', aria: 'Fixed charge' }) + '</td><td><button type="button" class="icon-btn" data-act="del-slab" data-i="' + i + '" aria-label="Remove band"' + (t.slabs.length <= 1 ? ' disabled' : '') + '>✕</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="btn-row"><button type="button" class="secondary small-btn" data-act="add-slab"' + (t.slabs.length >= MAX_SLABS ? ' disabled' : '') + '>Add a band</button></div>' +
      '<p class="small muted">Leave “Up to” empty for the last band. The fixed charge is the one for the band the month’s units fall in.</p>' +
      '<div class="form-grid">' +
      field('Bands add up (telescopic) up to', 'tariff.teleUpTo', t.teleUpTo, { unit: 'units', allowBlank: true, placeholder: 'always', help: 'Above this, every unit is charged at its band’s rate. 0 for never, empty for always.' }) +
      field('Fixed charge per kW of connected load', 'tariff.fixedPerKW', t.fixedPerKW, { unit: '₹ a month' }) +
      field('Electricity duty', 'tariff.dutyPct', t.dutyPct, { unit: '% of energy charge' }) +
      field('Fuel surcharge', 'tariff.fuel', t.fuel, { unit: '₹ a unit', help: 'Changes month to month.' }) +
      field('Meter rent and other charges', 'tariff.other', t.other, { unit: '₹ a month' }) +
      (d.use.mode === 'loads' && d.use.loads.length && d.sections.use ? '<div class="field">' + check('tariff.kWAuto', t.kWAuto, 'Connected load from my appliance list') +
        (t.kWAuto ? '<small class="muted"><span data-live="kw">' + n2(connectedKW(d)) + '</span> kW</small>' : '') + '</div>' : '') +
      (!(t.kWAuto && d.use.mode === 'loads' && d.use.loads.length && d.sections.use) ? field('Connected load', 'tariff.kW', t.kW, { unit: 'kW' }) : '') + '</div>';
  }

  // ---------- step: bill ----------
  STEP_FN.bill = function (d) {
    return '<section class="card"><h2>Your tariff</h2>' + tariffEditor(d) + '</section><div id="results">' + RESULT_FN.bill(d) + '</div>';
  };
  RESULT_FN.bill = function (d) { return billCard(d, false); };
  function billCard(d, forFile) {
    var r = billResult(d), b = r.bill, html = '<section class="card"><h2>Monthly bill</h2>';
    html += tiles([{ label: 'Bill a month', value: rs(b.total), sub: n0(r.units) + ' units' }, { label: 'Energy charge', value: rs(b.energy), sub: b.tele ? 'bands add up' : 'all units at ' + rs2(b.rate) },
      { label: 'Fixed charges', value: rs(b.fixed) }, { label: 'Duty and surcharge', value: rs(b.duty + b.fuel) }, { label: 'Average per unit', value: rs2(r.avg) }, { label: 'Each unit saved', value: rs2(r.saved) }]);
    html += plainBox(para(billWords(d, r)));
    var maxU = Math.max(600, Math.ceil(r.units * 1.6 / 50) * 50), xs = [], ys = [];
    for (var u = 0; u <= maxU; u += maxU / 120) { xs.push(u); ys.push(E.bill(u, r.t).total); }
    html += '<h3>How the bill grows with use</h3>' + C.lines({ xs: xs, series: [{ name: 'Monthly bill', cls: 's1', values: ys }], xTitle: 'Units a month', yTitle: '₹ a month', narrow: !forFile && isNarrow(),
      markers: r.units > 0 ? [{ x: r.units, y: b.total, label: 'You: ' + rs(b.total), cls: 's2' }] : [], label: 'Monthly bill against units used' });
    var t = r.t;
    if (t.teleUpTo) html += '<p class="small muted">The step at ' + t.teleUpTo + ' units is where the tariff stops adding up the bands and charges every unit at one rate.</p>';
    return html + '</section>';
  }

  // ---------- step: solar ----------
  STEP_FN.solar = function (d) {
    var s = d.solar, html = '<section class="card"><h2>The system</h2><div class="form-grid">' +
      '<div class="field"><span>Size of the panels</span><span class="in-unit">' + inputNum('solar.kWp', s.kWp, { aria: 'System size' }) + '<span class="u">kW</span></span>' +
      '<small class="muted">Matches your yearly use: <span data-live="match">' + n1(E.matchSize(monthlyUnits(d) * 12, s.yieldDay)) + '</span> kW. <button type="button" class="link-btn" data-act="match-size">Use this size</button></small></div>' +
      field('Installed cost per kW', 'solar.costPerKW', s.costPerKW, { unit: '₹', help: 'Panels, inverter, structure, wiring and fitting, before subsidy.' }) +
      '<div class="field"><span>Subsidy</span>' + selectEl('solar.subsidyMode', s.subsidyMode, [['pmsg', 'PM Surya Ghar (homes)'], ['amount', 'A fixed amount'], ['pct', 'A percentage of cost'], ['none', 'No subsidy']], { aria: 'Subsidy' }) +
      (s.subsidyMode === 'pmsg' ? '<small class="muted"><span data-live="subsidy">' + rs(solarAll(d).r.subsidy) + '</span>: ₹30,000 a kW for 2 kW, ₹18,000 for the third, at most ₹78,000.</small>' : '') + '</div>' +
      (s.subsidyMode === 'amount' ? field('Subsidy amount', 'solar.subsidyAmount', s.subsidyAmount, { unit: '₹' }) : '') +
      (s.subsidyMode === 'pct' ? field('Subsidy', 'solar.subsidyPct', s.subsidyPct, { unit: '% of cost' }) : '') +
      '</div></section>';
    html += '<section class="card"><h2>Sunshine</h2><label class="field wide"><span>Solar output for</span>' + selectEl('solar.sun', s.sun, Object.keys(D.SUN).map(function (k) { return [k, D.SUN[k].name]; }).concat(s.sun === 'own' ? [['own', 'My own figures']] : []), { act: 'sun', aria: 'Sunshine data' }) + '</label>' +
      '<details class="own"><summary>Units per kW per day, month by month</summary><div class="month-grid">' + E.MONTHS.map(function (m, i) {
        return '<label class="own-f"><span>' + m + '</span>' + inputNum('solar.yieldDay.' + i, s.yieldDay[i], { aria: m + ' units per kW per day' }) + '</label>';
      }).join('') + '</div><p class="small muted">A site with shade, a steep roof or one facing north makes less. Take the figures from your installer or from PVGIS for your place.</p></details>' +
      '<div class="form-grid">' + field('Panel output falls each year', 'solar.deg', s.deg, { unit: '%' }) + field('Panel wattage', 'solar.panelW', s.panelW, { unit: 'W' }) + '</div></section>';
    html += '<section class="card"><h2>Grid and money</h2><div class="field"><span>How exported units are paid</span>' + seg('solar.metering', s.metering, [['net', 'Net metering'], ['billing', 'Net billing']]) + '</div>' +
      '<div class="form-grid">' + field('Export rate', 'solar.exportRate', s.exportRate, { unit: '₹ a unit', help: s.metering === 'net' ? 'Paid for banked units left at the end of the settlement year.' : 'Paid for every unit sent to the grid.' }) +
      field('Use in daylight hours', 'solar.dayShare', s.dayShare, { unit: '%', help: 'Matters for net billing; homes about 30%, shops and offices 60–80%.' }) +
      field('Tariff rise each year', 'solar.esc', s.esc, { unit: '%' }) + field('Years to count', 'solar.years', s.years, { unit: 'years' }) +
      field('Upkeep (cleaning, checks)', 'solar.om', s.om, { unit: '₹ a kW a year' }) + field('Upkeep cost rise each year', 'solar.omEsc', s.omEsc, { unit: '%' }) +
      field('Inverter replaced in year', 'solar.invYear', s.invYear, { unit: '' }) + field('New inverter cost', 'solar.invCostPerKW', s.invCostPerKW, { unit: '₹ a kW' }) +
      field('Money is worth (discount rate)', 'solar.discount', s.discount, { unit: '% a year', help: 'What the money would earn elsewhere, such as a fixed deposit.' }) +
      field('Grid carbon dioxide', 'solar.co2', s.co2, { unit: 'kg a unit' }) + '</div></section>';
    return html + '<div id="results">' + RESULT_FN.solar(d) + '</div>';
  };
  RESULT_FN.solar = function (d) { return solarCard(d, false); };
  function solarCard(d, forFile) {
    var a = solarAll(d), r = a.r, nar = !forFile && isNarrow(), html = '<section class="card"><h2>What solar does for you</h2>';
    if (!(r.kWp > 0) || !(r.useYear > 0)) return html + plainBox(para(solarWords(d, a))) + '</section>';
    var v = verdict(r.payback, r.years);
    html += tiles([{ label: 'System cost', value: rs(r.cost), sub: r.subsidy > 0 ? rs(r.subsidy) + ' subsidy' : 'no subsidy' }, { label: 'You pay', value: rs(r.net) },
      { label: 'Saving in year 1', value: rs(r.y1.saving), sub: rs(r.y1.saving / 12) + ' a month' }, { label: 'Pays back in', value: years(r.payback, r.years), cls: v.cls, sub: 'discounted: ' + years(r.dpayback, r.years) },
      { label: r.years + '-year saving', value: rsWords(r.totalSaving), sub: 'net present value ' + rsWords(r.npv) }, { label: 'Return on the money', value: isFinite(r.irr) ? pct(r.irr, 1) : '–', sub: 'internal rate of return' },
      { label: 'Units made in year 1', value: n0(r.genYear1), sub: pct(r.cover) + ' of your use' }, { label: 'Cost of a solar unit', value: rs2(r.lcoe), sub: 'over ' + r.years + ' years' }]);
    html += plainBox(para(solarWords(d, a)));
    var ms = r.months;
    html += '<h3>Units used and made, month by month (year 1)</h3>' + C.bars({ cats: ms.map(function (m) { return m.name; }), series: [{ name: 'Used', cls: 's4', values: ms.map(function (m) { return m.use; }) }, { name: 'Made by solar', cls: 's3', values: ms.map(function (m) { return m.gen; }) }], yTitle: 'Units', narrow: nar, fmt: n0, label: 'Units used and made each month' });
    html += '<h3>Electricity bill each month, before and after solar</h3>' + C.bars({ cats: ms.map(function (m) { return m.name; }), series: [{ name: 'Without solar', cls: 's2', values: ms.map(function (m) { return m.before; }) }, { name: 'With solar', cls: 's1', values: ms.map(function (m) { return m.after; }) }], yTitle: '₹ a month', narrow: nar, fmt: rs, label: 'Monthly bill before and after solar' }) +
      (d.solar.metering === 'net' ? '<p class="small muted">With net metering the bill in sunny months is the fixed charges only; surplus units are banked for cloudy months. ' + (r.y1.exported > 0 ? n0(r.y1.exported) + ' units are left at the end of the year and paid at ' + rs2(d.solar.exportRate) + ' each, ' + rs(r.y1.credit) + ' in all.' : 'Nothing is left over at the end of the year.') + '</p>' : '');
    var xs = r.cum.map(function (c, i) { return i; });
    html += '<h3>Money back over the years</h3>' + C.lines({ xs: xs, series: [{ name: 'Running total: savings less cost', cls: 's1', values: r.cum }], xTitle: 'Year', yTitle: 'Rupees', narrow: nar, hline: { value: 0, label: '' },
      markers: isFinite(r.payback) && r.payback <= r.years ? [{ x: r.payback, y: 0, label: 'Paid back: ' + years(r.payback), cls: 's2' }] : [], label: 'Cumulative cash flow' });
    html += '<h3>Which size pays best</h3>' + C.lines({ xs: a.scan.map(function (x) { return x.kWp; }), series: [{ name: 'Net present value over ' + r.years + ' years', cls: 's3', values: a.scan.map(function (x) { return x.npv; }) }], xTitle: 'System size (kW)', yTitle: 'Rupees', narrow: nar,
      markers: [{ x: r.kWp, y: r.npv, label: 'Yours', cls: 's2' }].concat(a.best && a.best.kWp !== r.kWp ? [{ x: a.best.kWp, y: a.best.npv, label: 'Best: ' + n1(a.best.kWp) + ' kW', cls: 's3' }] : []), xfmt: function (v) { return String(v); }, label: 'Net present value by system size' }) +
      '<p class="small muted">Beyond the size that matches your use, extra units earn only the export rate, so the curve flattens or falls.</p>';
    var sens = a.sens;
    html += '<h3>What matters most for the payback</h3>' + C.tornado(sens.items.map(function (it) { return { name: it.name, lo: it.lo.payback, hi: it.hi.payback, loText: it.loText, hiText: it.hiText }; }), r.payback,
      function (v) { return years(v, r.years); }, { baseLabel: 'payback on your figures', rightMeans: 'a longer payback' });
    html += '<details class="own"' + (forFile ? ' open' : '') + '><summary>Year by year</summary><div class="table-wrap"><table class="mini"><thead><tr><th>Year</th><th class="num">Units made</th><th class="num">Bill without solar</th><th class="num">Bill with solar</th><th class="num">Upkeep and parts</th><th class="num">Saving</th><th class="num">Running total</th></tr></thead><tbody>' +
      '<tr><td>0</td><td></td><td></td><td></td><td></td><td class="num">' + rs(-r.net) + '</td><td class="num">' + rs(r.cum[0]) + '</td></tr>' +
      r.rows.map(function (y, i) { return '<tr><td>' + y.year + '</td><td class="num">' + n0(y.gen) + '</td><td class="num">' + rs(y.before) + '</td><td class="num">' + rs(y.after) + '</td><td class="num">' + rs(y.om + y.repl) + '</td><td class="num">' + rs(y.saving) + '</td><td class="num">' + rs(r.cum[i + 1]) + '</td></tr>'; }).join('') +
      '</tbody></table></div></details>';
    return html + '</section>';
  }

  // ---------- step: backup ----------
  STEP_FN.backup = function (d) {
    var b = d.backup, listOk = d.use.mode === 'loads' && d.sections.use, html = '<section class="card"><h2>What runs in a power cut</h2>';
    if (listOk) html += seg('backup.loadMode', b.loadMode, [['list', 'From my appliance list'], ['watts', 'Enter the watts']]);
    if (listOk && b.loadMode === 'list') {
      var cl = cutLoads(d);
      html += '<p class="mt">' + (cl.length ? 'From the “Run in a power cut” column on the Use tab: <strong data-live="cutw">' + n0(backupLoadW(d)) + '</strong> W.' : 'Nothing is marked yet. On the Use tab, enter how many of each appliance run during a power cut.') +
        ' <a href="#/s/' + esc(d.id) + '/use">Change on the Use tab</a></p>';
      if (cl.length) html += '<ul class="plain small">' + cl.map(function (l) { var q = Math.min(l.cut, l.qty || l.cut); return '<li>' + esc(l.name) + ': ' + q + ' × ' + n0(l.w) + ' W = ' + n0(q * l.w) + ' W</li>'; }).join('') + '</ul>';
    } else html += '<div class="form-grid mt">' + field('Load during the power cut', 'backup.loadW', b.loadW, { unit: 'W', help: 'Add up the watts of what stays on: lights, fans, TV, router.' }) + '</div>';
    html += '<div class="form-grid">' + field('Longest power cut to cover', 'backup.targetH', b.targetH, { unit: 'hours' }) + '</div></section>';
    html += '<section class="card"><h2>Battery and inverter</h2><div class="field"><span>Battery type</span>' + seg('backup.chem', b.chem, [['lead', 'Tubular lead-acid'], ['li', 'Lithium (LiFePO4)']]) + '</div><div class="form-grid">' +
      field('Capacity of each battery', 'backup.ah', b.ah, { unit: 'Ah' }) + field('Voltage of each battery', 'backup.battV', b.battV, { unit: 'V' }) +
      field('Batteries in series', 'backup.nSeries', b.nSeries, { unit: '', help: '12 V inverters take 1, 24 V take 2.' }) + field('Battery sets in parallel', 'backup.nParallel', b.nParallel, { unit: '' }) +
      field('Usable depth of discharge', 'backup.dod', b.dod, { unit: '%', help: b.chem === 'lead' ? 'Tubular batteries: about 70–80% before the inverter cuts off.' : 'Lithium: about 90%.' }) +
      field('Battery health', 'backup.age', b.age, { unit: '%', help: '100% new; an old battery may hold 60–80%.' }) +
      (b.chem === 'lead' ? field('Peukert exponent', 'backup.k', b.k, { unit: '', help: 'About 1.1 to 1.3 for tubular batteries.' }) : '') +
      field('Inverter rating', 'backup.invVA', b.invVA, { unit: 'VA' }) + field('Inverter power factor', 'backup.pf', b.pf, { unit: '' }) +
      field('Inverter efficiency', 'backup.eff', b.eff, { unit: '%' }) + field('Charging current', 'backup.chargeA', b.chargeA, { unit: 'A' }) + '</div></section>';
    return html + '<div id="results">' + RESULT_FN.backup(d) + '</div>';
  };
  RESULT_FN.backup = function (d) { return backupCard(d, false); };
  function backupCard(d, forFile) {
    var r = E.backup(backupParams(d)), b = d.backup, nar = !forFile && isNarrow(), html = '<section class="card"><h2>How long it lasts</h2>';
    if (!(r.loadW > 0)) return html + plainBox(para(backupWords(d, r))) + '</section>';
    html += tiles([{ label: 'Backup time', value: hours(r.hours), cls: r.target > 0 ? (r.hours >= r.target ? 'good' : 'bad') : '' }, { label: 'Load', value: n0(r.loadW) + ' W', sub: n0(r.loadVA) + ' VA' },
      { label: 'Battery bank', value: n0(r.C) + ' Ah · ' + n0(r.sysV) + ' V', sub: n2(r.bankWh / 1000) + ' kWh stored' }, { label: 'Usable energy', value: n2(r.usableWh / 1000) + ' kWh' },
      { label: 'Inverter limit', value: n0(r.maxW) + ' W', cls: r.invOk ? 'good' : 'bad', sub: r.invOk ? 'big enough' : 'too small' },
      { label: 'Needed for ' + hours(r.target), value: isFinite(r.needAh) ? n0(r.needAh) + ' Ah' : '–' }, { label: 'Recharge time', value: isFinite(r.rechargeH) ? hours(r.rechargeH) : '–', sub: n1(r.rechargeUnits) + ' units from the grid' }]);
    html += plainBox(para(backupWords(d, r)));
    html += '<h3>Backup with other battery sizes</h3>' + C.bars({ cats: r.bySize.map(function (x) { return x.ah + ' Ah'; }), series: [{ name: 'Backup hours', cls: 's3', values: r.bySize.map(function (x) { return x.hours; }) }], yTitle: 'Hours', narrow: nar,
      hline: r.target > 0 ? { value: r.target, label: 'Your power cut: ' + hours(r.target) } : null, fmt: hours, label: 'Backup hours by battery size' });
    html += '<h3>Backup against the load running</h3>' + C.lines({ xs: r.curve.map(function (x) { return x.w; }), series: [{ name: 'Backup hours', cls: 's1', values: r.curve.map(function (x) { return Math.min(x.hours, 48); }) }], xTitle: 'Load (W)', yTitle: 'Hours', narrow: nar, yMin: 0,
      markers: [{ x: r.loadW, y: r.hours, label: 'Now: ' + hours(r.hours), cls: 's2' }], vline: { x: r.maxW, label: 'Inverter limit' }, label: 'Backup hours against load' }) +
      (b.chem === 'lead' ? '<p class="small muted">The curve bends because a lead-acid battery gives less of its rated capacity when drained fast (Peukert’s law, exponent ' + n2(b.k) + ').</p>' : '');
    return html + '</section>';
  }

  // ---------- step: compare ----------
  STEP_FN.compare = function (d) {
    var c = d.compare, html = '<section class="card"><h2>How much you use it</h2><div class="form-grid">' +
      field('Each day', 'compare.perDay', c.perDay, { unit: unitWord(d) }) + textField('Measured in', 'compare.unit', c.unit, { max: 20 }) +
      field('Days a year', 'compare.days', c.days, { unit: 'days' }) + field('Years to compare', 'compare.years', c.years, { unit: 'years' }) + '</div></section>';
    var hasGrid = c.options.some(function (o) { return o.source === 'grid'; }), hasPetrol = c.options.some(function (o) { return o.source === 'petrol'; }), hasDiesel = c.options.some(function (o) { return o.source === 'diesel'; });
    html += '<section class="card"><h2>Prices</h2>';
    if (hasGrid) {
      html += '<div class="field"><span>Electricity is charged</span>' + seg('compare.elecMode', c.elecMode, [['tariff', 'On a slab tariff'], ['flat', 'At one rate a unit']]) + '</div><div class="form-grid">';
      if (c.elecMode === 'flat') html += field('Electricity price', 'compare.elecRate', c.elecRate, { unit: '₹ a unit' });
      else html += field('Other use on the same meter', 'compare.baseUnits', c.baseUnits, { unit: 'units a month', help: 'Your home’s use without the vehicle or pump; 0 if the meter is for this alone.' });
      html += field('Electricity price rise each year', 'compare.escElec', c.escElec, { unit: '%' }) + '</div>';
      if (c.elecMode === 'tariff') html += '<details class="own"><summary>Tariff: ' + esc(d.tariff.name) + '</summary>' + tariffEditor(d) + '</details>';
    }
    if (hasPetrol || hasDiesel) {
      html += '<div class="form-grid">' + (hasPetrol ? field('Petrol price', 'compare.petrol', c.petrol, { unit: '₹ a litre' }) : '') + (hasDiesel ? field('Diesel price', 'compare.diesel', c.diesel, { unit: '₹ a litre' }) : '') +
        field('Fuel price rise each year', 'compare.escFuel', c.escFuel, { unit: '%' }) + '</div>';
    }
    html += '<div class="form-grid">' + field('Money is worth (discount rate)', 'compare.discount', c.discount, { unit: '% a year' }) + '</div></section>';
    html += '<section class="card"><h2>Options</h2><div class="opt-list">' + c.options.map(function (o, i) { return optCard(d, o, i); }).join('') + '</div>' +
      '<div class="btn-row"><button type="button" class="secondary small-btn" data-act="add-opt"' + (c.options.length >= MAX_OPTS ? ' disabled' : '') + '>Add an option</button></div></section>';
    return html + '<div id="results">' + RESULT_FN.compare(d) + '</div>';
  };
  function effLabels(d, o) {
    var u = unitWord(d), pu = perUnitWord(d), en = o.source === 'grid' ? 'unit' : 'litre', ens = o.source === 'grid' ? 'units (kWh)' : 'litres';
    return { inv: u + ' per ' + en, per: ens + ' per ' + pu };
  }
  function optCard(d, o, i) {
    var p = 'compare.options.' + i + '.', lab = effLabels(d, o), fuel = o.source !== 'solar' && o.source !== 'none';
    return '<div class="opt s' + (i + 1) + '"><div class="opt-top"><span class="swatch s' + (i + 1) + '"></span><input data-path="' + p + 'name" data-kind="text" value="' + esc(o.name) + '" maxlength="80" aria-label="Option name">' +
      '<button type="button" class="icon-btn" data-act="del-opt" data-i="' + i + '" aria-label="Remove ' + esc(o.name) + '"' + (d.compare.options.length <= 1 ? ' disabled' : '') + '>✕</button></div>' +
      '<div class="form-grid"><label class="field"><span>Runs on</span>' + selectEl(p + 'source', o.source, SOURCES, { aria: 'Runs on' }) + '</label>' +
      (fuel ? '<div class="field"><span>Uses</span><span class="in-unit">' + inputNum(p + 'eff', o.eff, { aria: 'Energy use' }) + selectEl(p + 'effMode', o.effMode, [['inv', lab.inv], ['per', lab.per]], { aria: 'Energy use measured as' }) + '</span></div>' : '') +
      field('Price to buy', p + 'buy', o.buy, { unit: '₹' }) + field('Subsidy', p + 'subsidy', o.subsidy, { unit: '₹' }) +
      field('Upkeep', p + 'maint', o.maint, { unit: '₹ a year' }) + field('Other yearly costs', p + 'other', o.other, { unit: '₹ a year', help: 'Insurance, connection charges and the like.' }) +
      field('Part to replace', p + 'replCost', o.replCost, { unit: '₹' }) + field('Replaced every', p + 'replEvery', o.replEvery, { unit: 'years', help: '0 for never.' }) + '</div>' +
      '<p class="small muted" data-live="opt-' + i + '">' + esc(liveText(d, 'opt-' + i)) + '</p></div>';
  }
  RESULT_FN.compare = function (d) { return compareCard(d, false); };
  function compareCard(d, forFile) {
    var r = E.compare(compareParams(d)), nar = !forFile && isNarrow(), pu = perUnitWord(d), html = '<section class="card"><h2>What each option costs</h2>';
    if (!(r.usage > 0)) return html + plainBox(para(compareWords(d, r))) + '</section>';
    html += plainBox(para(compareWords(d, r)));
    html += '<div class="table-wrap"><table class="mini"><thead><tr><th></th>' + r.options.map(function (o) { return '<th class="num"><span class="swatch s' + (o.i + 1) + '"></span>' + esc(o.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      [['Price after subsidy', function (o) { return rs(o.upfront); }], ['Energy used a year', function (o) { return o.source === 'grid' ? n0(o.energy) + ' units' : (o.source === 'petrol' || o.source === 'diesel') ? n0(o.energy) + ' litres' : '–'; }],
        ['Price of that energy', function (o) { return o.source === 'grid' ? rs2(o.price) + ' a unit' : (o.source === 'petrol' || o.source === 'diesel') ? rs2(o.price) + ' a litre' : '–'; }],
        ['Fuel or power ' + per(d), function (o) { return rs2(o.perUnit); }], ['Running cost ' + per(d) + ' with upkeep', function (o) { return rs2(o.perUnitAll); }],
        ['Running cost a month', function (o) { return rs(o.perMonth); }], ['Running cost in year 1', function (o) { return rs(o.running1); }],
        ['Total over ' + r.years + ' years', function (o) { return '<strong>' + rs(o.total) + '</strong>'; }], ['Present value of that total', function (o) { return rs(o.pv); }],
        ['Cost ' + per(d) + ' over ' + r.years + ' years', function (o) { return rs2(o.lifePerUnit); }], ['Carbon dioxide a year', function (o) { return n2(o.co2) + ' t'; }]].map(function (row) {
        return '<tr><td>' + esc(row[0]) + '</td>' + r.options.map(function (o) { var v = row[1](o); return '<td class="num">' + (v.indexOf('<strong>') === 0 ? v : esc(v)) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
    var xs = []; for (var y = 0; y <= r.years; y++) xs.push(y);
    var marks = r.breakEvens.filter(function (b) { return isFinite(b.years) && b.years <= r.years && b.years > 0; }).map(function (b) {
      var i = Math.floor(b.years), f = b.years - i, yv = b.a.cum[i] + (b.a.cum[Math.min(i + 1, r.years)] - b.a.cum[i]) * f;
      return { x: b.years, y: yv, label: 'Even at ' + years(b.years), cls: 's' + (b.b.i + 1) };
    });
    html += '<h3>Total spent over the years</h3>' + C.lines({ xs: xs, series: r.options.map(function (o) { return { name: o.name, cls: 's' + (o.i + 1), values: o.cum }; }), xTitle: 'Year', yTitle: 'Rupees', narrow: nar, markers: marks, label: 'Cumulative cost of each option' });
    if (r.breakEvens.length) {
      var base = d.compare.perDay, vals = [];
      [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3].forEach(function (f) { vals.push(Math.round(base * f * 10) / 10); });
      vals = vals.filter(function (v, i) { return v > 0 && vals.indexOf(v) === i; });
      var scan = E.usageScan(compareParams(d), vals);
      html += '<h3>When the extra price is made up, at other levels of use</h3>' + C.lines({ xs: vals, series: r.breakEvens.map(function (b, j) {
        return { name: b.b.name, cls: 's' + (b.b.i + 1), dots: true, values: scan.map(function (s) { var x = s.breakEvens[j]; return x && isFinite(x.years) && x.years <= 40 ? x.years : NaN; }) };
      }), xTitle: unitWord(d) + ' a day', yTitle: 'Years', narrow: nar, yMin: 0, vline: { x: base, label: 'You' }, hline: { value: r.years, label: r.years + ' years' }, xfmt: function (v) { return n1(v); }, label: 'Break-even years against daily use' }) +
        '<p class="small muted">The more you use it, the sooner the option that is cheaper to run makes up its higher price.</p>';
    }
    return html + '</section>';
  }

  // ---------- report ----------
  function assumptions(d) {
    var rows = [];
    if (usesTariff(d)) rows.push(['Tariff', d.tariff.name + (d.tariff.teleUpTo ? '; telescopic up to ' + d.tariff.teleUpTo + ' units a month' : '') + '; duty ' + d.tariff.dutyPct + '%; fuel surcharge ' + rs2(d.tariff.fuel) + ' a unit; other ' + rs(d.tariff.other) + ' a month' + (d.tariff.fixedPerKW ? '; fixed ' + rs(d.tariff.fixedPerKW) + ' a kW for ' + n2(kWUsed(d)) + ' kW' : '')]);
    if (d.sections.solar) {
      var s = d.solar;
      rows.push(['Solar', n1(s.kWp) + ' kW at ' + rs(s.costPerKW) + ' a kW; ' + ({ pmsg: 'PM Surya Ghar subsidy', amount: 'subsidy ' + rs(s.subsidyAmount), pct: 'subsidy ' + s.subsidyPct + '%', none: 'no subsidy' })[s.subsidyMode] + '; ' + n0(E.yieldYear(s.yieldDay)) + ' units per kW a year (' + (D.SUN[s.sun] ? D.SUN[s.sun].name : 'own figures') + '); output falls ' + s.deg + '% a year']);
      rows.push(['Grid and money', (s.metering === 'net' ? 'Net metering' : 'Net billing') + '; export ' + rs2(s.exportRate) + ' a unit; tariff rises ' + s.esc + '% a year; upkeep ' + rs(s.om) + ' a kW a year rising ' + s.omEsc + '%; inverter replaced in year ' + s.invYear + ' at ' + rs(s.invCostPerKW) + ' a kW; discount rate ' + s.discount + '%; ' + s.years + ' years']);
    }
    if (d.sections.backup) {
      var b = d.backup;
      rows.push(['Battery', (b.chem === 'lead' ? 'Tubular lead-acid' : 'Lithium') + ', ' + (b.nParallel > 1 ? b.nParallel + ' × ' : '') + b.ah + ' Ah, ' + b.battV + ' V × ' + b.nSeries + ' in series; usable ' + b.dod + '%; health ' + b.age + '%' + (b.chem === 'lead' ? '; Peukert exponent ' + b.k : '')]);
      rows.push(['Inverter', b.invVA + ' VA, power factor ' + b.pf + ', efficiency ' + b.eff + '%, charging at ' + b.chargeA + ' A']);
    }
    if (d.sections.compare) {
      var c = d.compare;
      rows.push(['Use', n1(c.perDay) + ' ' + c.unit + ' a day, ' + c.days + ' days a year, over ' + c.years + ' years']);
      rows.push(['Prices', (c.options.some(function (o) { return o.source === 'grid'; }) ? (c.elecMode === 'flat' ? 'electricity ' + rs2(c.elecRate) + ' a unit' : (c.baseUnits > 0 ? 'electricity on the tariff above, on top of ' + n0(c.baseUnits) + ' units a month of other use' : 'electricity on the tariff above, on a meter of its own')) + ', rising ' + c.escElec + '% a year; ' : '') +
        (c.options.some(function (o) { return o.source === 'petrol'; }) ? 'petrol ' + rs2(c.petrol) + ' a litre; ' : '') + (c.options.some(function (o) { return o.source === 'diesel'; }) ? 'diesel ' + rs2(c.diesel) + ' a litre; ' : '') + 'fuel rises ' + c.escFuel + '% a year; discount rate ' + c.discount + '%']);
    }
    return rows;
  }
  function reportBody(d) {
    var parts = [], secs = SECTIONS.filter(function (x) { return d.sections[x[0]]; });
    parts.push('<header class="r-head"><p class="r-brand">JB Energy report</p><h1>' + esc(d.title) + '</h1><p class="muted">' + esc(dateText(new Date().toISOString())) + ' · ' + esc(secs.map(function (x) { return SECTION_NAMES[x[0]]; }).join(', ')) + '</p></header>');
    parts.push('<section><h2>Summary</h2>' + overviewCards(d, true).replace(/<section class="card ov">/g, '<div class="r-block">').replace(/<\/section>/g, '</div>') + '</section>');
    function sec(title, html) { parts.push('<section><h2>' + esc(title) + '</h2>' + html.replace(/<section class="card">/g, '<div>').replace(/<\/section>/g, '</div>').replace(/<h2>[^<]*<\/h2>/, '') + '</section>'); }
    if (d.sections.use && d.use.mode === 'loads') {
      var tbl = d.use.mode === 'loads' && d.use.loads.length ? '<div class="table-wrap"><table class="mini"><thead><tr><th>Appliance</th><th class="num">Watts</th><th class="num">How many</th><th class="num">Hours a day</th><th class="num">Days a month</th>' + (d.sections.backup ? '<th class="num">In a power cut</th>' : '') + '<th class="num">Units a month</th></tr></thead><tbody>' +
        d.use.loads.map(function (l) { return '<tr><td>' + esc(l.name) + '</td><td class="num">' + n0(l.w) + '</td><td class="num">' + n0(l.qty) + '</td><td class="num">' + n1(l.h) + '</td><td class="num">' + n0(l.days) + '</td>' + (d.sections.backup ? '<td class="num">' + n0(l.cut) + '</td>' : '') + '<td class="num">' + n1(loadUnits(l)) + '</td></tr>'; }).join('') +
        '</tbody><tfoot><tr><th colspan="' + (d.sections.backup ? 6 : 5) + '">Total</th><th class="num">' + n0(monthlyUnits(d)) + '</th></tr></tfoot></table></div>' : '';
      sec(SECTION_NAMES.use, tbl + useCard(d, true));
    }
    if (d.sections.bill) {
      var slabs = '<div class="table-wrap"><table class="mini"><thead><tr><th>Band (units a month)</th><th class="num">Rate (₹ a unit)</th><th class="num">Fixed charge (₹ a month)</th></tr></thead><tbody>' +
        d.tariff.slabs.map(function (s, i) { var prev = i ? d.tariff.slabs[i - 1].upto : 0; return '<tr><td>' + (s.upto == null ? 'Above ' + n0(prev) : (prev ? n0(prev + 1) : '0') + '–' + n0(s.upto)) + '</td><td class="num">' + rs2(s.rate) + '</td><td class="num">' + rs(s.fixed) + '</td></tr>'; }).join('') + '</tbody></table></div>' + (d.tariff.teleUpTo == null ? '<p class="small muted">The bands add up at every level of use.</p>' : d.tariff.teleUpTo > 0 ? '<p class="small muted">Up to ' + n0(d.tariff.teleUpTo) + ' units a month the bands add up. Above that, every unit in the month is charged at the rate of the band the total falls in.</p>' : '<p class="small muted">Every unit in the month is charged at the rate of the band the total falls in.</p>');
      sec(SECTION_NAMES.bill, '<p>' + esc(d.tariff.name) + '</p>' + slabs + billCard(d, true));
    }
    if (d.sections.solar) sec(SECTION_NAMES.solar, solarCard(d, true));
    if (d.sections.backup) sec(SECTION_NAMES.backup, backupCard(d, true));
    if (d.sections.compare) sec(SECTION_NAMES.compare, compareCard(d, true));
    parts.push('<section><h2>Figures used</h2><div class="table-wrap"><table class="mini"><tbody>' + assumptions(d).map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</tbody></table></div></section>');
    parts.push('<footer class="r-foot"><p>Made with JB Energy. Bills follow the slab tariff entered (KSEB rates from the KSERC schedule of tariff for 1 April 2025 to 31 March 2027 where chosen). Solar savings use month-by-month output, net metering or net billing, discounted cash flow, net present value and internal rate of return. Battery backup uses Peukert’s law for lead-acid batteries. ' +
      (d.example ? 'Some figures come from a template and are examples. ' : '') + 'These are estimates from the figures above; tariffs, subsidies and prices change, so check them with your electricity board and suppliers before deciding.</p></footer>');
    return '<article class="report">' + parts.join('') + '</article>';
  }
  STEP_FN.report = function (d) {
    return '<div class="btn-row report-actions"><button type="button" class="primary" data-act="report-download">Download report</button><button type="button" class="secondary" data-act="print">Print or save as PDF</button>' +
      '<button type="button" class="secondary" data-act="csv">Download figures (CSV)</button><button type="button" class="secondary" data-act="export">Save study as a file</button></div>' +
      '<p class="small muted">The report is a web page you can open on any device, email or print. The CSV opens in Excel or Google Sheets. The study file opens again in JB Energy.</p>' + reportBody(d);
  };
  var reportCss = null;
  function getReportCss() {
    if (reportCss) return Promise.resolve(reportCss);
    return fetch('css/report.css').then(function (r) { return r.text(); }).then(function (t) { reportCss = t; return t; });
  }
  function csvText(d) {
    function cell(v) {
      var s = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s;
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    function row(a) { return a.map(cell).join(','); }
    function r2(v) { return isFinite(v) ? Math.round(v * 100) / 100 : ''; }
    var L = [row(['JB Energy', d.title, dateText(new Date().toISOString())]), ''];
    if (d.sections.use) {
      L.push(row(['Electricity use']));
      if (d.use.mode === 'loads') {
        L.push(row(['Appliance', 'Watts', 'How many', 'Hours a day', 'Days a month', 'Run in a power cut', 'Units a month']));
        d.use.loads.forEach(function (l) { L.push(row([l.name, l.w, l.qty, l.h, l.days, l.cut, r2(loadUnits(l))])); });
      }
      L.push(row(['Units a month', r2(monthlyUnits(d))]), '');
    }
    if (usesTariff(d)) {
      L.push(row(['Tariff', d.tariff.name]), row(['Up to (units a month)', 'Rate (Rs a unit)', 'Fixed (Rs a month)']));
      d.tariff.slabs.forEach(function (s) { L.push(row([s.upto == null ? 'above' : s.upto, s.rate, s.fixed])); });
      L.push(row(['Telescopic up to', d.tariff.teleUpTo == null ? 'always' : d.tariff.teleUpTo]), row(['Fixed per kW', d.tariff.fixedPerKW, 'Connected kW', r2(kWUsed(d))]), row(['Duty %', d.tariff.dutyPct, 'Fuel surcharge', d.tariff.fuel, 'Other a month', d.tariff.other]), '');
    }
    if (d.sections.bill) { var b = billResult(d); L.push(row(['Monthly bill', 'Units', 'Energy', 'Fixed', 'Duty', 'Fuel surcharge', 'Total']), row(['', r2(b.units), r2(b.bill.energy), r2(b.bill.fixed), r2(b.bill.duty), r2(b.bill.fuel), r2(b.bill.total)]), ''); }
    if (d.sections.solar) {
      var r = solarAll(d).r;
      L.push(row(['Rooftop solar', r.kWp + ' kW', 'Cost', r2(r.cost), 'Subsidy', r2(r.subsidy), 'Net cost', r2(r.net)]));
      L.push(row(['Payback (years)', r2(r.payback), 'Discounted payback', r2(r.dpayback), 'NPV', r2(r.npv), 'IRR', r2(r.irr * 100), 'Cost per solar unit', r2(r.lcoe)]));
      L.push(row(['Month (year 1)', 'Units used', 'Units made', 'Units imported', 'Bill without solar', 'Bill with solar']));
      r.months.forEach(function (m) { L.push(row([m.name, r2(m.use), r2(m.gen), r2(m.imports), r2(m.before), r2(m.after)])); });
      L.push(row(['Year', 'Units made', 'Bill without solar', 'Bill with solar (after export credit)', 'Export credit', 'Upkeep', 'Replacement', 'Saving', 'Running total']));
      L.push(row([0, '', '', '', '', '', '', r2(-r.net), r2(r.cum[0])]));
      r.rows.forEach(function (y, i) { L.push(row([y.year, r2(y.gen), r2(y.before), r2(y.after), r2(y.credit), r2(y.om), r2(y.repl), r2(y.saving), r2(r.cum[i + 1])])); });
      L.push('');
    }
    if (d.sections.backup) {
      var k = E.backup(backupParams(d));
      L.push(row(['Battery backup', 'Load W', r2(k.loadW), 'Bank Ah', r2(k.C), 'Volts', r2(k.sysV), 'Hours', r2(k.hours), 'Ah for target', r2(k.needAh), 'Recharge hours', r2(k.rechargeH)]));
      L.push(row(['Battery Ah', 'Backup hours'])); k.bySize.forEach(function (x) { L.push(row([x.ah, r2(x.hours)])); }); L.push('');
    }
    if (d.sections.compare) {
      var c = E.compare(compareParams(d));
      L.push(row(['Comparison', 'Use a year', r2(c.usage), d.compare.unit]));
      L.push(row(['Option', 'Upfront', 'Energy a year', 'Price of energy', 'Running cost year 1', 'Per ' + perUnitWord(d), 'Total over ' + c.years + ' years', 'Present value', 'CO2 t a year']));
      c.options.forEach(function (o) { L.push(row([o.name, r2(o.upfront), r2(o.energy), r2(o.price), r2(o.running1), r2(o.perUnit), r2(o.total), r2(o.pv), r2(o.co2)])); });
      L.push(row(['Year'].concat(c.options.map(function (o) { return o.name + ' running total'; }))));
      for (var y = 0; y <= c.years; y++) L.push(row([y].concat(c.options.map(function (o) { return r2(o.cum[y]); }))));
    }
    return '﻿' + L.join('\r\n') + '\r\n';
  }

  // ---------- events ----------
  function setPath(obj, path, val) {
    var ks = path.split('.'), o = obj;
    for (var i = 0; i < ks.length - 1; i++) { o = o[/^\d+$/.test(ks[i]) ? +ks[i] : ks[i]]; if (o == null) return false; }
    var last = ks[ks.length - 1];
    o[/^\d+$/.test(last) ? +last : last] = val;
    return true;
  }
  function getPath(obj, path) { return path.split('.').reduce(function (o, k) { return o == null ? o : o[/^\d+$/.test(k) ? +k : k]; }, obj); }
  var RESTRUCTURE = /^(sections\.|use\.mode|use\.period|backup\.loadMode|backup\.chem|solar\.metering|solar\.subsidyMode|compare\.elecMode|compare\.unit$|compare\.options\.\d+\.(source|effMode)|tariff\.kWAuto)/;
  function markOwnTariff(d, path) {
    if (/^tariff\.(slabs|teleUpTo|fixedPerKW|dutyPct|fuel|other)/.test(path) && d.tariff.preset !== 'own') {
      d.tariff.preset = 'own';
      if (!/^My /.test(d.tariff.name)) d.tariff.name = d.tariff.name + ' (edited)';
      var sel = main.querySelector('select[data-path="tariff.preset"]');
      if (sel && !sel.querySelector('option[value="own"]')) { var op = document.createElement('option'); op.value = 'own'; op.textContent = 'My own changes: ' + d.tariff.name; sel.appendChild(op); sel.value = 'own'; }
    }
    if (/^solar\.yieldDay/.test(path) && d.solar.sun !== 'own') {
      d.solar.sun = 'own';
      var s2 = main.querySelector('select[data-path="solar.sun"]');
      if (s2 && !s2.querySelector('option[value="own"]')) { var o2 = document.createElement('option'); o2.value = 'own'; o2.textContent = 'My own figures'; s2.appendChild(o2); s2.value = 'own'; }
    }
  }
  function applyInput(t, final) {
    var d = current.d, path = t.getAttribute('data-path'), kind = t.getAttribute('data-kind');
    if (!d || !path) return;
    if (kind === 'text') {
      var v = t.value.slice(0, Number(t.getAttribute('maxlength')) || 120);
      if (path === 'title') { d.title = v.trim() || 'Energy study'; document.title = d.title + ' · JB Energy'; touch(d); return; }
      setPath(d, path, v); touch(d);
      if (path === 'compare.unit') { if (final) renderStep(); }
      else refreshResults();
      return;
    }
    if (kind === 'num') {
      var n = parseNum(t.value), blank = t.getAttribute('data-blank') === '1';
      if (n === null && !blank) { t.classList.add('bad'); return; }
      if (n !== null && (isNaN(n) || n < 0)) { t.classList.add('bad'); return; }
      t.classList.remove('bad');
      var old = getPath(d, path);
      setPath(d, path, n);
      var c = clean(d);
      if (!c) { setPath(d, path, old); return; }
      // keep the cleaned (clamped) value but not a new object
      Object.keys(c).forEach(function (k) { if (k !== 'id') d[k] = c[k]; });
      markOwnTariff(d, path);
      touch(d); refreshResults();
    }
  }
  main.addEventListener('input', function (e) {
    var t = e.target;
    if (t.matches('input[data-path]')) applyInput(t, false);
  });
  main.addEventListener('change', function (e) {
    var t = e.target, d = current.d;
    if (t.matches('input[data-path][data-kind="text"]')) { applyInput(t, true); return; }
    if (t.matches('select[data-act="quick-add"]')) {
      var a = D.APPLIANCES[+t.value];
      if (a && d && d.use.loads.length < MAX_LOADS) { d.use.loads.push({ id: uid(), name: a[0], w: a[1], qty: 1, h: a[2], days: 30, cut: 0 }); touch(d); renderStep(); }
      return;
    }
    if (t.matches('select[data-act="preset"]')) {
      if (t.value === 'own') return;
      var keep = { kW: d.tariff.kW, kWAuto: d.tariff.kWAuto };
      d.tariff = Object.assign(tariffFromPreset(t.value), keep); touch(d); renderStep(); return;
    }
    if (t.matches('select[data-act="sun"]')) {
      if (t.value === 'own' || !D.SUN[t.value]) return;
      d.solar.sun = t.value; d.solar.yieldDay = D.SUN[t.value].days.slice(); touch(d); renderStep(); return;
    }
    if (t.matches('select[data-path]')) {
      setPath(d, t.getAttribute('data-path'), t.getAttribute('data-kind') === 'num' ? Number(t.value) : t.value);
      touch(d);
      if (RESTRUCTURE.test(t.getAttribute('data-path')) || /subsidyMode/.test(t.getAttribute('data-path'))) renderStep(); else refreshResults();
      return;
    }
    if (t.matches('input[type="checkbox"][data-path]')) {
      setPath(d, t.getAttribute('data-path'), t.checked); touch(d);
      if (/^sections\./.test(t.getAttribute('data-path'))) renderItem(d, current.step); else renderStep();
    }
  });
  main.addEventListener('focusout', function (e) {
    var t = e.target;
    if (t.matches && t.matches('input.num-in.bad')) {
      var v = getPath(current.d || {}, t.getAttribute('data-path'));
      t.value = v == null ? '' : niceNum(v); t.classList.remove('bad');
    }
  });

  function closeMenus() { main.querySelectorAll('details.menu[open]').forEach(function (m) { m.open = false; }); }
  document.addEventListener('click', function (e) {
    if (!e.target.closest('details.menu')) closeMenus();
    var btn = e.target.closest('[data-act]');
    if (!btn || btn.tagName === 'SELECT') return;
    var act = btn.getAttribute('data-act'), d = current.d;
    if (act === 'new') {
      var t = D.TEMPLATES.filter(function (x) { return x.id === btn.getAttribute('data-t'); })[0] || D.TEMPLATES[D.TEMPLATES.length - 1];
      var nd = fromTemplate(t); items.push(nd); save(); go('#/s/' + nd.id + '/overview');
    } else if (act === 'import') document.getElementById('import-file').click();
    else if (act === 'delete') {
      var id = btn.getAttribute('data-id'), it = find(id);
      if (it && confirm('Delete “' + it.title + '”? This cannot be undone.')) { items = items.filter(function (x) { return x.id !== id; }); save(); closeMenus(); go('#/'); }
    } else if (act === 'export' && d) {
      download(slug(d.title) + '.energylab.json', JSON.stringify({ app: 'EnergyLab', version: 1, study: d }, null, 2), 'application/json'); closeMenus();
    } else if (act === 'csv' && d) { download(slug(d.title) + '.csv', csvText(d), 'text/csv;charset=utf-8'); closeMenus(); }
    else if (act === 'duplicate' && d) {
      var cp = clean(copy(d)); cp.id = uid(); cp.title = d.title + ' (copy)'; cp.created = cp.updated = new Date().toISOString();
      items.push(cp); save(); closeMenus(); go('#/s/' + cp.id + '/overview'); toast('Copy made.');
    } else if (act === 'hide-example' && d) { d.hideExample = true; touch(d); var bn = main.querySelector('.example-banner'); if (bn) bn.remove(); }
    else if (act === 'set' && d) {
      var path = btn.getAttribute('data-path'), val = btn.getAttribute('data-val');
      setPath(d, path, btn.getAttribute('data-kind') === 'num' ? Number(val) : val); touch(d);
      if (path === 'backup.chem') { d.backup.dod = val === 'lead' ? 80 : 90; d.backup.eff = val === 'lead' ? 85 : 92; }
      renderStep();
    } else if (act === 'add-load' && d) { d.use.loads.push({ id: uid(), name: 'Appliance', w: 100, qty: 1, h: 1, days: 30, cut: 0 }); touch(d); renderStep(); focusLast('input.name-in'); }
    else if (act === 'del-load' && d) { d.use.loads.splice(+btn.getAttribute('data-i'), 1); touch(d); renderStep(); }
    else if (act === 'add-slab' && d) {
      var sl = d.tariff.slabs, last = sl[sl.length - 1];
      if (last && last.upto == null) { var prevTop = sl.length > 1 ? sl[sl.length - 2].upto || 0 : 0; last.upto = prevTop + 100; }
      sl.push({ upto: null, rate: last ? last.rate : 5, fixed: last ? last.fixed : 0 }); markOwnTariff(d, 'tariff.slabs'); touch(d); renderStep();
    } else if (act === 'del-slab' && d) { d.tariff.slabs.splice(+btn.getAttribute('data-i'), 1); markOwnTariff(d, 'tariff.slabs'); touch(d); renderStep(); }
    else if (act === 'match-size' && d) { d.solar.kWp = E.matchSize(monthlyUnits(d) * 12, d.solar.yieldDay); touch(d); renderStep(); }
    else if (act === 'add-opt' && d && d.compare.options.length < MAX_OPTS) {
      d.compare.options.push({ id: uid(), name: 'Option ' + String.fromCharCode(65 + d.compare.options.length), source: 'diesel', buy: 0, subsidy: 0, eff: 1, effMode: 'per', maint: 0, other: 0, replCost: 0, replEvery: 0 }); touch(d); renderStep();
    } else if (act === 'del-opt' && d && d.compare.options.length > 1) { d.compare.options.splice(+btn.getAttribute('data-i'), 1); touch(d); renderStep(); }
    else if (act === 'print') window.print();
    else if (act === 'report-download' && d) {
      getReportCss().then(function (css) {
        var html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc(d.title) + ' · JB Energy report</title><style>' + css + '</style></head><body>' + reportBody(d) + '</body></html>';
        download(slug(d.title) + '-report.html', html, 'text/html');
      }).catch(function () { toast('The report could not be made. Try again with internet.'); });
    }
  });
  function focusLast(sel) { var l = main.querySelectorAll(sel); if (l.length) { l[l.length - 1].focus(); l[l.length - 1].select(); } }

  document.getElementById('import-file').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2e6) { toast('That file is too large to be an JB Energy study.'); return; }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(reader.result), d = clean(data && data.study ? data.study : data);
        if (!d || !(data && (data.app === 'EnergyLab' || data.sections))) throw new Error('bad');
        if (find(d.id)) d.id = uid();
        items.push(d); save(); toast('Opened “' + d.title + '”.'); go('#/s/' + d.id + '/overview');
      } catch (err) { toast('That file is not an JB Energy study.'); }
    };
    reader.readAsText(file);
  });

  // ---------- theme ----------
  var themeBtn = document.getElementById('theme');
  function applyTheme(t) {
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme');
    themeBtn.textContent = t === 'light' ? 'Light' : t === 'dark' ? 'Dark' : 'Auto';
    themeBtn.setAttribute('aria-label', 'Theme: ' + themeBtn.textContent + '. Change theme');
  }
  themeBtn.addEventListener('click', function () {
    var cur = localStorage.getItem(THEME) || 'auto', next = cur === 'auto' ? 'light' : cur === 'light' ? 'dark' : 'auto';
    try { localStorage.setItem(THEME, next); } catch (e) {}
    applyTheme(next);
  });
  applyTheme(localStorage.getItem(THEME) || 'auto');

  // ---------- install ----------
  var installPrompt = null, workerReady = !('serviceWorker' in navigator), ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function isInstalled() { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
  function refreshInstall() {
    var can = !isInstalled() && ((installPrompt !== null && workerReady) || isIOS);
    var banner = document.getElementById('install-banner'), top = document.getElementById('install-top');
    if (banner) banner.hidden = !can;
    if (top) top.hidden = !can || !!banner;
  }
  function startInstall() {
    if (installPrompt) { var p = installPrompt; p.prompt(); p.userChoice.then(function (c) { if (c && c.outcome === 'accepted') installPrompt = null; refreshInstall(); }); return; }
    if (isIOS) { var dlg = document.getElementById('ios-install'); if (dlg && dlg.showModal) dlg.showModal(); else alert('To install: tap Share, then Add to Home Screen.'); }
  }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installPrompt = e; refreshInstall(); });
  window.addEventListener('appinstalled', function () { installPrompt = null; refreshInstall(); });
  document.addEventListener('click', function (e) { var t = e.target; if (t && (t.id === 'install-main' || t.id === 'install-top')) startInstall(); });
  window.addEventListener('hashchange', function () { refreshInstall(); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
    navigator.serviceWorker.ready.then(function () { workerReady = true; refreshInstall(); });
  }
  var wasNarrow = isNarrow();
  window.addEventListener('resize', function () { if (isNarrow() !== wasNarrow) { wasNarrow = isNarrow(); if (current.d) refreshResults(); } });

  window.addEventListener('hashchange', route);
  route();
})();
