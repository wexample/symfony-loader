// The requests on their way, counted from what the clients say of them: up as
// one leaves, down as it ends, told at each change — never below nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./hooks.mjs', import.meta.url);

const { default: RequestActivityService, RequestActivityServiceEvents } = await import('../../assets/js/Services/RequestActivityService.ts');

test('the requests on their way are counted and told at each change', () => {
  const told: Array<{ name: string; pending: number }> = [];
  const app = { services: { events: { trigger: (name: string, detail: { pending: number }) => told.push({ name, pending: detail.pending }) } } };
  const activity = new RequestActivityService(app as any);
  (activity as any).app = app;
  const listener = activity.listener();

  listener({ type: 'start', method: 'GET', url: '/a' });
  listener({ type: 'start', method: 'POST', url: '/b' });
  listener({ type: 'end', method: 'GET', url: '/a' });
  listener({ type: 'end', method: 'POST', url: '/b' });
  listener({ type: 'end', method: 'POST', url: '/b' });

  assert.deepEqual(told.map(({ pending }) => pending), [1, 2, 1, 0, 0]);
  assert.ok(told.every(({ name }) => name === RequestActivityServiceEvents.CHANGED));
  assert.equal(activity.getPending(), 0);
});
