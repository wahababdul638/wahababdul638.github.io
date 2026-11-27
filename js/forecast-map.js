(async function () {
  let data;
  try { data = await FC.load(); } catch (e) { return FC.fail(e); }
  FC.header(data);
  const base = FC.base();
  const nf = data.frames.length;
  const fidx = data.frame_index || data.frames.map((_, i) => i);      // series index of each map frame
  const many = data.days.length > 7;                                  // whole-month view
  if (many) document.querySelector('.fc').classList.add('month');

  // ---------- map: layers bottom -> top: grey basemap, PM2.5, borders, place names, city circles ----------
  const map = L.map('map', { zoomSnap: 0.5, scrollWheelZoom: false, minZoom: 4, maxZoom: 10, maxBounds: [[-5, 80], [32, 120]] })
    .fitBounds([[5.6, 97.3], [20.5, 105.7]]);
  map.createPane('pm');      map.getPane('pm').style.zIndex = 350;
  map.createPane('borders'); map.getPane('borders').style.zIndex = 420; map.getPane('borders').style.pointerEvents = 'none';
  map.createPane('labels');  map.getPane('labels').style.zIndex = 430;  map.getPane('labels').style.pointerEvents = 'none';

  // Esri grey canvas (no API key); maxNativeZoom 9 avoids "Map data not yet available" tiles
  const esri = n => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${n}/MapServer/tile/{z}/{y}/{x}`;
  const isDark = () => (document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  const shade = () => isDark() ? 'Dark' : 'Light';
  const tileOpt = { maxNativeZoom: 9, maxZoom: 10 };
  const baseTiles = L.tileLayer(esri(shade() + '_Gray_Base'), Object.assign({ attribution: 'Basemap &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors · Borders: Natural Earth' }, tileOpt)).addTo(map);
  const labelTiles = L.tileLayer(esri(shade() + '_Gray_Reference'), Object.assign({ pane: 'labels', opacity: 0.85 }, tileOpt)).addTo(map);

  // thin, light borders; provinces only when zoomed in
  const siteRoot = new URL('../', document.querySelector('script[src$="aqi.js"]').src).href;
  const ink = () => isDark() ? '#d8d6d0' : '#3a3f47';
  const ctryStyle = f => ({ pane: 'borders', color: ink(), weight: f.properties.iso === 'THA' ? 1.1 : 0.7, opacity: f.properties.iso === 'THA' ? 0.7 : 0.45, fill: false, interactive: false });
  const provStyle = () => ({ pane: 'borders', color: ink(), weight: 0.4, opacity: 0.3, fill: false, interactive: false });
  let provLayer = null, ctryLayer = null;
  const provVisible = () => { if (!provLayer) return; const on = map.getZoom() >= 7; if (on && !map.hasLayer(provLayer)) provLayer.addTo(map); if (!on && map.hasLayer(provLayer)) map.removeLayer(provLayer); };
  Promise.all(['thailand_provinces', 'countries'].map(n => fetch(siteRoot + 'geo/' + n + '.geojson').then(r => r.json())))
    .then(([prov, ctry]) => { provLayer = L.geoJSON(prov, { style: provStyle }); ctryLayer = L.geoJSON(ctry, { style: ctryStyle }).addTo(map); provVisible(); })
    .catch(e => console.warn('borders not loaded', e));
  map.on('zoomend', provVisible);
  document.addEventListener('themechange', () => {
    baseTiles.setUrl(esri(shade() + '_Gray_Base')); labelTiles.setUrl(esri(shade() + '_Gray_Reference'));
    if (provLayer) provLayer.setStyle(provStyle()); if (ctryLayer) ctryLayer.setStyle(ctryStyle);
  });

  // PM2.5 image; preload frames near the current one (a month has ~250 frames)
  const loaded = new Set();
  const preload = k => { for (let j = k; j < Math.min(nf, k + 16); j++) if (!loaded.has(j)) { loaded.add(j); const im = new Image(); im.src = base + data.frames[j]; } };
  const overlay = L.imageOverlay(base + data.frames[0], data.bounds, { pane: 'pm', opacity: 0.8, interactive: false }).addTo(map);

  const markers = data.cities.map(c => {
    const m = L.circleMarker([c.lat, c.lon], { radius: 6, weight: 1.5, color: '#fff', fillOpacity: 1 }).addTo(map);
    m.bindTooltip('', { direction: 'top', offset: [0, -6] });
    return m;
  });

  // ---------- controls ----------
  const slider = document.getElementById('hour'), label = document.getElementById('time-label');
  slider.max = nf - 1;
  const firstFrame = d => { const k = fidx.findIndex(i => i >= d.first_index); return k < 0 ? nf - 1 : k; };
  const dayOf = k => { const i = fidx[k]; let di = 0; data.days.forEach((d, j) => { if (i >= d.first_index) di = j; }); return di; };
  const daysEl = document.getElementById('days');
  let dayButtons = [], daySelect = null;
  if (many) {                                   // a month: drop-down of days
    daysEl.innerHTML = '<label class="small muted" for="day-select">Day</label>';
    daySelect = document.createElement('select'); daySelect.id = 'day-select'; daySelect.className = 'select';
    data.days.forEach((d, j) => { const o = document.createElement('option'); o.value = j; o.textContent = FC.dayLabel(d.date + 'T00:00'); daySelect.appendChild(o); });
    daySelect.addEventListener('change', () => { stop(); show(firstFrame(data.days[+daySelect.value])); });
    daysEl.appendChild(daySelect);
  } else {                                      // a few days: buttons
    dayButtons = data.days.map(d => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn day'; b.textContent = FC.dayLabel(d.date + 'T00:00');
      b.addEventListener('click', () => { stop(); show(firstFrame(d)); }); daysEl.appendChild(b); return b;
    });
  }

  function show(k) {
    slider.value = k; preload(k);
    overlay.setUrl(base + data.frames[k]);
    const i = fidx[k];
    label.textContent = FC.timeLabel(data.times[i]);
    data.cities.forEach((c, j) => {
      const v = c.forecast[i], b = FC.band(v, data.aqi_bands);
      markers[j].setStyle({ fillColor: FC.scaleColor(v, data.map_scale) });
      markers[j].setTooltipContent(`<strong>${c.name}</strong><br>${v == null ? '–' : Math.round(v)} µg/m³${b ? ' · ' + b.label : ''}`);
    });
    const di = dayOf(k);
    if (daySelect) daySelect.value = di;
    dayButtons.forEach((b, j) => b.setAttribute('aria-pressed', j === di ? 'true' : 'false'));
    document.querySelectorAll('#outlook [data-day]').forEach(el => el.classList.toggle('on', +el.dataset.day === di));
  }
  slider.addEventListener('input', () => { stop(); show(+slider.value); });

  let timer = null; const playBtn = document.getElementById('play');
  function stop() { if (timer) { clearInterval(timer); timer = null; playBtn.textContent = '▶'; playBtn.setAttribute('aria-label', 'Play animation'); } }
  playBtn.addEventListener('click', () => {
    if (timer) return stop();
    playBtn.textContent = '❚❚'; playBtn.setAttribute('aria-label', 'Pause animation');
    timer = setInterval(() => show((+slider.value + 1) % nf), many ? 350 : 500);
  });

  // ---------- colour bar ----------
  const sc = data.map_scale, last = sc.length - 1;
  document.getElementById('legend').innerHTML =
    `<div class="cbar-title">Surface PM2.5 (µg/m³)</div>
     <div class="cbar" style="background:linear-gradient(to right, ${sc.map((s, i) => `${s.color} ${(100 * i / last).toFixed(1)}%`).join(', ')})"></div>
     <div class="cbar-ticks">${sc.map((s, i) => `<span style="left:${(100 * i / last).toFixed(1)}%">${s.v}${i === last ? '+' : ''}</span>`).join('')}</div>`;

  // ---------- daily table (few days only) ----------
  const t = document.getElementById('outlook');
  const head = document.querySelector('.outlook-panel h2');
  if (!t) {                                     // hindcast month: the month list sits beside the map instead (daily values: Cities page)
  } else if (many) {
    t.closest('.outlook-panel').remove();
  } else {
    t.innerHTML = '<thead><tr><th scope="col">City</th>' + data.days.map((d, j) => `<th scope="col" data-day="${j}">${FC.dayLabel(d.date + 'T00:00')}${d.partial ? '<small> (from ' + data.times[d.first_index].slice(11) + ')</small>' : ''}</th>`).join('') + '</tr></thead><tbody>' +
      data.cities.map(c => `<tr><th scope="row">${c.name}</th>${c.daily.map((v, j) => `<td data-day="${j}">${FC.chip(v, data.aqi_bands)}</td>`).join('')}</tr>`).join('') + '</tbody>';
  }

  // start: middle of the first day (or the first frame)
  show(Math.min(nf - 1, firstFrame(data.days[0]) + (many ? 4 : 0)));
})();
