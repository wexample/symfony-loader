// Words found as a reader finds them: case, accents and punctuation aside, a
// slip or two forgiven unless the exact words are asked for — and said so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentDistance, agentMatch, agentMatchAny, agentNormalize } from '../../assets/js/Helper/AgentMatchHelper.ts';

test('a text read whatever its case, accents and punctuation', () => {
  assert.equal(agentNormalize('  Équipe — LDP-1 '), 'equipe ldp 1');
  assert.deepEqual(agentMatch('Équipe de production', 'equipe'), {});
});

test('two letters swapped are one slip', () => {
  assert.equal(agentDistance('lpd', 'ldp'), 1);
  assert.equal(agentDistance('kitten', 'sitting'), 3);
});

test('a word a slip off is found near, the words found said', () => {
  assert.deepEqual(agentMatch('🏭 LDP Production Planning', 'LPD'), { near: 'ldp' });
  assert.deepEqual(agentMatch('LDP Production Planning', 'LPD planing'), { near: 'ldp planning' });
});

test('a short word must be exact, a long one may be two off', () => {
  assert.equal(agentMatch('the project', 'to'), null);
  assert.deepEqual(agentMatch('Subscription', 'subscribtion'), { near: 'subscription' });
  assert.equal(agentMatch('LDP', 'XYZ'), null);
});

test('the exact words alone when asked for', () => {
  assert.equal(agentMatch('LDP Production Planning', 'LPD', true), null);
  assert.deepEqual(agentMatch('LDP Production Planning', 'LDP', true), {});
});

test('of several queries, one held as written before one held near', () => {
  assert.deepEqual(agentMatchAny('LDP Production Planning', ['LPD', 'production']), {});
  assert.deepEqual(agentMatchAny('LDP Production Planning', ['LPD', 'nothing']), { near: 'ldp' });
  assert.equal(agentMatchAny('LDP Production Planning', ['nothing']), null);
});
