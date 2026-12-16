/* JB Energy charts: small SVG and HTML builders that return markup (no chart library).
   Colours come from CSS classes (s1 … s8) so light and dark themes and the report all work. */
(function (root) {
  'use strict';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function f1(v) { return (Math.round(v * 10) / 10).toFixed(1); }

  function ticks(lo, hi, n) {
    var span = hi - lo;
    if (!(span > 0)) return { step: 1, list: [lo] };
    var raw = span / (n || 5), p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    var step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
    var list = [], start = Math.ceil(lo / step - 1e-9) * step;
    for (var v = start; v <= hi + step * 1e-9; v += step) list.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return { step: step, list: list };
  }
  // Short tick labels: 1.5k, 2L (lakh), 1Cr for rupee-sized numbers.
  function short(v, step) {
    var a = Math.abs(v), s = v < 0 ? '−' : '';
    function t(x, d) { return String(Number(x.toFixed(d))); }
    if (a >= 1e7) return s + t(a / 1e7, 2) + ' Cr';
    if (a >= 1e5) return s + t(a / 1e5, 2) + ' L';
    if (a >= 1e4) return s + t(a / 1e3, 1) + 'k';
    var dec = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step) - 1e-9));
    return s + a.toFixed(dec);
  }
  function frame(o) {
    var narrow = !!o.narrow;
    var W = narrow ? 360 : 680, H = o.h || (narrow ? 250 : 300), L = o.left != null ? o.left : (narrow ? 48 : 60), R = o.right != null ? o.right : 16, T = o.top != null ? o.top : 22, B = o.bottom != null ? o.bottom : 46;
    return { W: W, H: H, L: L, R: R, T: T, B: B, pw: W - L - R, ph: H - T - B, narrow: narrow };
  }
  function open(fr, cls, label) {
    return '<svg class="chart ' + cls + '" viewBox="0 0 ' + fr.W + ' ' + fr.H + '" role="img" aria-label="' + esc(label || 'Chart') + '">';
  }
  function yAxis(out, fr, lo, hi, title, Y) {
    var tk = ticks(lo, hi, fr.narrow ? 4 : 5);
    tk.list.forEach(function (v) {
      var y = Y(v);
      out.push('<line class="grid' + (v === 0 ? ' zero' : '') + '" x1="' + fr.L + '" x2="' + (fr.L + fr.pw) + '" y1="' + f1(y) + '" y2="' + f1(y) + '"/>');
      out.push('<text class="tick" x="' + (fr.L - 6) + '" y="' + f1(y + 4) + '" text-anchor="end">' + esc(short(v, tk.step)) + '</text>');
    });
    if (title) out.push('<text class="axis-title" x="' + 12 + '" y="' + f1(fr.T + fr.ph / 2) + '" text-anchor="middle" transform="rotate(-90 12 ' + f1(fr.T + fr.ph / 2) + ')">' + esc(title) + '</text>');
  }
  function range(series, extra) {
    var lo = Infinity, hi = -Infinity;
    series.forEach(function (s) { s.values.forEach(function (v) { if (isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }); });
    (extra || []).forEach(function (v) { if (isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } });
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (lo > 0) lo = 0;
    if (hi < 0) hi = 0;
    if (hi === lo) hi = lo + 1;
    var pad = (hi - lo) * 0.06;
    return { lo: lo < 0 ? lo - pad : lo, hi: hi + pad };
  }
  function legend(series) {
    return '<ul class="legend">' + series.map(function (s) {
      return '<li><span class="swatch ' + (s.cls || '') + '"></span>' + esc(s.name) + '</li>';
    }).join('') + '</ul>';
  }

  // Grouped bars. o = { cats: [...], series: [{ name, cls, values }], yTitle, narrow, hline: { value, label }, label }
  function bars(o) {
    var fr = frame({ narrow: o.narrow, h: o.h });
    var r = range(o.series, o.hline ? [o.hline.value] : []);
    function Y(v) { return fr.T + (r.hi - v) / (r.hi - r.lo) * fr.ph; }
    var out = [open(fr, 'bars', o.label)];
    yAxis(out, fr, r.lo, r.hi, o.yTitle, Y);
    var n = o.cats.length, gw = fr.pw / n, ns = o.series.length, bw = Math.min(28, gw * 0.78 / ns);
    var every = fr.narrow && n > 8 ? 2 : 1;
    o.cats.forEach(function (c, i) {
      var gx = fr.L + i * gw + (gw - bw * ns) / 2;
      o.series.forEach(function (s, j) {
        var v = s.values[i];
        if (!isFinite(v)) return;
        var y0 = Y(0), y1 = Y(v), x = gx + j * bw;
        out.push('<rect class="bar-r ' + (s.cls || '') + '" x="' + f1(x + 1) + '" y="' + f1(Math.min(y0, y1)) + '" width="' + f1(Math.max(1, bw - 2)) + '" height="' + f1(Math.max(0.5, Math.abs(y1 - y0))) + '"><title>' + esc(c + ', ' + s.name + ': ' + (o.fmt ? o.fmt(v) : v)) + '</title></rect>');
      });
      if (i % every === 0) out.push('<text class="tick" x="' + f1(fr.L + i * gw + gw / 2) + '" y="' + (fr.H - fr.B + 16) + '" text-anchor="middle">' + esc(c) + '</text>');
    });
    if (o.hline && isFinite(o.hline.value)) {
      var hy = Y(o.hline.value);
      out.push('<line class="refline" x1="' + fr.L + '" x2="' + (fr.L + fr.pw) + '" y1="' + f1(hy) + '" y2="' + f1(hy) + '"/>');
      out.push('<text class="tick strong" x="' + (fr.L + fr.pw) + '" y="' + f1(hy - 6) + '" text-anchor="end">' + esc(o.hline.label) + '</text>');
    }
    if (o.xTitle) out.push('<text class="axis-title" x="' + f1(fr.L + fr.pw / 2) + '" y="' + (fr.H - 6) + '" text-anchor="middle">' + esc(o.xTitle) + '</text>');
    out.push('</svg>');
    return '<div class="chart-box">' + out.join('') + (o.series.length > 1 || o.legend ? legend(o.series) : '') + '</div>';
  }

  // Lines over a numeric x. o = { xs, series: [{ name, cls, values, dash }], xTitle, yTitle, narrow,
  //   markers: [{ x, y, label, cls }], vline: { x, label }, hline: { value, label }, xfmt, fmt }
  function lines(o) {
    var fr = frame({ narrow: o.narrow, h: o.h });
    var extra = (o.markers || []).map(function (m) { return m.y; });
    if (o.hline) extra.push(o.hline.value);
    var r = range(o.series, extra);
    if (o.yMin != null) r.lo = o.yMin;
    var xlo = o.xs[0], xhi = o.xs[o.xs.length - 1];
    if (!(xhi > xlo)) xhi = xlo + 1;
    function X(v) { return fr.L + (v - xlo) / (xhi - xlo) * fr.pw; }
    function Y(v) { return fr.T + (r.hi - Math.max(r.lo, Math.min(r.hi, v))) / (r.hi - r.lo) * fr.ph; }
    var out = [open(fr, 'lines', o.label)];
    yAxis(out, fr, r.lo, r.hi, o.yTitle, Y);
    var tk = ticks(xlo, xhi, fr.narrow ? 4 : 7);
    tk.list.forEach(function (v) {
      out.push('<text class="tick" x="' + f1(X(v)) + '" y="' + (fr.H - fr.B + 16) + '" text-anchor="middle">' + esc(o.xfmt ? o.xfmt(v) : short(v, tk.step)) + '</text>');
    });
    if (o.xTitle) out.push('<text class="axis-title" x="' + f1(fr.L + fr.pw / 2) + '" y="' + (fr.H - 6) + '" text-anchor="middle">' + esc(o.xTitle) + '</text>');
    if (o.hline && isFinite(o.hline.value)) {
      var hy = Y(o.hline.value);
      out.push('<line class="refline" x1="' + fr.L + '" x2="' + (fr.L + fr.pw) + '" y1="' + f1(hy) + '" y2="' + f1(hy) + '"/>');
      if (o.hline.label) out.push('<text class="tick strong" x="' + (fr.L + fr.pw) + '" y="' + f1(hy - 6) + '" text-anchor="end">' + esc(o.hline.label) + '</text>');
    }
    if (o.vline && isFinite(o.vline.x) && o.vline.x >= xlo && o.vline.x <= xhi) {
      var vx = X(o.vline.x);
      out.push('<line class="refline" x1="' + f1(vx) + '" x2="' + f1(vx) + '" y1="' + fr.T + '" y2="' + (fr.T + fr.ph) + '"/>');
      if (o.vline.label) out.push('<text class="tick strong" x="' + f1(vx + (vx > fr.L + fr.pw * 0.7 ? -6 : 6)) + '" y="' + (fr.T + 12) + '" text-anchor="' + (vx > fr.L + fr.pw * 0.7 ? 'end' : 'start') + '">' + esc(o.vline.label) + '</text>');
    }
    o.series.forEach(function (s) {
      var d = '', pen = false;
      s.values.forEach(function (v, i) {
        if (!isFinite(v)) { pen = false; return; }
        d += (pen ? 'L' : 'M') + f1(X(o.xs[i])) + ' ' + f1(Y(v)) + ' ';
        pen = true;
      });
      out.push('<path class="series-line ' + (s.cls || '') + (s.dash ? ' dash' : '') + '" d="' + d.trim() + '"><title>' + esc(s.name) + '</title></path>');
      if (s.dots) s.values.forEach(function (v, i) { if (isFinite(v)) out.push('<circle class="dot ' + (s.cls || '') + '" cx="' + f1(X(o.xs[i])) + '" cy="' + f1(Y(v)) + '" r="3"/>'); });
    });
    (o.markers || []).forEach(function (m) {
      if (!isFinite(m.x) || !isFinite(m.y) || m.x < xlo || m.x > xhi) return;
      var mx = X(m.x), my = Y(m.y), right = mx > fr.L + fr.pw * 0.65;
      out.push('<circle class="marker ' + (m.cls || '') + '" cx="' + f1(mx) + '" cy="' + f1(my) + '" r="5.5"/>');
      if (m.label) out.push('<text class="tick strong" x="' + f1(mx + (right ? -9 : 9)) + '" y="' + f1(my - 9) + '" text-anchor="' + (right ? 'end' : 'start') + '">' + esc(m.label) + '</text>');
    });
    out.push('</svg>');
    return '<div class="chart-box">' + out.join('') + (o.series.length > 1 ? legend(o.series) : '') + '</div>';
  }

  // Horizontal share bars in HTML. list = [{ name, value, text }]
  function hbars(list, o) {
    o = o || {};
    var max = 0;
    list.forEach(function (x) { if (x.value > max) max = x.value; });
    return '<div class="ranking">' + list.map(function (x, i) {
      var w = max > 0 ? Math.max(0.5, x.value / max * 100) : 0;
      return '<div class="rankrow"><span class="nm" title="' + esc(x.name) + '">' + esc(x.name) + '</span>' +
        '<span class="bar"><span class="fill ' + (x.cls || o.cls || 's1') + '" style="width:' + w.toFixed(1) + '%"></span></span>' +
        '<span class="val">' + esc(x.text) + '</span></div>';
    }).join('') + '</div>';
  }

  // Tornado: how far each factor moves a result from its base value. items = [{ name, lo, hi, loText, hiText }]
  function tornado(items, base, fmt, o) {
    o = o || {};
    var span = 0;
    items.forEach(function (it) {
      [it.lo, it.hi].forEach(function (v) { if (isFinite(v)) span = Math.max(span, Math.abs(v - base)); });
    });
    if (!(span > 0)) span = 1;
    var sorted = items.slice().sort(function (a, b) {
      function w(x) { return (isFinite(x.lo) ? Math.abs(x.lo - base) : span) + (isFinite(x.hi) ? Math.abs(x.hi - base) : span); }
      return w(b) - w(a);
    });
    function seg(v, cls) {
      if (!isFinite(v)) v = base + (cls === 'up' ? span : -span);
      var d = (v - base) / span * 50;
      var left = d < 0 ? 50 + d : 50, width = Math.abs(d);
      return '<span class="tseg ' + (d < 0 ? 'neg' : 'pos') + '" style="left:' + left.toFixed(2) + '%;width:' + Math.max(0.6, width).toFixed(2) + '%"></span>';
    }
    return '<div class="tornado">' + sorted.map(function (it) {
      return '<div class="trow"><span class="nm">' + esc(it.name) + '</span><span class="ttrack">' + seg(it.lo, 'dn') + seg(it.hi, 'up') + '<span class="tmid"></span></span>' +
        (function () {
          var a = [it.loText, it.lo], b = [it.hiText, it.hi];
          var av = isFinite(a[1]) ? a[1] : Infinity, bv = isFinite(b[1]) ? b[1] : Infinity;
          if (av > bv) { var t = a; a = b; b = t; }
          return '<span class="tvals small"><span>' + esc(a[0]) + ': ' + esc(fmt(a[1])) + '</span><span>' + esc(b[0]) + ': ' + esc(fmt(b[1])) + '</span></span></div>';
        })();
    }).join('') + '<p class="small muted tbase">Middle line: ' + esc(o.baseLabel || 'your figures') + ', ' + esc(fmt(base)) + '. Bars to the right mean ' + esc(o.rightMeans || 'a larger value') + '.</p></div>';
  }

  root.ELCharts = { esc: esc, bars: bars, lines: lines, hbars: hbars, tornado: tornado, legend: legend, short: short };
})(this);
