import AgentHand, { type AgentHandShowKind } from '@wexample/js-pointer/Common/AgentHand';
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
  async moveTo(target: HTMLElement | Point | null | undefined, options: { label?: string | null } = {}): Promise<void> {
    if (!target) {
      return;
    }

    await this.hand.moveTo(target, options);
  }

  // A press where it stands, released after the set time.
  async press(): Promise<void> {
    await this.click();
  }

  // A click where it stands: left or right, once or more (`count: 2`).
  async click(options: { button?: PointerButton; count?: number } = {}): Promise<void> {
    await this.hand.click(options);
  }

  // Drag and drop: onto what it takes, to where it puts it. `carried(at)`:
  // told each frame it carries.
  async drag(from: HTMLElement | Point, to: HTMLElement | Point, options: { label?: string | null; carried?: (at: Point) => void } = {}): Promise<void> {
    await this.hand.drag(from, to, options);
  }

  // Showing what it talks about: encircling a zone, underlining a line of
  // text, framing a paragraph.
  async show(kind: AgentHandShowKind, el: Element, options: { label?: string | null } = {}): Promise<void> {
    await this.hand.show(kind, el, options);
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
}
