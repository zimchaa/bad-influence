'use strict';
/*
 * Bad Influence – Corporate Edition (Winter Spin)
 * One small Node server: Express for pages, Socket.IO for real-time play.
 *   /       – player phone view (join form + live role screen)
 *   /host   – big screen for the room / Teams screen-share (host controls)
 */
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

const PORT = process.env.PORT || 3000;
const HOST_KEY = (process.env.HOST_KEY || '').trim();
const PUBLIC_URL = (process.env.PUBLIC_URL || '').trim();
const GAME_TITLE = (process.env.GAME_TITLE || 'Bad Influence').trim();
const DATA_DIR = path.join(__dirname, 'data');
const SAVE_FILE = path.join(DATA_DIR, 'state.json');

// Starter deck so the hat is never empty (from the original slide + extras).
const HOUSE_CARDS = [
  'Back-to-back meetings',
  'A meeting that should have been an email',
  'Mandatory training',
  "Clicking 'Raise hand' in Teams instead of 'Thumbs up'",
  'Ingrown toenails',
  'ANCA (Another New Corporate Acronym)',
  "Clicking 'Reboot now' by mistake",
  'Reply-all storms',
  "\"You're on mute\"",
  'Passwords that expire every 90 days',
  'The office printer',
  'Calendar invites with no agenda',
  'Hot-desking when every desk is taken',
  'Laptop updates at 9:01am',
  "\"Let's take this offline\"",
  'Expense receipts from three months ago',
  'The 4pm Friday meeting',
  'Slow VPN',
  'Org chart reshuffles',
  "\"Can everyone see my screen?\"",
];

const REACTIONS = ['👏', '😂', '🔥', '❄️', '😱', '🙄', '💡', '🤯'];
const SPIN_MS = 4300;

const rid = () => crypto.randomBytes(6).toString('hex');
const rand = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function makeCard(text, by = null, house = false) { return { id: rid(), text, by, house, used: 0, hidden: false }; }
function freshState() {
  return {
    phase: 'lobby', // lobby | spinning | ready | speaking | between | judging | reveal | podium
    players: {}, order: [],
    hat: HOUSE_CARDS.map((t) => makeCard(t, null, true)),
    round: null, roundNo: 0,
    settings: { seconds: 20, sameCard: false, houseCards: true },
    history: [], lastJudgeWhere: null,
  };
}

// ---------- persistence (survives a server restart mid-game) ----------
function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
    if (s.phase === 'spinning') s.phase = 'ready';
    if (s.phase === 'speaking') {
      s.phase = s.round && s.round.speaking === 0 ? 'between' : 'judging';
      if (s.round) { s.round.done[s.round.speaking] = true; s.round.speaking = null; s.round.endsAt = null; }
    }
    return Object.assign(freshState(), s);
  } catch { return freshState(); }
}
let state = loadState();
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(SAVE_FILE, JSON.stringify(state)); }
    catch (e) { console.error('save failed:', e.message); }
  }, 400);
}

// ---------- game logic ----------
const conn = new Map(); // playerId -> open socket count
let phaseTimer = null;

const activePlayers = () => state.order.map((id) => state.players[id]).filter((p) => p && p.active);
function activeCards() {
  const pool = state.hat.filter((c) => !c.hidden && (state.settings.houseCards || !c.house));
  return pool.length ? pool : state.hat.filter((c) => !c.hidden);
}
function drawCard(excludeAuthors = [], excludeIds = []) {
  let pool = activeCards();
  if (!pool.length) return null;
  let p = pool.filter((c) => !excludeIds.includes(c.id)); if (p.length) pool = p;
  p = pool.filter((c) => !c.by || !excludeAuthors.includes(c.by)); if (p.length) pool = p;
  const min = Math.min(...pool.map((c) => c.used));
  pool = pool.filter((c) => c.used === min);
  p = pool.filter((c) => !c.house); if (p.length) pool = p; // players' own cards first
  const c = rand(pool); c.used++; return c;
}

