const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(express.static(path.join(__dirname)));

// ─── Game State ────────────────────────────────────────────────────────────────
const rooms = {};

const COLORS = ['red', 'yellow', 'green', 'blue'];
const SPECIAL = ['skip', 'reverse', 'draw2'];
const WILD_TYPES = ['wild', 'wild4'];

function createDeck() {
  const deck = [];
  for (const color of COLORS) {
    deck.push({ color, value: '0', type: 'number' });
    for (let n = 1; n <= 9; n++) {
      deck.push({ color, value: String(n), type: 'number' });
      deck.push({ color, value: String(n), type: 'number' });
    }
    for (const sp of SPECIAL) {
      deck.push({ color, value: sp, type: sp });
      deck.push({ color, value: sp, type: sp });
    }
  }
  for (const w of WILD_TYPES) {
    for (let i = 0; i < 4; i++) {
      deck.push({ color: 'wild', value: w, type: w });
    }
  }
  return shuffle(deck);
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function canPlay(card, topCard, currentColor) {
  if (card.type === 'wild' || card.type === 'wild4') return true;
  if (card.color === currentColor) return true;
  if (card.value === topCard.value) return true;
  return false;
}

function createBot(id) {
  return { id, name: botName(), isBot: true, hand: [], saidUno: false };
}

const botNames = ['Aria🤖', 'Vex🤖', 'Nyx🤖', 'Zara🤖', 'Orion🤖'];
let botNameIdx = 0;
function botName() { return botNames[botNameIdx++ % botNames.length]; }

function getRoom(code) { return rooms[code]; }

function dealCards(room) {
  room.deck = createDeck();
  room.discardPile = [];
  for (const p of room.players) p.hand = [];
  for (let i = 0; i < room.settings.startCards; i++) {
    for (const p of room.players) {
      if (room.deck.length === 0) room.deck = shuffle(room.discardPile.splice(0, room.discardPile.length - 1));
      p.hand.push(room.deck.pop());
    }
  }
  // First card
  let topCard;
  do { topCard = room.deck.pop(); } while (topCard.type === 'wild4');
  room.discardPile.push(topCard);
  room.currentColor = topCard.color === 'wild' ? COLORS[0] : topCard.color;
  room.direction = 1;
  room.currentTurn = 0;
  room.drawPending = 0;
  room.skipNext = false;
  room.status = 'playing';
}

function nextTurn(room, skip = false, times = 1) {
  for (let i = 0; i < times; i++) {
    room.currentTurn = (room.currentTurn + room.direction + room.players.length) % room.players.length;
  }
  if (skip) room.currentTurn = (room.currentTurn + room.direction + room.players.length) % room.players.length;
}

function reshuffleIfNeeded(room) {
  if (room.deck.length === 0) {
    const top = room.discardPile.pop();
    room.deck = shuffle(room.discardPile);
    room.discardPile = [top];
  }
}

function drawCards(room, player, count) {
  for (let i = 0; i < count; i++) {
    reshuffleIfNeeded(room);
    if (room.deck.length > 0) player.hand.push(room.deck.pop());
  }
}

function broadcastGameState(room) {
  const code = room.code;
  for (const p of room.players) {
    if (!p.isBot) {
      const state = buildStateFor(room, p.id);
      io.to(p.id).emit('gameState', state);
    }
  }
  io.to(`room:${code}`).emit('roomState', buildRoomState(room));
}

function buildStateFor(room, playerId) {
  return {
    players: room.players.map(p => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      cardCount: p.hand.length,
      saidUno: p.saidUno,
      isCurrentTurn: room.players[room.currentTurn]?.id === p.id
    })),
    myHand: room.players.find(p => p.id === playerId)?.hand || [],
    topCard: room.discardPile[room.discardPile.length - 1],
    currentColor: room.currentColor,
    currentPlayerId: room.players[room.currentTurn]?.id,
    direction: room.direction,
    drawPending: room.drawPending,
    deckCount: room.deck.length,
    status: room.status,
    winner: room.winner,
    settings: room.settings,
    leaderboard: room.leaderboard || []
  };
}

