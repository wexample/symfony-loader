import type { AgentActionsImplementation, AgentContractInterface, AgentComponentProviderInterface } from '../Interfaces/AgentComponentInterface';

// A vue as the agent tools read it. The vue says what a render node says,
// through methods of the same names — `getAgentActions()`, `getAgentState()`,
// `getAgentLabel()`, `isAgentChildShown()`, `revealAgentChild()`,
// `getAgentFrameElement()`, `getAgentActionElement()` — and
// whether it is shown through its `agent` prop; its contract is the
// `.ai.yml` beside its template, handed over with the page (VueService).
export default class VueAgentComponent implements AgentComponentProviderInterface {
  public readonly id: string;

  public readonly view: string;

  constructor(
    private readonly instance: any,
    view: string,
    private readonly contract: AgentContractInterface,
  ) {
    this.view = view;
    this.id = `vue-${instance.$.uid}`;
  }

  // A vue drawing several roots has no element of its own, and is not read.
  get el(): HTMLElement | null {
    return this.instance.$el instanceof HTMLElement ? this.instance.$el : null;
  }

  getRenderNodeType(): string {
    return 'vue';
  }

  // Its view's, or the one it was told to take where it is drawn
  // (`agentContract`): settled as it mounted (VueService.contractFor).
  getAgentContract(): AgentContractInterface | null {
    return this.contract;
  }

  // Said where it is drawn (`agent`), else by the vue itself when it has
  // nothing to offer now — a pager of one page —, else nothing.
  getAgentExposure(): boolean | string[] | undefined {
    return this.instance.agent ?? this.instance.getAgentExposure?.() ?? undefined;
  }

  getAgentActions(): AgentActionsImplementation {
    return this.instance.getAgentActions?.() ?? {};
  }

  getAgentState(): Record<string, any> | undefined {
    return this.instance.getAgentState?.();
  }

  getAgentLabel(): string | undefined {
    return this.instance.getAgentLabel?.();
  }

  // What this one is, said where it is drawn: `agentDescription`, a prop or
  // an attribute the vue does not declare.
  getAgentDescription(): string | undefined {
    return this.instance.agentDescription ?? this.instance.$attrs?.agentDescription ?? this.instance.$attrs?.['agent-description'] ?? undefined;
  }

  getAgentOverview(): Record<string, any> | undefined {
    return this.instance.getAgentOverview?.();
  }

  getAgentText(): Record<string, any>[] {
    return this.instance.getAgentText?.() ?? [];
  }

  getAgentPartAction(part: string, action: string): { action: string; arguments: Record<string, any> } | null {
    return this.instance.getAgentPartAction?.(part, action) ?? null;
  }

  getAgentPartElement(part: string): HTMLElement | null {
    return this.instance.getAgentPartElement?.(part) ?? null;
  }

  isAgentChildShown(child: AgentComponentProviderInterface): boolean {
    return this.instance.isAgentChildShown?.(child) ?? true;
  }

  async revealAgentChild(child: AgentComponentProviderInterface): Promise<void> {
    await this.instance.revealAgentChild?.(child);
  }

  getAgentFrameElement(): HTMLElement | null {
    return this.instance.getAgentFrameElement?.() ?? this.el;
  }

  getAgentActionElement(action: string, args?: Record<string, any>): HTMLElement | null {
    return this.instance.getAgentActionElement?.(action, args) ?? null;
  }
}