// Everyone judges once before anyone judges twice; spin-doctor turns are balanced the same way.
function pickPeople() {
  const act = activePlayers();
  if (act.length < 3) return null;
  const last = state.history[state.history.length - 1];
  const inLast = (p) => (last && (last.judgeId === p.id || last.doctors.includes(p.id)) ? 1 : 0);

  const minJ = Math.min(...act.map((p) => p.judged));
  let jc = act.filter((p) => p.judged === minJ);
  let t = jc.filter((p) => !inLast(p)); if (t.length) jc = t;
  if (state.lastJudgeWhere) { t = jc.filter((p) => p.where !== state.lastJudgeWhere); if (t.length) jc = t; } // alternate room/online
  const judge = rand(jc);

  const rest = shuffle(act.filter((p) => p.id !== judge.id));
  const key = (p) => p.spun * 10 + inLast(p);
  rest.sort((a, b) => key(a) - key(b));
  const d1 = rest[0];
  const cands = rest.slice(1).filter((p) => key(p) === key(rest[1]));
  const d2 = cands.find((p) => p.where !== d1.where) || cands[0]; // mix room + online where we can
  return { judge, doctors: [d1, d2] };
}

function startRound() {
  clearTimeout(phaseTimer);
  const picked = pickPeople();
  if (!picked) { toHosts('toast', 'Need at least 3 active players to start.'); return; }
  const { judge, doctors } = picked;
  let cards;
  if (state.settings.sameCard) {
    const c = drawCard(doctors.map((d) => d.id));
    cards = [c, c];
  } else {
    const a = drawCard([doctors[0].id]);
    const b = drawCard([doctors[1].id], [a && a.id]);
    cards = [a, b];
  }
  if (!cards[0] || !cards[1]) { toHosts('toast', 'The hat is empty – add some annoyances!'); return; }
  state.roundNo++;
  state.round = {
    n: state.roundNo, judgeId: judge.id, doctors: doctors.map((d) => d.id), cards: cards.map((c) => c.id),
    speaking: null, endsAt: null, spinEndsAt: Date.now() + SPIN_MS, done: [false, false], winner: null, crowd: {},
  };
  state.phase = 'spinning';
  const n = state.roundNo;
  phaseTimer = setTimeout(() => { if (state.phase === 'spinning' && state.roundNo === n) { state.phase = 'ready'; broadcast(); } }, SPIN_MS);
  broadcast();
}

function speak(i) {
  clearTimeout(phaseTimer);
  const r = state.round;
  state.phase = 'speaking';
  r.speaking = i;
  r.endsAt = Date.now() + state.settings.seconds * 1000;
  phaseTimer = setTimeout(endSpeech, state.settings.seconds * 1000 + 150);
  broadcast();
}
function endSpeech() {
  clearTimeout(phaseTimer);
  const r = state.round;
  if (!r || state.phase !== 'speaking') return;
  r.done[r.speaking] = true;
  r.speaking = null; r.endsAt = null;
  state.phase = r.done[0] && r.done[1] ? 'judging' : 'between';
  broadcast();
}
function go() {
  const r = state.round;
  if (!r) return;
  if (state.phase === 'ready') speak(0);
  else if (state.phase === 'between') speak(r.done[0] ? 1 : 0);
  else if (state.phase === 'speaking') endSpeech();
}
function pick(w) {
  const r = state.round;
  if (!r || !['judging', 'between', 'ready'].includes(state.phase) || (w !== 0 && w !== 1)) return;
  clearTimeout(phaseTimer);
  r.winner = w;
  const judge = state.players[r.judgeId];
  if (judge) { judge.judged++; state.lastJudgeWhere = judge.where; }
  r.doctors.forEach((id) => { if (state.players[id]) state.players[id].spun++; });
  const win = state.players[r.doctors[w]]; if (win) win.glory++;
  state.history.push({ n: r.n, judgeId: r.judgeId, doctors: r.doctors, cards: r.cards.map(cardText), winner: w });
  state.phase = 'reveal';
  broadcast();
}

