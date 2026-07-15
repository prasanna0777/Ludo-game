/**
 * ai.js — Priority-based AI for "vs Computer" mode.
 *
 * Priority order (highest score wins):
 *   1. Capture an opponent token
 *   2. Bring a token out of danger (currently capturable) to safety
 *   3. Reach home (finish a token)
 *   4. Avoid moving a token into a newly dangerous cell
 *   5. Otherwise prefer the token that makes the most overall progress
 *
 * This module only *reads* engine/state — it never mutates the board.
 * main.js is responsible for actually calling engine.moveToken() with
 * whichever tokenId this module recommends.
 */
(function (global) {
  "use strict";

  const { START_INDEX, SAFE_GLOBAL_INDICES } = global.LUDO;

  function globalIndexOf(color, pos) {
    if (pos < 0 || pos > 50) return null;
    return (START_INDEX[color] + pos) % 52;
  }

  /** Is the cell at relative `pos` for `color` currently capturable by
   * any opponent within their next single dice roll (1-6, or a 6 from
   * base onto their own start square)? */
  function isInDanger(engine, color, pos) {
    if (pos < 0 || pos > 50) return false; // home column / base / finished are safe
    const targetGlobal = globalIndexOf(color, pos);
    if (SAFE_GLOBAL_INDICES.has(targetGlobal)) return false;

    for (const other of engine.colors) {
      if (other === color) continue;
      for (const t of engine.tokens[other]) {
        if (t.pos >= 0 && t.pos <= 50) {
          const enemyGlobal = globalIndexOf(other, t.pos);
          const dist = (targetGlobal - enemyGlobal + 52) % 52;
          if (dist >= 1 && dist <= 6) return true;
        } else if (t.pos === -1 && targetGlobal === START_INDEX[other]) {
          return true; // enemy could roll a 6 and land right on us
        }
      }
    }
    return false;
  }

  function wouldCapture(engine, color, newPos) {
    if (newPos < 0 || newPos > 50) return [];
    const targetGlobal = globalIndexOf(color, newPos);
    if (SAFE_GLOBAL_INDICES.has(targetGlobal)) return [];
    const captured = [];
    for (const other of engine.colors) {
      if (other === color) continue;
      for (const t of engine.tokens[other]) {
        if (t.pos >= 0 && t.pos <= 50 && globalIndexOf(other, t.pos) === targetGlobal) {
          captured.push(t);
        }
      }
    }
    // Only a real capture if exactly one enemy token sits there (else it's
    // a block, which getMovableTokens already excludes from candidates).
    return captured.length === 1 ? captured : [];
  }

  /**
   * Choose the best token to move.
   * @returns {number} tokenId
   */
  function chooseMove(engine, color, diceValue, movableIds) {
    if (movableIds.length === 1) return movableIds[0];

    let best = null;
    let bestScore = -Infinity;

    for (const tokenId of movableIds) {
      const token = engine.tokens[color].find((t) => t.id === tokenId);
      const newPos = token.pos === -1 ? 0 : token.pos + diceValue;
      let score = 0;

      const captured = wouldCapture(engine, color, newPos);
      score += captured.length * 100;

      if (newPos === 57) score += 90; // finishing a token
      if (token.pos !== -1 && isInDanger(engine, color, token.pos)) {
        // Currently threatened — big reward for escaping danger.
        score += isInDanger(engine, color, newPos) ? 10 : 60;
      } else if (isInDanger(engine, color, newPos)) {
        score -= 35; // walking into danger unnecessarily
      }

      if (token.pos === -1 && diceValue === 6) score += 20; // get a token out
      if (newPos >= 51 && newPos <= 56) score += 15; // entering home column
      score += Math.min(newPos, 57) * 0.2; // general progress tiebreaker

      if (score > bestScore) {
        bestScore = score;
        best = tokenId;
      }
    }

    return best;
  }

  global.LUDO_AI = { chooseMove, isInDanger };
})(window);
