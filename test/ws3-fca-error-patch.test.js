"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { patchSource } = require("../scripts/ws3-fca-error-patch");

const ws3ParserFixture = `
function makeParsable(body) { return body; }
function parseAndCheckLogin(ctx, http, retryCount) {
  var delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  var _try = tryData => new Promise((resolve, reject) => {
    try { resolve(tryData()); } catch (error) { reject(error); }
  });
  if (retryCount == undefined) retryCount = 0;
  return function(data) {
    function any() {
      if (data.statusCode >= 500 && data.statusCode < 600) {
        if (retryCount >= 5) {
          const err = new Error("Request retry failed.");
          err.statusCode = data.statusCode;
          err.res = data.body;
          throw err;
        }
        retryCount++;
        return delay(0).then(function() { return http.post("https://www.facebook.com/messaging/send/", ctx.jar, data.request.formData); }).then(parseAndCheckLogin(ctx, http, retryCount));
      }
      if (data.statusCode === 404) return;
      if (data.statusCode !== 200) throw new Error("parseAndCheckLogin got status code: " + data.statusCode);
      return JSON.parse(makeParsable(data.body));
    }
    return _try(any);
  };
}
`;

test("legacy 2.0.1 parser preserves HTTP 404 and retry exhaustion details", async () => {
  const patched = patchSource(ws3ParserFixture);
  assert.match(patched, /ECLIPSE_WS3_HTTP_DIAGNOSTICS_V1/);
  assert.match(patched, /WS3_HTTP_RETRY_EXHAUSTED/);
  assert.match(patched, /data.statusCode === 404\\) throw eclipseHttpError/);
  assert.equal(patchSource(patched), patched);
  const sandbox = { module: { exports: {} }, setTimeout };
  vm.runInNewContext(patched + "\\nmodule.exports = parseAndCheckLogin;", sandbox);
  await assert.rejects(
    sandbox.module.exports({ jar: {} }, {}, 0)({ statusCode: 404, body: "not found" }),
    error => error.code === "WS3_HTTP_404" && error.statusCode === 404
  );
});

test("legacy send payload guard rejects missing actions instead of masking it", () => {
  const patched = patchSource("const messageInfo = resData.payload.actions.reduce((acc, row) => acc, null);");
  assert.match(patched, /Messenger send response missing payload\\.actions/);
  assert.equal(patchSource(patched), patched);
});
