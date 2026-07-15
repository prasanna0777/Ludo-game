/**
 * network.js — Thin WebSocket client for online rooms. Wraps the
 * reconnect/backoff logic and exposes a small event-callback API so
 * main.js doesn't need to know about the wire protocol.
 */
(function (global) {
  "use strict";

  class LudoNetwork {
    constructor(roomCode) {
      this.roomCode = roomCode;
      this.socket = null;
      this.handlers = {};
      this.reconnectDelay = 1000;
      this._connect();
    }

    _connect() {
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      const url = `${protocol}://${window.location.host}/ws/room/${this.roomCode}/`;
      this.socket = new WebSocket(url);

      this.socket.addEventListener("open", () => {
        this.reconnectDelay = 1000;
        this._emit("open", {});
      });

      this.socket.addEventListener("message", (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
        } catch (e) {
          return;
        }
        this._emit(data.type, data);
      });

      this.socket.addEventListener("close", () => {
        this._emit("close", {});
        setTimeout(() => this._connect(), this.reconnectDelay);
        this.reconnectDelay = Math.min(this.reconnectDelay * 1.6, 10000);
      });

      this.socket.addEventListener("error", () => {
        this.socket.close();
      });
    }

    on(type, handler) {
      this.handlers[type] = handler;
    }

    _emit(type, data) {
      if (this.handlers[type]) this.handlers[type](data);
    }

    _send(payload) {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify(payload));
      }
    }

    join(color, displayName) {
      this._send({ type: "join", color, display_name: displayName });
    }

    sendRoll(value) {
      this._send({ type: "roll", value });
    }

    sendMove(tokenId, from, to) {
      this._send({ type: "move", token_id: tokenId, from, to });
    }

    sendChat(text) {
      this._send({ type: "chat", text });
    }

    syncState(state) {
      this._send({ type: "state_sync", state });
    }
  }

  global.LudoNetwork = LudoNetwork;
})(window);