function buildRoomState(room) {
  return {
    code: room.code,
    status: room.status,
    hostId: room.hostId,
    settings: room.settings,
    players: room.players.map(p => ({
      id: p.id, name: p.name, isBot: p.isBot, cardCount: p.hand?.length || 0
    }))
  };
}

function checkWin(room, player) {
  if (player.hand.length === 0) {
    room.status = 'finished';
    room.winner = { id: player.id, name: player.name };
    if (!room.leaderboard) room.leaderboard = [];
    room.leaderboard.push({ name: player.name, time: Date.now() - room.startTime });
    clearTurnTimer(room);
    broadcastGameState(room);
    io.to(`room:${room.code}`).emit('gameOver', { winner: room.winner });
  }
}

// ─── Turn Timer ────────────────────────────────────────────────────────────────
function clearTurnTimer(room) {
  if (room.turnTimer) { clearTimeout(room.turnTimer); room.turnTimer = null; }
}

function startTurnTimer(room) {
  clearTurnTimer(room);
  const secs = room.settings.turnTime;
  if (!secs || secs <= 0) return;
  io.to(`room:${room.code}`).emit('turnTimer', { seconds: secs, playerId: room.players[room.currentTurn]?.id });
  room.turnTimer = setTimeout(() => {
    const cur = room.players[room.currentTurn];
    if (!cur) return;
    // Auto draw
    drawCards(room, cur, 1);
    cur.saidUno = false;
    nextTurn(room);
    broadcastGameState(room);
    startTurnTimer(room);
    if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
  }, secs * 1000);
}

// ─── Bot Logic ─────────────────────────────────────────────────────────────────
function scheduleBotTurn(room) {
  if (room.status !== 'playing') return;
  const delay = 1000 + Math.random() * 1000;
  setTimeout(() => doBotTurn(room), delay);
}

function doBotTurn(room) {
  if (room.status !== 'playing') return;
  const bot = room.players[room.currentTurn];
  if (!bot || !bot.isBot) return;

  const topCard = room.discardPile[room.discardPile.length - 1];

  // Stack mode: must draw if pending
  if (room.drawPending > 0) {
    const stackCard = bot.hand.find(c => {
      if (room.settings.mode === 'stack' && topCard.type === 'draw2' && c.type === 'draw2') return true;
      if (room.settings.mode === 'stack' && topCard.type === 'wild4' && c.type === 'wild4') return true;
      return false;
    });
    if (stackCard) {
      playBotCard(room, bot, stackCard);
      return;
    }
    drawCards(room, bot, room.drawPending);
    room.drawPending = 0;
    nextTurn(room);
    broadcastGameState(room);
    startTurnTimer(room);
    if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
    return;
  }

  const playable = bot.hand.filter(c => canPlay(c, topCard, room.currentColor));
  if (playable.length === 0) {
    drawCards(room, bot, 1);
    const newCard = bot.hand[bot.hand.length - 1];
    if (canPlay(newCard, topCard, room.currentColor)) {
      playBotCard(room, bot, newCard);
      return;
    }
    nextTurn(room);
    broadcastGameState(room);
    startTurnTimer(room);
    if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
    return;
  }

  // Prefer non-wild first
  const preferred = playable.find(c => c.type !== 'wild' && c.type !== 'wild4') || playable[0];
  playBotCard(room, bot, preferred);
}

function playBotCard(room, bot, card) {
  const idx = bot.hand.indexOf(card);
  bot.hand.splice(idx, 1);
  room.discardPile.push(card);

  if (card.type === 'wild' || card.type === 'wild4') {
    // Pick most common color in hand
    const counts = {};
    for (const c of bot.hand) if (c.color !== 'wild') counts[c.color] = (counts[c.color] || 0) + 1;
    room.currentColor = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || COLORS[Math.floor(Math.random() * 4)];
  } else {
    room.currentColor = card.color;
  }

  bot.saidUno = bot.hand.length === 1;
  applyCardEffect(room, card, bot);
}

