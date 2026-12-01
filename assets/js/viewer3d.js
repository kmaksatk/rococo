/* RoCoCo project page: the generated SMPL-X bodies as a live three.js view, locked to the generated video.
   Data = assets/motion/<id>.bin: uint16 positions [41 key frames][2 people][nv][3] in the clip's bounding box (every 2nd frame, interpolated here). */
(function () {
  'use strict';
  var root = document.getElementById('st-3d'); if (!root || !window.THREE || !window.ROCOCO_STAGE) return;
  var T = window.THREE, M = window.ROCOCO.motion, EX = window.ROCOCO_EX, ids = Object.keys(M.clips);
  var view = root.querySelector('[data-v3-view]'), vcan = root.querySelector('[data-v3-video]'), vctx = vcan.getContext('2d');
  var chipsEl = root.querySelector('[data-chips]');
  var renderer, scene, camera, meshes = [], faces = null, clip = null, cache = {}, started = false, spin = false;
  var orbit = { target: new T.Vector3(), r: 5, az: 0, el: 0.2 }, home = null;

  /* the shared transport: a Stage on a detached panel list, drawing only RoCoCo's video tile on our canvas */
  var holder = document.createElement('div'); holder.setAttribute('data-panels', ''); holder.hidden = true; root.appendChild(holder);
  var stage = new window.ROCOCO_STAGE(root, ids);
  stage.draw = function () {
    var ex = this.ex, v = this.vid, src = (v && v.readyState >= 2) ? v : this.imgs[ex.id];
    if (!src || (src.tagName === 'IMG' && !src.complete)) return;
    var c = ex.cols.filter(function (c) { return c.key === 'ours'; })[0];
    vctx.drawImage(src, c.v[0], c.v[1], ex.tile[0], ex.tile[1], 0, 0, vcan.width, vcan.height);
  };
  stage.listeners.push(function () { pose(); });
  stage.buildPins = function () {}; [].slice.call(root.querySelectorAll('.pin')).forEach(function (n) { n.remove(); });

  function init() {
    if (started) return; started = true;
    renderer = new T.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputEncoding = T.sRGBEncoding; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    view.insertBefore(renderer.domElement, view.firstChild);
    scene = new T.Scene(); scene.background = new T.Color(0xffffff); scene.fog = new T.Fog(0xffffff, 9, 16);
    camera = new T.PerspectiveCamera(45, 20 / 11, 0.1, 60);
    scene.add(new T.HemisphereLight(0xffffff, 0xaab2c0, 0.62));
    var sun = new T.DirectionalLight(0xffffff, 0.5); sun.position.set(2.5, 6, 3.5); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); var sc = sun.shadow.camera; sc.left = -4; sc.right = 4; sc.top = 4; sc.bottom = -4; sc.near = 0.5; sc.far = 20;
    scene.add(sun); scene.add(sun.target); scene.userData.sun = sun;
    // checkered floor, 0.5 m squares
    var cv = document.createElement('canvas'); cv.width = cv.height = 64; var g = cv.getContext('2d');
    g.fillStyle = '#e4e6ea'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#c9ccd3'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32);
    var tex = new T.CanvasTexture(cv); tex.encoding = T.sRGBEncoding; tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(24, 24); tex.magFilter = T.NearestFilter;
    var floor = new T.Group(), base = new T.Mesh(new T.PlaneGeometry(24, 24), new T.MeshBasicMaterial({ map: tex }));
    var shade = new T.Mesh(new T.PlaneGeometry(24, 24), new T.ShadowMaterial({ opacity: 0.28 })); shade.position.z = 0.002; shade.receiveShadow = true;
    floor.add(base); floor.add(shade); floor.rotation.x = -Math.PI / 2; scene.add(floor); scene.userData.floor = floor;
    [0x80D19E, 0x7AADEB].forEach(function (col) {
      var m = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ color: col, roughness: 0.62, metalness: 0.0 }));
      m.castShadow = true; m.frustumCulled = false; meshes.push(m); scene.add(m);
    });
    size(); window.addEventListener('resize', size);
    controls();
    fetch(M.faces).then(function (r) { return r.arrayBuffer(); }).then(function (b) { faces = new T.BufferAttribute(new Uint16Array(b), 1); if (clip) load(clip); });
    (function loop() { requestAnimationFrame(loop); if (spin) { orbit.az += 0.004; place(); } renderer.render(scene, camera); })();
  }
  function size() { var r = view.getBoundingClientRect(); if (r.width) { renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); } }
  function place() {
    var o = orbit, ce = Math.cos(o.el);
    camera.position.set(o.target.x + o.r * ce * Math.sin(o.az), o.target.y + o.r * Math.sin(o.el), o.target.z + o.r * ce * Math.cos(o.az));
    camera.lookAt(o.target);
  }
  function reset() {
    var c = M.clips[clip].cam, p = new T.Vector3().fromArray(c.pos), f = new T.Vector3().fromArray(c.fwd), ctr = new T.Vector3().fromArray(M.clips[clip].centre);
    var d = ctr.clone().sub(p).dot(f); orbit.target.copy(p).addScaledVector(f, d);
    var v = p.clone().sub(orbit.target); orbit.r = v.length(); orbit.el = Math.asin(v.y / orbit.r); orbit.az = Math.atan2(v.x, v.z);
    camera.fov = c.fovy; camera.updateProjectionMatrix(); place();
  }
  function controls() {
    var pts = {}, last = null, pinch = 0;
    view.addEventListener('pointerdown', function (e) { if (e.target.closest('.tools')) return; view.setPointerCapture(e.pointerId); pts[e.pointerId] = [e.clientX, e.clientY]; last = [e.clientX, e.clientY]; pinch = 0; setSpin(false); });
    view.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return; pts[e.pointerId] = [e.clientX, e.clientY];
      var k = Object.keys(pts);
      if (k.length === 2) { var a = pts[k[0]], b = pts[k[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; }
      orbit.az -= (e.clientX - last[0]) * 0.008; orbit.el = Math.max(0.02, Math.min(1.5, orbit.el + (e.clientY - last[1]) * 0.006)); last = [e.clientX, e.clientY]; place();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { view.addEventListener(n, function (e) { delete pts[e.pointerId]; pinch = 0; }); });
    view.addEventListener('wheel', function (e) { if (!e.ctrlKey && !e.shiftKey) return; e.preventDefault(); zoom(e.deltaY > 0 ? 1.08 : 0.93); }, { passive: false });
    root.querySelector('[data-v3="reset"]').onclick = function () { setSpin(false); reset(); };
    root.querySelector('[data-v3="top"]').onclick = function () { setSpin(false); orbit.el = 1.5; orbit.r = Math.max(orbit.r, 5); place(); };
    root.querySelector('[data-v3="spin"]').onclick = function () { setSpin(!spin); };
    root.querySelector('[data-v3="in"]').onclick = function () { zoom(0.85); };
    root.querySelector('[data-v3="out"]').onclick = function () { zoom(1.18); };
  }
  function setSpin(v) { spin = v; root.querySelector('[data-v3="spin"]').setAttribute('aria-pressed', v); }
  function zoom(k) { orbit.r = Math.max(1.2, Math.min(12, orbit.r * k)); place(); }

  function load(id) {
    clip = id; var c = M.clips[id];
    if (!started || !faces) return;
    reset();
    scene.userData.floor.position.set(c.centre[0], 0, c.centre[2]);
    var sun = scene.userData.sun; sun.position.set(c.centre[0] + 2.5, 6, c.centre[2] + 3.5); sun.target.position.set(c.centre[0], 0, c.centre[2]);
    var ready = function (q) {
      cache[id] = q; if (clip !== id) return;
      meshes.forEach(function (m) {
        m.geometry.dispose(); m.geometry = new T.BufferGeometry();
        m.geometry.setIndex(faces); m.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(c.nv * 3), 3));
      });
      pose();
    };
    if (cache[id]) ready(cache[id]); else fetch(c.src).then(function (r) { return r.arrayBuffer(); }).then(function (b) { ready(new Uint16Array(b)); });
  }
  function pose() {
    var c = M.clips[clip], q = cache[clip]; if (!c || !q || !started || !meshes[0].geometry.attributes.position) return;
    var f = Math.max(0, Math.min((c.frames - 1) * c.step, stage.time() * 16 - 0.5)) / c.step, k0 = Math.floor(f), k1 = Math.min(c.frames - 1, k0 + 1), a = f - k0;
    var n = c.nv * 3, per = 2 * n, sx = [(c.hi[0] - c.lo[0]) / 65535, (c.hi[1] - c.lo[1]) / 65535, (c.hi[2] - c.lo[2]) / 65535];
    for (var p = 0; p < 2; p++) {
      var pos = meshes[p].geometry.attributes.position, arr = pos.array, o0 = k0 * per + p * n, o1 = k1 * per + p * n;
      if (arr.length !== n) return;
      for (var i = 0; i < n; i++) { var d = i % 3; arr[i] = c.lo[d] + (q[o0 + i] * (1 - a) + q[o1 + i] * a) * sx[d]; }
      pos.needsUpdate = true; meshes[p].geometry.computeVertexNormals();
    }
  }

  function pick(id) {
    chipsEl.innerHTML = '';
    ids.forEach(function (k) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = M.clips[k].title; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', k === id);
      b.onclick = function () { pick(k); }; chipsEl.appendChild(b);
    });
    stage.show(id); load(id);
  }
  pick(ids[1] || ids[0]);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { if (en[0].isIntersecting) { init(); load(clip); } }, { rootMargin: '300px 0px' }).observe(root);
  else { init(); load(clip); }
})();
