/**
 * main.js — Wires engine.js + board.js + ai.js + audio.js + network.js
 * together into the playable game screen. Handles: mode/color setup,
 * the roll -> highlight -> move -> next-turn loop, AI turns, online
 * synchronization, save/restart/undo, and the win celebration.
 */
(function () {
  "use strict";

  const CFG = window.LUDO_CONFIG;
  const BOARD_ORDER = ["red", "green", "blue", "yellow"];
  const DISPLAY_NAMES = { red: "Red", green: "Green", yellow: "Yellow", blue: "Blue" };

  const boardEl = document.getElementById("board");
  const rollBtn = document.getElementById("rollBtn");
  const diceEl = document.getElementById("dice");
  const diceValueEl = document.getElementById("diceValue");
  const diceHintEl = document.getElementById("diceHint");
  const turnTextEl = document.getElementById("turnText");
  const turnDotEl = document.getElementById("turnDot");
  const playersPanelEl = document.getElementById("playersPanel");
  const modeConfigModal = document.getElementById("modeConfigModal");
  const colorPickerEl = document.getElementById("colorPicker");
  const startGameBtn = document.getElementById("startGameBtn");
  const winModal = document.getElementById("winModal");
  const winTextEl = document.getElementById("winText");

  let engine = null;
  let renderer = null;
  let net = null;
  let aiColors = new Set();
  let awaitingSelection = false;
  let movableIds = [];
  let undoStack = [];
  const soundOn = localStorage.getItem("ludo_sound") !== "off";
  const musicOn = localStorage.getItem("ludo_music") === "on";
  ludoAudio.setSound(soundOn);
  ludoAudio.setMusic(musicOn);
  if (localStorage.getItem("ludo_dark") === "on") document.body.classList.add("dark-mode");

  // ---------------------------------------------------------------
  // Setup: choose colors (local modes) or read assignment (online)
  // ---------------------------------------------------------------

  function requiredHumanCount() {
    if (CFG.mode === "ai") return 1;
    if (CFG.mode === "2p") return 2;
    if (CFG.mode === "3p") return 3;
    return 4;
  }

  function initLocalSetup() {
    const need = requiredHumanCount();
    const selected = new Set();
    colorPickerEl.innerHTML = "";
    BOARD_ORDER.forEach((color) => {
      const sw = document.createElement("div");
      sw.className = `color-swatch cs-${color}`;
      sw.title = DISPLAY_NAMES[color];
      sw.addEventListener("click", () => {
        if (selected.has(color)) {
          selected.delete(color);
          sw.classList.remove("selected");
        } else if (selected.size < need) {
          selected.add(color);
          sw.classList.add("selected");
        }
        startGameBtn.disabled = selected.size !== need;
      });
      colorPickerEl.appendChild(sw);
    });
    startGameBtn.disabled = true;
    startGameBtn.onclick = () => {
      ludoAudio.buttonClick();
      const humanColors = BOARD_ORDER.filter((c) => selected.has(c));
      const activeColors =
        CFG.mode === "ai" ? BOARD_ORDER.slice() : BOARD_ORDER.filter((c) => selected.has(c));
      aiColors = new Set(CFG.mode === "ai" ? activeColors.filter((c) => !selected.has(c)) : []);
      startGame(activeColors);
      modeConfigModal.classList.add("hidden");
    };
  }

  function startGame(activeColors) {
    engine = new LUDO.LudoEngine(activeColors);
    renderer = new BoardRenderer(boardEl, { onTokenClick: handleTokenClick });
    renderer.render(engine);
    buildPlayersPanel();
    updateTurnUI();
    ludoAudio.gameStart();
    maybeTriggerAI();
  }

  // ---------------------------------------------------------------
  // Online setup
  // ---------------------------------------------------------------

  function initOnlineSetup() {
    modeConfigModal.classList.add("hidden");
    const activeColors = BOARD_ORDER.slice(); // simplification: fixed 4-seat board order
    engine = new LUDO.LudoEngine(activeColors);
    renderer = new BoardRenderer(boardEl, { onTokenClick: handleTokenClick });
    renderer.render(engine);
    buildPlayersPanel();
    updateTurnUI();

    net = new LudoNetwork(CFG.roomCode);
    net.on("open", () => net.join(CFG.myColor, "Player"));
    net.on("state_sync", (data) => {
      if (!data.state || !data.state.colors) return;
      engine = LUDO.LudoEngine.deserialize(data.state);
      renderer.render(engine);
      buildPlayersPanel();
      updateTurnUI();
    });
    net.on("chat", (data) => appendChat(data.display_name || data.color, data.text));
    net.on("player_joined", (data) => appendChat("system", `${data.color} joined the room`));
    net.on("player_left", (data) => appendChat("system", `${data.color} disconnected`));

    const chatForm = document.getElementById("chatForm");
    if (chatForm) {
      chatForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = document.getElementById("chatInput");
        if (!input.value.trim()) return;
        net.sendChat(input.value.trim());
        appendChat("You", input.value.trim());
        input.value = "";
      });
    }
  }

  function appendChat(who, text) {
    const log = document.getElementById("chatLog");
    if (!log) return;
    const line = document.createElement("div");
    line.innerHTML = `<strong>${who}:</strong> ${text}`;
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
  }

  // ---------------------------------------------------------------
  // Players panel + turn indicator
  // ---------------------------------------------------------------

  function buildPlayersPanel() {
    playersPanelEl.innerHTML = "";
    engine.colors.forEach((color) => {
      const row = document.createElement("div");
      row.className = "player-row";
      row.dataset.color = color;
      const isAi = aiColors.has(color);
      const finishedCount = engine.tokens[color].filter((t) => t.pos === 57).length;
      row.style.borderLeftColor = getComputedStyle(document.documentElement).getPropertyValue(
        `--${color === "yellow" ? "yellow-dark" : color}`
      );
      row.innerHTML = `<span class="avatar" style="background:var(--${color})"></span>
        <span>${DISPLAY_NAMES[color]}${isAi ? " (AI)" : ""}${
        CFG.online && color === CFG.myColor ? " (You)" : ""
      }</span><span class="score">${finishedCount}/4 home</span>`;
      playersPanelEl.appendChild(row);
    });
  }

  function updateTurnUI() {
    const color = engine.currentColor;
    turnDotEl.style.background = `var(--${color})`;
    if (CFG.online) {
      turnTextEl.textContent = color === CFG.myColor ? "Your turn" : `${DISPLAY_NAMES[color]}'s turn`;
    } else {
      turnTextEl.textContent = `${DISPLAY_NAMES[color]}'s turn${aiColors.has(color) ? " (AI)" : ""}`;
    }
    document.querySelectorAll(".player-row").forEach((row) => {
      row.classList.toggle("active", row.dataset.color === color);
    });
    const canAct = !CFG.online || color === CFG.myColor;
    rollBtn.disabled = !canAct || engine.hasRolledThisTurn || !!engine.winner;
  }

  // ---------------------------------------------------------------
  // Dice roll + turn flow
  // ---------------------------------------------------------------

  function setDiceFace(value) {
    for (let i = 1; i <= 6; i++) {
      diceEl.querySelector(`.p${i}`).classList.remove("show");
    }
    const FACES = {
      1: [1],
      2: [2, 4],
      3: [2, 1, 4],
      4: [2, 3, 4, 5],
      5: [2, 3, 1, 4, 5],
      6: [2, 3, 6, 4, 5, 1],
    };
    (FACES[value] || []).forEach((p) => diceEl.querySelector(`.p${p}`).classList.add("show"));
    diceValueEl.textContent = value;
  }

  function animateDiceThenRoll(callback) {
    diceEl.classList.add("rolling");
    ludoAudio.diceRoll();
    let ticks = 0;
    const spin = setInterval(() => {
      setDiceFace(1 + Math.floor(Math.random() * 6));
      ticks++;
      if (ticks > 6) {
        clearInterval(spin);
        diceEl.classList.remove("rolling");
        callback();
      }
    }, 70);
  }

  rollBtn.addEventListener("click", () => {
    if (rollBtn.disabled || awaitingSelection) return;
    rollBtn.disabled = true;
    diceHintEl.textContent = "";
    undoStack.push(JSON.parse(JSON.stringify(engine.serialize())));

    animateDiceThenRoll(() => {
      const { value, threeSixCancel } = engine.rollDice();
      setDiceFace(value);
      if (net) net.sendRoll(value);

      if (threeSixCancel) {
        diceHintEl.textContent = "Three 6s in a row — turn forfeited!";
        engine.endTurn();
        syncIfOnline();
        setTimeout(() => {
          updateTurnUI();
          maybeTriggerAI();
        }, 900);
        return;
      }

      const color = engine.currentColor;
      movableIds = engine.getMovableTokens(color, value);

      if (movableIds.length === 0) {
        diceHintEl.textContent = value === 6 ? "No moves available — roll again!" : "No moves available.";
        engine.endTurn();
        syncIfOnline();
        setTimeout(() => {
          updateTurnUI();
          maybeTriggerAI();
        }, 700);
        return;
      }

      if (aiColors.has(color)) {
        diceHintEl.textContent = "AI is thinking...";
        setTimeout(() => {
          const chosen = LUDO_AI.chooseMove(engine, color, value, movableIds);
          performMove(color, chosen, value);
        }, 700);
      } else {
        awaitingSelection = true;
        diceHintEl.textContent = "Tap a glowing token to move it.";
        renderer.highlightMovable(movableIds.map((id) => [color, id]));
      }
    });
  });

  function handleTokenClick(color, tokenId) {
    if (!awaitingSelection) return;
    if (color !== engine.currentColor) return;
    if (CFG.online && color !== CFG.myColor) return;
    if (!movableIds.includes(tokenId)) return;
    performMove(color, tokenId, engine.lastDiceValue);
  }

  function performMove(color, tokenId, diceValue) {
    awaitingSelection = false;
    renderer.clearHighlights();
    const fromCell = engine.tokens[color].find((t) => t.id === tokenId).pos;
    const result = engine.moveToken(color, tokenId, diceValue);
    renderer.render(engine);
    ludoAudio.tokenMove();

    if (net) net.sendMove(tokenId, fromCell, result.newPos);

    result.captured.forEach((cap) => {
      renderer.playCaptureAnim(cap.color, cap.tokenId);
    });
    if (result.captured.length) {
      setTimeout(() => ludoAudio.capture(), 120);
    }
    if (result.finished) {
      renderer.playArriveAnim(color, tokenId);
      ludoAudio.tokenHome();
    }

    buildPlayersPanel();
    syncIfOnline();

    if (result.wonGame) {
      showWinner(color);
      return;
    }

    engine.endTurn();
    syncIfOnline();
    setTimeout(() => {
      updateTurnUI();
      maybeTriggerAI();
    }, 500);
  }

  function maybeTriggerAI() {
    if (engine.winner) return;
    const color = engine.currentColor;
    if (!aiColors.has(color)) return;
    if (engine.hasRolledThisTurn) return;
    setTimeout(() => {
      rollBtn.disabled = false;
      rollBtn.click();
    }, 800);
  }

  function syncIfOnline() {
    if (net) net.syncState(engine.serialize());
  }

  // ---------------------------------------------------------------
  // Win celebration
  // ---------------------------------------------------------------

  function showWinner(color) {
    winTextEl.textContent = `🎉 ${DISPLAY_NAMES[color]} Wins! 🎉`;
    winModal.classList.remove("hidden");
    ludoAudio.winner();
    launchCelebration();
    fetch("/api/match/record/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: CFG.mode, winner_color: color, players: engine.colors }),
    }).catch(() => {});
  }

  function launchCelebration() {
    const layer = document.getElementById("fireworksLayer");
    layer.innerHTML = "";
    const colors = ["#e6352c", "#2fae4e", "#f4c81a", "#2f6fe6", "#ffffff"];
    for (let i = 0; i < 50; i++) {
      const c = document.createElement("div");
      c.className = "confetti-piece";
      c.style.left = `${Math.random() * 100}%`;
      c.style.background = colors[Math.floor(Math.random() * colors.length)];
      c.style.animationDuration = `${1.2 + Math.random() * 1.4}s`;
      c.style.animationDelay = `${Math.random() * 0.6}s`;
      layer.appendChild(c);
    }
    for (let i = 0; i < 24; i++) {
      const s = document.createElement("div");
      s.className = "firework-spark";
      const angle = Math.random() * Math.PI * 2;
      const dist = 60 + Math.random() * 90;
      s.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
      s.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
      s.style.left = "50%";
      s.style.top = "40%";
      s.style.background = colors[Math.floor(Math.random() * colors.length)];
      s.style.animationDelay = `${Math.random() * 0.5}s`;
      layer.appendChild(s);
    }
  }

  document.getElementById("playAgainBtn").addEventListener("click", () => location.reload());

  // ---------------------------------------------------------------
  // Toolbar: undo / save / restart / dark mode
  // ---------------------------------------------------------------

  const undoBtn = document.getElementById("undoBtn");
  if (undoBtn)
    undoBtn.addEventListener("click", () => {
      if (!undoStack.length) {
        diceHintEl.textContent = "Nothing to undo.";
        return;
      }
      const prev = undoStack.pop();
      engine = LUDO.LudoEngine.deserialize(prev);
      awaitingSelection = false;
      renderer.render(engine);
      buildPlayersPanel();
      updateTurnUI();
      diceHintEl.textContent = "Move undone.";
    });

  const saveBtn = document.getElementById("saveBtn");
  if (saveBtn)
    saveBtn.addEventListener("click", async () => {
      try {
        await fetch("/api/save/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: `Ludo ${new Date().toLocaleString()}`, mode: CFG.mode, state: engine.serialize() }),
        });
        diceHintEl.textContent = "Game saved!";
      } catch (e) {
        diceHintEl.textContent = "Could not save game.";
      }
    });

  document.getElementById("restartBtn").addEventListener("click", () => {
    if (confirm("Restart the current game?")) location.reload();
  });

  document.getElementById("darkModeBtn").addEventListener("click", () => {
    document.body.classList.toggle("dark-mode");
    localStorage.setItem("ludo_dark", document.body.classList.contains("dark-mode") ? "on" : "off");
  });

  // ---------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------

  if (CFG.online) {
    initOnlineSetup();
  } else {
    initLocalSetup();
  }
})();
