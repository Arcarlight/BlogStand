/* 站内搜索：点进搜索框才去拉 /filoblog/index.json，平时零请求 */
(function () {
  var input = document.getElementById('fbq');
  var box = document.getElementById('fbr');
  if (!input || !box) return;

  var data = null, loading = false, failed = false;

  function load(cb) {
    if (data) return cb();
    if (loading || failed) return;
    loading = true;
    fetch(window.FB_INDEX, { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) { data = j; loading = false; cb(); })
      .catch(function () { loading = false; failed = true; box.innerHTML = '<div class="fb-empty">索引没拉到</div>'; });
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function render() {
    if (!data) return;
    var q = input.value.trim().toLowerCase();
    if (!q) { box.innerHTML = ''; return; }

    var hits = [];
    for (var i = 0; i < data.length && hits.length < 10; i++) {
      var e = data[i];
      if ((e.t + ' ' + e.g + ' ' + e.x).toLowerCase().indexOf(q) >= 0) hits.push(e);
    }
    if (!hits.length) { box.innerHTML = '<div class="fb-empty">没有找到</div>'; return; }

    box.innerHTML = hits.map(function (e) {
      var title = e.t || (function (d) { var p = d.split('-'); return (+p[1]) + '月' + (+p[2]) + '日的日记'; })(e.d);
      var at = e.x.toLowerCase().indexOf(q);
      var snip = at < 0 ? e.x.slice(0, 42) : e.x.slice(Math.max(0, at - 18), at + 42);
      return '<a class="fb-hit" href="' + e.u + '">' +
             '<span class="fb-d">' + e.d + '</span><span class="fb-t">' + esc(title) + '</span>' +
             '<div class="fb-x">' + esc(snip) + '</div></a>';
    }).join('');
  }

  input.addEventListener('focus', function () { load(render); });
  input.addEventListener('input', function () { load(render); });
})();
