import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./hooks.mjs', import.meta.url);

const { agentPartAction, agentPartActionName, agentPartText } = await import('../../assets/js/Helper/AgentPartHelper.ts');

test('a part read with its actions named as act takes them', () => {
  assert.equal(agentPartActionName('Copy link'), 'copy_link');
  assert.deepEqual(agentPartText('item', 'k1', { item: 'Report' }, ['Open', 'remove']), { part: 'item:k1', item: 'Report', actions: ['open', 'remove'] });
  assert.deepEqual(agentPartText('item', 'k2', { item: 'Draft' }, []), { part: 'item:k2', item: 'Draft' });
});

test('an action asked of a part is the component\'s, the part as its argument', () => {
  assert.deepEqual(agentPartAction('item:k1', 'open', 'item', ['select', 'open']), { action: 'open', arguments: { item: 'k1' } });
  assert.equal(agentPartAction('item:k1', 'remove', 'item', ['select', 'open']), null);
  assert.equal(agentPartAction('row:k1', 'open', 'item', ['open']), null);
});
