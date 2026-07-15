/**
 * audio.js — All game sound effects, synthesized with the Web Audio
 * API. Using synthesis instead of shipping binary sample files keeps
 * the project 100% self-contained (no missing/broken asset links)
 * while still giving every action distinct, pleasant audio feedback.
 * A background music loop (simple ambient pad) is also generated.
 */
(function (global) {
  "use strict";

  class LudoAudio {
    constructor() {
      this.ctx = null;
      this.soundOn = true;
      this.musicOn = false;
      this.musicNodes = null;
    }

    _ensureContext() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
      return this.ctx;
    }

    setSound(on) {
      this.soundOn = on;
    }

    setMusic(on) {
      this.musicOn = on;
      if (on) this._startMusic();
      else this._stopMusic();
    }

    _tone(freq, duration, type = "sine", gainValue = 0.18, delay = 0) {
      if (!this.soundOn) return;
      const ctx = this._ensureContext();
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(gainValue, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }

    diceRoll() {
      if (!this.soundOn) return;
      for (let i = 0; i < 6; i++) {
        this._tone(180 + Math.random() * 260, 0.06, "square", 0.08, i * 0.07);
      }
    }

    tokenMove() {
      this._tone(520, 0.09, "triangle", 0.14);
    }

    capture() {
      this._tone(660, 0.12, "sawtooth", 0.2);
      this._tone(330, 0.2, "sawtooth", 0.15, 0.08);
    }

    tokenHome() {
      this._tone(523.25, 0.12, "sine", 0.18);
      this._tone(659.25, 0.12, "sine", 0.18, 0.1);
      this._tone(783.99, 0.18, "sine", 0.18, 0.2);
    }

    winner() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => this._tone(n, 0.28, "sine", 0.2, i * 0.15));
    }

    buttonClick() {
      this._tone(880, 0.05, "square", 0.08);
    }

    gameStart() {
      this._tone(392, 0.15, "sine", 0.16);
      this._tone(523.25, 0.2, "sine", 0.16, 0.14);
    }

    _startMusic() {
      if (this.musicNodes) return;
      const ctx = this._ensureContext();
      const gain = ctx.createGain();
      gain.gain.value = 0.035;
      gain.connect(ctx.destination);
      const notes = [261.63, 329.63, 392.0, 329.63];
      let i = 0;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = notes[0];
      osc.connect(gain);
      osc.start();
      const interval = setInterval(() => {
        i = (i + 1) % notes.length;
        osc.frequency.setTargetAtTime(notes[i], ctx.currentTime, 0.1);
      }, 900);
      this.musicNodes = { osc, gain, interval };
    }

    _stopMusic() {
      if (!this.musicNodes) return;
      clearInterval(this.musicNodes.interval);
      try {
        this.musicNodes.osc.stop();
      } catch (e) {
        /* already stopped */
      }
      this.musicNodes = null;
    }
  }

  global.ludoAudio = new LudoAudio();
})(window);
