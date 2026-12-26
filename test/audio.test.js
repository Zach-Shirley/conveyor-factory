import test from 'node:test';
import assert from 'node:assert/strict';

test('blocked storage does not stop the game loading or muting', async () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
  const a = await import('../src/audio.js');
  assert.equal(a.muted, false);
  a.setMuted(true);
  assert.equal(a.muted, true);
});
