import type { AgentActionsImplementation, AgentContractInterface, AgentComponentProviderInterface } from '../Interfaces/AgentComponentInterface';

// The attribute a layout marks a region of the screen with — its header, its
// side menu, its body, its dock —, the region's name its value; its label,
// when it has one to give, beside it.
export const AGENT_ZONE_ATTRIBUTE = 'data-agent-zone';

export const AGENT_ZONE_LABEL_ATTRIBUTE = 'data-agent-zone-label';

// What a region says in a sentence or two, written by whoever draws it from
// what it was given — a block's introduction, a page's lead —: read when the
// agent reads the region (find_components on its id), never in the page's frame, which
// only says there is one.
export const AGENT_ZONE_DESCRIPTION_ATTRIBUTE = 'data-agent-zone-description';

// How deep the page's frame shows a region whole — its components, fields and
// buttons included, down to that many levels —: the region holding the page's
// own content (the body), where the rest is shown folded.
export const AGENT_ZONE_OUTLINED_ATTRIBUTE = 'data-agent-zone-outlined';

// A region of the screen as the agent reads the page: where the components it
// holds stand, which the outline of the page shows first. Not a component — it
// offers nothing, says nothing of itself —, but placed among them as its
// element is, so what holds it says whether the user sees it
// (`isAgentChildShown`): a side menu folded, a tool of the dock closed.
// Declared by whoever draws the region, never guessed from the document: an
// element marked `data-agent-zone` — the design system's layouts mark theirs,
// an application marks its own the same way.
export default class AgentZone implements AgentComponentProviderInterface {
  public readonly id: string;

  public readonly view = '';

  // Its name: the same on every application drawn by the same layout —
  // `header`, `menu-left`, `body`.
  public readonly name: string;

  constructor(public readonly el: HTMLElement) {
    this.name = el.getAttribute(AGENT_ZONE_ATTRIBUTE) || 'zone';
    this.id = `zone:${this.name}`;
  }

  // The regions marked in a document, in its order.
  static collect(root: ParentNode = document): AgentZone[] {
    return [...root.querySelectorAll<HTMLElement>(`[${AGENT_ZONE_ATTRIBUTE}]`)].map((el) => new AgentZone(el));
  }

  getRenderNodeType(): string {
    return 'zone';
  }

  getAgentContract(): AgentContractInterface | null {
    return null;
  }

  getAgentExposure(): boolean | string[] | undefined {
    return undefined;
  }

  getAgentActions(): AgentActionsImplementation {
    return {};
  }

  getAgentState(): Record<string, any> | undefined {
    return undefined;
  }

  getAgentLabel(): string | undefined {
    return this.el.getAttribute(AGENT_ZONE_LABEL_ATTRIBUTE) || undefined;
  }

  getAgentDescription(): string | undefined {
    return this.el.getAttribute(AGENT_ZONE_DESCRIPTION_ATTRIBUTE)?.trim() || undefined;
  }

  // The levels the frame shows whole in it (`data-agent-zone-outlined`): none unsaid.
  outlinedDepth(): number {
    const depth = parseInt(this.el.getAttribute(AGENT_ZONE_OUTLINED_ATTRIBUTE) ?? '', 10);

    return depth > 0 ? depth : 0;
  }

  // What it holds is seen when it is: what folds or closes over a region is
  // what holds it, and says so.
  isAgentChildShown(): boolean {
    return true;
  }

  async revealAgentChild(): Promise<void> {
  }

  getAgentFrameElement(): HTMLElement | null {
    return this.el;
  }

  getAgentActionElement(): HTMLElement | null {
    return null;
  }
}