// ---------- views ----------
function cardText(id) { const c = state.hat.find((x) => x.id === id); return c ? c.text : '???'; }
function view() {
  const r = state.round;
  const players = state.order.map((id) => state.players[id]).filter(Boolean).map((p) => ({
    id: p.id, name: p.name, where: p.where, judged: p.judged, spun: p.spun, glory: p.glory,
    active: p.active, manual: !!p.manual, connected: !!p.manual || (conn.get(p.id) || 0) > 0,
  }));
  const pool = activeCards();
  const crowd = [0, 0];
  if (r) Object.values(r.crowd || {}).forEach((v) => { if (v === 0 || v === 1) crowd[v]++; });
  return {
    serverNow: Date.now(), title: GAME_TITLE, phase: state.phase, roundNo: state.roundNo, settings: state.settings,
    players, hatCount: pool.length, playerCards: state.hat.filter((c) => !c.hidden && !c.house).length,
    reelTexts: shuffle(pool.map((c) => c.text)).slice(0, 40),
    yetToJudge: players.filter((p) => p.active && p.judged === 0).length,
    round: r ? {
      n: r.n, judgeId: r.judgeId, doctors: r.doctors, cards: r.cards.map(cardText), speaking: r.speaking,
      endsAt: r.endsAt, spinEndsAt: r.spinEndsAt, done: r.done, winner: r.winner, crowd,
    } : null,
  };
}
function hostCards() {
  return state.hat.map((c) => ({ id: c.id, text: c.text, house: c.house, used: c.used, hidden: c.hidden, fromPlayer: !!c.by }));
}
function meFor(id) {
  const p = state.players[id];
  if (!p) return null;
  const c = state.hat.find((x) => x.by === id && !x.hidden);
  return { id: p.id, name: p.name, where: p.where, card: c ? c.text : null };
}

let pending = false;
function broadcast() {
  if (pending) return;
  pending = true;
  setImmediate(() => { pending = false; io.emit('state', view()); save(); });
}
function toHosts(ev, data) { io.to('hosts').emit(ev, data); }
function cardsChanged() { toHosts('cards', hostCards()); broadcast(); }

// ---------- http ----------
const app = express();
app.set('trust proxy', true);
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });

