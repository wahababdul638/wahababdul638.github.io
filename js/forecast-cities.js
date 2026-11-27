(async function () {
  let data;
  try { data = await FC.load(); } catch (e) { return FC.fail(e); }
  FC.header(data);

  const sel = document.getElementById('city');
  data.cities.forEach((c, i) => { const o = document.createElement('option'); o.value = i; o.textContent = c.name; sel.appendChild(o); });
  const want = new URLSearchParams(location.search).get('city');
  const wi = data.cities.findIndex(c => c.name === want); if (wi >= 0) sel.value = wi;

  // history (before the run) + forecast hours on one axis
  const labels = data.history_times.concat(data.times);
  const nh = data.history_times.length;                       // 0 for a whole-month hindcast (no "before the run" part)
  const many = data.days.length > 7;                          // whole month: compact day strip, date ticks
  const fcLabel = data.run.series_label || 'Model (forecast)';
  if (many) document.querySelector('.fc').classList.add('month');
  let chart = null;

  // draws the run start line and the 24-h standard line
  const guides = {
    id: 'guides',
    afterDraw(c) {
      const { ctx, chartArea: a, scales: { x, y } } = c;
      ctx.save(); ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.strokeStyle = FC.cssVar('--muted');
      ctx.fillStyle = FC.cssVar('--muted'); ctx.font = '12px system-ui, sans-serif';
      if (nh > 0) {
        const xi = x.getPixelForValue(nh - 0.5);
        ctx.beginPath(); ctx.moveTo(xi, a.top); ctx.lineTo(xi, a.bottom); ctx.stroke();
        ctx.fillText('forecast →', xi + 4, a.top + 12);
      }
      if (data.standard_24h) {
        const ys = y.getPixelForValue(data.standard_24h);
        if (ys > a.top && ys < a.bottom) {
          ctx.strokeStyle = FC.cssVar('--warn'); ctx.beginPath(); ctx.moveTo(a.left, ys); ctx.lineTo(a.right, ys); ctx.stroke();
          ctx.fillStyle = FC.cssVar('--warn'); ctx.fillText(`24-h standard ${data.standard_24h}`, a.left + 4, ys - 4);
        }
      }
      ctx.restore();
    }
  };

  function render() {
    const c = data.cities[+sel.value];
    history.replaceState(null, '', '?city=' + encodeURIComponent(c.name));
    const ink = FC.cssVar('--text'), muted = FC.cssVar('--muted'), grid = FC.cssVar('--line'), acc = FC.cssVar('--accent');
    const model = c.history.concat(c.forecast);
    const modelHist = model.map((v, i) => i < nh ? v : null);
    const modelFc = model.map((v, i) => i >= nh - 1 ? v : null);
    const obs = c.obs_history.concat(c.obs);
    const sets = [{ label: fcLabel, data: modelFc, borderColor: acc, backgroundColor: acc, borderWidth: many ? 1.8 : 2.5, pointRadius: 0, tension: 0.2 }];
    if (nh > 0) sets.push({ label: 'Model (before run)', data: modelHist, borderColor: muted, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, tension: 0.2 });
    if (obs.some(v => v !== null)) sets.push({ label: 'Observed (PCD)', data: obs, borderColor: ink, backgroundColor: ink, borderWidth: 0, pointRadius: many ? 1.5 : 2.5, showLine: false });
    if (chart) chart.destroy();
    chart = new Chart(document.getElementById('chart'), {
      type: 'line',
      data: { labels, datasets: sets },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        scales: {
          x: { ticks: { color: muted, maxTicksLimit: 8, callback: (v, i) => many || labels[i].endsWith('T00:00') || i === 0 ? FC.dayLabel(labels[i]) : labels[i].slice(11) }, grid: { color: grid } },
          y: { beginAtZero: true, title: { display: true, text: 'PM2.5 (µg/m³)', color: muted }, ticks: { color: muted }, grid: { color: grid } }
        },
        plugins: {
          legend: { labels: { color: ink, usePointStyle: true } },
          tooltip: { callbacks: { title: it => FC.timeLabel(labels[it[0].dataIndex]), label: it => `${it.dataset.label}: ${it.raw == null ? '–' : Math.round(it.raw)}` } }
        }
      },
      plugins: [guides]
    });
    const cards = document.getElementById('day-cards');
    if (many) { cards.className = 'day-strip'; cards.innerHTML = strip(c); }
    else cards.innerHTML = data.days.map((d, j) => {
      const v = c.daily[j], b = FC.band(v, data.aqi_bands);
      return `<div class="day-card" style="border-top-color:${b ? b.color : 'var(--line)'}"><div class="dc-day">${FC.dayLabel(d.date + 'T00:00')}${d.partial ? ' <small>(partial)</small>' : ''}</div>
        <div class="dc-val">${v == null ? '–' : Math.round(v)}<small> µg/m³</small></div><div class="dc-cat">${b ? b.label : ''}</div></div>`;
    }).join('');
    document.getElementById('chart-note').textContent = c.obs_note || '';
  }
  // whole month: one small coloured square per day (model daily mean; observed mean underneath when available)
  function strip(c) {
    const sq = (v, who, d) => {
      const b = FC.band(v, data.aqi_bands);
      return `<span class="sq" style="background:${b ? b.color : 'var(--line)'};color:${b ? FC.inkFor(b.color) : 'var(--muted)'}" title="${who}, ${FC.dayLabel(d.date + 'T00:00')}: ${v == null ? 'no data' : Math.round(v) + ' µg/m³ · ' + b.label}">${v == null ? '–' : Math.round(v)}</span>`;
    };
    const hasObs = c.daily_obs && c.daily_obs.some(v => v != null);
    return `<div class="ds-row"><span class="ds-lab">Day</span>${data.days.map(d => `<span class="ds-day">${+d.date.slice(8)}</span>`).join('')}</div>` +
      `<div class="ds-row"><span class="ds-lab">${fcLabel}</span>${c.daily.map((v, j) => sq(v, fcLabel, data.days[j])).join('')}</div>` +
      (hasObs ? `<div class="ds-row"><span class="ds-lab">Observed</span>${c.daily_obs.map((v, j) => sq(v, 'Observed', data.days[j])).join('')}</div>` : '') +
      `<p class="muted small">Daily mean PM2.5 (µg/m³), coloured by Thai AQI category: ` +
      data.aqi_bands.map(b => `<span class="key"><i style="background:${b.color}"></i>${b.label}</span>`).join(' ') + '</p>';
  }
  sel.addEventListener('change', render);
  document.addEventListener('themechange', () => setTimeout(render, 0));
  render();
})();
