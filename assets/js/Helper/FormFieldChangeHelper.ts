import { FORM_FIELD_CHANGE } from '../Constants/FormEvents';

// What a field says when it changes (`form-field:change`), the same from a
// field drawn by the server and from a vue's.
export type FormFieldChange = {
  // The field, by the name it is posted under: `form[factors][0][weight]`.
  name: string;
  // What it now holds, as its control says it: a text; a box, its value
  // while it is ticked, nothing while it is not. A field of several controls
  // says the one that changed.
  value: string;
  // What it held before this change, when that is known.
  previous?: string;
  // The gesture is over — a slider let go, a text left —, or still under
  // way: a slider dragged tells each step, then the last one again, settled.
  settled: boolean;
  // The field changed itself in answer to another's change: whoever reacts
  // to changes leaves these alone, so no change is answered twice.
  reaction: boolean;
};

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const CONTROLS = 'input, select, textarea';

// A field's own element: what a control's change is told from. A field
// standing in another — an item of a collection — tells its own.
const FIELD = '.form--group';

export function formControlValue(control: Control): string {
  if (control instanceof HTMLInputElement && ['checkbox', 'radio'].includes(control.type)) {
    return control.checked ? control.value : '';
  }

  return control.value;
}

export function formFieldChangeTell(el: Element, change: FormFieldChange): void {
  el.dispatchEvent(new CustomEvent<FormFieldChange>(FORM_FIELD_CHANGE, { bubbles: true, detail: change }));
}

// The change heard on a form — or anything a form stands in —, each as the
// field told it. Returns what stops listening.
export function formFieldChangeListen(el: Element | Document, listener: (change: FormFieldChange, event: CustomEvent<FormFieldChange>) => void): () => void {
  const heard = (event: Event) => listener((event as CustomEvent<FormFieldChange>).detail, event as CustomEvent<FormFieldChange>);

  el.addEventListener(FORM_FIELD_CHANGE, heard);

  return () => el.removeEventListener(FORM_FIELD_CHANGE, heard);
}

// A field's controls watched: what the browser says of them (`input` at each
// step, `change` once settled) told as the field's change, by its name. Only
// its own controls: those of a field standing in it — an item of a
// collection — are that field's to tell. What a control held before is the
// value it had when the gesture began (focused, pressed) or was last told.
// Returns what stops watching.
export function formFieldChangeWatch(el: HTMLElement, name: () => string | null | undefined): () => void {
  const held = new WeakMap<Control, string>();
  const own = (target: EventTarget | null): Control | null => {
    const control = target instanceof Element ? target.closest<Control>(CONTROLS) : null;

    return control && control.closest(FIELD) === el.closest(FIELD) ? control : null;
  };

  const seed = (event: Event) => {
    const control = own(event.target);

    // Read again each time a gesture begins: the field may have changed
    // itself meanwhile, in answer to another.
    if (control) {
      held.set(control, formControlValue(control));
    }
  };

  const tell = (event: Event) => {
    const control = own(event.target);
    const fieldName = name();

    if (!control || !fieldName) {
      return;
    }

    const value = formControlValue(control);
    const previous = held.get(control);
    const settled = event.type === 'change';

    // Settled on the value already told: said again, settled — the end of
    // the gesture —, what it held before left as it was told.
    formFieldChangeTell(el, { name: fieldName, value, ...(previous !== undefined && previous !== value ? { previous } : {}), settled, reaction: false });
    held.set(control, value);
  };

  el.addEventListener('focusin', seed);
  el.addEventListener('pointerdown', seed, true);
  el.addEventListener('input', tell);
  el.addEventListener('change', tell);

  return () => {
    el.removeEventListener('focusin', seed);
    el.removeEventListener('pointerdown', seed, true);
    el.removeEventListener('input', tell);
    el.removeEventListener('change', tell);
  };
}
