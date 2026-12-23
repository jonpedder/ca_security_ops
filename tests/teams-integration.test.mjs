import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { authenticateTeamsOAuth, consumeTeamsOAuthResult, prepareTeamsOAuthPopup, teamsOAuth } from "../src/teams-oauth.js";
import { initializeTeams, signInToTeams } from "../src/teams-auth.js";

function storage() {
  const records = new Map();
  return {
    records,
    setItem(key, value) { records.set(key, value); },
    getItem(key) { return records.get(key) ?? null; },
    removeItem(key) { records.delete(key); }
  };
}

test("Teams OAuth exchanges the code in the initiating tab without storing the verifier or tokens", async () => {
  const parent = storage();
  const popup = storage();
  let challenge;
  const credential = await authenticateTeamsOAuth({
    storage: parent,
    crypto: webcrypto,
    origin: new URL(teamsOAuth.redirectUri).origin,
    teams: { authentication: { authenticate: async ({ url }) => {
      const state = prepareTeamsOAuthPopup(popup, new URL(url).hash);
      const record = JSON.parse([...parent.records.values()][0]);
      challenge = record.challenge;
      assert.deepEqual(Object.keys(record).sort(), ["challenge", "createdAt", "state"]);
      return consumeTeamsOAuthResult(popup, new URLSearchParams({ state, code: "test-code" }).toString());
    } } },
    fetcher: async (_url, options) => {
      const verifier = options.body.get("code_verifier");
      const digest = await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
      assert.equal(Buffer.from(digest).toString("base64url"), challenge);
      assert.ok([...parent.records.values()].every(value => !value.includes(verifier)));
      return { ok: true, json: async () => ({ access_token: "test-token", expires_in: 3600 }) };
    }
  });
  assert.equal(credential.accessToken, "test-token");
  assert.equal(parent.records.size, 0);
  assert.equal(popup.records.size, 0);
});

test("cancelled Teams authentication clears its attempt", async () => {
  const parent = storage();
  await assert.rejects(authenticateTeamsOAuth({
    storage: parent,
    crypto: webcrypto,
    origin: new URL(teamsOAuth.redirectUri).origin,
    teams: { authentication: { authenticate: async () => { throw new Error("cancelled"); } } },
    fetcher: async () => { throw new Error("unexpected exchange"); }
  }), /cancelled/);
  assert.equal(parent.records.size, 0);
});

test("Teams initialization preserves standalone mode and reports embedded failures", async () => {
  const originalWindow = globalThis.window;
  const originalTeams = globalThis.microsoftTeams;
  try {
    const top = {};
    globalThis.window = { self: top, top };
    delete globalThis.microsoftTeams;
    assert.equal(await initializeTeams(), false);

    globalThis.window = { self: {}, top: {} };
    await assert.rejects(initializeTeams(), /could not be loaded/);
    globalThis.microsoftTeams = { app: { initialize: async () => {} } };
    assert.equal(await initializeTeams(), true);
    globalThis.microsoftTeams.app.initialize = async () => { throw new Error("unavailable"); };
    await assert.rejects(initializeTeams(), /Unable to initialize/);
  } finally {
    globalThis.window = originalWindow;
    globalThis.microsoftTeams = originalTeams;
  }
});

test("Teams authentication rejects a mismatched response and clears its attempt", async () => {
  const parent = storage();
  await assert.rejects(authenticateTeamsOAuth({
    storage: parent,
    crypto: webcrypto,
    origin: new URL(teamsOAuth.redirectUri).origin,
    teams: { authentication: { authenticate: async () => JSON.stringify({
      type: "ARCGIS_OAUTH_CODE", version: 1, state: "mismatched", code: "test-code"
    }) } },
    fetcher: async () => { throw new Error("unexpected exchange"); }
  }), /Unexpected Teams OAuth response/);
  assert.equal(parent.records.size, 0);
});

