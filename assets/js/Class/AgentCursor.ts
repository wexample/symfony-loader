import AgentHand, { type AgentHandShowKind, type AgentHandShowMoveOptions } from '@wexample/js-pointer/Common/AgentHand';
import Pointer, { type PointerButton } from '@wexample/js-pointer/Common/Pointer';
import PointerSettings from '@wexample/js-pointer/Common/PointerSettings';

type Point = { x: number; y: number };

// The agent's hand: a dot of the agent's colour going to what it is about to
// act on, so the user sees where the agent's hand is before it acts — drawn
// by @wexample/js-pointer (AgentHand over a Pointer), painted by the design
// system (shapes/agent-cursor), its motion tuned by `settings`.
//
// It comes out of the agent's presence — the pill saying it works
// (AgentPresence) —, or from the window's middle without one; travels with
// inertia along an arc, presses, drags, shows what it talks about by
// encircling, underlining, framing; stays where it stopped while the agent is
// at work, fading once the agent is done and has left it idle. Out of sight
// (a hidden tab) or without motion, it gets where it goes at once.
export default class AgentCursor {
  public readonly settings: PointerSettings = new PointerSettings();

  private agentHand: AgentHand | null = null;

  // How many acts the hand was given: going home gives way to one started
  // meanwhile.
  private acts: number = 0;

  constructor(
    private readonly origin: () => Point | null = () => null,
    private readonly working: () => boolean = () => false,
  ) {}

  // Made the first time it is used: the page has a body by then.
  get hand(): AgentHand {
    return this.agentHand ??= new AgentHand(
      new Pointer({ settings: this.settings, className: 'agent-cursor' }),
      { origin: this.origin, working: this.working },
    );
  }

  // To the element — brought into view first —, or a point of the window.
  // Resolves on arrival. `label`: what the agent is doing, in a few words,
  // shown beside the hand as it goes (`say()`).
  // On an element, it lands where it hides the least of it (`spotOf`).
  async moveTo(target: HTMLElement | Point | null | undefined, options: { label?: string | null } = {}): Promise<void> {
    if (!target) {
      return;
    }

    this.acts++;
    await this.hand.moveTo(target, {
      ...options,
      ...(target instanceof HTMLElement ? { spot: AgentCursor.spotOf(target) } : {}),
    });
  }

  // Where on an element the hand lands, as fractions of its box — never its
  // middle, where it would hide what the element says:
  // - where the element says (`data-agent-spot`): `end`, `start`, `center`,
  //   or two fractions, `0.8,0.5` — a dropdown on its arrow;
  // - a field one types in or picks from: at its end, where its text is not;
  // - anything small enough to be covered whole anyway: its middle;
  // - anything else: two thirds along, a third down.
  static spotOf(el: HTMLElement): Point {
    const box = el.getBoundingClientRect();
    // The fraction of the width that stands `px` before its end.
    const end = (px: number): number => (box.width > px * 2 ? (box.width - px) / box.width : 0.5);
    const said = el.dataset.agentSpot?.trim();

    if (said === 'end') {
      return { x: end(18), y: 0.5 };
    }

    if (said === 'start') {
      return { x: box.width > 36 ? 18 / box.width : 0.5, y: 0.5 };
    }

    if (said === 'center') {
      return { x: 0.5, y: 0.5 };
    }

    if (said) {
      const [x, y] = said.split(',').map((part) => parseFloat(part));

      if (Number.isFinite(x) && Number.isFinite(y)) {
        return { x, y };
      }
    }

    const typed = (candidate: Element): boolean => candidate instanceof HTMLTextAreaElement
      || candidate instanceof HTMLSelectElement
      || (candidate instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'hidden'].includes(candidate.type));
    // A field drawn with what goes round it — a search with its glass —:
    // one field in a box no taller than a line is that field.
    const fields = typed(el) ? [el] : [...el.querySelectorAll('input, select, textarea')].filter(typed);

    if (fields.length === 1 && (fields[0] === el || box.height < 64)) {
      return { x: end(18), y: fields[0] instanceof HTMLTextAreaElement ? 0.25 : 0.5 };
    }

    if (box.width < 48 && box.height < 48) {
      return { x: 0.5, y: 0.5 };
    }

    return { x: 2 / 3, y: 1 / 3 };
  }

  // A press where it stands, released after the set time.
  async press(): Promise<void> {
    await this.click();
  }

  // A click where it stands: left or right, once or more (`count: 2`).
  async click(options: { button?: PointerButton; count?: number } = {}): Promise<void> {
    this.acts++;
    await this.hand.click(options);
  }

  // Drag and drop: onto what it takes, to where it puts it. `carried(at)`:
  // told each frame it carries.
  async drag(from: HTMLElement | Point, to: HTMLElement | Point, options: { label?: string | null; carried?: (at: Point) => void } = {}): Promise<void> {
    this.acts++;
    await this.hand.drag(from, to, options);
  }

  // Showing what it talks about: encircling a zone, underlining a line of
  // text, framing a paragraph, marking the side of what is too tall — chosen
  // from what it is when unsaid (null).
  async show(kind: AgentHandShowKind | null, el: Element, options: { label?: string | null } = {}): Promise<void> {
    this.acts++;
    await this.hand.show(kind, el, options);
  }

  // Showing a move: what goes gone round, an arrow to where it goes, that
  // gone round too — framed or circled alike.
  async showMove(from: Element, to: Element, options: AgentHandShowMoveOptions = {}): Promise<void> {
    this.acts++;
    await this.hand.showMove(from, to, options);
  }

  // What the agent is doing, in a few words, beside the hand; none takes it
  // away.
  say(text: string | null): void {
    this.hand.say(text);
  }

  // Where it stands, for a wave started from it.
  get at(): Point | null {
    return this.agentHand?.pointer.position ?? null;
  }

  hide(): void {
    this.agentHand?.hide();
  }

  // The agent done, its presence going: the hand goes back into its pill
  // (`origin`, where the pill stood) and fades there — unless the agent acts
  // again meanwhile. Out of the window, or without motion, it fades where it
  // is.
  async returnHome(origin: Point | null): Promise<void> {
    const hand = this.agentHand;

    if (!hand?.pointer.position || !origin || this.settings.reducedMotion || document.hidden) {
      hand?.hide();

      return;
    }

    const acts = this.acts;
    hand.say(null);
    await hand.pointer.moveTo(origin, { reveal: false });

    if (acts === this.acts) {
      hand.hide();
    }
  }
}