function applyCardEffect(room, card, player) {
  if (card.type === 'reverse') {
    room.direction *= -1;
    if (room.players.length === 2) {
      nextTurn(room);
      broadcastGameState(room);
      startTurnTimer(room);
      if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
      checkWin(room, player);
      return;
    }
  }
  if (card.type === 'skip') {
    nextTurn(room, false, 2);
    broadcastGameState(room);
    startTurnTimer(room);
    if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
    checkWin(room, player);
    return;
  }
  if (card.type === 'draw2') {
    if (room.settings.mode === 'stack') {
      room.drawPending = (room.drawPending || 0) + 2;
      nextTurn(room);
    } else {
      nextTurn(room);
      const next = room.players[room.currentTurn];
      drawCards(room, next, 2);
      nextTurn(room);
    }
    broadcastGameState(room);
    startTurnTimer(room);
    if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
    checkWin(room, player);
    return;
  }
  if (card.type === 'wild4') {
    if (room.settings.mode === 'stack') {
      room.drawPending = (room.drawPending || 0) + 4;
      nextTurn(room);
    } else {
      nextTurn(room);
      const next = room.players[room.currentTurn];
      drawCards(room, next, 4);
      nextTurn(room);
    }
    broadcastGameState(room);
    startTurnTimer(room);
    if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
    checkWin(room, player);
    return;
  }

  nextTurn(room);
  broadcastGameState(room);
  startTurnTimer(room);
  if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
  checkWin(room, player);
}

