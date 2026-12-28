// SPDX-License-Identifier: GPL-3.0-or-later
const net = require("node:net");

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.listen(0, "127.0.0.1", resolve).once("error", reject));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}
async function waitFor(check, description, child, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (child?.exitCode !== null) throw new Error(`Roomtrail exited early (code ${child.exitCode}) while waiting for ${description}`);
    const value = await check();
    if (value) return value;
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${description}`);
}
async function cdpFor(target) {
  if (typeof WebSocket !== "function") throw new Error("Node WebSocket support is unavailable");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  let nextId = 1;
  const events = [];
  socket.addEventListener("message", event => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (!message.id) { if (["Network.loadingFailed", "Network.responseReceived", "Network.requestWillBeSent"].includes(message.method)) events.push(message); return; }
    if (!pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  const rejectPending = reason => {
    for (const request of pending.values()) request.reject(reason);
    pending.clear();
  };
  socket.addEventListener("close", () => rejectPending(new Error("Target closed before a CDP response")));
  socket.addEventListener("error", () => rejectPending(new Error("CDP WebSocket failed before a response")));
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  return {
    events,
    command(method, params = {}) {
      const id = nextId++;
      const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      socket.send(JSON.stringify({ id, method, params }));
      return result;
    },
    evaluate(expression) {
      const id = nextId++;
      const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true, allowUnsafeEvalBlockedByCSP: false } }));
      return result.then(response => {
        if (response.exceptionDetails) {
          throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text || "Runtime evaluation failed");
        }
        return response.result?.value;
      });
    },
    close() { socket.close(); }
  };
}

module.exports = { delay, freePort, waitFor, cdpFor };
