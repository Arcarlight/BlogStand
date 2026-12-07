/* ============================================================
   clap.js —— 拍手按钮
   ------------------------------------------------------------
   配合 board-api 的 /api/clap（Cloudflare Pages Functions + D1）。

   两种元素：
     button.clap-btn[data-clap-path]   —— 文章底部的按钮，点一下 +1
     #clap-total                       —— 页脚那个全站合计

   一进页面只发**一个**请求：带 path 时顺便把全站合计一起取回来。
   请求失败就算了 —— 数字显示「--」，按钮照样能点（点了也不报错）。
   ============================================================ */
(function () {
  'use strict';

  var API = String(window.CLAP_API || '').replace(/\/+$/, '');
  if (!API) return;

  var btn = document.querySelector('.clap-btn');
  var totalEl = document.getElementById('clap-total');
  if (!btn && !totalEl) return;

  var path = btn ? String(btn.getAttribute('data-clap-path') || '') : '';
  var numEl = btn ? btn.querySelector('.clap-n') : null;
  var LS_KEY = 'clap.last';

  function setTotal(n) {
    if (totalEl && typeof n === 'number') totalEl.textContent = String(n);
  }
  function setCount(n) {
    if (numEl && typeof n === 'number') numEl.textContent = String(n);
  }

  /* ---- 首屏：取一次数字 ---- */
  var qs = path ? '?p=' + encodeURIComponent(path) : '';
  fetch(API + '/api/clap' + qs, { credentials: 'omit' })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!d || !d.ok) return;
      setTotal(d.total);
      if (path) setCount(d.n);
      btn && btn.classList.add('is-ready');
    })
    .catch(function () { /* 后端没起来也不影响阅读 */ });

  /* ---- 点击：+1 ---- */
  if (!btn) return;

  btn.addEventListener('click', function () {
    if (btn.getAttribute('data-busy')) return;
    btn.setAttribute('data-busy', '1');

    fetch(API + '/api/clap', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p: path })
    })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.ok) return;
        setCount(d.n);
        setTotal(d.total);
        /* 本机记着已经拍过几下，鼠标悬停时给个提示 */
        try {
          var mine = parseInt(localStorage.getItem(LS_KEY) || '0', 10) || 0;
          localStorage.setItem(LS_KEY, String(mine + 1));
          btn.setAttribute('title', '你已经拍手 ' + (mine + 1) + ' 次');
        } catch (e) { /* 隐私模式下写不进就算了 */ }
        btn.classList.add('pop');
        setTimeout(function () { btn.classList.remove('pop'); }, 320);
      })
      .catch(function () {})
      .then(function () { btn.removeAttribute('data-busy'); });
  });
})();
