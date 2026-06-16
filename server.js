const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = '1962';
const MAX_PLAYERS = 15;
const MAX_BLOCKS_PER_PLAYER = 6;

// ── Palette of 15 distinct, vibrant colors ─────────────────────────────────
const COLOR_PALETTE = [
  { name: 'Red',    hex: '#EF4444' },
  { name: 'Blue',   hex: '#3B82F6' },
  { name: 'Green',  hex: '#22C55E' },
  { name: 'Yellow', hex: '#EAB308' },
  { name: 'Purple', hex: '#A855F7' },
  { name: 'Orange', hex: '#F97316' },
  { name: 'Pink',   hex: '#EC4899' },
  { name: 'Cyan',   hex: '#06B6D4' },
  { name: 'Lime',   hex: '#84CC16' },
  { name: 'Indigo', hex: '#6366F1' },
  { name: 'Rose',   hex: '#F43F5E' },
  { name: 'Teal',   hex: '#14B8A6' },
  { name: 'Amber',  hex: '#F59E0B' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Sky',    hex: '#0EA5E9' },
];

// ── Game state ─────────────────────────────────────────────────────────────
let gameState = {
  phase: 'lobby',      // lobby | playing | won
  players: {},         // socketId → { name, color, colorHex, carPos, connected }
  blocks: [],          // [{ id, colorHex, ownerName }]
  goalOrder: [],       // [colorHex] — the target sorted order
  winner: null,
  chatMessages: [],
  startedAt: null,
  moves: 0,
};

function takenColors() {
  return Object.values(gameState.players).map(p => p.colorHex);
}

function availableColors() {
  const taken = new Set(takenColors());
  return COLOR_PALETTE.filter(c => !taken.has(c.hex));
}

function buildBlocks() {
  // Assign each player MAX_BLOCKS_PER_PLAYER blocks (capped at 45 total)
  const players = Object.values(gameState.players);
  const blocksPerPlayer = Math.min(MAX_BLOCKS_PER_PLAYER, Math.floor(45 / players.length));
  let blocks = [];
  players.forEach(p => {
    for (let i = 0; i < blocksPerPlayer; i++) {
      blocks.push({ id: `${p.colorHex}-${i}`, colorHex: p.colorHex, ownerName: p.name });
    }
  });
  // Shuffle blocks randomly for initial state
  for (let i = blocks.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
  }
  return blocks;
}

function buildGoalOrder(blocks) {
  // Goal: all blocks of same color grouped together, colors in palette order
  const colors = [...new Set(blocks.map(b => b.colorHex))];
  const paletteOrder = COLOR_PALETTE.map(c => c.hex);
  colors.sort((a, b) => paletteOrder.indexOf(a) - paletteOrder.indexOf(b));
  let goal = [];
  colors.forEach(c => {
    blocks.filter(b => b.colorHex === c).forEach(b => goal.push(b.id));
  });
  return goal; // array of block IDs in correct order
}

function isWon() {
  if (!gameState.blocks.length) return false;
  const currentOrder = gameState.blocks.map(b => b.id).join(',');
  const goalOrder = gameState.goalOrder.join(',');
  return currentOrder === goalOrder;
}

function broadcastState() {
  const players = Object.values(gameState.players);
  io.emit('state_update', {
    phase: gameState.phase,
    players: players.map(p => ({
      name: p.name, color: p.color, colorHex: p.colorHex,
      carPos: p.carPos, connected: p.connected
    })),
    blocks: gameState.blocks,
    goalOrder: gameState.goalOrder,
    winner: gameState.winner,
    moves: gameState.moves,
    availableColors: availableColors(),
    startedAt: gameState.startedAt,
  });
}

function broadcastChat(msg) {
  gameState.chatMessages.push(msg);
  if (gameState.chatMessages.length > 50) gameState.chatMessages.shift();
  io.emit('chat', msg);
}

// ── Socket.io ──────────────────────────────────────────────────────────────
io.on('connection', (socket) => {

  // Send current state + chat history on join
  socket.emit('state_update', {
    phase: gameState.phase,
    players: Object.values(gameState.players).map(p => ({
      name: p.name, color: p.color, colorHex: p.colorHex,
      carPos: p.carPos, connected: p.connected
    })),
    blocks: gameState.blocks,
    goalOrder: gameState.goalOrder,
    winner: gameState.winner,
    moves: gameState.moves,
    availableColors: availableColors(),
    startedAt: gameState.startedAt,
  });
  socket.emit('chat_history', gameState.chatMessages);

  // ── Admin login ──
  socket.on('admin_login', ({ password }, cb) => {
    if (password === ADMIN_PASSWORD) {
      socket.isAdmin = true;
      cb({ ok: true });
    } else {
      cb({ ok: false, error: 'Wrong password' });
    }
  });

  // ── Player join ──
  socket.on('join', ({ name, colorHex }, cb) => {
    name = (name || '').trim().slice(0, 20);
    if (!name) return cb({ ok: false, error: 'Name required' });
    if (gameState.phase !== 'lobby') return cb({ ok: false, error: 'Game already started' });
    if (Object.keys(gameState.players).length >= MAX_PLAYERS)
      return cb({ ok: false, error: 'Room is full (15 players max)' });

    // Check name uniqueness
    const nameTaken = Object.values(gameState.players).some(p => p.name.toLowerCase() === name.toLowerCase());
    if (nameTaken) return cb({ ok: false, error: 'Name already taken' });

    // Check color
    if (takenColors().includes(colorHex)) return cb({ ok: false, error: 'Color already taken' });
    const colorObj = COLOR_PALETTE.find(c => c.hex === colorHex);
    if (!colorObj) return cb({ ok: false, error: 'Invalid color' });

    gameState.players[socket.id] = {
      name, color: colorObj.name, colorHex,
      carPos: 0, connected: true, socketId: socket.id
    };

    broadcastChat({ type: 'system', text: `🎮 ${name} joined with ${colorObj.name}!`, ts: Date.now() });
    cb({ ok: true });
    broadcastState();
  });

  // ── Admin: start game ──
  socket.on('start_game', (cb) => {
    if (!socket.isAdmin) return cb?.({ ok: false, error: 'Not admin' });
    if (Object.keys(gameState.players).length < 1)
      return cb?.({ ok: false, error: 'Need at least 1 player' });
    if (gameState.phase !== 'lobby') return cb?.({ ok: false, error: 'Already started' });

    gameState.blocks = buildBlocks();
    gameState.goalOrder = buildGoalOrder(gameState.blocks);
    gameState.phase = 'playing';
    gameState.startedAt = Date.now();
    gameState.moves = 0;
    gameState.winner = null;

    // Init car positions
    Object.values(gameState.players).forEach(p => { p.carPos = 0; });

    broadcastChat({ type: 'system', text: '🚀 Game started! Sort your colored blocks!', ts: Date.now() });
    cb?.({ ok: true });
    broadcastState();
  });

  // ── Admin: reset game ──
  socket.on('reset_game', () => {
    if (!socket.isAdmin) return;
    gameState = {
      phase: 'lobby', players: {}, blocks: [], goalOrder: [],
      winner: null, chatMessages: [], startedAt: null, moves: 0,
    };
    io.emit('force_reload');
  });

  // ── Move car ──
  socket.on('move_car', ({ direction }) => {
    if (gameState.phase !== 'playing') return;
    const player = gameState.players[socket.id];
    if (!player) return;

    const totalBlocks = gameState.blocks.length;
    if (direction === 'left' && player.carPos > 0) {
      player.carPos--;
    } else if (direction === 'right' && player.carPos < totalBlocks - 1) {
      player.carPos++;
    } else {
      return;
    }

    broadcastState();
  });

  // ── Push block ──
  socket.on('push_block', ({ direction }) => {
    if (gameState.phase !== 'playing') return;
    const player = gameState.players[socket.id];
    if (!player) return;

    const pos = player.carPos;
    const block = gameState.blocks[pos];
    if (!block) return;
    if (block.colorHex !== player.colorHex) return; // can only push own blocks

    const targetPos = direction === 'left' ? pos - 1 : pos + 1;
    if (targetPos < 0 || targetPos >= gameState.blocks.length) return;

    // Swap the block with whatever is at targetPos
    [gameState.blocks[pos], gameState.blocks[targetPos]] = [gameState.blocks[targetPos], gameState.blocks[pos]];
    player.carPos = targetPos;
    gameState.moves++;

    // Check win
    if (isWon()) {
      gameState.phase = 'won';
      // Find who made the last push — the player who just moved
      gameState.winner = player.name;
      broadcastChat({ type: 'system', text: `🏆 ${player.name} completed the sort! Total moves: ${gameState.moves}`, ts: Date.now() });
    }

    broadcastState();
  });

  // ── Chat ──
  socket.on('chat_msg', ({ text }) => {
    const player = gameState.players[socket.id];
    if (!player) return;
    text = (text || '').trim().slice(0, 200);
    if (!text) return;
    broadcastChat({ type: 'player', name: player.name, colorHex: player.colorHex, text, ts: Date.now() });
  });

  // ── Disconnect ──
  socket.on('disconnect', () => {
    if (gameState.players[socket.id]) {
      gameState.players[socket.id].connected = false;
      broadcastState();
    }
  });
});

// ── Static ─────────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));
app.get('/{*path}', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

server.listen(PORT, () => console.log(`ColorSort Racer running on port ${PORT}`));
