const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const html = readFileSync(new URL('../previa-stak.html', `file://${__filename}`), 'utf8');
const script = html.match(/<script id="lead-form-script">([\s\S]*?)<\/script>/)[1];

function fixture(fetchResponse = async () => ({ ok: true, json: async () => ({ ok: true }) })) {
  const listeners = {};
  const form = {
    action: 'https://formspree.io/f/mdegglaj',
    elements: Object.fromEntries(['nome', 'email', 'whatsapp', 'local', '_gotcha'].map(name => [name, { value: name === '_gotcha' ? '' : ' valor ' }])),
    reportValidity: () => true,
    reset() { this.resets = (this.resets || 0) + 1; audience.value = 'agencia'; },
    addEventListener(event, fn) { listeners[event] = fn; },
  };
  const audience = { value: 'agencia', addEventListener(event, fn) { listeners.audience = fn; } };
  const button = { disabled: false };
  const status = { textContent: '' };
  const error = { hidden: true, focus() {} };
  const agency = {};
  const business = {};
  const label = {};
  const nodes = { contactForm: form, submitBtn: button, 'form-status': status, 'form-error': error, publico: audience, 'agency-fields': agency, 'business-fields': business, 'local-label': label };
  vm.runInNewContext(script, {
    document: { getElementById: id => nodes[id], querySelectorAll: () => [] },
    FormData: class {}, AbortController, setTimeout, clearTimeout,
    fetch: fetchResponse,
  });
  return { form, audience, button, status, error, agency, business, label, listeners, submit: () => listeners.submit({ preventDefault() {} }) };
}

test('alternar o público ativa somente os campos e o botão correspondentes', () => {
  const f = fixture();
  assert.equal(f.agency.disabled, false);
  assert.equal(f.business.disabled, true);
  assert.equal(f.business.hidden, true);
  assert.equal(f.label.textContent, 'Nome da agência');
  assert.equal(f.button.textContent, 'Conversar sobre parceria');
  f.audience.value = 'negocio';
  f.listeners.audience();
  assert.equal(f.agency.disabled, true);
  assert.equal(f.agency.hidden, true);
  assert.equal(f.business.disabled, false);
  assert.equal(f.business.hidden, false);
  assert.equal(f.label.textContent, 'Nome da empresa');
  assert.equal(f.button.textContent, 'Solicitar diagnóstico gratuito');
});

test('a confirmação real limpa o formulário e restaura o público inicial', async () => {
  const f = fixture();
  f.audience.value = 'negocio';
  f.listeners.audience();
  await f.submit();
  assert.equal(f.form.resets, 1);
  assert.equal(f.audience.value, 'agencia');
  assert.equal(f.business.disabled, true);
  assert.equal(f.status.textContent, 'Recebemos sua solicitação. Nossa equipe entrará em contato.');
  assert.equal(f.button.disabled, false);
});

for (const [name, response] of [
  ['erro HTTP', async () => ({ ok: false, json: async () => ({ ok: true }) })],
  ['rejeição do formulário', async () => ({ ok: true, json: async () => ({ errors: ['invalid'] }) })],
  ['resposta sem confirmação', async () => ({ ok: true, json: async () => ({}) })],
  ['JSON inválido', async () => ({ ok: true, json: async () => { throw Error('invalid JSON'); } })],
  ['falha de rede', async () => { throw Error('offline'); }],
]) {
  test(`${name} mantém os dados e permite tentar novamente`, async () => {
    const f = fixture(response);
    await f.submit();
    assert.equal(f.form.resets, undefined);
    assert.equal(f.form.elements.email.value, ' valor ');
    assert.equal(f.error.hidden, false);
    assert.equal(f.status.textContent, '');
    assert.equal(f.button.disabled, false);
  });
}

test('campos inválidos e honeypot impedem a requisição', async () => {
  let calls = 0;
  const f = fixture(async () => { calls++; });
  f.form.reportValidity = () => false;
  await f.submit();
  f.form.reportValidity = () => true;
  f.form.elements._gotcha.value = 'bot';
  await f.submit();
  assert.equal(calls, 0);
});

test('um segundo clique durante o envio não duplica a solicitação', async () => {
  let calls = 0, finish;
  const f = fixture(() => { calls++; return new Promise(resolve => { finish = resolve; }); });
  const pending = f.submit();
  await f.submit();
  assert.equal(calls, 1);
  finish({ ok: true, json: async () => ({ ok: true }) });
  await pending;
});
