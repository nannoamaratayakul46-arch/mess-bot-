"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getEngineStatus, loadEngine, buildLoginInput } = require("../messengerEngineRegistry");

function registryDeps() {
  const modules = {
    "ws3-fca": { login() {} },
    "ws3-fca-legacy": { login() {} },
  };
  const metadata = {
    "ws3-fca": { name: "ws3-fca", version: "3.5.2" },
    "ws3-fca-legacy": { name: "ws3-fca", version: "2.0.1" },
  };
  return {
    resolve: name => "/virtual/node_modules/" + name + "/index.js",
    readFileSync: file => {
      const name = file.includes("ws3-fca-legacy") ? "ws3-fca-legacy" : "ws3-fca";
      return JSON.stringify(metadata[name]);
    },
    load: name => modules[name],
  };
}

test("engine registry recognizes both exact package versions independently", () => {
  const status = getEngineStatus(registryDeps());
  assert.deepEqual(status.map(item => [item.id, item.installed, item.selectable]), [
    ["3.5.2", true, true],
    ["2.0.1", true, true],
  ]);
});

test("engine registry refuses a missing or mismatched legacy package", () => {
  const deps = registryDeps();
  deps.readFileSync = file => JSON.stringify({ name: "ws3-fca", version: file.includes("ws3-fca-legacy") ? "3.5.2" : "3.5.2" });
  assert.throws(() => loadEngine("2.0.1", deps), /not installed/);
});

test("engine loader returns the version-specific login function", () => {
  const engine = loadEngine("2.0.1", registryDeps());
  assert.equal(engine.id, "2.0.1");
  assert.equal(engine.packageName, "ws3-fca-legacy");
  assert.equal(typeof engine.login, "function");
});

test("login input shape matches the selected FCA generation", () => {
  const state = [{ key: "c_user", value: "redacted" }];
  assert.deepEqual(buildLoginInput("2.0.1", state), state);
  assert.deepEqual(buildLoginInput("3.5.2", state), { appState: state });
  assert.throws(() => buildLoginInput("2.0.1", []), /non-empty appState/);
});

test("installed npm packages expose both expected login entry points", () => {
  const primary = require("ws3-fca");
  const legacy = require("ws3-fca-legacy");
  assert.equal(typeof primary.login, "function");
  assert.equal(typeof legacy.login, "function");
  const installed = getEngineStatus();
  assert.deepEqual(installed.map(engine => [engine.id, engine.installed]), [
    ["3.5.2", true],
    ["2.0.1", true],
  ]);
});
