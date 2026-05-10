// ═══════════════════════════════════════════
//   UNO ROYALE — Client Script
// ═══════════════════════════════════════════

const socket = io();

// ─── State ──────────────────────────────────
let myId = null;
let roomCode = null;
let gameState = null;
let roomState = null;
let selectedCardIndex = null;
let pendingWildCardIndex = null;
let currentSettings = {
  mode: 'normal', maxPlayers: 4, startCards: 7, turnTime: 30
};
let timerInterval = null;
let audioCtx = null;
let particleAnims = [];

// ─── Audio Context ───────────────────────────
function getAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}
function playSound(type) {
  try {
    const ctx = getAudio();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    const sounds = {
      play:  { freq: 520, dur: 0.08, type: 'sine' },
      draw:  { freq: 300, dur: 0.1, type: 'triangle' },
      uno:   { freq: 800, dur: 0.2, type: 'sawtooth' },
      win:   { freq: 660, dur: 0.5, type: 'sine' },
      error: { freq: 200, dur: 0.15, type: 'square' },
      turn:  { freq: 440, dur: 0.06, type: 'sine' },
    };
    const s = sounds[type] || sounds.play;
    osc.type = s.type;
    osc.frequency.setValueAtTime(s.freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + s.dur);
    osc.start(); osc.stop(ctx.currentTime + s.dur);
  } catch(e) {}
}

// ─── Loading Screen ──────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  const bar = document.getElementById('loadingBar');
  const text = document.getElementById('loadingText');
  const steps = [
    [10, 'Connecting to server...'],
    [35, 'Loading game assets...'],
    [60, 'Shuffling deck...'],
    [80, 'Preparing arena...'],
    [100, 'Ready!']
  ];
  let i = 0;
  function step() {
    if (i >= steps.length) {
      setTimeout(() => {
        document.getElementById('loadingScreen').classList.remove('active');
        showScreen('menuScreen');
        initParticles('particleCanvas');
      }, 300);
      return;
    }
    const [pct, msg] = steps[i++];
    bar.style.width = pct + '%';
    text.textContent = msg;
    setTimeout(step, 350 + Math.random() * 250);
  }
  spawnLoadingParticles();
  setTimeout(step, 500);
});

// ─── Particle Systems ────────────────────────
function spawnLoadingParticles() {
  const container = document.getElementById('loadingParticles');
  const colors = ['#9b5de5','#00f5ff','#f72585','#ffd60a'];
  for (let i = 0; i < 30; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = 3 + Math.random() * 5;
    p.style.cssText = `
      width:${size}px; height:${size}px;
      left:${Math.random()*100}%;
      bottom:${-10}px;
      background:${colors[Math.floor(Math.random()*colors.length)]};
      opacity:${0.4+Math.random()*0.4};
      animation-duration:${4+Math.random()*6}s;
      animation-delay:${Math.random()*4}s;
    `;
    container.appendChild(p);
  }
}

function initParticles(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let particles = [];
  function resize() {
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
  }
  resize();
  window.addEventListener('resize', resize);
  const colors = ['rgba(155,93,229,0.4)','rgba(0,245,255,0.3)','rgba(247,37,133,0.3)','rgba(255,214,10,0.25)'];
  for (let i = 0; i < 60; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1 + Math.random() * 2.5,
      dx: (Math.random() - 0.5) * 0.4,
      dy: (Math.random() - 0.5) * 0.4,
      color: colors[Math.floor(Math.random()*colors.length)]
    });
  }
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of particles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI*2);
      ctx.fillStyle = p.color;
      ctx.fill();
      p.x += p.dx; p.y += p.dy;
      if (p.x < 0) p.x = canvas.width;
      if (p.x > canvas.width) p.x = 0;
      if (p.y < 0) p.y = canvas.height;
      if (p.y > canvas.height) p.y = 0;
    }
    requestAnimationFrame(draw);
  }
  draw();
}

