// One observer for everything waiting to be seen — a component whose script
// is heavy (LazyActivationMixin), a collection whose first read is long —,
// with a margin: started a little before it shows, it is ready by the time
// it does. Without an observer — an old browser, a test — or without an
// element to watch — a vue drawn as several roots —, seen at once.
let observer: IntersectionObserver | null = null;
const waiting = new WeakMap<Element, () => void>();

/**
 * Calls `onVisible` once, when `el` first comes into view. Returns what
 * stops waiting: an element taken down unseen has nothing left to do.
 */
export function visibilityWait(el: Element | Node | null, onVisible: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined' || typeof Element === 'undefined' || !(el instanceof Element)) {
    onVisible();

    return () => {};
  }

  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          observer?.unobserve(entry.target);
          const callback = waiting.get(entry.target);
          waiting.delete(entry.target);
          callback?.();
        }
      }
    },
    { rootMargin: '50px' }
  );

  waiting.set(el, onVisible);
  observer.observe(el);

  return () => {
    waiting.delete(el);
    observer?.unobserve(el);
  };
}
