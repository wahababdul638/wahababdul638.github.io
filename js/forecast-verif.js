(async function () {
  let data;
  try { data = await FC.load(); } catch (e) { return FC.fail(e); }
  FC.header(data);
  const rows = data.verification || [];
  const t = document.getElementById('scores');
  if (!rows.length) { t.outerHTML = '<p class="muted">No observations available for this window yet.</p>'; return; }
  const f = (v, d = 1) => v == null ? '–' : v.toFixed(d);
  t.innerHTML = '<thead><tr><th scope="col">City</th><th scope="col">Hours</th><th scope="col">Observed mean</th><th scope="col">Model mean</th><th scope="col">Mean bias</th><th scope="col">Normalised bias</th><th scope="col">Correlation r</th></tr></thead><tbody>' +
    rows.map(r => `<tr><th scope="row">${r.city}</th><td>${r.n}</td><td>${f(r.obs_mean)}</td><td>${f(r.model_mean)}</td><td>${r.bias > 0 ? '+' : ''}${f(r.bias)}</td><td>${r.nmb > 0 ? '+' : ''}${f(r.nmb, 0)} %</td><td>${f(r.r, 2)}</td></tr>`).join('') +
    '</tbody>';
})();
