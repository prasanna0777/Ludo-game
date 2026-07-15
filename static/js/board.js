/**
 * board.js — Renders the Ludo board and tokens as absolutely
 * positioned, percentage-sized DOM elements (so it stays responsive
 * with no resize listeners needed). Pure rendering + DOM event wiring
 * — all rules live in engine.js.
 */
(function (global) {
  "use strict";

  const { PATH, START_INDEX, SAFE_GLOBAL_INDICES, HOME_COLUMNS, BASE_SLOTS, CENTER_CELL } =
    global.LUDO;

  const CELL_PCT = 100 / 15;
  const TOKEN_PCT = CELL_PCT * 0.8;

  const COLOR_ORDER = ["red", "green", "yellow", "blue"];

  class BoardRenderer {
    constructor(boardEl, callbacks) {
      this.boardEl = boardEl;
      this.callbacks = callbacks || {};
      this.tokenEls = {}; // "color-id" -> element
      this._buildGrid();
      this._buildHomeBoxes();
      this.tokenLayer = document.createElement("div");
      this.tokenLayer.className = "token-layer";
      this.tokenLayer.style.position = "absolute";
      this.tokenLayer.style.inset = "0";
      this.boardEl.appendChild(this.tokenLayer);
    }

    _cellInfo(r, c) {
      if (r === CENTER_CELL[0] && c === CENTER_CELL[1]) return { type: "center" };

      for (let i = 0; i < PATH.length; i++) {
        if (PATH[i][0] === r && PATH[i][1] === c) {
          const info = { type: "path" };
          if (SAFE_GLOBAL_INDICES.has(i)) info.safe = true;
          for (const color of COLOR_ORDER) {
            if (START_INDEX[color] === i) info.start = color;
          }
          return info;
        }
      }
      for (const color of COLOR_ORDER) {
        for (const cell of HOME_COLUMNS[color]) {
          if (cell[0] === r && cell[1] === c) return { type: "lane", color };
        }
      }
      return { type: "filler" };
    }

    _buildGrid() {
      this.boardEl.innerHTML = "";
      for (let r = 0; r < 15; r++) {
        for (let c = 0; c < 15; c++) {
          const cell = document.createElement("div");
          cell.className = "cell";
          if (r <= 5 && c <= 5) {
            cell.classList.add("home-red");
          } else if (r <= 5 && c >= 9) {
            cell.classList.add("home-green");
          } else if (r >= 9 && c <= 5) {
            cell.classList.add("home-yellow");
          } else if (r >= 9 && c >= 9) {
            cell.classList.add("home-blue");
          } else {
            const info = this._cellInfo(r, c);
            if (info.type === "center") cell.classList.add("center-cell");
            else if (info.type === "lane") cell.classList.add("path-cell", `lane-${info.color}`);
            else {
              cell.classList.add("path-cell");
              if (info.safe) cell.classList.add("safe-cell");
              if (info.start) cell.classList.add(`start-${info.start}`);
            }
          }
          this.boardEl.appendChild(cell);
        }
      }
    }

    _buildHomeBoxes() {
      const quadrants = {
        red: { top: 1, left: 1 },
        green: { top: 1, left: 10 },
        yellow: { top: 10, left: 1 },
        blue: { top: 10, left: 10 },
      };
      for (const color of COLOR_ORDER) {
        const q = quadrants[color];
        const box = document.createElement("div");
        box.className = "home-box";
        box.style.top = `${q.top * CELL_PCT}%`;
        box.style.left = `${q.left * CELL_PCT}%`;
        box.style.width = `${4 * CELL_PCT}%`;
        box.style.height = `${4 * CELL_PCT}%`;
        for (let i = 0; i < 4; i++) {
          const slot = document.createElement("div");
          slot.className = "home-slot";
          box.appendChild(slot);
        }
        this.boardEl.appendChild(box);
      }
    }

    /** Compute {top, left} in % for a token given its logical position. */
    _positionFor(color, pos, slotIndexInBase, occupantIndex, occupantCount) {
      let row, col;
      if (pos === -1) {
        [row, col] = BASE_SLOTS[color][slotIndexInBase];
        return { top: row * CELL_PCT - TOKEN_PCT / 2, left: col * CELL_PCT - TOKEN_PCT / 2 };
      }
      const cellRC = global.LUDO.cellForToken(color, pos);
      [row, col] = cellRC;
      const base = { top: row * CELL_PCT, left: col * CELL_PCT };
      // Offset multiple tokens sharing one cell into a small 2x2 cluster.
      const offsets = [
        [0.12, 0.12],
        [0.12, 0.55],
        [0.55, 0.12],
        [0.55, 0.55],
      ];
      const shrink = occupantCount > 1 ? 0.6 : 1;
      const [oy, ox] = offsets[occupantIndex % 4];
      const cellSizePct = CELL_PCT;
      const tokenSize = TOKEN_PCT * shrink;
      return {
        top: base.top + oy * cellSizePct - (occupantCount > 1 ? 0 : (TOKEN_PCT - tokenSize) / 2),
        left: base.left + ox * cellSizePct - (occupantCount > 1 ? 0 : (TOKEN_PCT - tokenSize) / 2),
        size: tokenSize,
      };
    }

    /** Full re-render of every token's position based on engine state. */
    render(engine) {
      // Group tokens by the exact cell they occupy so we can offset them.
      const cellGroups = {}; // key -> [{color,id}]
      const baseGroups = {}; // color -> [ids in base, in id order]

      for (const color of engine.colors) {
        baseGroups[color] = [];
        for (const token of engine.tokens[color]) {
          if (token.pos === -1) {
            baseGroups[color].push(token.id);
          } else {
            const rc = global.LUDO.cellForToken(color, token.pos);
            const key = `${rc[0]},${rc[1]}`;
            if (!cellGroups[key]) cellGroups[key] = [];
            cellGroups[key].push({ color, id: token.id, pos: token.pos });
          }
        }
      }

      const seenKeys = new Set();
      for (const key in cellGroups) {
        const group = cellGroups[key];
        group.forEach((entry, idx) => {
          this._placeToken(entry.color, entry.id, entry.pos, null, idx, group.length);
          seenKeys.add(`${entry.color}-${entry.id}`);
        });
      }
      for (const color in baseGroups) {
        baseGroups[color].forEach((id, idx) => {
          this._placeToken(color, id, -1, idx, 0, 1);
          seenKeys.add(`${color}-${id}`);
        });
      }
    }

    _placeToken(color, id, pos, slotIndexInBase, occupantIndex, occupantCount) {
      const key = `${color}-${id}`;
      let el = this.tokenEls[key];
      if (!el) {
        el = document.createElement("div");
        el.className = `token tok-${color}`;
        el.dataset.color = color;
        el.dataset.id = id;
        el.addEventListener("click", () => {
          if (this.callbacks.onTokenClick) this.callbacks.onTokenClick(color, id);
        });
        this.tokenLayer.appendChild(el);
        this.tokenEls[key] = el;
      }
      const p = this._positionFor(color, pos, slotIndexInBase, occupantIndex, occupantCount);
      const size = p.size || TOKEN_PCT;
      el.style.width = `${size}%`;
      el.style.height = `${size}%`;
      el.style.top = `${p.top}%`;
      el.style.left = `${p.left}%`;
    }

    highlightMovable(colorTokenPairs) {
      this.clearHighlights();
      colorTokenPairs.forEach(([color, id]) => {
        const el = this.tokenEls[`${color}-${id}`];
        if (el) el.classList.add("movable", "selectable-glow");
      });
    }

    clearHighlights() {
      Object.values(this.tokenEls).forEach((el) =>
        el.classList.remove("movable", "selectable-glow")
      );
    }

    playCaptureAnim(color, id) {
      const el = this.tokenEls[`${color}-${id}`];
      if (!el) return;
      el.classList.add("captured");
      setTimeout(() => el.classList.remove("captured"), 500);
    }

    playArriveAnim(color, id) {
      const el = this.tokenEls[`${color}-${id}`];
      if (!el) return;
      el.classList.add("arrived");
      setTimeout(() => el.classList.remove("arrived"), 650);
    }
  }

  global.BoardRenderer = BoardRenderer;
})(window);
