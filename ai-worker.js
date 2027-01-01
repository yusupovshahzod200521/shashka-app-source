/* Shashka AI Web Worker: hisob-kitobni asosiy UI oqimidan ajratadi. */
'use strict';

importScripts('core.js');

self.onmessage = function (event) {
  var data = event.data || {};
  try {
    var board = data.board instanceof Int8Array ? data.board : new Int8Array(data.board);
    var result = self.ShashkaCore.findBestMove(board, data.side, {
      mode: data.mode,
      timeLimitMs: data.timeLimitMs,
      counters: data.counters
    });
    self.postMessage({ id: data.id, result: result });
  } catch (error) {
    self.postMessage({ id: data.id, error: String((error && error.message) || error) });
  }
};
