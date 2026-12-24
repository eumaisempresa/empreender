const assert = require('node:assert/strict');
const test = require('node:test');
const { createClient } = require('../integrada/euplus-course-client.js');

function bridgeWithAfterResponse(afterResponse) {
  let listener;
  const messages = [];
  const response = { length: 0, postMessage(message, origin) {
    messages.push({ message, origin });
    queueMicrotask(() => {
      listener({ origin, source: response, data: {
        channel: 'euplus-course-v1', type: 'response', requestId: message.requestId, ok: true,
        result: { saved: true, saveProgressConsent: true, newsConsent: true }
      } });
      // The transport promise is already resolved and removed from pending here.
      afterResponse();
    });
  } };
  const hostWindow = {
    location: { href: 'https://trilhas.eumaisempresa.com.br/curso' },
    addEventListener(type, callback) { if (type === 'message') listener = callback; },
    removeEventListener() {}
  };
  const document = {
    createElement() {
      return { contentWindow: { length: 1, frames: [response] }, style: {}, setAttribute() {}, parentNode: null };
    },
    body: { appendChild(frame) {
      frame.parentNode = this;
      queueMicrotask(() => listener({ origin: 'https://bridge.test', source: response, data: { channel: 'euplus-course-v1', type: 'ready' } }));
    } },
    documentElement: { appendChild() {} }
  };
  return { hostWindow, document, messages };
}

function makeClient(afterResponse) {
  const bridge = bridgeWithAfterResponse(afterResponse);
  const client = createClient({
    enabled: true,
    bridgeUrl: 'https://bridge.test/bridge',
    bridgeOrigin: 'https://bridge.test',
    frontId: 'empreender',
    sessionToken: 'token-a',
    window: bridge.hostWindow,
    document: bridge.document
  });
  return { client, bridge };
}

test('consentimento tardio após logout não restaura estado nem opt-in da conta encerrada', async () => {
  let client;
  const { client: created, bridge } = makeClient(() => client.clearSession());
  client = created;
  client.setSessionToken('token-a', { accountId: 'account-a', saveProgressConsent: false, newsConsent: false });

  const result = await client.setConsentPreferences(true, true);

  assert.deepEqual(result, { saved: true, saveProgressConsent: true, newsConsent: true });
  assert.deepEqual(bridge.messages[0].message.payload, { sessionToken: 'token-a', saveProgressConsent: true, newsConsent: true });
  assert.equal(client.getSessionToken(), '');
  assert.equal(client.getAccountState(), null);
  assert.equal(client.isOptedIn(), false);
});

test('consentimento tardio após troca de token não altera a conta B', async () => {
  let client;
  const { client: created, bridge } = makeClient(() => client.setSessionToken('token-b', {
    accountId: 'account-b', saveProgressConsent: false, newsConsent: false
  }));
  client = created;
  client.setSessionToken('token-a', { accountId: 'account-a', saveProgressConsent: false, newsConsent: false });

  const result = await client.setConsentPreferences(true, true);

  assert.deepEqual(result, { saved: true, saveProgressConsent: true, newsConsent: true });
  assert.deepEqual(bridge.messages[0].message.payload, { sessionToken: 'token-a', saveProgressConsent: true, newsConsent: true });
  assert.equal(client.getSessionToken(), 'token-b');
  assert.deepEqual(client.getAccountState(), {
    accountId: 'account-b', saveProgressConsent: false, newsConsent: false
  });
  assert.equal(client.isOptedIn(), false);
});
