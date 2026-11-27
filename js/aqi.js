// Shared helpers for the forecast pages. Colour bands come from latest.json (written by tools/make_forecast_data.py),
// so the map PNGs, legend and AQI chips always use the same definition.
// hindcast month drop-down (map, cities, verification): open the chosen month
document.addEventListener('change', e => { if (e.target.id === 'month-select') location.href = e.target.value; });

window.FC = (function () {
  // Site root = folder above js/ ; each page names its data folder (relative to the root) in data-dataset,
  // e.g. "forecast/data/" or "hindcast/data/2021-03/". Works at a domain root, in a sub-folder or locally.
  const ROOT = new URL('../', document.currentScript.src);
  function base() { return new URL(document.querySelector('.fc').dataset.dataset || 'forecast/data/', ROOT).href; }

  async function load() {
    const r = await fetch(base() + 'latest.json', { cache: 'no-cache' });
    if (r.status === 404) { const e = new Error('no data'); e.empty = true; throw e; }
    if (!r.ok) throw new Error('latest.json: HTTP ' + r.status);
    return r.json();
  }

  function band(v, bands) {
    if (v === null || v === undefined || isNaN(v)) return null;
    for (const b of bands) if (v <= b.max) return b;
    return bands[bands.length - 1];
  }

  // colour of a value on the continuous map scale [{v, color}] (same interpolation as the PNG maps)
  function scaleColor(v, scale) {
    if (v === null || v === undefined || isNaN(v)) return '#999';
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    if (v <= scale[0].v) return scale[0].color;
    for (let i = 1; i < scale.length; i++) {
      if (v <= scale[i].v) {
        const f = (v - scale[i - 1].v) / (scale[i].v - scale[i - 1].v), a = rgb(scale[i - 1].color), b = rgb(scale[i].color);
        return 'rgb(' + a.map((x, k) => Math.round(x + f * (b[k] - x))).join(',') + ')';
      }
    }
    return scale[scale.length - 1].color;
  }

  // readable text on a coloured chip
  function inkFor(hex) {
    const n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#111' : '#fff';
  }

  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // times in the data are Thailand local time strings "YYYY-MM-DDTHH:MM" (no time zone conversion in the browser)
  function parts(s) { const [d, t] = s.split('T'); const [y, m, dd] = d.split('-').map(Number); return { y, m, dd, t, dow: new Date(Date.UTC(y, m - 1, dd)).getUTCDay() }; }
  function dayLabel(s) { const p = parts(s); return `${DOW[p.dow]} ${p.dd} ${MON[p.m - 1]}`; }
  function timeLabel(s) { const p = parts(s); return `${DOW[p.dow]} ${p.dd} ${MON[p.m - 1]}, ${p.t}`; }

  function header(data) {
    const info = document.getElementById('run-info');
    if (info) info.textContent = data.run.period_label
      ? `${data.run.period_label} · Thailand time (UTC+7) · ${data.run.model}`                       // whole-month hindcast
      : `Model run ${data.run.init_label} · valid to ${timeLabel(data.times[data.times.length - 1])} (Thailand time, UTC+7) · ${data.run.model}`;
    const note = document.getElementById('demo-note');
    if (note && data.run.demo) { note.textContent = data.run.demo; note.hidden = false; }
  }

  function chip(value, bands) {
    const b = band(value, bands);
    if (!b) return '<span class="chip chip-na">–</span>';
    return `<span class="chip" style="background:${b.color};color:${inkFor(b.color)}" title="${b.label}">${Math.round(value)}</span>`;
  }

  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function fail(err) {
    const info = document.getElementById('run-info');
    if (err.empty) {                                   // no data published yet (e.g. live forecast not running)
      if (info) info.hidden = true;
      document.querySelectorAll('.needs-data').forEach(el => { el.hidden = true; });
      const e = document.getElementById('empty-note'); if (e) e.hidden = false;
      return;
    }
    if (info) info.textContent = 'The data could not be loaded (' + err.message + ').';
    console.error(err);
  }

  return { load, band, scaleColor, inkFor, dayLabel, timeLabel, header, chip, cssVar, fail, base };
})();
