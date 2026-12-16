(function () {
  var el = document.getElementById('status');
  var base = (window.SOSCITY_CONFIG && window.SOSCITY_CONFIG.apiBase) || '';
  if (!base) { el.textContent = ''; return; }
  fetch(base + '/health')
    .then(function (r) { return r.json(); })
    .then(function (d) { el.textContent = d.status === 'ok' ? 'Service status: online' : 'Service status: unavailable'; })
    .catch(function () { el.textContent = 'Service status: unavailable. Please try again shortly.'; });
})();