function spawnConfetti(container) {
  const colors = ['#e63946','#f9c74f','#43aa8b','#4361ee','#9b5de5','#f72585','#00f5ff'];
  for (let i = 0; i < 80; i++) {
    const c = document.createElement('div');
    c.className = 'confetti-piece';
    c.style.cssText = `
      left:${Math.random()*100}%;
      top:${-10 + Math.random()*-30}px;
      background:${colors[Math.floor(Math.random()*colors.length)]};
      width:${6+Math.random()*10}px;
      height:${10+Math.random()*14}px;
      animation-duration:${1.5+Math.random()*2}s;
      animation-delay:${Math.random()*0.8}s;
    `;
    container.appendChild(c);
  }
}

// ─── Screen Navigation ───────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}
function showMenu() {
  showScreen('menuScreen');
  setTimeout(() => initParticles('particleCanvas'), 50);
}
function showCreateRoom() {
  showScreen('createRoomScreen');
  setTimeout(() => initParticles('particleCanvas2'), 50);
}
function showJoinRoom() {
  showScreen('joinRoomScreen');
  setTimeout(() => initParticles('particleCanvas3'), 50);
}
function showHowToPlay() {
  document.getElementById('howToPlayModal').style.display = 'flex';
}
function closeHowToPlay() {
  document.getElementById('howToPlayModal').style.display = 'none';
}
function backToMenu() {
  showScreen('menuScreen');
  socket.emit('leaveRoom');
  roomCode = null; gameState = null; roomState = null;
}

