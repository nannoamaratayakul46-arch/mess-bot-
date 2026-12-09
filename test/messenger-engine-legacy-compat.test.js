"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  sendGroupMessage,
  editMessage,
  setMessageReaction,
  createLegacyGetUserInfoAdapter,
  setMessageReactionMqtt,
  setGroupTitle,
  changeNickname,
  changeGroupMember,
  changeGroupAdminStatus,
  changeGroupImage,
} = require("../messengerApiCompat");
const { invokeMessengerSend } = require("../messengerSendRouting");

function callbackApi(extra = {}) {
  return {
    __eclipseFcaVersion: "2.0.1",
    sendMessage(message, threadID, callback, replyToMessageID, isGroup) {
      extra.sendArgs = [message, threadID, callback, replyToMessageID, isGroup];
      callback(null, { messageID: "sent-1" });
    },
    sendMessageMqtt(message, threadID, callback, replyToMessageID) {
      extra.pmArgs = [message, threadID, callback, replyToMessageID];
      callback(null, { messageID: "pm-1" });
    },
    editMessage(message, messageID, callback) {
      extra.editArgs = [message, messageID];
      callback(null, { ok: true });
    },
    setMessageReaction(reaction, messageID, callback) {
      extra.reactionArgs = [reaction, messageID];
      callback(null, { ok: true });
    },
    setMessageReactionMqtt(reaction, messageID, threadID, callback) {
      extra.mqttReactionArgs = [reaction, messageID, threadID];
      callback(null, { ok: true });
    },
    setTitle(title, threadID, callback) {
      extra.titleArgs = [title, threadID];
      callback(null, { ok: true });
    },
    changeNickname(nickname, threadID, participantID, callback) {
      extra.nicknameArgs = [nickname, threadID, participantID];
      callback(null, { ok: true });
    },
    addUserToGroup(userID, threadID, callback) {
      extra.addArgs = [...(extra.addArgs || []), [userID, threadID]];
      callback(null, { ok: true });
    },
    removeUserFromGroup(userID, threadID, callback) {
      extra.removeArgs = [...(extra.removeArgs || []), [userID, threadID]];
      callback(null, { ok: true });
    },
    changeAdminStatus(threadID, userID, isAdmin, callback) {
      extra.admin = isAdmin;
      callback(null, { ok: true });
    },
    getThreadInfo(threadID, callback) {
      callback(null, { adminIDs: extra.admin ? ["u-1"] : [] });
    },
    changeGroupImage(image, threadID, callback) {
      extra.imageArgs = [Boolean(image), threadID];
      callback(null, { ok: true });
    },
  };
}

test("legacy send adapter preserves 2.0.1 callback and group argument positions", async () => {
  const extra = {};
  const api = callbackApi(extra);
  const result = await sendGroupMessage(api, "hello", "g-1");
  assert.equal(result.messageID, "sent-1");
  assert.deepEqual(extra.sendArgs.slice(0, 2), ["hello", "g-1"]);
  assert.equal(typeof extra.sendArgs[2], "function");
  assert.equal(extra.sendArgs[3], undefined);
  assert.equal(extra.sendArgs[4], true);
});

test("legacy traffic send router uses callback-first group and private MQTT signatures", async () => {
  const extra = {};
  const api = callbackApi(extra);
  let groupResult;
  invokeMessengerSend(api, { message: "group", threadID: "g-2", isGroup: true }, (error, value) => {
    assert.ifError(error);
    groupResult = value;
  });
  assert.equal(groupResult.messageID, "sent-1");
  assert.equal(extra.sendArgs[4], true);

  let privateResult;
  invokeMessengerSend(api, { message: "private", threadID: "u-2", isGroup: false, replyToMessageID: "reply-2" }, (error, value) => {
    assert.ifError(error);
    privateResult = value;
  });
  assert.equal(privateResult.messageID, "sent-1");
  assert.deepEqual(extra.sendArgs.slice(0, 2), ["private", "u-2"]);
  assert.equal(typeof extra.sendArgs[2], "function");
  assert.equal(extra.sendArgs[3], "reply-2");
  assert.equal(extra.sendArgs[4], false);
  assert.equal(extra.pmArgs, undefined);
});

test("legacy editMessage retains its callback signature", async () => {
  const extra = {};
  const api = callbackApi(extra);
  assert.deepEqual(await editMessage(api, "updated", "m-edit"), { ok: true });
  assert.deepEqual(extra.editArgs, ["updated", "m-edit"]);
});

test("legacy getUserInfo supports callback and Promise callers with forceFetch ordering", async () => {
  const calls = [];
  const raw = {
    __eclipseFcaVersion: "2.0.1",
    getUserInfo(userIDs, forceFetch, callback) {
      calls.push([userIDs, forceFetch]);
      callback(null, { [String(userIDs)]: { name: "Legacy user" } });
    },
  };
  const lookup = createLegacyGetUserInfoAdapter(raw);
  const promiseResult = await lookup("u-1");
  assert.equal(promiseResult["u-1"].name, "Legacy user");
  await new Promise((resolve, reject) => {
    lookup("u-2", (error, value) => {
      if (error) return reject(error);
      assert.equal(value["u-2"].name, "Legacy user");
      resolve();
    });
  });
  await new Promise((resolve, reject) => {
    lookup("u-3", true, (error, value) => {
      if (error) return reject(error);
      assert.equal(value["u-3"].name, "Legacy user");
      resolve();
    });
  });
  assert.deepEqual(calls, [["u-1", false], ["u-2", false], ["u-3", true]]);
});

test("legacy reaction methods retain callback signatures", async () => {
  const extra = {};
  const api = callbackApi(extra);
  assert.deepEqual(await setMessageReaction(api, "😂", "m-1"), { ok: true });
  assert.deepEqual(await setMessageReactionMqtt(api, "😂", "m-1", "g-1"), { ok: true });
  assert.deepEqual(extra.reactionArgs, ["😂", "m-1"]);
  assert.deepEqual(extra.mqttReactionArgs, ["😂", "m-1", "g-1"]);
});

test("legacy group profile and membership methods are adapted", async () => {
  const extra = {};
  const api = callbackApi(extra);
  await setGroupTitle(api, "New title", "g-3");
  await changeNickname(api, "Name", "g-3", "u-3");
  await changeGroupMember(api, "add", ["u-4", "u-5"], "g-3");
  await changeGroupMember(api, "remove", "u-6", "g-3");
  await changeGroupImage(api, Buffer.from("image"), "g-3");
  assert.deepEqual(extra.titleArgs, ["New title", "g-3"]);
  assert.deepEqual(extra.nicknameArgs, ["Name", "g-3", "u-3"]);
  assert.deepEqual(extra.addArgs, [["u-4", "g-3"], ["u-5", "g-3"]]);
  assert.deepEqual(extra.removeArgs, [["u-6", "g-3"]]);
  assert.deepEqual(extra.imageArgs, [true, "g-3"]);
});

test("legacy admin status uses callback API and verifies the resulting admin list", async () => {
  const extra = {};
  const api = callbackApi(extra);
  const result = await changeGroupAdminStatus(api, "promote", "u-1", "g-4", { attempts: 1 });
  assert.equal(result.verified, true);
  assert.equal(result.action, "admin");
});
