import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./hooks.mjs', import.meta.url);

const { AGENT_PAGE_STATE_TEXT_MAX, agentPageCompact, agentPageState } = await import('../../assets/js/Helper/AgentPageHelper.ts');

test('a state holding nothing is left out of a reading', () => {
  assert.deepEqual(agentPageState(undefined), {});
  assert.deepEqual(agentPageState({}), {});
});

test('a short state is shown as it is', () => {
  assert.deepEqual(agentPageState({ value: '233', trend: '-25 %' }), { state: { value: '233', trend: '-25 %' } });
});

test('a long text of a state is cut short, at any depth, and said so', () => {
  const long = 'a'.repeat(AGENT_PAGE_STATE_TEXT_MAX + 50);
  const read = agentPageState({ value: long, rows: [{ key: 'Email', value: long }], total: 94 });

  assert.equal(read.cut, true);
  assert.equal(read.state?.value, `${'a'.repeat(AGENT_PAGE_STATE_TEXT_MAX)}…`);
  assert.equal(read.state?.rows[0].value.length, AGENT_PAGE_STATE_TEXT_MAX + 1);
  assert.equal(read.state?.rows[0].key, 'Email');
  assert.equal(read.state?.total, 94);
});

test('a component found is read with its state cut the same way', () => {
  const long = 'b'.repeat(AGENT_PAGE_STATE_TEXT_MAX + 1);
  const { components } = agentPageCompact([{ id: 'text-field:content', type: 'text-field', state: { value: long }, actions: [] } as any]);

  assert.equal(components[0].cut, true);
  assert.equal(components[0].state?.value.length, AGENT_PAGE_STATE_TEXT_MAX + 1);
});
