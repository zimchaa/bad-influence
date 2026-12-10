// Shared helpers: snowfall, escaping, avatars, reactions, sounds.
(function () {
  const W = window;

  W.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  W.initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const HUES = ['#9a8cff', '#3be8c8', '#7cc8ff', '#ffd66b', '#ff8fa3', '#b9f27c', '#ffb36b', '#c79bff'];
  W.colorFor = (id) => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; };
  W.avatar = (p, size) => `<span class="avatar" style="--c:${colorFor(p.id)};${size ? `font-size:${size}` : ''}">${esc(initials(p.name))}</span>`;

  // Gentle snowfall
  W.startSnow = function (count) {
    const cv = document.getElementById('snow');
    if (!cv || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = cv.getContext('2d');
    let w, h, flakes;
    const resize = () => { w = cv.width = innerWidth * devicePixelRatio; h = cv.height = innerHeight * devicePixelRatio; };
    resize(); addEventListener('resize', resize);
    flakes = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 2.2 + 0.6, s: Math.random() * 0.4 + 0.15, d: Math.random() * Math.PI * 2 }));
    let boost = 0;
    W.snowBurst = () => { boost = 1; };
    (function tick() {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      boost *= 0.985;
      for (const f of flakes) {
        f.y += (f.s * (1 + boost * 6)) / 600;
        f.d += 0.01;
        f.x += Math.sin(f.d) / 2500;
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
        ctx.globalAlpha = 0.35 + f.r / 4;
        ctx.beginPath(); ctx.arc(f.x * w, f.y * h, f.r * devicePixelRatio, 0, Math.PI * 2); ctx.fill();
      }
      requestAnimationFrame(tick);
    })();
  };

  W.floatEmoji = function (emoji, name) {
    const el = document.createElement('div');
    el.className = 'float-emoji';
    el.style.left = 5 + Math.random() * 90 + 'vw';
    el.style.setProperty('--dx', (Math.random() * 120 - 60).toFixed(0) + 'px');
    el.innerHTML = esc(emoji) + (name ? `<small>${esc(name)}</small>` : '');
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3300);
  };

  // Burst of snowflake confetti
  W.confetti = function (n = 60) {
    const glyphs = ['❄', '✦', '✧', '❅', '•'];
    const colors = ['#ffffff', '#bfe6ff', '#3be8c8', '#9a8cff', '#ffd66b', '#ff4f5e'];
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div');
      el.textContent = glyphs[i % glyphs.length];
      const x = (Math.random() - 0.5) * 140, y = 40 + Math.random() * 70, rot = Math.random() * 720 - 360;
      Object.assign(el.style, {
        position: 'fixed', left: '50%', top: '40%', zIndex: 60, pointerEvents: 'none',
        fontSize: 14 + Math.random() * 26 + 'px', color: colors[i % colors.length],
        transition: `transform ${1.6 + Math.random()}s cubic-bezier(.15,.6,.3,1), opacity 2.4s ease-in`,
      });
      document.body.appendChild(el);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.style.transform = `translate(${x}vw, ${y}vh) rotate(${rot}deg)`;
        el.style.opacity = '0';
      }));
      setTimeout(() => el.remove(), 3000);
    }
  };

  // Tiny WebAudio synth – no sound files needed
  let actx = null; W.soundOn = true;
  const ac = () => (actx ||= new (W.AudioContext || W.webkitAudioContext)());
  W.unlockAudio = () => { try { ac().resume(); } catch {} };
  W.beep = function (freq = 880, dur = 0.08, type = 'sine', vol = 0.15, when = 0) {
    if (!W.soundOn) return;
    try {
      const c = ac(), t = c.currentTime + when;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
    } catch {}
  };
  W.sfx = {
    tick: () => beep(1400, 0.03, 'square', 0.05),
    count: () => beep(990, 0.09, 'triangle', 0.18),
    go: () => { beep(660, 0.12, 'triangle', 0.2); beep(990, 0.18, 'triangle', 0.2, 0.1); },
    buzzer: () => { beep(180, 0.45, 'sawtooth', 0.14); beep(140, 0.5, 'sawtooth', 0.1, 0.05); },
    chime: () => [1318, 1568, 2093].forEach((f, i) => beep(f, 0.5, 'sine', 0.12, i * 0.09)),
    fanfare: () => [523, 659, 784, 1046, 784, 1046].forEach((f, i) => beep(f, i === 5 ? 0.6 : 0.16, 'triangle', 0.16, i * 0.12)),
  };

  // Server clock sync
  W.clock = { offset: 0, now() { return Date.now() + this.offset; }, sync(serverNow) { this.offset = serverNow - Date.now(); } };
})();