// ─── Settings Selectors ──────────────────────
function selectMode(btn) {
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentSettings.mode = btn.dataset.mode;
}
function selectCount(btn) {
  document.querySelectorAll('.count-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentSettings.maxPlayers = parseInt(btn.dataset.count);
  document.getElementById('countNote').textContent =
    currentSettings.maxPlayers === 1
      ? '🤖 Kamu akan main solo vs 1 bot'
      : `Slot kosong akan diisi bot 🤖`;
}
function selectTimer(btn) {
  document.querySelectorAll('.timer-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentSettings.turnTime = parseInt(btn.dataset.time);
}

// ─── Create Room ─────────────────────────────
function createRoom() {
  const name = document.getElementById('createName').value.trim();
  if (!name) { showToast('Masukkan nama pemain!', 'error'); return; }
  currentSettings.startCards = parseInt(document.getElementById('startCards').value);
  socket.emit('createRoom', { name, settings: { ...currentSettings } });
}

// ─── Join Room ───────────────────────────────
function joinRoom() {
  const name = document.getElementById('joinName').value.trim();
  const code = document.getElementById('joinCode').value.trim().toUpperCase();
  if (!name) { showToast('Masukkan nama pemain!', 'error'); return; }
  if (code.length !== 5) { showToast('Kode room harus 5 karakter!', 'error'); return; }
  socket.emit('joinRoom', { name, code });
}

// ─── Copy Room Code ──────────────────────────
function copyCode() {
  if (!roomCode) return;
  navigator.clipboard?.writeText(roomCode).then(() => showToast('Kode disalin! 📋', 'success')).catch(() => {});
}

// ─── Start & Leave Game ──────────────────────
function startGame() {
  socket.emit('startGame');
}
function leaveRoom() {
  socket.emit('leaveRoom');
  showMenu();
  roomCode = null; gameState = null; roomState = null;
}

// ─── Render Lobby ────────────────────────────
function renderLobby(rs) {
  document.getElementById('lobbyCode').textContent = rs.code;
  roomCode = rs.code;

  // Settings display
  const modeLabels = { normal: '🎯 Normal', stack: '📚 Stack', chaos: '🌪️ Chaos' };
  document.getElementById('lobbySettingsDisplay').innerHTML = `
    <div class="setting-badge">Mode: <span>${modeLabels[rs.settings.mode]||rs.settings.mode}</span></div>
    <div class="setting-badge">Pemain: <span>${rs.settings.maxPlayers}</span></div>
    <div class="setting-badge">Kartu: <span>${rs.settings.startCards}</span></div>
    <div class="setting-badge">Timer: <span>${rs.settings.turnTime > 0 ? rs.settings.turnTime+'s' : '∞'}</span></div>
  `;

  // Players
  const pl = document.getElementById('lobbyPlayers');
  pl.innerHTML = '';
  const avatarColors = ['#e63946','#f9c74f','#43aa8b','#4361ee','#9b5de5'];
  const avatarEmojis = ['👑','🎮','⚡','🔥','🌟'];
  rs.players.forEach((p, i) => {
    const isHost = p.id === rs.hostId;
    const div = document.createElement('div');
    div.className = `lobby-player${isHost?' host':''}${p.isBot?' bot':''}`;
    div.innerHTML = `
      <div class="player-avatar" style="background:${avatarColors[i%avatarColors.length]}22;border:2px solid ${avatarColors[i%avatarColors.length]}">
        ${p.isBot ? '🤖' : avatarEmojis[i%avatarEmojis.length]}
      </div>
      <div class="player-info">
        <div class="player-name-lb">${escHtml(p.name)}</div>
        <div class="player-role">${isHost?'👑 Host':p.isBot?'🤖 Bot':'👤 Pemain'}</div>
      </div>
      <div class="player-status">${p.isBot?'🟡':'🟢'}</div>
    `;
    pl.appendChild(div);
  });

  // Host controls
  const isHost = rs.players.find(p => p.id === socket.id)?.id === rs.hostId ||
    (rs.hostId === socket.id);
  document.getElementById('startBtn').style.display = isHost ? 'flex' : 'none';
  document.getElementById('lobbyWait').style.display = isHost ? 'none' : 'block';
}

// ─── Render Game ─────────────────────────────
function renderGame(state) {
  gameState = state;
  const isMyTurn = state.currentPlayerId === socket.id;

  // Top bar
  const curPlayer = state.players.find(p => p.id === state.currentPlayerId);
  const turnEl = document.getElementById('turnIndicator');
  turnEl.textContent = isMyTurn ? '⚡ Giliranmu!' : `🎮 ${curPlayer?.name||'-'}`;
  turnEl.style.color = isMyTurn ? 'var(--neon-gold)' : 'var(--neon-cyan)';

  const modeLabels = { normal:'NORMAL', stack:'STACK MODE', chaos:'CHAOS MODE' };
  document.getElementById('gameModeBadge').textContent = modeLabels[state.settings?.mode] || 'NORMAL';
  document.getElementById('deckCount').querySelector('span').textContent = state.deckCount;

  // Top card
  renderTopCard(state.topCard, state.currentColor);

  // Color ring
  updateColorRing(state.currentColor);

  // Opponents
  renderOpponents(state);

  // My hand
  renderHand(state);

  // Draw pending badge
  const dpBadge = document.getElementById('drawPendingBadge');
  if (state.drawPending > 0) {
    dpBadge.style.display = 'flex';
    document.getElementById('drawPendingNum').textContent = state.drawPending;
  } else {
    dpBadge.style.display = 'none';
  }

  // Catch UNO buttons
  renderCatchUno(state);

  // Win
  if (state.status === 'finished' && state.winner) {
    setTimeout(() => showWinScreen(state), 500);
  }
}

function renderTopCard(card, currentColor) {
  const el = document.getElementById('topCardEl');
  if (!card) return;
  el.className = `card game-card ${cardColorClass(card, currentColor)}`;
  el.innerHTML = buildCardHTML(card, currentColor);
}

function updateColorRing(color) {
  const ring = document.getElementById('colorRing');
  const colorMap = { red:'#e63946', yellow:'#f9c74f', green:'#43aa8b', blue:'#4361ee', wild:'#9b5de5' };
  const c = colorMap[color] || colorMap.wild;
  ring.style.borderColor = c;
  ring.style.boxShadow = `0 0 20px ${c}60, 0 0 40px ${c}30`;
}

function cardColorClass(card, currentColor) {
  if (card.type === 'wild' || card.type === 'wild4') {
    return `card-wild`;
  }
  return `card-${card.color}`;
}

function cardDisplayValue(card) {
  const labels = { skip: '⊘', reverse: '↺', draw2: '+2', wild: '🌈', wild4: '+4' };
  if (card.type === 'number') return card.value;
  return labels[card.type] || card.value;
}

function buildCardHTML(card, currentColor) {
  const v = cardDisplayValue(card);
  return `
    <div class="card-inner">
      <div class="card-value-top">${v}</div>
      <div class="card-value-main">${v}</div>
      <div class="card-value-bottom">${v}</div>
      <div class="card-shine"></div>
    </div>
  `;
}

function renderOpponents(state) {
  const area = document.getElementById('opponentsArea');
  area.innerHTML = '';
  const avatarColors = ['#e63946','#f9c74f','#43aa8b','#4361ee','#9b5de5'];
  state.players.filter(p => p.id !== socket.id).forEach((p, i) => {
    const isActive = state.currentPlayerId === p.id;
    const div = document.createElement('div');
    div.className = `opponent-slot${isActive?' active-turn':''}`;
    div.id = `opp_${p.id.replace(/[^a-z0-9]/gi,'_')}`;
    let catchBtn = '';
    if (p.saidUno && p.cardCount === 1 && state.currentPlayerId !== p.id) {
      catchBtn = `<button class="catch-btn" onclick="catchUno('${p.id}')">TANGKAP!</button>`;
    }
    div.innerHTML = `
      ${p.saidUno ? '<div class="opponent-uno">UNO!</div>' : ''}
      <div class="opponent-avatar">${p.isBot?'🤖':'🎮'}</div>
      <div class="opponent-name">${escHtml(p.name)}</div>
      <div class="opponent-cards">🃏 ${p.cardCount}</div>
      ${catchBtn}
    `;
    area.appendChild(div);
  });
}

function renderHand(state) {
  const isMyTurn = state.currentPlayerId === socket.id;
  const topCard = state.topCard;
  const currentColor = state.currentColor;
  const cards = state.myHand || [];

  const handCards = document.getElementById('handCards');
  handCards.innerHTML = '';
  document.getElementById('handCount').textContent = cards.length;

  cards.forEach((card, idx) => {
    const playable = isMyTurn && canPlay(card, topCard, currentColor, state.drawPending, state.settings?.mode);
    const div = document.createElement('div');
    div.className = `hand-card ${cardColorClass(card, currentColor)}${!isMyTurn?' not-my-turn':playable?' playable':' not-playable'}`;
    div.innerHTML = buildCardHTML(card, currentColor);
    div.onclick = () => handlePlayCard(idx, card, state);
    handCards.appendChild(div);
  });
}

function canPlay(card, topCard, currentColor, drawPending, mode) {
  if (drawPending > 0 && mode === 'stack') {
    return (topCard.type === 'draw2' && card.type === 'draw2') ||
           (topCard.type === 'wild4' && card.type === 'wild4');
  }
  if (drawPending > 0) return false;
  if (card.type === 'wild' || card.type === 'wild4') return true;
  if (card.color === currentColor) return true;
  if (topCard && card.value === topCard.value && card.type === topCard.type) return true;
  return false;
}

function handlePlayCard(idx, card, state) {
  if (state.currentPlayerId !== socket.id) { showToast('Bukan giliranmu!', 'error'); return; }
  const topCard = state.topCard;
  const playable = canPlay(card, topCard, state.currentColor, state.drawPending, state.settings?.mode);
  if (!playable) { showToast('Kartu tidak bisa dimainkan! ❌', 'error'); playSound('error'); return; }

  if (card.type === 'wild' || card.type === 'wild4') {
    pendingWildCardIndex = idx;
    document.getElementById('colorModal').style.display = 'flex';
  } else {
    playSound('play');
    socket.emit('playCard', { cardIndex: idx });
  }
}

function chooseColor(color) {
  document.getElementById('colorModal').style.display = 'none';
  if (pendingWildCardIndex !== null) {
    playSound('play');
    socket.emit('playCard', { cardIndex: pendingWildCardIndex, chosenColor: color });
    pendingWildCardIndex = null;
  }
}

function drawCard() {
  if (!gameState) return;
  if (gameState.currentPlayerId !== socket.id) { showToast('Bukan giliranmu!', 'error'); return; }
  playSound('draw');
  socket.emit('drawCard');
}

function sayUno() {
  playSound('uno');
  socket.emit('sayUno');
}

function catchUno(targetId) {
  socket.emit('catchUno', { targetId });
}

function renderCatchUno(state) {
  // Already handled inside renderOpponents via inline buttons
}

// ─── Win Screen ──────────────────────────────
function showWinScreen(state) {
  const winner = state.winner;
  const isMe = winner?.id === socket.id;
  document.getElementById('winTitle').textContent = isMe ? '🏆 KAMU MENANG!' : '🎮 PERMAINAN SELESAI';
  document.getElementById('winName').textContent = winner?.name || '-';
  document.getElementById('winSubtitle').textContent = isMe ? 'Luar biasa! Kamu berhasil menghabiskan semua kartu!' : `${winner?.name} menghabiskan semua kartunya lebih dulu!`;

  const lb = document.getElementById('leaderboardBox');
  if (state.leaderboard && state.leaderboard.length) {
    lb.innerHTML = '<div style="font-family:var(--font-display);font-size:0.8rem;color:var(--text-muted);margin-bottom:0.5rem;letter-spacing:0.1em;">LEADERBOARD</div>' +
      state.leaderboard.map((row, i) => `
        <div class="lb-row">
          <span class="lb-rank">#${i+1}</span>
          <span>${escHtml(row.name)}</span>
          <span style="color:var(--text-muted)">${((row.time||0)/1000).toFixed(0)}s</span>
        </div>
      `).join('');
  } else {
    lb.innerHTML = '';
  }

  const wp = document.getElementById('winParticles');
  wp.innerHTML = '';
  spawnConfetti(wp);
  if (isMe) playSound('win');
  showScreen('winScreen');
}

// ─── Timer Bar ───────────────────────────────
function startTimerBar(seconds, playerId) {
  const wrap = document.getElementById('timerBarWrap');
  const fill = document.getElementById('timerBarFill');
  const text = document.getElementById('timerText');
  if (!seconds || seconds <= 0) { wrap.style.display = 'none'; return; }
  wrap.style.display = 'block';
  fill.style.width = '100%';
  fill.style.transition = 'none';
  text.textContent = seconds;
  let remaining = seconds;
  clearInterval(timerInterval);
  setTimeout(() => {
    fill.style.transition = `width ${seconds}s linear`;
    fill.style.width = '0%';
  }, 50);
  timerInterval = setInterval(() => {
    remaining--;
    text.textContent = remaining;
    if (remaining <= 0) {
      clearInterval(timerInterval);
      wrap.style.display = 'none';
    }
    if (playerId === socket.id && remaining === 5) showToast('Segera main! ⏰', 'info');
  }, 1000);
}

// ─── Toast ───────────────────────────────────
let toastTimer = null;
function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = `toast show${type?' '+type:''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ─── Socket Events ────────────────────────────
socket.on('connect', () => {
  myId = socket.id;
});

socket.on('roomCreated', ({ code, roomState: rs }) => {
  roomCode = code;
  roomState = rs;
  renderLobby(rs);
  showScreen('lobbyScreen');
  showToast(`Room ${code} dibuat! 🎉`, 'success');
});

socket.on('joinedRoom', ({ code, roomState: rs }) => {
  roomCode = code;
  roomState = rs;
  renderLobby(rs);
  showScreen('lobbyScreen');
  showToast('Berhasil masuk room! 🚀', 'success');
});

socket.on('roomUpdated', (rs) => {
  roomState = rs;
  if (document.getElementById('lobbyScreen').classList.contains('active')) {
    renderLobby(rs);
  }
});

socket.on('gameState', (state) => {
  if (state.status === 'playing' || state.status === 'finished') {
    if (!document.getElementById('gameScreen').classList.contains('active') && state.status === 'playing') {
      showScreen('gameScreen');
      playSound('turn');
    }
    renderGame(state);
  }
});

socket.on('roomState', (rs) => {
  roomState = rs;
});

socket.on('turnTimer', ({ seconds, playerId }) => {
  startTimerBar(seconds, playerId);
  if (playerId === socket.id) {
    playSound('turn');
    showToast('Giliranmu! ⚡', 'info');
  }
});

socket.on('unoCalled', ({ name }) => {
  showToast(`${name} berteriak UNO! 🔴`, 'info');
  playSound('uno');
});

socket.on('unoCaught', ({ catcher, caught }) => {
  showToast(`${catcher} menangkap ${caught} tidak UNO! +2 kartu 😈`, 'error');
});

socket.on('gameOver', ({ winner }) => {
  clearInterval(timerInterval);
});

socket.on('error', ({ msg }) => {
  showToast(msg, 'error');
  playSound('error');
});

socket.on('disconnect', () => {
  showToast('Koneksi terputus. Coba refresh halaman.', 'error');
});
