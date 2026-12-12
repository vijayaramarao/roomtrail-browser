// SPDX-License-Identifier: GPL-3.0-or-later
const dns = require("node:dns").promises;
const http = require("node:http");
const net = require("node:net");
const { isPublicAddress, normalizePublicHostname } = require("./real-site-report");

function destinationHost(value) {
  const host = String(value || "").replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (!isPublicAddress(host)) throw new Error("destination is not public");
    return host;
  }
  return normalizePublicHostname(host);
}

async function resolvePublicEndpoint(hostname, lookup = dns.lookup) {
  const host = destinationHost(hostname);
  if (net.isIP(host)) return { address: host, family: net.isIP(host) };
  const answers = await lookup(host, { all: true, verbatim: true });
  if (!answers.length || answers.some(answer => !isPublicAddress(answer.address))) {
    throw new Error("destination did not resolve only to public addresses");
  }
  return answers[0];
}

function parseAuthority(authority) {
  const parsed = new URL(`http://${authority}`);
  if (!parsed.hostname || !parsed.port || parsed.username || parsed.password || parsed.pathname !== "/") {
    throw new Error("invalid proxy authority");
  }
  const port = Number(parsed.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("invalid proxy port");
  return { hostname: parsed.hostname, port };
}

function createPublicNetworkProxy({ lookup = dns.lookup, connect = net.connect, request = http.request } = {}) {
  const server = http.createServer(async (incoming, outgoing) => {
    try {
      const target = new URL(incoming.url);
      if (target.protocol !== "http:") throw new Error("unsupported proxy protocol");
      const endpoint = await resolvePublicEndpoint(target.hostname, lookup);
      const upstream = request({
        host: endpoint.address,
        family: endpoint.family,
        port: target.port || 80,
        method: incoming.method,
        path: `${target.pathname}${target.search}`,
        headers: { ...incoming.headers, host: target.host }
      }, response => {
        outgoing.writeHead(response.statusCode, response.headers);
        response.pipe(outgoing);
      });
      upstream.on("error", () => outgoing.destroy());
      incoming.pipe(upstream);
    } catch {
      outgoing.writeHead(502).end();
    }
  });

  server.on("connect", async (incoming, client, head) => {
    try {
      const target = parseAuthority(incoming.url);
      const endpoint = await resolvePublicEndpoint(target.hostname, lookup);
      const upstream = connect({ host: endpoint.address, family: endpoint.family, port: target.port });
      upstream.once("connect", () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      upstream.once("error", () => client.destroy());
    } catch {
      client.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
    }
  });

  return server;
}

async function listenPublicNetworkProxy(options) {
  const server = createPublicNetworkProxy(options);
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  return server;
}

module.exports = { createPublicNetworkProxy, destinationHost, listenPublicNetworkProxy, parseAuthority, resolvePublicEndpoint };
