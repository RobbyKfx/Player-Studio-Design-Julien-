/* Prototype comments: drop-in for any prototype.
 *
 * Install (one line, before </body>):
 *   <script src="comments.js" data-project="content-lab" data-endpoint="https://script.google.com/macros/s/XXX/exec"></script>
 *
 * - data-project: groups comments per prototype (one Sheet serves all prototypes).
 * - data-endpoint: the Google Apps Script web app URL. Leave it out to keep comments in this browser only (demo mode).
 * - data-ignore: URL params that are not part of the state, comma separated (optional).
 *
 * Each comment is tied to the page + its URL parameters (the state), and pinned to the element that was clicked.
 * Off by default: nothing shows until you press C. C shows/hides comments (pins, toolbar, panel). Esc cancels adding.
 */
(function () {
  var me = document.currentScript;
  var PROJECT = (me && me.getAttribute('data-project')) || 'prototype';
  var ENDPOINT = me && me.getAttribute('data-endpoint');
  var IGNORE = ((me && me.getAttribute('data-ignore')) || 'slide').split(',').map(function (s) { return s.trim(); });
  var LS = 'pc-comments-' + PROJECT;

  /* ---------- state of the page ---------- */
  function pageName() { return location.pathname.split('/').pop() || 'index.html'; }
  function stateKey() {
    var p = new URLSearchParams(location.search), keep = [];
    p.forEach(function (v, k) { if (IGNORE.indexOf(k) < 0) keep.push(k + '=' + v); });
    return keep.sort().join('&');
  }
  function here(c) { return c.page === pageName() && c.state === stateKey(); }
  function linkTo(c) { return c.page + (c.state ? '?' + c.state : '') + '#pc=' + c.id; }

  /* ---------- storage: Google Sheet or this browser ---------- */
  var all = [];
  var store = ENDPOINT ? {
    load: function () {
      return fetch(ENDPOINT + '?project=' + encodeURIComponent(PROJECT)).then(function (r) { return r.json(); });
    },
    send: function (body) {
      // text/plain keeps it a "simple" request, so the browser does not block it (no CORS preflight)
      return fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json(); });
    }
  } : {
    load: function () { return Promise.resolve(JSON.parse(localStorage.getItem(LS) || '[]')); },
    send: function () { localStorage.setItem(LS, JSON.stringify(all)); return Promise.resolve({ ok: true }); }
  };

  function refresh() {
    return store.load().then(function (list) {
      all = (list || []).map(function (c) { c.resolved = c.resolved === true || c.resolved === 'TRUE' || c.resolved === 'true'; return c; });
      render();
    }).catch(function () { setStatus('Could not load comments'); });
  }

  /* ---------- pinning to elements ---------- */
  function pathOf(el) {
    var parts = [];
    while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement) {
      if (el.id) { parts.unshift('#' + CSS.escape(el.id)); return parts.join('>'); }
      var i = 1, s = el;
      while ((s = s.previousElementSibling)) if (s.tagName === el.tagName) i++;
      parts.unshift(el.tagName.toLowerCase() + ':nth-of-type(' + i + ')');
      el = el.parentElement;
    }
    parts.unshift('body');
    return parts.join('>');
  }
  function pointOf(c) {
    var el; try { el = document.querySelector(c.path); } catch (e) { el = null; }
    if (!el) return null;
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) return null;
    return { x: r.left + c.fx * r.width, y: r.top + c.fy * r.height };
  }

  /* ---------- UI ---------- */
  var css = [
    '.pc-root[hidden]{display:none!important}',
    '.pc-root{font-family:var(--ds-font-family,system-ui,sans-serif);font-size:var(--ds-font-size-3,14px);color:var(--ds-tone-1,#222)}',
    '.pc-layer{position:fixed;inset:0;pointer-events:none;z-index:2147483000}',
    '.pc-pin{position:absolute;pointer-events:auto;width:28px;height:28px;margin:-28px 0 0 0;border-radius:14px 14px 14px 2px;background:var(--ds-primary,#006efa);color:var(--ds-primary-text-contrast,#fff);border:2px solid var(--ds-background,#fff);box-shadow:var(--ds-shadow-menu,0 2px 8px rgba(0,0,0,.25));font:inherit;font-weight:var(--ds-font-weight-bold,700);font-size:var(--ds-font-size-2,12px);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}',
    '.pc-pin.is-resolved{background:var(--ds-tone-5,#999)}',
    '.pc-pin.is-active{outline:3px solid var(--ds-primary-tint-20,#9cf);transform:scale(1.15)}',
    '.pc-bar{position:fixed;right:var(--ds-space-3,24px);bottom:var(--ds-space-3,24px);z-index:2147483001;display:flex;gap:var(--ds-space-1,8px);background:var(--ds-background,#fff);padding:var(--ds-space-0-75,6px);border-radius:999px;box-shadow:var(--ds-shadow-floating,0 6px 24px rgba(0,0,0,.18))}',
    '.pc-btn{font:inherit;border:0;border-radius:999px;padding:var(--ds-space-1,8px) var(--ds-space-2,16px);cursor:pointer;background:var(--ds-tone-8,#f2f2f2);color:var(--ds-tone-1,#222);font-weight:var(--ds-font-weight-bold,700)}',
    '.pc-btn:hover{background:var(--ds-tone-7,#e6e6e6)}',
    '.pc-btn.is-primary{background:var(--ds-primary,#006efa);color:var(--ds-primary-text-contrast,#fff)}',
    '.pc-btn.is-primary:hover{background:var(--ds-primary-darker,#0058c8)}',
    '.pc-btn.is-link{background:none;padding:0;color:var(--ds-primary,#006efa);font-weight:var(--ds-font-weight-regular,400)}',
    '.pc-adding,.pc-adding *{cursor:crosshair!important}',
    '.pc-hint{position:fixed;top:var(--ds-space-2,16px);left:50%;transform:translateX(-50%);z-index:2147483001;background:var(--ds-tone-1,#222);color:var(--ds-background,#fff);padding:var(--ds-space-1,8px) var(--ds-space-2,16px);border-radius:999px;pointer-events:none}',
    '.pc-pop{position:fixed;z-index:2147483002;width:300px;background:var(--ds-background,#fff);border-radius:12px;box-shadow:var(--ds-shadow-floating,0 6px 24px rgba(0,0,0,.18));padding:var(--ds-space-2,16px);display:flex;flex-direction:column;gap:var(--ds-space-1,8px)}',
    '.pc-pop input,.pc-pop textarea{font:inherit;border:1px solid var(--ds-tone-6,#ccc);border-radius:8px;padding:var(--ds-space-1,8px);resize:vertical;color:inherit;background:var(--ds-background,#fff)}',
    '.pc-pop input:focus,.pc-pop textarea:focus{outline:2px solid var(--ds-primary,#006efa);border-color:transparent}',
    '.pc-pop-actions{display:flex;justify-content:flex-end;gap:var(--ds-space-1,8px)}',
    '.pc-panel{position:fixed;top:0;right:0;bottom:0;width:360px;z-index:2147483001;background:var(--ds-background,#fff);box-shadow:var(--ds-shadow-floating,0 6px 24px rgba(0,0,0,.18));display:flex;flex-direction:column;transform:translateX(100%);transition:transform .2s;font-size:var(--ds-font-size-4,16px)}',
    '.pc-panel .pc-meta,.pc-panel .pc-meta b,.pc-panel .pc-tab,.pc-panel .pc-check,.pc-panel .pc-status,.pc-panel .pc-btn{font-size:var(--ds-font-size-4,16px)}',
    '.pc-add{margin:var(--ds-space-3,24px) var(--ds-space-3,24px) 0;padding:var(--ds-space-1-5,12px) var(--ds-space-2,16px);border-radius:8px}',
    '.pc-panel.is-open{transform:none}',
    '.pc-head{display:flex;align-items:center;justify-content:space-between;padding:var(--ds-space-3,24px);border-bottom:1px solid var(--ds-tone-7,#eee)}',
    '.pc-head b{font-size:var(--ds-font-size-6,22px);font-weight:var(--ds-font-weight-bold,700)}',
    '.pc-close{font:inherit;border:0;background:none;padding:0;width:32px;height:32px;border-radius:8px;cursor:pointer;color:var(--ds-tone-2,#444);font-size:24px;line-height:1;display:flex;align-items:center;justify-content:center}',
    '.pc-close:hover{background:var(--ds-tone-8,#f2f2f2);color:var(--ds-tone-1,#222)}',
    '.pc-tabs{display:flex;gap:var(--ds-space-1,8px);padding:var(--ds-space-1-5,12px) var(--ds-space-3,24px);align-items:center;flex-wrap:wrap}',
    '.pc-tab{font:inherit;border:1px solid var(--ds-tone-6,#ccc);background:none;border-radius:999px;padding:var(--ds-space-0-5,4px) var(--ds-space-1-5,12px);cursor:pointer;color:inherit}',
    '.pc-tab.is-on{background:var(--ds-tone-1,#222);border-color:var(--ds-tone-1,#222);color:var(--ds-background,#fff)}',
    '.pc-check{margin-left:auto;display:flex;gap:var(--ds-space-0-5,4px);align-items:center;color:var(--ds-tone-3,#666)}',
    '.pc-list{flex:1;overflow:auto;padding:0 var(--ds-space-3,24px) var(--ds-space-3,24px)}',
    '.pc-item{padding:var(--ds-space-1-5,12px);border-radius:10px;margin-top:var(--ds-space-1,8px);background:var(--ds-tone-8,#f6f6f6);cursor:pointer}',
    '.pc-item:hover{background:var(--ds-primary-tint-6,#eef5ff)}',
    '.pc-item.is-resolved{opacity:.55}',
    '.pc-meta{display:flex;gap:var(--ds-space-1,8px);align-items:center;color:var(--ds-tone-3,#666);font-size:var(--ds-font-size-2,12px)}',
    '.pc-meta b{color:var(--ds-tone-1,#222);font-size:var(--ds-font-size-3,14px)}',
    '.pc-n{width:20px;height:20px;border-radius:10px;background:var(--ds-primary,#006efa);color:var(--ds-primary-text-contrast,#fff);display:inline-flex;align-items:center;justify-content:center;font-size:var(--ds-font-size-1,11px);font-weight:var(--ds-font-weight-bold,700);flex:none}',
    '.pc-text{margin:var(--ds-space-0-75,6px) 0;white-space:pre-wrap;word-break:break-word}',
    '.pc-state{font-family:ui-monospace,Menlo,monospace;font-size:var(--ds-font-size-1,11px);color:var(--ds-primary,#006efa)}',
    '.pc-foot{display:flex;justify-content:flex-end;align-items:center}',
    '.pc-empty{color:var(--ds-tone-3,#666);padding:var(--ds-space-3,24px) 0;text-align:center}',
    '.pc-status{padding:var(--ds-space-1,8px) var(--ds-space-3,24px);color:var(--ds-tone-3,#666);font-size:var(--ds-font-size-2,12px);border-top:1px solid var(--ds-tone-7,#eee)}'
  ].join('\n');

  var root, layer, bar, panel, listEl, statusEl, countBtn, hint, pop;
  var on = false, adding = false, scope = 'here', showResolved = false, activeId = null;

  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function setStatus(t) { if (statusEl) statusEl.textContent = t; }
  function ago(t) {
    var s = (Date.now() - new Date(t)) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago'; return new Date(t).toLocaleDateString();
  }

  function build() {
    var style = h('style'); style.textContent = css; document.head.appendChild(style);
    root = h('div', 'pc-root'); root.hidden = !on;
    layer = h('div', 'pc-layer');
    bar = h('div', 'pc-bar');
    var addBtn = h('button', 'pc-btn is-primary', '+ Comment');
    addBtn.title = 'Add a comment';
    addBtn.onclick = function () { setAdding(!adding); };
    countBtn = h('button', 'pc-btn', 'Comments');
    countBtn.onclick = function () { panel.classList.toggle('is-open'); };
    var hideBtn = h('button', 'pc-btn', 'Hide (C)'); hideBtn.onclick = function () { setOn(false); };
    bar.append(addBtn, countBtn, hideBtn);

    panel = h('aside', 'pc-panel');
    var head = h('div', 'pc-head'); head.append(h('b', null, 'Comments'));
    var close = h('button', 'pc-close', '\u00d7'); close.title = 'Close'; close.setAttribute('aria-label', 'Close'); close.onclick = function () { panel.classList.remove('is-open'); };
    head.append(close);
    var tabs = h('div', 'pc-tabs');
    [['here', 'This state'], ['all', 'All states']].forEach(function (t) {
      var b = h('button', 'pc-tab' + (t[0] === scope ? ' is-on' : ''), t[1]);
      b.onclick = function () { scope = t[0]; tabs.querySelectorAll('.pc-tab').forEach(function (x) { x.classList.toggle('is-on', x === b); }); render(); };
      tabs.append(b);
    });
    var lab = h('label', 'pc-check'); var cb = h('input'); cb.type = 'checkbox';
    cb.onchange = function () { showResolved = cb.checked; render(); };
    lab.append(cb, document.createTextNode('Resolved'));
    tabs.append(lab);
    listEl = h('div', 'pc-list');
    statusEl = h('div', 'pc-status', ENDPOINT ? 'Synced with Google Sheet' : 'Demo mode: saved in this browser only');
    var bigAdd = h('button', 'pc-btn is-primary pc-add', '+ Add comment');
    bigAdd.onclick = function () { panel.classList.remove('is-open'); setAdding(true); };
    panel.append(head, bigAdd, tabs, listEl, statusEl);

    root.append(layer, bar, panel);
    document.body.appendChild(root);
  }

  function visible() {
    return all.filter(function (c) { return (showResolved || !c.resolved) && (scope === 'all' || here(c)); })
      .sort(function (a, b) { return new Date(a.created) - new Date(b.created); });
  }
  function numberOf(c) {
    var same = all.filter(function (x) { return x.page === c.page && x.state === c.state; })
      .sort(function (a, b) { return new Date(a.created) - new Date(b.created); });
    return same.indexOf(c) + 1;
  }

  function render() {
    if (!root) return;
    var open = all.filter(function (c) { return here(c) && !c.resolved; }).length;
    countBtn.textContent = 'Comments' + (open ? ' · ' + open : '');
    listEl.innerHTML = '';
    var list = visible();
    if (!list.length) listEl.append(h('div', 'pc-empty', scope === 'here' ? 'No comments on this state yet. Press C to add one.' : 'No comments yet.'));
    list.forEach(function (c) {
      var item = h('div', 'pc-item' + (c.resolved ? ' is-resolved' : ''));
      var meta = h('div', 'pc-meta');
      meta.append(h('b', null, c.author || 'Anonymous'), h('span', null, ago(c.created)));
      item.append(meta);
      if (scope === 'all') item.append(h('div', 'pc-state', c.page + (c.state ? '?' + c.state : '')));
      item.append(h('div', 'pc-text', c.text));
      var foot = h('div', 'pc-foot');
      var res = h('button', 'pc-btn is-link', c.resolved ? 'Reopen' : 'Resolve');
      res.onclick = function (e) { e.stopPropagation(); setResolved(c, !c.resolved); };
      foot.append(res);
      item.append(foot);
      item.onclick = function () { here(c) ? focus(c.id) : (location.href = linkTo(c)); };
      listEl.append(item);
    });
    place();
  }

  function place() {
    if (!layer || !on) return;
    layer.innerHTML = '';
    all.forEach(function (c) {
      if (!here(c) || (c.resolved && !showResolved)) return;
      var p = pointOf(c); if (!p) return;
      var pin = h('button', 'pc-pin' + (c.resolved ? ' is-resolved' : '') + (c.id === activeId ? ' is-active' : ''));
      pin.style.left = p.x + 'px'; pin.style.top = p.y + 'px';
      pin.title = (c.author || 'Anonymous') + ': ' + c.text;
      pin.onclick = function () { panel.classList.add('is-open'); scope = 'here'; focus(c.id); };
      layer.append(pin);
    });
  }

  function focus(id) {
    activeId = id;
    var c = all.filter(function (x) { return x.id === id; })[0];
    if (c) { try { var el = document.querySelector(c.path); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
    place();
    setTimeout(place, 400);
  }

  /* ---------- show / hide everything ---------- */
  function setOn(val) {
    on = val;
    if (!on) { setAdding(false); panel.classList.remove('is-open'); }
    root.hidden = !on;
    render();
  }

  /* ---------- adding ---------- */
  function setAdding(on) {
    adding = on; closePop();
    document.documentElement.classList.toggle('pc-adding', on);
    if (on && !hint) { hint = h('div', 'pc-hint', 'Click anywhere to comment · Esc to cancel'); root.append(hint); }
    if (!on && hint) { hint.remove(); hint = null; }
  }

  document.addEventListener('click', function (e) {
    if (!adding || e.target.closest('.pc-root')) return;
    e.preventDefault(); e.stopPropagation();
    var el = e.target, r = el.getBoundingClientRect();
    var draft = { path: pathOf(el), fx: r.width ? (e.clientX - r.left) / r.width : 0, fy: r.height ? (e.clientY - r.top) / r.height : 0 };
    setAdding(false);
    openPop(e.clientX, e.clientY, draft);
  }, true);

  function openPop(x, y, draft) {
    closePop();
    pop = h('div', 'pc-pop');
    var name = h('input'); name.placeholder = 'Your name'; name.value = localStorage.getItem('pc-name') || '';
    var text = h('textarea'); text.rows = 3; text.placeholder = 'Add a comment';
    var actions = h('div', 'pc-pop-actions');
    var cancel = h('button', 'pc-btn', 'Cancel'); cancel.onclick = closePop;
    var post = h('button', 'pc-btn is-primary', 'Post');
    post.onclick = function () {
      if (!text.value.trim()) { text.focus(); return; }
      localStorage.setItem('pc-name', name.value.trim());
      add({ author: name.value.trim(), text: text.value.trim(), path: draft.path, fx: draft.fx, fy: draft.fy });
      closePop();
    };
    text.onkeydown = function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) post.onclick(); };
    actions.append(cancel, post);
    pop.append(name, text, actions);
    root.append(pop);
    pop.style.left = Math.min(x + 12, innerWidth - 316) + 'px';
    pop.style.top = Math.min(y + 12, innerHeight - pop.offsetHeight - 16) + 'px';
    (name.value ? text : name).focus();
  }
  function closePop() { if (pop) { pop.remove(); pop = null; } }

  function add(fields) {
    var c = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      project: PROJECT, page: pageName(), state: stateKey(),
      path: fields.path, fx: +fields.fx.toFixed(4), fy: +fields.fy.toFixed(4),
      author: fields.author, text: fields.text, created: new Date().toISOString(), resolved: false
    };
    all.push(c); activeId = c.id; render();
    setStatus('Saving…');
    store.send({ action: 'add', comment: c }).then(function () { setStatus(ENDPOINT ? 'Saved to Google Sheet' : 'Saved in this browser'); }, function () { setStatus('Could not save. Check the endpoint.'); });
  }
  function setResolved(c, val) {
    c.resolved = val; render();
    store.send({ action: 'update', id: c.id, fields: { resolved: val } }).catch(function () { setStatus('Could not save.'); });
  }

  /* ---------- keys, layout changes, start ---------- */
  addEventListener('keydown', function (e) { // capture: runs before the prototype's own key handlers
    var t = e.target, typing = t && (t.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(t.tagName));
    if (e.key === 'Escape') {
      if (adding || pop) { e.stopImmediatePropagation(); setAdding(false); closePop(); } // don't let Esc also close the prototype's own panels
    }
    else if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'c' || e.key === 'C')) { e.preventDefault(); setOn(!on); }
  }, true);
  addEventListener('scroll', place, true);
  addEventListener('resize', place);
  addEventListener('popstate', render);
  var lastState = null;
  setInterval(function () {                        // follows layout changes and in-page state changes (replaceState)
    var s = pageName() + '?' + stateKey();
    if (s !== lastState) { lastState = s; render(); } else place();
  }, 600);
  if (ENDPOINT) setInterval(refresh, 30000);       // picks up other reviewers' comments

  function start() {
    build();
    refresh().then(function () {
      var m = location.hash.match(/pc=([\w]+)/);
      if (m) { setOn(true); panel.classList.add('is-open'); focus(m[1]); } // a comment link turns comments on
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
