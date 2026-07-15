/**
 * engine.js — Authoritative Ludo rules engine.
 *
 * Pure JavaScript, no DOM access here. This module owns:
 *   - board geometry constants (used by board.js to render)
 *   - game state (token positions, whose turn, dice state)
 *   - move legality, captures, blocking, safe squares
 *   - the 6-to-start / extra-turn / three-six rules
 *   - win detection
 *
 * Position encoding per token:
 *   -1        -> sitting in base (not yet on the board)
 *   0..50     -> "relative step" on the 52-cell shared loop, i.e. the
 *                actual board cell is PATH[(START_INDEX[color] + pos) % 52]
 *   51..56    -> inside this color's private 6-cell home column
 *   57        -> finished (reached the centre / home triangle)
 */
(function (global) {
  "use strict";

  const COLORS = ["red", "green", "yellow", "blue"];

  // 52-cell shared outer track, expressed as [row, col] on a 15x15 grid.
  const PATH = [
    [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
    [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
    [0, 7],
    [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
    [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
    [7, 14],
    [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
    [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
    [14, 7],
    [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
    [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
    [7, 0],
    [6, 0],
  ];

  const START_INDEX = { red: 0, green: 13, blue: 26, yellow: 39 };

  // 4 star squares in addition to each color's start square.
  const SAFE_GLOBAL_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

  const HOME_COLUMNS = {
    red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
    green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
    blue: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
    yellow: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]],
  };

  const BASE_SLOTS = {
    red: [[1.5, 1.5], [1.5, 3.5], [3.5, 1.5], [3.5, 3.5]],
    green: [[1.5, 10.5], [1.5, 12.5], [3.5, 10.5], [3.5, 12.5]],
    yellow: [[10.5, 1.5], [10.5, 3.5], [12.5, 1.5], [12.5, 3.5]],
    blue: [[10.5, 10.5], [10.5, 12.5], [12.5, 10.5], [12.5, 12.5]],
  };

  const CENTER_CELL = [7, 7];

  function cellForToken(color, pos) {
    if (pos <= -1) return null; // caller uses BASE_SLOTS instead
    if (pos <= 50) {
      const globalIndex = (START_INDEX[color] + pos) % 52;
      return PATH[globalIndex];
    }
    if (pos <= 56) {
      return HOME_COLUMNS[color][pos - 51];
    }
    return CENTER_CELL;
  }

  function isSafeCell(color, pos) {
    if (pos < 0 || pos > 50) return true; // home column / finished always safe
    const globalIndex = (START_INDEX[color] + pos) % 52;
    return SAFE_GLOBAL_INDICES.has(globalIndex);
  }

  class LudoEngine {
    /**
     * @param {string[]} activeColors - colors participating, in turn order
     *   starting with red/green/yellow/blue board order (subset allowed).
     */
    constructor(activeColors) {
      this.colors = activeColors.slice();
      this.tokens = {};
      this.colors.forEach((color) => {
        this.tokens[color] = [0, 1, 2, 3].map((i) => ({ id: i, pos: -1 }));
      });
      this.turnIndex = 0;
      this.consecutiveSixes = 0;
      this.lastDiceValue = null;
      this.hasRolledThisTurn = false;
      this.winner = null;
      this.moveHistory = [];
      this.rankings = [];
    }

    get currentColor() {
      return this.colors[this.turnIndex];
    }

    /** Roll the dice for the current player. Returns {value}. */
    rollDice(forcedValue) {
      if (this.winner) throw new Error("Game already finished");
      if (this.hasRolledThisTurn) throw new Error("Already rolled this turn");
      const value =
        typeof forcedValue === "number" ? forcedValue : 1 + Math.floor(Math.random() * 6);
      this.lastDiceValue = value;
      this.hasRolledThisTurn = true;
      if (value === 6) {
        this.consecutiveSixes += 1;
      } else {
        this.consecutiveSixes = 0;
      }
      return { value, threeSixCancel: this.consecutiveSixes === 3 };
    }

    /** All tokens of `color` that can legally move `diceValue` steps. */
    getMovableTokens(color, diceValue) {
      if (this.consecutiveSixes === 3) return [];
      const movable = [];
      for (const token of this.tokens[color]) {
        if (token.pos === 57) continue; // finished
        if (token.pos === -1) {
          if (diceValue === 6 && !this._isBlockedByEnemy(color, 0)) {
            movable.push(token.id);
          }
          continue;
        }
        const dest = token.pos + diceValue;
        if (dest > 57) continue; // must finish with exact count
        if (dest <= 50 && this._pathBlockedBetween(color, token.pos, dest)) continue;
        if (dest <= 50 && this._isBlockedByEnemy(color, dest)) continue;
        movable.push(token.id);
      }
      return movable;
    }

    /** Check whether any *other* color currently has 2+ tokens stacked on
     * the global cell reached by `color` at relative-position `pos`
     * (0..50). Such a stack is an impassable block for everyone else. */
    _isBlockedByEnemy(color, pos) {
      if (pos > 50) return false;
      const globalIndex = (START_INDEX[color] + pos) % 52;
      for (const other of this.colors) {
        if (other === color) continue;
        const count = this.tokens[other].filter(
          (t) => t.pos >= 0 && t.pos <= 50 && (START_INDEX[other] + t.pos) % 52 === globalIndex
        ).length;
        if (count >= 2) return true;
      }
      return false;
    }

    /** Check every intermediate cell strictly between `from` and `to`
     * (exclusive of start, inclusive of destination) for an enemy block. */
    _pathBlockedBetween(color, from, to) {
      for (let step = from + 1; step <= to; step++) {
        if (step > 50) break;
        if (this._isBlockedByEnemy(color, step)) return true;
      }
      return false;
    }

    /**
     * Move `tokenId` of `color` by the last-rolled dice value.
     * Returns { captured: [{color,tokenId}], finished, wonGame, newPos }
     */
    moveToken(color, tokenId, diceValue) {
      const token = this.tokens[color].find((t) => t.id === tokenId);
      if (!token) throw new Error("Unknown token");
      const dice = typeof diceValue === "number" ? diceValue : this.lastDiceValue;

      let newPos;
      if (token.pos === -1) {
        if (dice !== 6) throw new Error("Need a 6 to leave base");
        newPos = 0;
      } else {
        newPos = token.pos + dice;
        if (newPos > 57) throw new Error("Move overshoots home");
      }

      const captured = [];
      if (newPos <= 50) {
        const globalIndex = (START_INDEX[color] + newPos) % 52;
        const safe = SAFE_GLOBAL_INDICES.has(globalIndex);
        if (!safe) {
          for (const other of this.colors) {
            if (other === color) continue;
            const hit = this.tokens[other].filter(
              (t) =>
                t.pos >= 0 && t.pos <= 50 && (START_INDEX[other] + t.pos) % 52 === globalIndex
            );
            if (hit.length === 1) {
              hit[0].pos = -1;
              captured.push({ color: other, tokenId: hit[0].id });
            }
          }
        }
      }

      token.pos = newPos;
      const finished = newPos === 57;

      let wonGame = false;
      if (finished && this.tokens[color].every((t) => t.pos === 57)) {
        if (!this.rankings.includes(color)) this.rankings.push(color);
        if (!this.winner) {
          this.winner = color;
          wonGame = true;
        }
      }

      this.moveHistory.push({ color, tokenId, from: token.pos, to: newPos, dice, captured });
      return { captured, finished, wonGame, newPos };
    }

    /** Advance turnIndex to the next active, non-finished player. */
    endTurn() {
      const grantExtra = this.lastDiceValue === 6 && this.consecutiveSixes < 3;
      this.hasRolledThisTurn = false;
      if (this.consecutiveSixes === 3) {
        this.consecutiveSixes = 0;
        this._advanceToNextPlayer();
        return;
      }
      if (!grantExtra) {
        this._advanceToNextPlayer();
      }
      // else: same player rolls again (bonus turn from six)
    }

    _advanceToNextPlayer() {
      this.consecutiveSixes = 0;
      const n = this.colors.length;
      for (let i = 1; i <= n; i++) {
        const idx = (this.turnIndex + i) % n;
        const color = this.colors[idx];
        if (this.tokens[color].some((t) => t.pos !== 57)) {
          this.turnIndex = idx;
          return;
        }
      }
    }

    isColorFinished(color) {
      return this.tokens[color].every((t) => t.pos === 57);
    }

    serialize() {
      return {
        colors: this.colors,
        tokens: this.tokens,
        turnIndex: this.turnIndex,
        consecutiveSixes: this.consecutiveSixes,
        lastDiceValue: this.lastDiceValue,
        hasRolledThisTurn: this.hasRolledThisTurn,
        winner: this.winner,
        rankings: this.rankings,
      };
    }

    static deserialize(data) {
      const engine = new LudoEngine(data.colors);
      engine.tokens = data.tokens;
      engine.turnIndex = data.turnIndex;
      engine.consecutiveSixes = data.consecutiveSixes;
      engine.lastDiceValue = data.lastDiceValue;
      engine.hasRolledThisTurn = data.hasRolledThisTurn;
      engine.winner = data.winner;
      engine.rankings = data.rankings || [];
      return engine;
    }
  }

  global.LUDO = {
    COLORS,
    PATH,
    START_INDEX,
    SAFE_GLOBAL_INDICES,
    HOME_COLUMNS,
    BASE_SLOTS,
    CENTER_CELL,
    cellForToken,
    isSafeCell,
    LudoEngine,
  };
})(window);
