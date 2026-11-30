// Shared parse-and-verify for a pasted epoch item + root. The page and the tests call this
// with the repo's own leafHash and proofPath; nothing here reimplements the Merkle check.
const BYTES32 = ['genesis', 'channelId', 'settledBlockHash', 'agent', 'miner', 'modelHash'];
const UINTS = ['settledBlock', 'eventIndex', 'aggregateGn', 'minerPaid', 'burned', 'escrow'];
export const FIELD_KEYS = [...BYTES32, ...UINTS];
const HEX32 = /^0x[0-9a-fA-F]{64}$/;

function fail(message) {
  return { status: 'error', ok: false, message };
}

export function verifyPaste(jsonText, rootText, { leafHash, proofPath, hex, unhex }) {
  if (typeof jsonText !== 'string' || !jsonText.trim()) return fail('Paste a settlement and proof.');
  if (typeof rootText !== 'string' || !rootText.trim()) return fail('Enter a root.');
  const root = rootText.trim();
  if (!HEX32.test(root)) return fail('Root must be 32-byte 0x hex.');

  let item;
  try {
    item = JSON.parse(jsonText);
  } catch {
    return fail('Invalid JSON.');
  }
  if (item === null || typeof item !== 'object' || Array.isArray(item)) {
    return fail('Paste an object with fields and proof.');
  }
  if (item.fields === undefined || item.fields === null) return fail('Missing fields.');
  if (typeof item.fields !== 'object' || Array.isArray(item.fields)) return fail('fields must be an object.');
  if (item.proof === undefined || item.proof === null) return fail('Missing proof.');
  if (!Array.isArray(item.proof)) return fail('proof must be an array.');

  const { fields, proof } = item;
  for (const k of FIELD_KEYS) {
    if (fields[k] === undefined || fields[k] === null) return fail(`Missing field ${k}.`);
  }
  for (const k of BYTES32) {
    if (typeof fields[k] !== 'string' || !HEX32.test(fields[k])) return fail(`${k} must be 32-byte 0x hex.`);
  }
  for (const k of UINTS) {
    if (typeof fields[k] !== 'string' || !/^\d+$/.test(fields[k])) {
      return fail(`${k} must be a decimal integer string.`);
    }
  }
  for (let i = 0; i < proof.length; i++) {
    if (typeof proof[i] !== 'string' || !HEX32.test(proof[i])) return fail(`proof[${i}] must be 32-byte 0x hex.`);
  }

  try {
    const leaf = leafHash(fields);
    const path = proofPath(leaf, proof.map(unhex));
    const ok = hex(path.at(-1)) === root.toLowerCase();
    return { status: ok ? 'verified' : 'rejected', ok, leaf, path, root };
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Could not verify this input.');
  }
}
