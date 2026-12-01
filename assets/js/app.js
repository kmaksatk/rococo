/* RoCoCo project page. No dependencies.
   Every example is ONE video file (an atlas of all its panels); each panel is a canvas that draws its tile(s) of the current frame.
   That keeps the methods frame-synchronised and lets one panel mix its two modalities (video | 3D motion) with a divider. */
(function () {
  'use strict';
  var D = window.ROCOCO, EX = {};
  D.examples.forEach(function (e) { EX[e.id] = e; });
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var MODES = [['video', 'Video'], ['motion', '3D motion'], ['wipe', 'Together']];
  var IC = {
    play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" fill="currentColor"/></svg>',
    knob: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M7 5 3 9l4 4M11 5l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ------------------------------------------------------------ one stage = one player */
  function Stage(root, ids, opt) {
    var S = this; opt = opt || {};
    S.root = root; S.ids = ids; S.mode = 'wipe'; S.split = 0.5; S.rate = 1; S.want = !reduced; S.visible = false;
    S.vids = {}; S.imgs = {}; S.mark = null; S.listeners = [];
    S.panelsEl = root.querySelector('[data-panels]'); S.promptEl = root.querySelector('[data-prompt]');
    S.modesEl = root.querySelector('[data-modes]'); S.trEl = root.querySelector('[data-transport]');
    S.noteEl = root.querySelector('[data-note]');
    S.buildTransport(); S.buildModes();
    S.show(opt.first || ids[0]);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        S.visible = en[0].isIntersecting;
        if (S.visible) { S.load(); if (S.want) S.play(true); } else S.pause(true);
      }, { rootMargin: '200px 0px' }).observe(root);
    } else { S.visible = true; S.load(); }
  }
  Stage.prototype.buildModes = function () {
    var S = this; if (!S.modesEl) return;
    MODES.forEach(function (m) {
      var b = el('button', '', m[1]); b.type = 'button'; b.dataset.mode = m[0]; b.setAttribute('aria-pressed', m[0] === S.mode);
      b.onclick = function () { S.setMode(m[0]); };
      S.modesEl.appendChild(b);
    });
  };
  Stage.prototype.setMode = function (m) {
    this.mode = m;
    if (this.modesEl) [].forEach.call(this.modesEl.children, function (b) { b.setAttribute('aria-pressed', b.dataset.mode === m); });
    this.layout(); this.draw();
  };
  Stage.prototype.buildTransport = function () {
    var S = this, t = S.trEl;
    S.pp = el('button', 'pp', IC.pause); S.pp.type = 'button'; S.pp.setAttribute('aria-label', 'Pause');
    S.pp.onclick = function () { if (S.playing()) { S.want = false; S.pause(); } else { S.want = true; S.clearMark(); S.frameWanted = null; S.play(); } };
    var tr = el('div', 'track');
    S.range = el('input'); S.range.type = 'range'; S.range.min = 0; S.range.max = 80; S.range.step = 1; S.range.value = 0;
    S.range.id = S.root.id + '-t'; S.range.setAttribute('aria-label', 'Frame');
    S.range.oninput = function () { S.want = false; S.pause(); S.clearMark(); S.seek(+S.range.value); };
    tr.appendChild(S.range); S.track = tr;
    S.clock = el('span', 'clock mono', 'frame 0 / 80');
    S.speed = el('button', 'speed mono', '1×'); S.speed.type = 'button'; S.speed.setAttribute('aria-label', 'Playback speed');
    S.speed.onclick = function () { S.rate = S.rate === 1 ? 0.5 : S.rate === 0.5 ? 0.25 : 1; S.speed.textContent = S.rate + '×'; if (S.vid) S.vid.playbackRate = S.rate; };
    t.appendChild(S.pp); t.appendChild(tr); t.appendChild(S.clock); t.appendChild(S.speed);
  };
  Stage.prototype.video = function (id) {
    var S = this, v = S.vids[id];
    if (!v) {
      v = document.createElement('video'); v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'none';
      v.style.cssText = 'position:absolute;width:2px;height:2px;opacity:0;pointer-events:none';
      v.dataset.src = EX[id].src; S.root.appendChild(v); S.vids[id] = v;
      var tick = function () { if (S.vid === v) { S.draw(); S.sync(); } };
      v.addEventListener('seeked', tick); v.addEventListener('loadeddata', tick);
      v.addEventListener('play', function () { if (S.vid === v) S.loop(); S.ui(); }); v.addEventListener('pause', function () { S.ui(); });
    }
    return v;
  };
  Stage.prototype.load = function () {
    var v = this.vid; if (v && !v.src) { v.src = v.dataset.src; v.preload = 'auto'; v.load(); }
  };
  Stage.prototype.playing = function () { return this.vid && !this.vid.paused; };
  Stage.prototype.play = function (auto) {
    var S = this; if (!S.vid) return; S.load(); S.vid.playbackRate = S.rate;
    var p = S.vid.play(); if (p && p.catch) p.catch(function () {});
  };
  Stage.prototype.pause = function () { if (this.vid) this.vid.pause(); };
  Stage.prototype.seek = function (f) {
    var S = this; S.load(); S.frameWanted = f;
    var v = S.vid, set = function () { if (S.vid === v && S.frameWanted === f) { try { v.currentTime = (f + 0.5) / S.ex.fps; } catch (e) {} } };
    if (v) { if (v.readyState >= 1) set(); else v.addEventListener('loadedmetadata', set, { once: true }); }
    S.sync(f);
  };
  Stage.prototype.frame = function () {
    var v = this.vid; if (!v || !v.readyState) return this.frameWanted || 0;
    if (v.paused && this.frameWanted != null) return this.frameWanted;
    return Math.max(0, Math.min(this.ex.frames - 1, Math.floor(v.currentTime * this.ex.fps + 0.01)));
  };
  Stage.prototype.time = function () { var v = this.vid; return v && v.readyState ? v.currentTime : (this.frameWanted || 0) / 16; };
  Stage.prototype.sync = function (f) {
    if (f == null) f = this.frame();
    if (document.activeElement !== this.range || this.playing()) this.range.value = f;
    this.clock.textContent = 'frame ' + f + ' / ' + (this.ex.frames - 1);
    for (var i = 0; i < this.listeners.length; i++) this.listeners[i](this);
  };
  Stage.prototype.ui = function () {
    var on = this.playing(); this.pp.innerHTML = on ? IC.pause : IC.play; this.pp.setAttribute('aria-label', on ? 'Pause' : 'Play');
  };
  Stage.prototype.loop = function () {
    var S = this, v = S.vid;
    function step() {
      if (S.vid !== v || v.paused) return;
      S.draw(); S.sync();
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step); else requestAnimationFrame(step);
    }
    step();
  };
  /* switch example; keepTime = stay on the same frame (role swap) */
  Stage.prototype.show = function (id, keepTime) {
    var S = this, old = S.vid, t = old && old.readyState ? old.currentTime : 0, was = S.playing();
    S.ex = EX[id]; S.vid = S.video(id); S.clearMark(); S.frameWanted = null;
    if (old && old !== S.vid) old.pause();
    if (!S.imgs[id]) { var im = new Image(); im.onload = function () { if (S.ex.id === id) S.draw(); }; im.src = S.ex.poster; S.imgs[id] = im; }
    S.buildPanels(); S.buildPrompt();
    S.range.max = S.ex.frames - 1;
    if (S.visible) {
      S.load();
      var go = function () { if (S.frameWanted == null) { try { S.vid.currentTime = keepTime ? t : 0; } catch (e) {} } if (S.want || was) S.play(); };
      if (S.vid.readyState >= 1) go(); else S.vid.addEventListener('loadedmetadata', go, { once: true });
    }
    S.draw(); S.sync(0);
    if (S.onshow) S.onshow(S.ex);
  };
  /* same layout, other sample (role swap): the old video keeps playing until the new one can show the same moment */
  Stage.prototype.swapTo = function (id, done) {
    var S = this, ex = EX[id], nv = S.video(id), old = S.vid;
    if (!ex || nv === old) return;
    var tok = S.swapTok = (S.swapTok || 0) + 1;
    if (!nv.src) { nv.src = nv.dataset.src; nv.preload = 'auto'; nv.load(); }
    var fin = function () {
      if (tok !== S.swapTok) return;
      S.ex = ex; S.vid = nv; S.frameWanted = null; S.clearMark();
      S.views.forEach(function (o, i) { o.col = ex.cols[i]; });
      if (old && old !== nv) old.pause();
      S.draw(); S.sync(); if (S.want && S.visible) S.play(); S.ui();
      if (done) done();
    };
    var ready = function () {
      if (tok !== S.swapTok) return;
      var t = old && old.readyState ? old.currentTime : 0;
      if (Math.abs(nv.currentTime - t) < 0.02) return fin();
      nv.addEventListener('seeked', fin, { once: true });
      try { nv.currentTime = t; } catch (e) { fin(); }
    };
    if (nv.readyState >= 2) ready(); else nv.addEventListener('canplay', ready, { once: true });
  };
  Stage.prototype.preload = function (id) { var v = this.video(id); if (!v.src) { v.src = v.dataset.src; v.preload = 'auto'; v.load(); } };
  Stage.prototype.buildPanels = function () {
    var S = this, ex = S.ex; S.panelsEl.innerHTML = ''; S.views = [];
    var both = ex.cols.some(function (c) { return c.v && c.m; });
    S.hasModes = both; if (S.modesEl) S.modesEl.hidden = !both;
    S.panelsEl.style.setProperty('--n', ex.cols.length);
    var io = ex.cols.some(function (c) { return c.key === 'input' || c.key === 'given'; });
    S.panelsEl.classList.toggle('io', io);
    S.panelsEl.classList.toggle('io4', io && ex.cols.length > 3);
    S.panelsEl.classList.toggle('many', ex.cols.length > 3 && !io);
    S.panelsEl.classList.toggle('solo', ex.cols.length === 1 && !S.root.classList.contains('one'));
    ex.cols.forEach(function (c) {
      var p = el('div', 'panel' + (c.name === 'RoCoCo' ? ' ours' : '') + (c.key === 'input' || c.key === 'given' ? ' in' : ''));
      var name = c.name === 'RoCoCo' ? '<b><span class="mark"><b class="ro">Ro</b><b class="c1">Co</b><b class="c2">Co</b></span></b>' : '<b>' + esc(c.name) + '</b>';
      p.appendChild(el('header', '', name + '<span>' + esc(c.note || '') + '</span>'));
      var view = el('div', 'view'), cv = document.createElement('canvas');
      cv.width = ex.tile[0]; cv.height = ex.tile[1]; view.appendChild(cv);
      var o = { col: c, view: view, cv: cv, ctx: cv.getContext('2d') };
      o.ctx.imageSmoothingQuality = 'high';
      if (c.v && c.m) {
        o.div = el('div', 'divider'); o.knob = el('button', 'knob', IC.knob); o.knob.type = 'button';
        o.knob.setAttribute('role', 'slider'); o.knob.setAttribute('aria-label', 'Divider between video and 3D motion'); o.knob.setAttribute('aria-valuemin', 0); o.knob.setAttribute('aria-valuemax', 100);
        o.tl = el('span', 'tag l mono', 'Video'); o.tr = el('span', 'tag r mono', '3D motion');
        view.appendChild(o.div); view.appendChild(o.knob); view.appendChild(o.tl); view.appendChild(o.tr);
        S.drag(o);
      } else {
        o.tl = el('span', 'tag l mono', c.v ? 'Video' : '3D motion'); view.appendChild(o.tl);
      }
      p.appendChild(view); S.panelsEl.appendChild(p); S.views.push(o);
    });
    S.layout();
  };
  Stage.prototype.drag = function (o) {
    var S = this;
    function at(e) { var r = o.view.getBoundingClientRect(); S.split = Math.max(0.02, Math.min(0.98, (e.clientX - r.left) / r.width)); S.layout(); S.draw(); }
    o.view.addEventListener('pointerdown', function (e) {
      if (S.mode !== 'wipe' || (e.target.closest && e.target.closest('.tools'))) return;
      o.view.setPointerCapture(e.pointerId); o.dragging = true; at(e);
    });
    o.view.addEventListener('pointermove', function (e) { if (o.dragging) at(e); });
    ['pointerup', 'pointercancel'].forEach(function (k) { o.view.addEventListener(k, function () { o.dragging = false; }); });
    o.knob.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { S.split = Math.max(0.02, Math.min(0.98, S.split + (e.key === 'ArrowLeft' ? -0.04 : 0.04))); S.layout(); S.draw(); e.preventDefault(); }
    });
  };
  Stage.prototype.layout = function () {
    var S = this;
    (S.views || []).forEach(function (o) {
      if (!o.div) return;
      var w = S.mode === 'wipe';
      o.div.hidden = o.knob.hidden = !w; o.view.classList.toggle('wipe', w);
      o.div.style.left = o.knob.style.left = (S.split * 100) + '%'; o.knob.setAttribute('aria-valuenow', Math.round(S.split * 100));
      o.tr.hidden = !(w || S.mode === 'motion');
      o.tl.hidden = S.mode === 'motion';
    });
  };
  Stage.prototype.draw = function () {
    var S = this, ex = S.ex, v = S.vid, src = (v && v.readyState >= 2) ? v : S.imgs[ex.id];
    if (!src || (src.tagName === 'IMG' && !src.complete) || !S.views) return;
    var tw = ex.tile[0], th = ex.tile[1];
    S.views.forEach(function (o) {
      var c = o.col, g = o.ctx;
      function tile(p, x0, x1) { x0 = x0 || 0; x1 = x1 == null ? tw : x1; if (x1 > x0) g.drawImage(src, p[0] + x0, p[1], x1 - x0, th, x0, 0, x1 - x0, th); }
      if (c.v && c.m) {
        if (S.mode === 'video') tile(c.v);
        else if (S.mode === 'motion') tile(c.m);
        else { var s = Math.round(S.split * tw); tile(c.v, 0, s); tile(c.m, s, tw); }
      } else tile(c.v || c.m);
    });
  };
  Stage.prototype.buildPrompt = function () {
    var S = this, ex = S.ex, P = S.promptEl; if (!P) return;
    var main;
    if (ex.rich) main = ex.rich.map(function (r) { return r[1] ? '<span class="' + (r[1] === 'P1' ? 't1' : 't2') + '">' + esc(r[0]) + '</span>' : esc(r[0]); }).join('');
    else main = esc(ex.prompt || '');
    var multi = ex.cols.length > 1 && ex.group !== 'tasks' && ex.group !== 'robot';
    var h = '<div><span class="mono k">Interaction caption' + (multi ? ' · given to every method' : '') + '</span><p class="main">“' + main + '”</p></div>';
    if (ex.p1 && ex.cols.some(function (c) { return c.name === 'RoCoCo'; }))
      h += '<div><span class="mono k">Per-person captions' + (multi ? ' · RoCoCo only' : '') + '</span><ul class="roles-list"><li><span class="dot p1"></span><span>' + esc(ex.p1) + '</span></li><li><span class="dot p2"></span><span>' + esc(ex.p2) + '</span></li></ul></div>';
    P.innerHTML = h;
  };
  Stage.prototype.buildPins = function () {
    var S = this, ex = S.ex;
    [].slice.call(S.track.querySelectorAll('.pin')).forEach(function (n) { n.remove(); });
    (ex.marks || []).forEach(function (m) {
      var col = ex.cols.filter(function (c) { return c.key === m.col; })[0]; if (!col) return;
      var b = el('button', 'pin mono', esc(m.label)); b.type = 'button';
      b.style.left = 'calc(8px + (100% - 16px) * ' + (m.frame / (ex.frames - 1)) + ')';
      b.title = col.name + ', frame ' + m.frame + ': ' + m.label;
      b.onclick = function () { S.want = false; S.pause(); S.setMode(m.row === 'v' ? 'video' : 'motion'); S.seek(m.frame); S.showMark(m); };
      S.track.appendChild(b);
    });
    if (S.noteEl) {
      S.noteEl.hidden = !(ex.marks && ex.marks.length);
      S.noteEl.textContent = 'Red pins on the timeline jump to a failure of a baseline that the paper marks in its figure for this example.';
    }
  };
  Stage.prototype.clearMark = function () {
    (this.views || []).forEach(function (o) { o.view.classList.remove('flagged'); [].slice.call(o.view.querySelectorAll('.ring,.flag')).forEach(function (n) { n.remove(); }); });
  };
  Stage.prototype.showMark = function (m) {
    var S = this; S.clearMark();
    S.views.forEach(function (o) {
      if (o.col.key !== m.col) return;
      if (m.x != null) {
        var r = el('div', 'ring'), w = m.r * 100;
        r.style.cssText = 'left:' + (m.x * 100 - w / 2) + '%;top:' + (m.y * 100) + '%;width:' + w + '%;aspect-ratio:1;margin-top:-' + (w / 2) + '%';
        o.view.appendChild(r);
      } else o.view.classList.add('flagged');
      o.view.appendChild(el('span', 'flag mono', esc(m.label)));
    });
  };

  /* ------------------------------------------------------------ stages: <div data-stage data-groups="id,ood"> or data-ids="a,b" */
  var NOTES = {
    'task-v2m': 'Video-to-motion. The input video is generated by Wan2.2. PromptHMR, CoMotion and Human3R are pose estimators.',
    'task-m2v': 'Motion-to-video. The given motion is generated by Interact2Ar. Wan2.2-Fun receives it as a 2D skeleton video, RoCoCo as 3D motion tokens.'
  };
  var GROUP = { id: 'In-distribution', ood: 'Out-of-distribution' };
  [].forEach.call(document.querySelectorAll('[data-stage]'), function (root) {
    if (root.hasAttribute('data-roles')) return;
    var groups = (root.dataset.groups || '').split(',').filter(Boolean), ids = (root.dataset.ids || '').split(',').filter(Boolean);
    if (!ids.length) ids = D.examples.filter(function (e) { return groups.indexOf(e.group) >= 0; }).map(function (e) { return e.id; });
    var st = new Stage(root, ids, { first: root.dataset.first || ids[0] }), box = root.querySelector('[data-chips]'), note = root.querySelector('[data-note]');
    function pick(id) {
      if (st.ex.id !== id) st.show(id);
      if (note) { note.hidden = !NOTES[id]; note.textContent = NOTES[id] || ''; }
      if (!box || ids.length < 2) return;
      box.innerHTML = '';
      var last = null, row = box;
      box.classList.toggle('rows', groups.length > 1);
      ids.forEach(function (k) {
        if (groups.length > 1 && EX[k].group !== last) { last = EX[k].group; row = el('div', 'chiprow'); box.appendChild(row); row.appendChild(el('span', 'grp', esc(GROUP[last] || last))); }
        var b = el('button', '', esc(EX[k].title)); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', k === id);
        b.onclick = function () { pick(k); }; row.appendChild(b);
      });
    }
    pick(st.ex.id);
  });

  // role swap: sets of two examples, <set>-initial and <set>-swapped
  var roles = document.getElementById('st-roles');
  if (roles) (function () {
    var rids = D.examples.filter(function (e) { return e.group === 'roles'; }).map(function (e) { return e.id; });
    var sets = rids.filter(function (k) { return /-initial$/.test(k); }).map(function (k) { return k.replace(/-initial$/, ''); });
    var cur = sets[0], on = false;
    var rs = new Stage(roles, rids, { first: cur + '-initial' });
    var sw = roles.querySelector('[data-swap]'), rbox = roles.querySelector('[data-chips]'), cap = roles.querySelector('[data-cap]');
    var fill = function (anim) {
      var ex = rs.ex, ls = ex.left_slot || 'p2', rsl = ls === 'p1' ? 'p2' : 'p1';
      [['left', ls], ['right', rsl]].forEach(function (x) {
        var card = roles.querySelector('[data-side="' + x[0] + '"]'), g = x[1] === 'p1';
        card.className = 'rolecard ' + (g ? 'g' : 'b');
        card.querySelector('.who').textContent = 'Person on the ' + x[0] + ' · ' + (g ? 'green' : 'blue');
        var p = card.querySelector('p'); p.textContent = '“' + ex[x[1]] + '”';
        if (anim) { p.classList.remove('flip'); void p.offsetWidth; p.classList.add('flip'); }
      });
      if (cap) cap.textContent = '“' + ex.prompt + '”';
      var rn = roles.querySelector('.stage-note'); if (rn) rn.hidden = ex.cols.length < 2;
      rbox.innerHTML = '';
      if (sets.length > 1) sets.forEach(function (k) {
        var b = el('button', '', esc(EX[k + '-initial'].title)); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', k === cur);
        b.onclick = function () { cur = k; rs.show(cur + (on ? '-swapped' : '-initial')); fill(false); partner(); }; rbox.appendChild(b);
      });
    };
    /* fetch the other order of the current example ahead of the click, once the section is near the screen */
    var near = false, partner = function () { if (near) rs.preload(cur + (on ? '-initial' : '-swapped')); };
    if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { if (en[0].isIntersecting) { near = true; partner(); } }, { rootMargin: '300px 0px' }).observe(roles);
    else near = true;
    fill(false);
    sw.onclick = function () {
      on = !on; sw.setAttribute('aria-pressed', on);
      var id = cur + (on ? '-swapped' : '-initial'), same = EX[id].cols.length === rs.ex.cols.length;
      if (same) rs.swapTo(id, function () { fill(true); partner(); }); else { rs.show(id, true); fill(true); }
    };
  })();
  window.ROCOCO_STAGE = Stage; window.ROCOCO_EX = EX;

  /* ------------------------------------------------------------ inference pipeline at the top */
  var pipe = document.getElementById('pipe');
  if (pipe) (function () {
    var ps = new Stage(pipe, ['hero']), pv = pipe.querySelector('[data-pv]'), pm = pipe.querySelector('[data-pm]');
    ps.draw = function () {
      var ex = this.ex, v = this.vid, src = (v && v.readyState >= 2) ? v : this.imgs[ex.id];
      if (!src || (src.tagName === 'IMG' && !src.complete)) return;
      var c = ex.cols[0], tw = ex.tile[0], th = ex.tile[1];
      pv.getContext('2d').drawImage(src, c.v[0], c.v[1], tw, th, 0, 0, pv.width, pv.height);
      pm.getContext('2d').drawImage(src, c.m[0], c.m[1], tw, th, 0, 0, pm.width, pm.height);
    };
    var frameFig = pipe.querySelector('[data-frame]'), poseFig = pipe.querySelector('[data-pose]'), llm = pipe.querySelector('.pllm'), capCard = pipe.querySelector('.pcap');
    var cards = [].slice.call(pipe.querySelectorAll('.pcard')), pins = [].slice.call(pipe.querySelectorAll('.ppin'));
    cards.forEach(function (c) { var t = c.querySelector('p'); t.dataset.full = t.textContent; });
    var pRun = 0, pdone = false;
    var pWait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    /* the resting state of step k, no motion */
    var pset = function (k) {
      pipe.classList.add('anim');
      [].forEach.call(pipe.querySelectorAll('[data-at]'), function (n) { n.classList.toggle('off', +n.dataset.at > k); });
      cards.forEach(function (c) { c.classList.toggle('assigned', k >= 4); var t = c.querySelector('p'); t.textContent = t.dataset.full; });
      pins.forEach(function (n) { n.classList.toggle('on', k >= 4); });
      [frameFig, poseFig, llm, capCard].forEach(function (n) { n.classList.remove('scan', 'reveal', 'busy', 'send'); });
      [].slice.call(pipe.querySelectorAll('.pghost')).forEach(function (n) { n.remove(); });
      [].forEach.call(pipe.querySelectorAll('[data-go]'), function (b) { b.classList.toggle('on', +b.dataset.go === k); b.classList.toggle('done', +b.dataset.go < k); });
    };
    var pType = function (card, me) {
      var t = card.querySelector('p'), full = t.dataset.full, n = 0;
      return new Promise(function (res) {
        (function tick() { if (me !== pRun) return res(); n = Math.min(full.length, n + 3); t.textContent = full.slice(0, n); if (n < full.length) setTimeout(tick, 22); else res(); })();
      });
    };
    var pDrag = function (card, pin, me) {
      return new Promise(function (res) {
        if (me !== pRun || !card.animate) { pin.classList.add('on'); card.classList.add('assigned'); return res(); }
        var r = card.getBoundingClientRect(), pr = pipe.getBoundingClientRect(), t = pin.getBoundingClientRect();
        var g = card.cloneNode(true); g.className = 'pcard pghost';
        g.style.cssText = 'left:' + (r.left - pr.left) + 'px;top:' + (r.top - pr.top) + 'px;width:' + r.width + 'px';
        g.appendChild(el('span', 'pcursor', '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2l11 9-5 .6 3 5.4-2 1-3-5.5L4 16z" fill="#131729" stroke="#fff" stroke-width="1.2"/></svg>'));
        pipe.appendChild(g); card.classList.add('lifted');
        var dx = t.left + t.width / 2 - (r.left + r.width / 2), dy = t.top + t.height / 2 - (r.top + r.height / 2);
        var a = g.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: 'translate(0,-8px) scale(1.03)', offset: 0.18 },
          { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(0.28)' }], { duration: 1300, easing: 'cubic-bezier(.5,0,.2,1)' });
        a.onfinish = a.oncancel = function () { g.remove(); card.classList.remove('lifted'); if (me === pRun) { pin.classList.add('on'); card.classList.add('assigned'); } res(); };
      });
    };
    var prun = async function () {
      var me = ++pRun;
      pset(1); await pWait(1100); if (me !== pRun) return;
      // 2: the poses are estimated from the image
      pset(2); frameFig.classList.add('scan'); poseFig.classList.add('reveal'); await pWait(1700); if (me !== pRun) return;
      // 3: the LLM reads the caption and writes one caption per person
      pset(3); cards.forEach(function (c) { c.querySelector('p').textContent = ''; c.classList.add('off'); });
      capCard.classList.add('send'); llm.classList.add('busy'); await pWait(1000); if (me !== pRun) return;
      cards.forEach(function (c) { c.classList.remove('off'); });
      await Promise.all(cards.map(function (c) { return pType(c, me); })); if (me !== pRun) return;
      llm.classList.remove('busy'); capCard.classList.remove('send'); await pWait(700); if (me !== pRun) return;
      // 4: each caption is dragged onto its person
      [].forEach.call(pipe.querySelectorAll('[data-go]'), function (b) { b.classList.toggle('on', +b.dataset.go === 4); b.classList.toggle('done', +b.dataset.go < 4); });
      await pDrag(cards[0], pins[0], me); if (me !== pRun) return; await pWait(250);
      await pDrag(cards[1], pins[1], me); if (me !== pRun) return; await pWait(800); if (me !== pRun) return;
      // 5: outputs
      pset(5); try { ps.vid.currentTime = 0; } catch (e) {} ps.draw();
    };
    [].forEach.call(pipe.querySelectorAll('[data-go]'), function (b) { b.onclick = function () { pdone = true; pRun++; pset(+b.dataset.go); }; });
    pipe.querySelector('[data-replay]').onclick = function () { pdone = true; prun(); };
    if (reduced || !('IntersectionObserver' in window)) pset(5);
    else new IntersectionObserver(function (en) { if (en[0].isIntersecting && !pdone) { pdone = true; prun(); } }, { threshold: 0.25 }).observe(pipe);
  })();

  /* ------------------------------------------------------------ method diagram */
  var dg = document.getElementById('dg');
  if (dg) (function () {
    var ST = window.ROCOCO_STEPS, cur = 1, auto = !reduced, timer = null, seen = false;
    var btns = document.querySelectorAll('.step'), nEl = document.getElementById('dg-n'), hEl = document.getElementById('dg-h'), pEl = document.getElementById('dg-p');
    var autoBtn = document.getElementById('dg-auto'), swapBtn = document.getElementById('dg-swap');
    var setStep = function (k) {
      cur = k; dg.classList.add('stepping');
      [].forEach.call(dg.querySelectorAll('[data-s]'), function (g) { var s = +g.dataset.s; g.classList.toggle('later', s > k); g.classList.toggle('now', s === k); });
      [].forEach.call(btns, function (b) { b.setAttribute('aria-selected', +b.dataset.step === k); });
      nEl.textContent = k; hEl.textContent = ST[k - 1].h; pEl.textContent = ST[k - 1].p; swapBtn.hidden = k !== 4;
    };
    var run = function () {
      clearInterval(timer);
      if (auto && seen) timer = setInterval(function () { setStep(cur % ST.length + 1); }, 5200);
      autoBtn.setAttribute('aria-pressed', auto); autoBtn.querySelector('span').textContent = auto ? 'Auto-play on' : 'Auto-play off';
    };
    [].forEach.call(btns, function (b) { b.onclick = function () { auto = false; setStep(+b.dataset.step); run(); }; });
    autoBtn.onclick = function () { auto = !auto; run(); };
    swapBtn.onclick = function () { auto = false; run(); dg.classList.toggle('swapped'); swapBtn.textContent = dg.classList.contains('swapped') ? 'Swap back' : 'Swap the captions'; };
    if ('IntersectionObserver' in window && !reduced) {
      new IntersectionObserver(function (en) {
        seen = en[0].isIntersecting;
        if (seen && !dg.classList.contains('stepping')) setStep(1);
        run();
      }, { threshold: 0.35 }).observe(dg);
    }
  })();

  /* ------------------------------------------------------------ small things */
  var cb = document.getElementById('copy-bib');
  if (cb) cb.onclick = function () {
    var t = document.getElementById('bib').textContent, msg = document.getElementById('copy-msg');
    var sel = function () { var r = document.createRange(); r.selectNodeContents(document.getElementById('bib')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); msg.textContent = 'Selected. Press Ctrl+C to copy.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { msg.textContent = 'Copied.'; }, sel); else sel();
  };
  [].forEach.call(document.querySelectorAll('[data-placeholder]'), function (a) { a.addEventListener('click', function (e) { e.preventDefault(); }); a.title = 'Link to be added'; });
})();
