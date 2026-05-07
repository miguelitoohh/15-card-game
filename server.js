const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

const DATA_FILE = path.join(__dirname, "stats.json");

const winningCombos = [
  [1,5,9],
  [1,6,8],
  [2,4,9],
  [2,5,8],
  [2,6,7],
  [3,4,8],
  [3,5,7],
  [4,5,6]
];

function defaultStats() {
  return { p1Wins: 0, p2Wins: 0, draws: 0, totalGames: 0, history: [] };
}

function loadStats() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    }
  } catch (err) {
    console.log("Could not load stats.json, starting fresh.");
  }
  return defaultStats();
}

let game = {
  players: { 1: null, 2: null },
  socketToPlayer: {},
  currentPlayer: 1,
  p1Cards: [],
  p2Cards: [],
  picked: {},
  moveLog: [],
  gameOver: false,
  winner: null,
  winningCombo: null,
  stats: loadStats()
};

function saveStats() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(game.stats, null, 2));
  } catch (err) {
    console.log("Could not save stats.json:", err.message);
  }
}

function playerCount() {
  return Object.values(game.players).filter(Boolean).length;
}

function publicGameState() {
  return {
    currentPlayer: game.currentPlayer,
    p1Cards: game.p1Cards,
    p2Cards: game.p2Cards,
    picked: game.picked,
    moveLog: game.moveLog,
    gameOver: game.gameOver,
    winner: game.winner,
    winningCombo: game.winningCombo,
    stats: game.stats,
    playerCount: playerCount(),
    player1Connected: Boolean(game.players[1]),
    player2Connected: Boolean(game.players[2])
  };
}

function checkWin(cards) {
  for (const combo of winningCombos) {
    if (combo.every(n => cards.includes(n))) return combo;
  }
  return null;
}

function createStrategyNote(player, num, cards) {
  let notes = [];
  let possible = [];

  for (const combo of winningCombos) {
    if (combo.includes(num)) {
      const ownedInCombo = combo.filter(n => cards.includes(n));
      const missing = combo.filter(n => !cards.includes(n) && !game.picked[n]);
      const blocked = combo.filter(n => game.picked[n] && !cards.includes(n));

      if (ownedInCombo.length >= 1 && blocked.length === 0) {
        possible.push(`${combo.join(" + ")} = 15`);
      }
      if (ownedInCombo.length === 2 && missing.length === 1 && blocked.length === 0) {
        notes.push(`This creates a threat: ${ownedInCombo.join(" + ")} + ${missing[0]} = 15.`);
      }
    }
  }

  if (num === 5) {
    notes.push("5 is strong because it appears in 4 out of the 8 winning combinations.");
  }

  if (possible.length > 0) {
    notes.push(`Possible 15 combinations involving this pick: ${possible.join("; ")}.`);
  }

  const opponentCards = player === 1 ? game.p2Cards : game.p1Cards;
  for (const combo of winningCombos) {
    const opponentHas = combo.filter(n => opponentCards.includes(n));
    if (opponentHas.length === 2 && combo.includes(num)) {
      notes.push(`This blocks Player ${player === 1 ? 2 : 1} from ${combo.join(" + ")} = 15.`);
    }
  }

  if (notes.length === 0) {
    notes.push("This pick does not immediately win, but it may help create or block a future 15 combination.");
  }

  return notes.join(" ");
}

function finishGame(result, combo) {
  game.gameOver = true;
  game.winner = result;
  game.winningCombo = combo;

  if (result === "Player 1 Wins") game.stats.p1Wins++;
  else if (result === "Player 2 Wins") game.stats.p2Wins++;
  else game.stats.draws++;

  game.stats.totalGames++;
  game.stats.history.push({
    gameNumber: game.stats.totalGames,
    result,
    combo: combo ? combo.join(" + ") + " = 15" : "None",
    moves: game.moveLog.map(m => `T${m.turn}: P${m.player} picked ${m.picked}`).join("; ")
  });
  saveStats();
}

function resetRound() {
  game.currentPlayer = 1;
  game.p1Cards = [];
  game.p2Cards = [];
  game.picked = {};
  game.moveLog = [];
  game.gameOver = false;
  game.winner = null;
  game.winningCombo = null;
}

function assignPlayer(socket) {
  if (!game.players[1]) {
    game.players[1] = socket.id;
    game.socketToPlayer[socket.id] = 1;
    return 1;
  }
  if (!game.players[2]) {
    game.players[2] = socket.id;
    game.socketToPlayer[socket.id] = 2;
    return 2;
  }
  return null;
}

io.on("connection", socket => {
  const assignedPlayer = assignPlayer(socket);

  socket.emit("assignedPlayer", assignedPlayer);
  io.emit("gameState", publicGameState());

  socket.on("pickCard", num => {
    const player = game.socketToPlayer[socket.id];

    if (!player) return;
    if (game.gameOver) return;
    if (player !== game.currentPlayer) return;
    if (game.picked[num]) return;
    if (num < 1 || num > 9) return;
    if (playerCount() < 2) return;

    const cards = player === 1 ? game.p1Cards : game.p2Cards;
    cards.push(num);
    game.picked[num] = player;

    const note = createStrategyNote(player, num, cards);

    game.moveLog.push({
      turn: game.moveLog.length + 1,
      player,
      picked: num,
      cards: [...cards],
      note
    });

    const combo = checkWin(cards);

    if (combo) {
      finishGame(`Player ${player} Wins`, combo);
    } else if (Object.keys(game.picked).length === 9) {
      finishGame("No Winner / Draw", null);
    } else {
      game.currentPlayer = player === 1 ? 2 : 1;
    }

    io.emit("gameState", publicGameState());
  });

  socket.on("newGame", () => {
    resetRound();
    io.emit("gameState", publicGameState());
  });

  socket.on("clearStats", () => {
    game.stats = defaultStats();
    saveStats();
    resetRound();
    io.emit("gameState", publicGameState());
  });

  socket.on("disconnect", () => {
    const player = game.socketToPlayer[socket.id];

    if (player) {
      game.players[player] = null;
      delete game.socketToPlayer[socket.id];
      io.emit("playerDisconnected", player);
      io.emit("gameState", publicGameState());
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`15 Card Game running on port ${PORT}`);
});