function joinUrl(req) {
  if (PUBLIC_URL) return PUBLIC_URL.replace(/\/$/, '') + '/';
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}/`;
}
app.get('/host', (req, res) => res.sendFile(path.join(__dirname, 'public', 'host.html')));
app.get('/qr.svg', async (req, res) => {
  const svg = await QRCode.toString(joinUrl(req), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b1530', light: '#ffffff' } });
  res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
});
app.get('/info', (req, res) => res.json({ joinUrl: joinUrl(req), hostKeyRequired: !!HOST_KEY }));
app.get('/api/info', (req, res) => res.json({ joinUrl: joinUrl(req), hostKeyRequired: !!HOST_KEY }));
app.get('/healthz', (req, res) => res.send('ok'));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- sockets ----------
io.on('connection', (socket) => {
  socket.emit('state', view());

  const bind = (id) => {
    if (socket.data.playerId === id) return;
    if (socket.data.playerId) conn.set(socket.data.playerId, Math.max(0, (conn.get(socket.data.playerId) || 1) - 1));
    socket.data.playerId = id;
    conn.set(id, (conn.get(id) || 0) + 1);
  };

  socket.on('player:hello', ({ clientId } = {}) => {
    const id = clean(clientId, 40);
    if (id && state.players[id]) { bind(id); broadcast(); }
    socket.emit('me', id ? meFor(id) : null);
  });

  socket.on('player:join', ({ clientId, name, annoyance, where } = {}) => {
    const id = clean(clientId, 40) || rid();
    name = clean(name, 24);
    annoyance = clean(annoyance, 90);
    where = where === 'online' ? 'online' : 'room';
    if (!name) return socket.emit('oops', 'Please add your name');
    let p = state.players[id];
    if (!p) {
      p = { id, name, where, judged: 0, spun: 0, glory: 0, active: true, manual: false, joinedAt: Date.now() };
      state.players[id] = p; state.order.push(id);
    } else { p.name = name; p.where = where; p.active = true; }
    if (annoyance) {
      const mine = state.hat.find((c) => c.by === id && !c.hidden);
      if (mine) mine.text = annoyance; else state.hat.push(makeCard(annoyance, id));
    }
    bind(id);
    socket.emit('me', meFor(id));
    cardsChanged();
  });

  socket.on('player:leave', () => {
    const id = socket.data.playerId;
    if (id && state.players[id]) { state.players[id].active = false; broadcast(); }
  });

  socket.on('react', (emoji) => {
    if (!REACTIONS.includes(emoji)) return;
    const now = Date.now();
    if (now - (socket.data.lastReact || 0) < 600) return;
    socket.data.lastReact = now;
    const p = state.players[socket.data.playerId];
    io.emit('reaction', { emoji, name: p ? p.name : '' });
  });

  socket.on('judge:pick', (w) => {
    const r = state.round;
    if (!r || socket.data.playerId !== r.judgeId || state.phase !== 'judging') return;
    pick(w);
  });

  socket.on('crowd:vote', (w) => {
    const r = state.round; const id = socket.data.playerId;
    if (!r || !id || state.phase !== 'judging' || id === r.judgeId || r.doctors.includes(id) || (w !== 0 && w !== 1)) return;
    r.crowd[id] = w; broadcast();
  });

  // ----- host -----
  socket.on('host:hello', ({ key } = {}) => {
    if (HOST_KEY && key !== HOST_KEY) return socket.emit('host:denied');
    socket.data.isHost = true;
    socket.join('hosts');
    socket.emit('host:ok');
    socket.emit('cards', hostCards());
  });
  const host = (ev, fn) => socket.on(ev, (...a) => { if (socket.data.isHost) { try { fn(...a); } catch (e) { console.error(ev, e); } } });

  host('host:start', () => startRound());
  host('host:next', () => startRound());
  host('host:skip', () => startRound());
  host('host:go', () => go());
  host('host:pick', (w) => pick(w));
  host('host:podium', () => { clearTimeout(phaseTimer); state.phase = 'podium'; broadcast(); });
  host('host:lobby', () => { clearTimeout(phaseTimer); state.phase = 'lobby'; state.round = null; broadcast(); });
  host('host:reroll', (slot) => {
    const r = state.round;
    if (!r || !['ready', 'spinning', 'between'].includes(state.phase)) return;
    if (state.settings.sameCard) { const c = drawCard(r.doctors, r.cards); if (c) r.cards = [c.id, c.id]; }
    else if (slot === 0 || slot === 1) { const c = drawCard([r.doctors[slot]], r.cards); if (c) r.cards[slot] = c.id; }
    toHosts('rerolled', slot); broadcast();
  });
  host('host:settings', (s = {}) => {
    const st = state.settings;
    if (Number.isFinite(+s.seconds)) st.seconds = Math.min(90, Math.max(5, Math.round(+s.seconds)));
    if (typeof s.sameCard === 'boolean') st.sameCard = s.sameCard;
    if (typeof s.houseCards === 'boolean') st.houseCards = s.houseCards;
    broadcast();
  });
  host('host:addPlayer', ({ name, where } = {}) => {
    name = clean(name, 24); if (!name) return;
    const id = 'm-' + rid();
    state.players[id] = { id, name, where: where === 'online' ? 'online' : 'room', judged: 0, spun: 0, glory: 0, active: true, manual: true, joinedAt: Date.now() };
    state.order.push(id); broadcast();
  });
  host('host:togglePlayer', (id) => { const p = state.players[id]; if (p) { p.active = !p.active; broadcast(); } });
  host('host:whereToggle', (id) => { const p = state.players[id]; if (p) { p.where = p.where === 'room' ? 'online' : 'room'; broadcast(); } });
  host('host:removePlayer', (id) => {
    if (!state.players[id]) return;
    delete state.players[id]; state.order = state.order.filter((x) => x !== id);
    for (const s of io.sockets.sockets.values()) if (s.data.playerId === id) { s.emit('me', null); s.data.playerId = null; }
    conn.delete(id); broadcast();
  });
  host('host:addCard', (text) => { text = clean(text, 90); if (text) { state.hat.push(makeCard(text)); cardsChanged(); } });
  host('host:toggleCard', (id) => { const c = state.hat.find((x) => x.id === id); if (c) { c.hidden = !c.hidden; cardsChanged(); } });
  host('host:resetScores', () => {
    clearTimeout(phaseTimer);
    Object.values(state.players).forEach((p) => { p.judged = 0; p.spun = 0; p.glory = 0; });
    state.hat.forEach((c) => { c.used = 0; });
    Object.assign(state, { phase: 'lobby', round: null, roundNo: 0, history: [], lastJudgeWhere: null });
    cardsChanged();
  });
  host('host:wipe', () => {
    clearTimeout(phaseTimer);
    const settings = state.settings;
    state = freshState(); state.settings = settings;
    for (const s of io.sockets.sockets.values()) if (s.data.playerId) { s.emit('me', null); s.data.playerId = null; }
    conn.clear(); cardsChanged();
  });

  socket.on('disconnect', () => {
    const id = socket.data.playerId;
    if (id) { conn.set(id, Math.max(0, (conn.get(id) || 1) - 1)); broadcast(); }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`❄  ${GAME_TITLE} running on port ${PORT}`);
  console.log(`   Players: /    Host screen: /host${HOST_KEY ? '?key=<HOST_KEY>' : ''}`);
  if (!HOST_KEY) console.log('   (Tip: set HOST_KEY so only you can drive the host screen.)');
});
