// SPDX-License-Identifier: GPL-3.0-or-later
const test = require("node:test");
const assert = require("node:assert/strict");
const { destinationHost, parseAuthority, resolvePublicEndpoint } = require("./public-network-proxy");

test("accepts only public destination host forms", () => {
  assert.equal(destinationHost("WWW.Example.COM"), "www.example.com");
  assert.equal(destinationHost("93.184.216.34"), "93.184.216.34");
  for (const value of ["localhost", "127.0.0.1", "192.0.2.1", "192.88.99.1", "[::1]", "[64:ff9b::7f00:1]", "[2002:7f00:1::]", "service.internal", "https://example.com/"]) {
    assert.throws(() => destinationHost(value));
  }
});

test("pins a DNS name only when every answer is public", async () => {
  const endpoint = await resolvePublicEndpoint("cdn.example.com", async () => [
    { address: "93.184.216.34", family: 4 },
    { address: "2606:4700:4700::1111", family: 6 }
  ]);
  assert.deepEqual(endpoint, { address: "93.184.216.34", family: 4 });
  await assert.rejects(resolvePublicEndpoint("rebinding.example.com", async () => [
    { address: "93.184.216.34", family: 4 },
    { address: "127.0.0.1", family: 4 }
  ]), /public addresses/);
  await assert.rejects(resolvePublicEndpoint("documentation.example.com", async () => [
    { address: "192.0.2.1", family: 4 }
  ]), /public addresses/);
  await assert.rejects(resolvePublicEndpoint("transition.example.com", async () => [
    { address: "64:ff9b::7f00:1", family: 6 }
  ]), /public addresses/);
  await assert.rejects(resolvePublicEndpoint("scoped.example.com", async () => [
    { address: "fe80::1%lo0", family: 6 }
  ]), /public addresses/);
});

test("parses CONNECT authority without accepting credentials or paths", () => {
  assert.deepEqual(parseAuthority("example.com:443"), { hostname: "example.com", port: 443 });
  assert.deepEqual(parseAuthority("[2606:4700:4700::1111]:443"), { hostname: "[2606:4700:4700::1111]", port: 443 });
  for (const value of ["example.com", "user@example.com:443", "example.com:443/path", "example.com:0"]) {
    assert.throws(() => parseAuthority(value));
  }
});
