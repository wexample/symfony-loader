// Every error code the loader's sources may answer an agent has a notice in a
// contract of its own (AgentToolsService.ai.yml, its forms'): read as text,
// nothing run. See AgentErrorNotices.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codesIn, codesWithoutNotice, loaderConstants, notedIn } from './AgentErrorNotices.ts';

const LOADER = new URL('../../', import.meta.url);

test('the codes a source answers are read off it', () => {
  const codes = codesIn(`
    const NOT_RUN = 'not_run_page_left';
    throw new AgentToolError('unknown_tab', { tab, tabs: names.map((name) => name.trim()) });
    throw new AgentToolError(ERROR_UNKNOWN_COMPONENT, {});
    this.agentFail('slot_kept', { slot });
    agentNamed(this.items(), wanted, 'page', (item) => item.label);
    return [{ error: NOT_RUN }];
    const tone = { error: 'danger' };
  `, { ERROR_UNKNOWN_COMPONENT: 'unknown_component' });

  assert.deepEqual(codes.sort(), ['not_run_page_left', 'page_name_shared', 'slot_kept', 'unknown_component', 'unknown_page', 'unknown_tab']);
});

test('the codes a contract notes are its errors blocks\' keys', () => {
  assert.deepEqual(notedIn(`
type: tabs
errors:
  unknown_tab: "…"
actions:
  open:
    description: "…"
    errors:
      tab_disabled: "…"
    answer:
      opened: "…"
tools:
  act:
    errors:
      argument_missing: "…"
`), ['unknown_tab', 'tab_disabled', 'argument_missing']);
});

test('every code the loader answers has a notice', async () => {
  const missing = await codesWithoutNotice([new URL('assets/', LOADER)], [new URL('assets/', LOADER)], await loaderConstants(LOADER));

  assert.deepEqual(missing, {}, `Codes with no notice in a contract: ${JSON.stringify(missing, null, 2)}`);
});