test("Teams credential verification supplies the authenticated username and destroys rejected credentials", async () => {
  const originalWindow = globalThis.window;
  const originalTeams = globalThis.microsoftTeams;
  const originalFetch = globalThis.fetch;
  try {
    for (const valid of [true, false]) {
      const parent = storage();
      const popup = storage();
      let credential;
      const identity = {
        registerToken(options) {
          credential = { ...options, destroyed: false, destroy() { this.destroyed = true; } };
        },
        findCredential() { return credential; }
      };
      globalThis.microsoftTeams = { authentication: { authenticate: async ({ url }) => {
        const state = prepareTeamsOAuthPopup(popup, new URL(url).hash);
        return consumeTeamsOAuthResult(popup, new URLSearchParams({ state, code: "test-code" }).toString());
      } } };
      globalThis.fetch = async (url) => url.endsWith("/token")
        ? { ok: true, json: async () => ({ access_token: "test-token", expires_in: 3600 }) }
        : { ok: valid, json: async () => ({ username: "test-user" }) };
      globalThis.window = {
        localStorage: parent,
        crypto: webcrypto,
        fetch: globalThis.fetch,
        location: { origin: new URL(teamsOAuth.redirectUri).origin }
      };
      if (valid) {
        assert.equal((await signInToTeams(identity)).userId, "test-user");
      } else {
        await assert.rejects(signInToTeams(identity), /could not be verified/);
        assert.equal(credential.destroyed, true);
      }
    }
  } finally {
    globalThis.window = originalWindow;
    globalThis.microsoftTeams = originalTeams;
    globalThis.fetch = originalFetch;
  }
});

test("both application pages initialize Teams while retaining standalone sign-in", async () => {
  for (const name of ["index.html", "approval.html"]) {
    const text = await readFile(new URL(`../${name}`, import.meta.url), "utf8");
    assert.match(text, /isHostedPage\(\)\?Promise\.resolve\(false\):initializeTeams\(\)/);
    assert.match(text, /teamsMode\?await signInToTeams\(IdentityManager\)/);
    assert.match(text, /await IdentityManager\.getCredential\(PORTAL\+'\/sharing'\)/);
    assert.doesNotMatch(text, /assertReadOnlyWorkflowRequest|TEST · READ ONLY/);
  }
});

test("operational screens remain gated until authentication succeeds", async () => {
  for (const [name, gate, load] of [
    ["index.html", "authScreen", "init"],
    ["approval.html", "auth", "loadJobs"]
  ]) {
    const text = await readFile(new URL(`../${name}`, import.meta.url), "utf8");
    assert.match(text, new RegExp(`<section id="${gate}"[^>]*>`));
    assert.match(text, /<div class="app" inert>/);
    const start = text.indexOf("async function authenticate(interactive=false){");
    const end = text.indexOf(name === "index.html" ? "\nfunction createAnalysisPanel" : "\nasync function loadJobs", start);
    assert.ok(start >= 0 && end > start);
    const auth = text.slice(start, end);
    const credential = auth.indexOf("state.credential=teamsMode?await signInToTeams");
    const enable = auth.indexOf("document.querySelector('.app').inert=false");
    const hide = auth.indexOf(`$('${gate}').hidden=true`);
    const initialize = auth.indexOf(`await ${load}()`);
    const tour = auth.indexOf("guidedTour.autoStart()");
    assert.ok(credential >= 0 && enable > credential && hide > enable && initialize > hide && tour > initialize);
  }
});

test("hosted Operations starts the map after authentication without waiting for the profile", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("async function authenticate(");
  const end = html.indexOf("function createAnalysisPanel(", start);
  const elements = { authScreen: { hidden: false }, authError: {}, authLoading: {}, signInBtn: {} };
  const app = { inert: true };
  let resolveCredential;
  const credential = new Promise(resolve => { resolveCredential = resolve; });
  let resolveProfile;
  const profile = new Promise(resolve => { resolveProfile = resolve; });
  let mapStarted = false;
  const authenticate = runInNewContext(`${html.slice(start, end)}\nauthenticate;`, {
    $: id => elements[id],
    document: { querySelector: () => app },
    teamsMode: false,
    IdentityManager: { checkSignInStatus: () => credential },
    PORTAL: "https://example.com",
    startupMark: () => {},
    state: {},
    isHostedPage: () => true,
    loadAuthenticatedUser: () => profile,
    init: () => { mapStarted = true; },
    guidedTour: { autoStart() {} }
  });
  const signIn = authenticate();
  assert.equal(app.inert, true);
  assert.equal(mapStarted, false);
  resolveCredential({});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements.authScreen.hidden, true);
  assert.equal(app.inert, false);
  assert.equal(mapStarted, true);
  resolveProfile();
  await signIn;
});

test("channel configuration points to the production application", async () => {
  const text = await readFile(new URL("../teams-config.html", import.meta.url), "utf8");
  assert.match(text, /pages\.config\.registerOnSaveHandler/);
  assert.match(text, /contentUrl: "https:\/\/jonpedder\.github\.io\/ca_security_ops\/teams-host\.html"/);
  assert.doesNotMatch(text, /mission-insights-teams-test/);
});
