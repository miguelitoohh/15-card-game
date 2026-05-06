const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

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

let game = {
  players: {},
  playerOrder: [],
  currentPlayer: 1,
  p1Cards: [],
  p2Cards: [],
  picked: {},
  moveLog: [],
  gameOver: false,
  winner: null,
  winningCombo: null,
  stats: {
    p1Wins: 0,
    p2Wins: 0,
    draws: 0,
    totalGames: 0,
    history: []
  }
};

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
    playerCount: game.playerOrder.length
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

io.on("connection", socket => {
  let assignedPlayer = null;

  if (game.playerOrder.length < 2) {
    assignedPlayer = game.playerOrder.length + 1;
    game.players[socket.id] = assignedPlayer;
    game.playerOrder.push(socket.id);
  }

  socket.emit("assignedPlayer", assignedPlayer);
  io.emit("gameState", publicGameState());

  socket.on("pickCard", num => {
    const player = game.players[socket.id];

    if (!player) return;
    if (game.gameOver) return;
    if (player !== game.currentPlayer) return;
    if (game.picked[num]) return;
    if (num < 1 || num > 9) return;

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
    game.stats = {
      p1Wins: 0,
      p2Wins: 0,
      draws: 0,
      totalGames: 0,
      history: []
    };
    resetRound();
    io.emit("gameState", publicGameState());
  });

  socket.on("disconnect", () => {
    const idx = game.playerOrder.indexOf(socket.id);
    if (idx !== -1) {
      game.playerOrder.splice(idx, 1);
      delete game.players[socket.id];

      // Reassign remaining connected player to Player 1.
      const remaining = game.playerOrder[0];
      game.players = {};
      if (remaining) game.players[remaining] = 1;

      resetRound();
      io.emit("playerDisconnected");
      io.emit("gameState", publicGameState());
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`15 Card Game running on port ${PORT}`);
});