// ─── Socket Events ─────────────────────────────────────────────────────────────
io.on('connection', (socket) => {

  socket.on('createRoom', ({ name, settings }) => {
    let code;
    do { code = generateRoomCode(); } while (rooms[code]);
    const player = { id: socket.id, name, isBot: false, hand: [], saidUno: false };
    const room = {
      code,
      hostId: socket.id,
      status: 'lobby',
      settings: {
        mode: settings.mode || 'normal',
        maxPlayers: settings.maxPlayers || 4,
        startCards: settings.startCards || 7,
        turnTime: settings.turnTime || 30
      },
      players: [player],
      deck: [],
      discardPile: [],
      currentColor: null,
      direction: 1,
      currentTurn: 0,
      drawPending: 0,
      winner: null,
      leaderboard: [],
      startTime: null
    };
    rooms[code] = room;
    socket.join(`room:${code}`);
    socket.data.roomCode = code;
    socket.emit('roomCreated', { code, roomState: buildRoomState(room) });
  });

  socket.on('joinRoom', ({ name, code }) => {
    const room = getRoom(code.toUpperCase());
    if (!room) { socket.emit('error', { msg: 'Room tidak ditemukan.' }); return; }
    if (room.status !== 'lobby') { socket.emit('error', { msg: 'Permainan sudah dimulai.' }); return; }
    if (room.players.filter(p => !p.isBot).length >= room.settings.maxPlayers) {
      socket.emit('error', { msg: 'Room penuh.' }); return;
    }
    const player = { id: socket.id, name, isBot: false, hand: [], saidUno: false };
    room.players.push(player);
    socket.join(`room:${code.toUpperCase()}`);
    socket.data.roomCode = code.toUpperCase();
    socket.emit('joinedRoom', { code: room.code, roomState: buildRoomState(room) });
    io.to(`room:${room.code}`).emit('roomUpdated', buildRoomState(room));
  });

  socket.on('startGame', () => {
    const room = getRoom(socket.data.roomCode);
    if (!room || room.hostId !== socket.id) return;
    // Fill empty slots with bots
    while (room.players.length < room.settings.maxPlayers) {
      const bot = createBot(`bot_${Date.now()}_${Math.random()}`);
      room.players.push(bot);
    }
    if (room.settings.maxPlayers === 1) {
      // Solo: add bots to make it 2 at least
      if (room.players.length < 2) room.players.push(createBot(`bot_solo_${Date.now()}`));
    }
    room.startTime = Date.now();
    dealCards(room);
    broadcastGameState(room);
    startTurnTimer(room);
    if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
  });

  socket.on('playCard', ({ cardIndex, chosenColor }) => {
    const room = getRoom(socket.data.roomCode);
    if (!room || room.status !== 'playing') return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;
    if (room.players[room.currentTurn].id !== socket.id) { socket.emit('error', { msg: 'Bukan giliran kamu!' }); return; }

    const card = player.hand[cardIndex];
    if (!card) return;
    const topCard = room.discardPile[room.discardPile.length - 1];

    // Stack mode draw pending check
    if (room.drawPending > 0) {
      const isStackable = (room.settings.mode === 'stack' && topCard.type === 'draw2' && card.type === 'draw2') ||
        (room.settings.mode === 'stack' && topCard.type === 'wild4' && card.type === 'wild4');
      if (!isStackable) { socket.emit('error', { msg: `Kamu harus ambil ${room.drawPending} kartu!` }); return; }
    } else {
      if (!canPlay(card, topCard, room.currentColor)) { socket.emit('error', { msg: 'Kartu tidak bisa dimainkan!' }); return; }
    }

    player.hand.splice(cardIndex, 1);
    room.discardPile.push(card);

    if (card.type === 'wild' || card.type === 'wild4') {
      room.currentColor = chosenColor || COLORS[0];
    } else {
      room.currentColor = card.color;
    }

    player.saidUno = player.hand.length === 1;
    clearTurnTimer(room);
    applyCardEffect(room, card, player);
    checkWin(room, player);
  });

  socket.on('drawCard', () => {
    const room = getRoom(socket.data.roomCode);
    if (!room || room.status !== 'playing') return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;
    if (room.players[room.currentTurn].id !== socket.id) return;

    if (room.drawPending > 0) {
      drawCards(room, player, room.drawPending);
      room.drawPending = 0;
    } else {
      drawCards(room, player, 1);
    }
    player.saidUno = false;
    clearTurnTimer(room);
    nextTurn(room);
    broadcastGameState(room);
    startTurnTimer(room);
    if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
  });

  socket.on('sayUno', () => {
    const room = getRoom(socket.data.roomCode);
    if (!room) return;
    const player = room.players.find(p => p.id === socket.id);
    if (player && player.hand.length === 1) {
      player.saidUno = true;
      io.to(`room:${room.code}`).emit('unoCalled', { name: player.name });
      broadcastGameState(room);
    }
  });

  socket.on('catchUno', ({ targetId }) => {
    const room = getRoom(socket.data.roomCode);
    if (!room) return;
    const target = room.players.find(p => p.id === targetId);
    if (target && target.hand.length === 1 && !target.saidUno) {
      drawCards(room, target, 2);
      io.to(`room:${room.code}`).emit('unoCaught', { catcher: room.players.find(p => p.id === socket.id)?.name, caught: target.name });
      broadcastGameState(room);
    }
  });

  socket.on('leaveRoom', () => handleLeave(socket));

  socket.on('disconnect', () => handleLeave(socket));

  function handleLeave(socket) {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms[code];
    if (!room) return;
    room.players = room.players.filter(p => p.id !== socket.id);
    if (room.players.filter(p => !p.isBot).length === 0) {
      clearTurnTimer(room);
      delete rooms[code];
      return;
    }
    if (room.hostId === socket.id) room.hostId = room.players.find(p => !p.isBot)?.id;
    if (room.status === 'playing') {
      if (room.currentTurn >= room.players.length) room.currentTurn = 0;
      broadcastGameState(room);
      if (room.players[room.currentTurn]?.isBot) scheduleBotTurn(room);
    } else {
      io.to(`room:${code}`).emit('roomUpdated', buildRoomState(room));
    }
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🃏 UNO Royale running on port ${PORT}`));
