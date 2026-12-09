(() => {
  'use strict';
  const canvas = document.querySelector('#trench-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const overlay = document.querySelector('#overlay');
  const button = document.querySelector('#start-button');
  const scoreText = document.querySelector('#distance');
  const livesText = document.querySelector('#lives');
  const stageText = document.querySelector('#stage-label');
  const W = canvas.width, H = canvas.height, keys = new Set();
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  let state, raf = 0, last = 0;

  function freshState() {
    return {
      running: false, time: 0, distance: 0, hull: 3, invincible: 0,
      player: { x: 0, y: 0 }, shots: [], bolts: [], objects: [],
      spawnTimer: 0.8, sections: 0, bossRound: 0, bossActive: false,
      speed: 0.2, shake: 0, flash: 0, best: readBest()
    };
  }
  function readBest() {
    try { return Number(localStorage.getItem('arcade-trench-pilot-best') || 0); }
    catch (_) { return 0; }
  }
  function storeBest(value) {
    try { localStorage.setItem('arcade-trench-pilot-best', String(value)); }
    catch (_) { /* Private browsing can block storage; the run still works. */ }
  }
  state = freshState();

  // An off-axis projection puts the camera slightly above and to one side of the ship.
  // The shifting vanishing point makes the floor and right wall read as angled planes.
  function project(x, y, z) {
    const p = 0.11 + z * 0.96;
    const depth = 1 - z;
    return {
      x: W * 0.5 + x * 282 * p - depth * 64,
      y: H * 0.47 + y * 191 * p + 18 * p + depth * 54,
      p
    };
  }
  function poly(points, fill, stroke, width = 1) {
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }
  function line(a, b, color, width = 1) {
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }
  function extrudedPanel(points, depth, front, side, stroke = '#f5ffff', width = 1.5) {
    const offset = { x: depth, y: depth * .65 };
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      poly([a, b, { x: b.x + offset.x, y: b.y + offset.y }, { x: a.x + offset.x, y: a.y + offset.y }], side, stroke, width);
    }
    poly(points, front, stroke, width);
  }
  function roundedRect(x, y, w, h, r, fill, stroke) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#080b10'); sky.addColorStop(.53, '#141920'); sky.addColorStop(1, '#252a30');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    // Stars outside the trench drift toward the vanishing point.
    for (let i = 0; i < 70; i++) {
      const z = (i * 0.137 + state.time * 0.07) % 1;
      const side = i % 2 ? -1 : 1;
      const x = W * .5 + side * (300 + ((i * 61) % 300)) * (0.18 + z * .82);
      const y = (i * 97 + Math.floor(state.time * 15)) % H;
      const a = .24 + (i % 4) * .13;
      ctx.fillStyle = `rgba(151,218,255,${a})`;
      ctx.fillRect(x, y, z > .65 ? 2 : 1, z > .65 ? 2 : 1);
    }
    const farTL = project(-1, -1, 0), farTR = project(1, -1, 0);
    const farBL = project(-1, 1, 0), farBR = project(1, 1, 0);
    const nearTL = project(-1, -1, 1), nearTR = project(1, -1, 1);
    const nearBL = project(-1, 1, 1), nearBR = project(1, 1, 1);
    // Separate ceiling, floor, and side walls make the camera angle readable.
    poly([farBL, nearBL, nearBR, farBR], '#b9bdc0', '#f0f1f2', 2);
    poly([farTL, nearTL, nearTR, farTR], '#4b5156', '#9da3a8', 2);
    poly([farTL, nearTL, nearBL, farBL], '#777d82', '#c7cbce', 2);
    poly([farTR, nearTR, nearBR, farBR], '#555b60', '#a5abb0', 2);
    // Receding floor and ceiling panels give a clear forward-motion cue.
    for (let i = 0; i < 13; i++) {
      const z = ((i / 13) + (state.time * state.speed * .35)) % 1;
      const topL = project(-1, -1, z), topR = project(1, -1, z);
      const lowL = project(-1, 1, z), lowR = project(1, 1, z);
      const fade = Math.round(34 + z * 70);
      line(topL, topR, `rgba(240,243,245,${fade / 255})`, 1 + z * 1.4);
      line(lowL, lowR, `rgba(30,35,39,${fade / 255})`, 1 + z * 1.4);
    }
    for (const x of [-.5, 0, .5]) {
      line(project(x, -1, 0), project(x, -1, 1), '#777d82', 1);
      line(project(x, 1, 0), project(x, 1, 1), '#777d82', 1);
    }
    // Wall ribs.
    for (let i = 0; i < 8; i++) {
      const z = ((i / 8) + state.time * state.speed * .24) % 1;
      const a = project(-1, -1, z), b = project(-1, 1, z);
      const c = project(1, -1, z), d = project(1, 1, z);
      line(a, b, '#c3c7ca', 1 + z * 2);
      line(c, d, '#d6d9db', 1 + z * 2);
    }
    // Bright rails help show the safe flight envelope.
    line(project(-1, 1, 0), project(-1, 1, 1), '#e1e4e6', 3);
    line(project(1, 1, 0), project(1, 1, 1), '#8a9298', 3);
  }

  function drawWall(o) {
    const z = o.z, gapLo = o.gap - o.gapWidth / 2, gapHi = o.gap + o.gapWidth / 2;
    const faceColor = '#8b5361';
    for (const [lo, hi] of [[-1, gapLo], [gapHi, 1]]) {
      if (hi <= lo) continue;
      const panel = [project(lo, -1, z), project(hi, -1, z), project(hi, 1, z), project(lo, 1, z)];
      extrudedPanel(panel, 9 * panel[0].p, faceColor, '#573d48', '#ffb4bd', 2);
      const a = project(lo, -1, z), b = project(hi, 1, z);
      line(a, b, '#ffd1ca88', Math.max(1, z * 2));
      const center = project((lo + hi) / 2, 0, z);
      ctx.fillStyle = '#ffccd1'; ctx.globalAlpha = .9;
      ctx.fillRect(center.x - 2 * center.p, center.y - 2 * center.p, 4 * center.p, 4 * center.p);
      ctx.globalAlpha = 1;
    }
    const gapA = project(gapLo, -1, z), gapB = project(gapHi, -1, z);
    line(gapA, gapB, '#ffdf93', Math.max(2, z * 5));
    const label = project(o.gap, -.79, z);
    if (z > .18 && z < .82) {
      ctx.fillStyle = '#fff1ba'; ctx.font = `700 ${Math.max(9, 12 * label.p)}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText('GAP', label.x, label.y);
    }
  }

  function drawGate(o) {
    const z = o.z, left = project(-.88, 0, z), right = project(.88, 0, z), core = project(0, 0, z);
    const size = 34 * core.p;
    ctx.save();
    ctx.shadowBlur = 18 * core.p;
    ctx.shadowColor = o.hp ? '#ff3868' : '#54f6df';
    if (o.hp) line(left, right, '#ff315d', Math.max(3, 10 * core.p));
    for (const p of [left, right]) {
      extrudedPanel([{ x: p.x - 12 * core.p, y: p.y + 70 * core.p }, { x: p.x + 12 * core.p, y: p.y + 70 * core.p }, { x: p.x + 12 * core.p, y: p.y - 70 * core.p }, { x: p.x - 12 * core.p, y: p.y - 70 * core.p }], 8 * core.p, '#53616a', '#26343e', '#d6faff', 1.5);
    }
    extrudedPanel([{ x: core.x - size / 2, y: core.y - size / 2 }, { x: core.x + size / 2, y: core.y - size / 2 }, { x: core.x + size / 2, y: core.y + size / 2 }, { x: core.x - size / 2, y: core.y + size / 2 }], 7 * core.p, o.hp ? '#ffbd65' : '#74ffe1', '#b54844', '#fff3d3', 1.5);
    ctx.restore();
    if (o.hp) {
      ctx.fillStyle = '#ffffff'; ctx.font = `700 ${Math.max(9, 12 * core.p)}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText('SHOOT CORE', core.x, core.y - 25 * core.p);
    }
  }

  function drawTurret(o) {
    const p = project(o.x, o.y, o.z), r = 22 * p.p;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.p, p.p);
    ctx.shadowBlur = 16; ctx.shadowColor = '#ff526f';
    const body = [{ x: -23, y: 14 }, { x: -18, y: -10 }, { x: -7, y: -21 }, { x: 15, y: -15 }, { x: 24, y: 8 }, { x: 9, y: 21 }];
    extrudedPanel(body, 9, o.hp ? '#b74e61' : '#304850', '#482c3c', '#ffd1c5', 2);
    poly([{ x: -7, y: -18 }, { x: 10, y: -13 }, { x: 14, y: -2 }, { x: -5, y: -5 }], '#ffb6a0', '#ffe5dc', 1);
    poly([{ x: -16, y: 4 }, { x: 8, y: 8 }, { x: 5, y: 16 }, { x: -14, y: 12 }], '#712f46', '#ed8b92', 1);
    ctx.fillStyle = o.hp ? '#ff9b74' : '#75f7df'; ctx.beginPath(); ctx.arc(3, -1, Math.max(3, r * .2 / p.p), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawBoss(o) {
    const p = project(o.x, o.y, o.z), s = p.p;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
    ctx.shadowBlur = 24; ctx.shadowColor = '#ff375e';
    const wings = [{ x: -174, y: -3 }, { x: -118, y: -50 }, { x: -54, y: -36 }, { x: -24, y: -66 }, { x: 34, y: -61 }, { x: 73, y: -28 }, { x: 145, y: -15 }, { x: 171, y: 0 }, { x: 125, y: 22 }, { x: 76, y: 30 }, { x: 48, y: 62 }, { x: -30, y: 48 }, { x: -90, y: 28 }, { x: -156, y: 20 }];
    extrudedPanel(wings, 13, '#526273', '#242e3c', '#ffc0c8', 3);
    poly([{ x: -112, y: -35 }, { x: -43, y: -25 }, { x: -74, y: 13 }, { x: -142, y: 11 }], '#687e91', '#b5d0dc', 1.5);
    poly([{ x: 45, y: -48 }, { x: 115, y: -20 }, { x: 146, y: -5 }, { x: 79, y: 2 }], '#8c6b80', '#ffd2cf', 1.5);
    extrudedPanel([{ x: -44, y: -26 }, { x: 24, y: -30 }, { x: 50, y: 0 }, { x: 20, y: 28 }, { x: -43, y: 23 }, { x: -61, y: 0 }], 8, '#e15c78', '#80354f', '#ffe0c7', 2);
    ctx.fillStyle = '#fff6b2'; ctx.beginPath(); ctx.ellipse(0, 0, 14, 10, 0, 0, Math.PI * 2); ctx.fill();
    for (const x of [-117, 110]) { ctx.fillStyle = '#ffb659'; ctx.fillRect(x - 13, -7, 26, 14); }
    ctx.restore();
    const barW = 210 * s, barY = p.y - 89 * s;
    roundedRect(p.x - barW / 2, barY, barW, 7 * s, 3 * s, '#252332', '#f88b9a');
    roundedRect(p.x - barW / 2, barY, barW * (o.hp / o.maxHp), 7 * s, 3 * s, '#ff657e');
  }

  function drawPower(o) {
    const p = project(o.x, o.y, o.z), r = 14 * p.p;
    ctx.save(); ctx.shadowBlur = 18 * p.p; ctx.shadowColor = '#59ffbf';
    ctx.fillStyle = '#8affc5'; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(4, r), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#174b43'; ctx.font = `900 ${Math.max(8, 15 * p.p)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('+', p.x, p.y + 1);
    ctx.restore();
  }

  function drawObjects() {
    const ordered = [...state.objects].sort((a, b) => a.z - b.z);
    for (const o of ordered) {
      if (o.z <= 0 || o.z >= 1.04) continue;
      if (o.type === 'wall') drawWall(o);
      else if (o.type === 'gate') drawGate(o);
      else if (o.type === 'turret') drawTurret(o);
      else if (o.type === 'boss') drawBoss(o);
      else if (o.type === 'power') drawPower(o);
    }
  }

  function drawShots() {
    for (const shot of state.shots) {
      const p = project(shot.x, shot.y, shot.z), tail = project(shot.x, shot.y, shot.z + .055);
      ctx.save(); ctx.strokeStyle = '#78f8ff'; ctx.lineWidth = Math.max(2, 4 * p.p); ctx.shadowBlur = 13; ctx.shadowColor = '#53dfff';
      line(p, tail, '#73f7ff', Math.max(2, 4 * p.p)); ctx.restore();
    }
    for (const bolt of state.bolts) {
      const p = project(bolt.x, bolt.y, bolt.z), r = Math.max(3, 7 * p.p);
      ctx.save(); ctx.shadowBlur = 15; ctx.shadowColor = '#ff4763'; ctx.fillStyle = '#ff8290';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  }

  function drawShip() {
    if (state.invincible > 0 && Math.floor(state.time * 13) % 2) return;
    const p = project(state.player.x, state.player.y, .94), s = p.p;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
    ctx.shadowBlur = state.invincible > 0 ? 25 : 12; ctx.shadowColor = '#4ce9ff';
    const hull = [{ x: 0, y: -44 }, { x: 14, y: -8 }, { x: 48, y: 20 }, { x: 17, y: 16 }, { x: 9, y: 37 }, { x: -9, y: 37 }, { x: -17, y: 16 }, { x: -48, y: 20 }, { x: -14, y: -8 }];
    extrudedPanel(hull, 8, '#8caab5', '#38515f', '#e6fdff', 2);
    poly([{ x: -14, y: -8 }, { x: 0, y: -44 }, { x: -5, y: 11 }, { x: -17, y: 16 }, { x: -48, y: 20 }], '#d8f7f8', '#f4ffff', 1.2);
    poly([{ x: 0, y: -44 }, { x: 14, y: -8 }, { x: 48, y: 20 }, { x: 17, y: 16 }, { x: 5, y: 11 }], '#4b8294', '#c4f9ff', 1.2);
    poly([{ x: -5, y: 10 }, { x: 5, y: 10 }, { x: 9, y: 37 }, { x: -9, y: 37 }], '#e9ffff', '#71dced', 1);
    poly([{ x: -9, y: -5 }, { x: 0, y: -34 }, { x: 9, y: -5 }, { x: 0, y: 1 }], '#1a7188', '#abf6ff', 1.2);
    ctx.fillStyle = '#ffb35d'; ctx.beginPath(); ctx.moveTo(-7, 27); ctx.lineTo(0, 42 + Math.sin(state.time * 35) * 4); ctx.lineTo(7, 27); ctx.fill();
    if (state.invincible > 0) {
      ctx.beginPath(); ctx.ellipse(0, 0, 44, 52, 0, 0, Math.PI * 2); ctx.strokeStyle = '#8dffe8aa'; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  }

  function drawWorld() {
    ctx.save();
    if (state.shake > 0) ctx.translate(rand(-state.shake, state.shake), rand(-state.shake, state.shake));
    drawBackground(); drawObjects(); drawShots(); drawShip();
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,70,96,${state.flash * .34})`; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
    if (state.running && state.bossActive) {
      ctx.fillStyle = '#ff8193'; ctx.font = '800 15px var(--mono)'; ctx.textAlign = 'center'; ctx.fillText('CARRIER INBOUND — HIT THE CORE', W / 2, 34);
    }
    scoreText.textContent = String(Math.floor(state.distance)).padStart(4, '0');
    livesText.textContent = Array.from({ length: 3 }, (_, i) => i < state.hull ? '♥' : '♡').join(' ');
    stageText.textContent = state.bossActive ? 'CARRIER ALERT' : `FLIGHT ${String(state.bossRound + 1).padStart(2, '0')}`;
  }

  function spawnSection() {
    if (state.bossActive) return;
    state.sections++;
    if (state.sections % 7 === 0) {
      state.bossActive = true;
      state.objects.push({ type: 'boss', z: .12, x: rand(-.1, .1), y: 0, hp: 12, maxHp: 12, fireTimer: .7 });
      return;
    }
    const pick = Math.random();
    if (pick < .55) {
      state.objects.push({ type: 'wall', z: .03, gap: rand(-.36, .36), gapWidth: Math.max(.74, .88 - state.distance / 9000), hit: false });
    } else if (pick < .78) {
      state.objects.push({ type: 'gate', z: .03, x: 0, y: 0, hp: 3, fireTimer: rand(1.4, 2), hit: false });
    } else {
      const side = Math.random() < .5 ? -1 : 1;
      state.objects.push({ type: 'turret', z: .03, x: side * rand(.36, .62), y: rand(-.32, .32), hp: 2, fireTimer: rand(1.1, 1.8), hit: false });
    }
    if (state.sections > 1 && state.sections % 4 === 0) {
      state.objects.push({ type: 'power', z: .08, x: rand(-.56, .56), y: rand(-.5, .5) });
    }
  }

  function damage(amount = 1) {
    if (state.invincible > 0 || !state.running) return;
    state.hull = Math.max(0, state.hull - amount);
    state.invincible = 1.45; state.shake = 8; state.flash = .42;
    if (state.hull <= 0) finishRun();
  }

  function finishRun() {
    state.running = false;
    cancelAnimationFrame(raf); raf = 0;
    const score = Math.floor(state.distance);
    if (score > state.best) { state.best = score; storeBest(score); }
    document.querySelector('#over-kicker').textContent = state.bossActive ? 'CARRIER LOST' : 'FLIGHT ENDED';
    document.querySelector('#over-title').textContent = `Distance ${score}`;
    document.querySelector('#over-copy').textContent = `Best flight: ${state.best}. Line up early for wall gaps and keep firing at gate cores and the carrier. Ready for another run?`;
    button.textContent = 'Fly again  →'; overlay.classList.remove('is-hidden'); drawWorld();
  }

  function startRun() {
    cancelAnimationFrame(raf);
    state = freshState(); state.running = true;
    overlay.classList.add('is-hidden'); last = performance.now();
    keys.clear(); drawWorld(); raf = requestAnimationFrame(loop);
  }
  button.addEventListener('click', startRun);

  function fire() {
    if (!state.running || state.shots.length > 8) return;
    state.shots.push({ x: state.player.x, y: state.player.y, z: .83, prevZ: .83 });
  }

  window.addEventListener('keydown', e => {
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyW','KeyA','KeyS','KeyD'].includes(e.code)) e.preventDefault();
    if (!keys.has(e.code) && e.code === 'Space') fire();
    keys.add(e.code);
    if (!state.running && e.code === 'Enter') startRun();
  }, { passive: false });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  // Pointer events support fingers, Apple Pencil, and mouse without scrolling the page.
  document.querySelectorAll('.pilot-button').forEach(control => {
    const key = control.dataset.key;
    control.addEventListener('pointerdown', e => {
      e.preventDefault(); control.setPointerCapture(e.pointerId); control.classList.add('is-pressed');
      keys.add(key);
      if (key === 'Space') fire();
    });
    const release = e => { e.preventDefault(); control.classList.remove('is-pressed'); keys.delete(key); };
    control.addEventListener('pointerup', release);
    control.addEventListener('pointercancel', release);
    control.addEventListener('lostpointercapture', release);
  });

  function update(dt) {
    state.time += dt; state.invincible = Math.max(0, state.invincible - dt);
    state.shake = Math.max(0, state.shake - dt * 24); state.flash = Math.max(0, state.flash - dt * 2.2);
    state.speed = Math.min(.34, .18 + state.distance / 7000);
    state.distance += dt * state.speed * 105;
    const moveX = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
    const moveY = (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0);
    state.player.x = clamp(state.player.x + moveX * dt * 1.9, -.86, .86);
    state.player.y = clamp(state.player.y + moveY * dt * 1.7, -.78, .78);
    if (keys.has('Space')) { state.time - (state.lastAutoFire || 0) > .17 && fire(); state.lastAutoFire = state.time; }
    state.spawnTimer -= dt * (1 + state.distance / 4000);
    if (state.spawnTimer <= 0) { spawnSection(); state.spawnTimer = Math.max(.95, rand(1.35, 1.65) - state.distance / 11000); }

    for (const o of state.objects) {
      o.prevZ = o.z;
      o.z += dt * state.speed * (o.type === 'boss' ? .72 : 1);
      if ((o.type === 'gate' || o.type === 'turret' || o.type === 'boss') && o.hp > 0) {
        o.fireTimer -= dt;
        if (o.fireTimer <= 0 && o.z > .18 && o.z < .75) {
          const aimX = state.player.x, aimY = state.player.y;
          state.bolts.push({ x: o.x, y: o.y, z: o.z + .02, vx: (aimX - o.x) * .24, vy: (aimY - o.y) * .24 });
          o.fireTimer = o.type === 'boss' ? .62 : o.type === 'gate' ? 1.3 : 1.6;
        }
      }
    }
    for (const shot of state.shots) { shot.prevZ = shot.z; shot.z -= dt * 1.13; }
    for (const bolt of state.bolts) { bolt.z += dt * .43; bolt.x += bolt.vx * dt; bolt.y += bolt.vy * dt; }

    for (let i = state.shots.length - 1; i >= 0; i--) {
      const shot = state.shots[i];
      for (const o of state.objects) {
        if (o.hp === undefined || o.hp <= 0) continue;
        // Check the full movement segment: a fast bolt can cross a target between frames.
        const crossedTargetPlane = shot.prevZ >= o.prevZ && shot.z <= o.z;
        if (!crossedTargetPlane && Math.abs(shot.z - o.z) > .065) continue;
        const hitRadius = o.type === 'boss' ? .72 : o.type === 'gate' ? .4 : .38;
        if (Math.hypot(shot.x - o.x, shot.y - o.y) < hitRadius) {
          o.hp--; state.shots.splice(i, 1);
          if (o.hp <= 0) {
            if (o.type === 'boss') { state.distance += 240; state.bossRound++; state.bossActive = false; }
            else state.distance += o.type === 'turret' ? 55 : 30;
          }
          break;
        }
      }
    }

    for (let i = state.objects.length - 1; i >= 0; i--) {
      const o = state.objects[i];
      if (o.type === 'power' && o.z > .82 && Math.hypot(state.player.x - o.x, state.player.y - o.y) < .25) {
        state.hull = Math.min(3, state.hull + 1); state.distance += 20; state.objects.splice(i, 1); continue;
      }
      if (o.type === 'wall' && o.z >= .9 && !o.hit) {
        o.hit = true;
        if (Math.abs(state.player.x - o.gap) > o.gapWidth / 2 - .08) damage();
        else state.distance += 24;
      }
      if (o.type === 'gate' && o.z >= .9 && !o.hit) {
        o.hit = true; if (o.hp > 0) damage(); else state.distance += 36;
      }
      if (o.type === 'turret' && o.z >= .9 && !o.hit) {
        o.hit = true; state.distance += o.hp > 0 ? 8 : 45;
      }
      if (o.type === 'boss' && o.z >= .9 && !o.hit) {
        o.hit = true; state.bossActive = false; if (o.hp > 0) damage(2); else state.distance += 50;
      }
      if (o.z > 1.16) state.objects.splice(i, 1);
    }
    for (let i = state.bolts.length - 1; i >= 0; i--) {
      const bolt = state.bolts[i];
      if (bolt.z >= .84) {
        if (Math.hypot(bolt.x - state.player.x, bolt.y - state.player.y) < .19) damage();
        state.bolts.splice(i, 1);
      } else if (bolt.z < 0 || Math.abs(bolt.x) > 1.25 || Math.abs(bolt.y) > 1.25) state.bolts.splice(i, 1);
    }
    state.shots = state.shots.filter(s => s.z > 0);
  }

  function loop(now) {
    if (!state.running) return;
    const dt = Math.min(.035, (now - last) / 1000 || 0); last = now;
    update(dt); drawWorld();
    if (state.running) raf = requestAnimationFrame(loop);
  }

  drawWorld();
})();

