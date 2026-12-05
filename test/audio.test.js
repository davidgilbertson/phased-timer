import assert from "node:assert/strict";
import { test } from "node:test";

let moduleId = 0;

async function setup(initiallyMuted = false) {
  const calls = [];
  const contexts = [];
  const storage = new Map([["phased_timer_muted", String(initiallyMuted)]]);
  let storageListener;
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  class AudioContext {
    state = "suspended";
    currentTime = 0;
    destination = {};
    constructor() {
      calls.push("construct");
      contexts.push(this);
    }
    resume() {
      calls.push("resume");
      this.state = "running";
      return Promise.resolve();
    }
    close() {
      calls.push("close");
      this.state = "closed";
      return Promise.resolve();
    }
    createOscillator() {
      calls.push("oscillator");
      return {
        frequency: {},
        connect: (node) => node,
        start: (time) => calls.push(["start", time]),
        stop: (time) => calls.push(["stop", time]),
        disconnect: () => calls.push("disconnect oscillator"),
      };
    }
    createGain() {
      calls.push("gain");
      return {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        disconnect: () => calls.push("disconnect gain"),
      };
    }
  }
  globalThis.window = {
    AudioContext,
    addEventListener: (name, listener) => {
      assert.equal(name, "storage");
      storageListener = listener;
    },
  };
  const audio = await import(`../src/audio.js?test=${moduleId++}`);
  return { ...audio, calls, contexts, storage, storageListener };
}

test("persisted mute bypasses every sound path and cancellation without touching audio", async () => {
  const { Audio, tripleStopBeep, calls } = await setup(true);
  assert.equal(Audio.isMuted(), true);
  assert.equal(Audio.beep(), undefined);
  Audio.debugBeep(1);
  Audio.presetBeep(7, 0.7, 3);
  assert.equal(tripleStopBeep(), 2.1);
  Audio.cancelBeep(undefined);
  assert.deepEqual(calls, []);
});

test("muting stops and disconnects all active and future sounds, then closes the context", async () => {
  const { Audio, tripleStopBeep, calls, contexts, storage } = await setup();
  const countdown = Audio.presetBeep(2, 0.2, 10);
  tripleStopBeep();
  Audio.setMuted(true);
  assert.equal(contexts[0].state, "closed");
  assert.equal(
    calls.filter((call) => Array.isArray(call) && call[0] === "stop" && call[1] === undefined)
      .length,
    4,
  );
  assert.equal(calls.filter((call) => call === "disconnect oscillator").length, 4);
  assert.equal(calls.filter((call) => call === "disconnect gain").length, 4);
  assert.equal(storage.get("phased_timer_muted"), "true");
  const count = calls.length;
  Audio.cancelBeep(countdown);
  Audio.presetBeep(2);
  tripleStopBeep();
  Audio.setMuted(true);
  assert.equal(calls.length, count);
});

test("unmuting is lazy and rapid toggles never revive cancelled sounds", async () => {
  const { Audio, calls, contexts } = await setup();
  const oldBeep = Audio.beep();
  Audio.setMuted(true);
  const count = calls.length;
  Audio.setMuted(false);
  assert.equal(calls.length, count);
  Audio.beep();
  assert.equal(contexts.length, 2);
  const resumedCount = calls.length;
  Audio.cancelBeep(oldBeep);
  assert.equal(calls.length, resumedCount);
  Audio.setMuted(true);
  Audio.setMuted(false);
  Audio.setMuted(true);
  assert.equal(contexts.length, 2);
  assert.ok(contexts.every((context) => context.state === "closed"));
});

test("cross-tab mute releases audio and notifies the UI; cross-tab unmute is lazy", async () => {
  const { Audio, calls, storage, storageListener, contexts } = await setup();
  let notifications = 0;
  const unsubscribe = Audio.subscribe(() => notifications++);
  Audio.beep();
  storage.set("phased_timer_muted", "true");
  storageListener({ key: "phased_timer_muted", storageArea: localStorage });
  assert.equal(Audio.isMuted(), true);
  assert.equal(contexts[0].state, "closed");
  const count = calls.length;
  storage.clear();
  storageListener({ key: null, storageArea: localStorage });
  assert.equal(Audio.isMuted(), false);
  assert.equal(calls.length, count);
  assert.equal(notifications, 2);
  unsubscribe();
  Audio.setMuted(true);
  assert.equal(notifications, 2);
});

test("completed and cancelled sounds can be cancelled again without creating or resuming audio", async () => {
  const { Audio, calls } = await setup();
  const ended = Audio.beep();
  ended.oscillator.onended();
  const count = calls.length;
  Audio.cancelBeep(ended);
  Audio.cancelBeep(undefined);
  assert.equal(calls.length, count);
});
