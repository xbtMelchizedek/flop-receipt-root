import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leafHash, hex, unhex } from '../src/codec.mjs';
import { proofPath } from '../src/merkle.mjs';
import { FIELD_KEYS, verifyPaste } from '../web/paste.mjs';

const deps = { leafHash, proofPath, hex, unhex };
const epoch = JSON.parse(readFileSync(new URL('./fixtures/epoch.json', import.meta.url), 'utf8'));
const item = epoch.items[0];
const root = epoch.msg.root;
const payload = (edit) => JSON.stringify(edit({ fields: { ...item.fields }, proof: [...item.proof] }));
const check = (json, r = root) => verifyPaste(json, r, deps);

test('paste: a fixture item verifies against its root', () => {
  const r = check(JSON.stringify({ fields: item.fields, proof: item.proof }));
  assert.equal(r.status, 'verified');
  assert.equal(hex(r.leaf), item.leaf);
  assert.equal(hex(r.path.at(-1)), root);
  // A full items[] entry (including the stored leaf) is accepted; the leaf is recomputed, not trusted.
  const full = check(JSON.stringify(item));
  assert.equal(full.status, 'verified');
  assert.equal(hex(full.leaf), item.leaf);
});

test('paste: every fixture item verifies, and changing any field is rejected', () => {
  for (const it of epoch.items) {
    assert.equal(check(JSON.stringify({ fields: it.fields, proof: it.proof }), root).status, 'verified', it.leaf);
  }
  const ints = new Set(['settledBlock', 'eventIndex', 'aggregateGn', 'minerPaid', 'burned', 'escrow']);
  for (const k of FIELD_KEYS) {
    const r = check(payload((it) => {
      it.fields[k] = ints.has(k) ? String(BigInt(it.fields[k]) + 1n) : '0x' + '11'.repeat(32);
      return it;
    }));
    assert.equal(r.status, 'rejected', k);
    assert.equal(r.ok, false);
  }
});

test('paste: the wrong root is rejected', () => {
  const r = check(JSON.stringify({ fields: item.fields, proof: item.proof }), '0x' + '00'.repeat(32));
  assert.equal(r.status, 'rejected');
  assert.equal(hex(r.path.at(-1)), root);
});

test('paste: malformed JSON, missing fields, wrong types and short hex fail closed', () => {
  const cases = [
    ['{', /Invalid JSON/],
    ['', /Paste a settlement/],
    [JSON.stringify({ fields: item.fields, proof: item.proof }), /Enter a root/, ''],
    [JSON.stringify({ proof: item.proof }), /Missing fields/],
    [JSON.stringify({ fields: item.fields }), /Missing proof/],
    [JSON.stringify({ fields: { ...item.fields }, proof: item.proof }).replace(/"genesis":"[^"]*",/, ''), /Missing field genesis/],
    [JSON.stringify({ fields: [], proof: item.proof }), /fields must be an object/],
    [JSON.stringify({ fields: item.fields, proof: { 0: item.proof[0] } }), /proof must be an array/],
    [payload((it) => { it.fields.minerPaid = 42500000000000000; return it; }), /minerPaid must be a decimal integer string/],
    [payload((it) => { it.fields.agent = { hex: it.fields.agent }; return it; }), /agent must be 32-byte 0x hex/],
    [payload((it) => { it.fields.channelId = it.fields.channelId.slice(0, 10); return it; }), /channelId must be 32-byte 0x hex/],
    [payload((it) => { it.proof[0] = it.proof[0].slice(0, 10); return it; }), /proof\[0\] must be 32-byte 0x hex/],
    [JSON.stringify({ fields: item.fields, proof: item.proof }), /Root must be 32-byte 0x hex/, '0x' + 'aa'.repeat(16)],
  ];
  for (const [json, rx, r] of cases) {
    const got = r === undefined ? check(json) : check(json, r);
    assert.equal(got.status, 'error', rx);
    assert.equal(got.ok, false, rx);
    assert.match(got.message, rx);
  }
});
