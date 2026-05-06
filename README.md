# Multiplayer 15 Card Game Logger

This is a live multiplayer version of the 15 card game for PBAT data collection.

## What it does

- Two players can join from two different devices.
- Player 1 and Player 2 take turns picking cards.
- A picked card becomes blank/empty so both players can see it is gone.
- The site logs every move.
- It checks for winning combinations that add to 15.
- It calculates Player 1 win %, Player 2 win %, and draw %.
- It generates PBAT report text with calculations.

## How to run locally

1. Install Node.js from https://nodejs.org
2. Open this folder in Terminal or Command Prompt.
3. Run:

npm install

4. Run:

npm start

5. Open:

http://localhost:3000

For another device on the same Wi-Fi, use your computer's local IP address instead of localhost.

## How to put it online

You need a host that supports Node.js and WebSockets, such as Render, Railway, or Replit. A normal static website host is not enough because multiplayer needs a server.

A .com domain is possible, but you must buy the domain separately and connect it to the hosting service.
