// What waits to be seen: called once, when first in view; not at all once
// it stopped waiting; at once where nothing can tell it is seen.
import { test } from 'node:test';
import assert from 'node:assert/strict';

class FakeObserver {
  static last: FakeObserver;
  observed = new Set<object>();
  callback: (entries: Array<{ target: object; isIntersecting: boolean }>) => void;

  constructor(callback: (entries: Array<{ target: object; isIntersecting: boolean }>) => void) {
    this.callback = callback;
    FakeObserver.last = this;
  }

  observe(el: object) {
    this.observed.add(el);
  }

  unobserve(el: object) {
    this.observed.delete(el);
  }

  show(el: object) {
    this.callback([{ target: el, isIntersecting: true }]);
  }
}

test('without an observer, seen at once', async () => {
  const { visibilityWait } = await import('../../assets/js/Helper/VisibilityHelper.ts?bare');
  let seen = 0;
  visibilityWait({} as Element, () => seen++);
  assert.equal(seen, 1);
});

class FakeElement {}

test('seen once in view, never once forgotten', async () => {
  (globalThis as any).IntersectionObserver = FakeObserver;
  (globalThis as any).Element = FakeElement;
  const { visibilityWait } = await import('../../assets/js/Helper/VisibilityHelper.ts?observed');
  const table = new FakeElement();
  const chart = new FakeElement();
  let seen: string[] = [];

  visibilityWait(table as unknown as Element, () => seen.push('table'));
  const forget = visibilityWait(chart as unknown as Element, () => seen.push('chart'));
  assert.deepEqual(seen, []);

  FakeObserver.last.show(table);
  forget();
  FakeObserver.last.show(chart);
  FakeObserver.last.show(table);

  assert.deepEqual(seen, ['table']);
  delete (globalThis as any).IntersectionObserver;
  delete (globalThis as any).Element;
});

test('nothing to watch, seen at once', async () => {
  (globalThis as any).IntersectionObserver = FakeObserver;
  (globalThis as any).Element = FakeElement;
  const { visibilityWait } = await import('../../assets/js/Helper/VisibilityHelper.ts?fragment');
  let seen = 0;
  visibilityWait(null, () => seen++);
  assert.equal(seen, 1);
  delete (globalThis as any).IntersectionObserver;
  delete (globalThis as any).Element;
});
