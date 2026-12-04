import type AgentComponentInterface from '../Interfaces/AgentComponentInterface';
import type { AgentComponentProviderInterface } from '../Interfaces/AgentComponentInterface';
import type { AgentToolDefinition } from '../Interfaces/AgentToolInterface';

// A component as an agent is handed it: its actions without the way they run, the
// exposed components it holds, or the way to it from the top of the page.
export type AgentPageComponent = Omit<AgentComponentInterface, 'actions'> & {
  id: string;
  actions: AgentToolDefinition[];
  children?: AgentPageComponent[];
  path?: string[];
  // How many components it holds that the user does not see now — a menu
  // closed, a tab not shown, a part folded —: opened as the user would, they
  // are read.
  hidden?: number;
};

// Where the agent's hand goes to run an action, and who said so: the
// component itself, an element marked for it inside, or — neither — its frame.
export type AgentActionHandle = {
  el: HTMLElement | null;
  from: 'said' | 'marked' | 'frame';
};

// The page as an agent reads it, taken at one moment: every component registered
// (AgentToolsService) and standing in the document, nested as its element is
// — not as any render tree holds it, where an item of the side menu is the
// layout's and not the menu's, and a vue's parts are nobody's.
//
// A component is shown when it says so (`agent` where it is drawn) or, saying
// nothing, when what holds it is — a component that said, or an element
// marked `data-agent` (`="false"` to hold back): exposing the side menu
// exposes its items, marking the body exposes the application.
export default class AgentPage {
  private readonly components: AgentComponentProviderInterface[];

  private readonly parents = new Map<AgentComponentProviderInterface, AgentComponentProviderInterface | null>();

  private readonly exposures = new Map<AgentComponentProviderInterface, boolean | string[]>();

  private readonly byEl = new Map<Element, AgentComponentProviderInterface>();

  // Each component's id as the agent is given it, and the component by it.
  private readonly ids = new Map<AgentComponentProviderInterface, string>();

  private readonly byId = new Map<string, AgentComponentProviderInterface>();

  constructor(registered: Iterable<AgentComponentProviderInterface>) {
    this.components = [...registered]
      .filter((component) => component.el?.isConnected)
      .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

    for (const component of this.components) {
      if (!this.byEl.has(component.el)) {
        this.byEl.set(component.el, component);
      }
    }

    for (const component of this.components) {
      let el = component.el.parentElement;
      let parent: AgentComponentProviderInterface | null = null;

      while (el && !parent) {
        parent = this.byEl.get(el) ?? null;
        el = el.parentElement;
      }

      this.parents.set(component, parent);
    }

    this.nameComponents();
  }

  // The ids an agent is given: a component's kind and its label —
  // `select-field:model` —, numbered in the page's order when several are
  // alike (`text-field:title#2`). Read from what the page shows, not from
  // the order things mounted in: the same component keeps its id from one
  // reading of the page to the next, and from one load of it to the next.
  private nameComponents(): void {
    const taken = new Map<string, number>();

    for (const component of this.components) {
      const type = component.getAgentContract()?.type;

      if (!type) {
        continue;
      }

      const label = AgentPage.slug(component.getAgentLabel() ?? '');
      const base = label ? `${type}:${label}` : type;
      const count = (taken.get(base) ?? 0) + 1;
      const id = count === 1 ? base : `${base}#${count}`;

      taken.set(base, count);
      this.ids.set(component, id);
      this.byId.set(id, component);
    }
  }

  // The values a state holds, however deep: what the user reads of it —
  // found by find_components, and by the develop panel's search.
  static valuesOf(state: unknown): string[] {
    if (state === null || state === undefined) {
      return [];
    }

    if (typeof state === 'object') {
      return Object.values(state).flatMap((value) => AgentPage.valuesOf(value));
    }

    return [String(state)];
  }

  private static slug(text: string): string {
    return text
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48)
      .replace(/-+$/, '');
  }

  // A component's id as the agent is given it.
  idOf(component: AgentComponentProviderInterface): string {
    return this.ids.get(component) ?? component.id;
  }

  all(): AgentComponentProviderInterface[] {
    return this.components;
  }

  // A component by the id the agent was given — or by its own, the one it
  // registered with.
  // The components standing in an element — a panel just opened —, in the
  // page's order: for a contract driving what it opened, as the agent would.
  within(root: Element | null): AgentComponentProviderInterface[] {
    return root ? this.components.filter((component) => component.el !== root && root.contains(component.el)) : [];
  }

  get(id: string): AgentComponentProviderInterface | null {
    return this.byId.get(id) ?? this.components.find((component) => component.id === id) ?? null;
  }

  exposureOf(component: AgentComponentProviderInterface): boolean | string[] {
    if (!this.exposures.has(component)) {
      const own = component.getAgentExposure();

      this.exposures.set(component, own !== undefined ? own : this.inheritedExposure(component.el));
    }

    return this.exposures.get(component);
  }

  // The nearest word on it, going up from the element: a component that
  // said, or a marked element. Nothing said up to the top is no.
  private inheritedExposure(from: HTMLElement): boolean {
    for (let el: HTMLElement | null = from; el; el = el.parentElement) {
      const holder = el === from ? null : this.byEl.get(el);

      if (holder && holder.getAgentExposure() !== undefined) {
        return Boolean(this.exposureOf(holder));
      }

      if (el.dataset.agent !== undefined) {
        return el.dataset.agent !== 'false';
      }
    }

    return false;
  }

  // What a reading is narrowed to (`focusOn`): the actions of one intent,
  // the components of one scope. Unsaid, the page whole.
  private lens: { intent?: string; scope?: string } = {};

  // The reading narrowed: the actions of an intent — and the components
  // offering one —, the components of a scope — their own, or inherited from
  // what holds them. A component left out raises what it holds to its place.
  focusOn(lens: { intent?: string; scope?: string }): this {
    this.lens = lens;

    return this;
  }

  // The part of the application a component serves: its contract's, else
  // the one of the nearest component holding it that says one.
  scopeOf(component: AgentComponentProviderInterface): string[] {
    for (const held of [component, ...this.ancestors(component)]) {
      const scope = held.getAgentContract()?.scope;

      if (scope?.length) {
        return scope;
      }
    }

    return [];
  }

  // The scopes the components shown say, each once: what a reading may be
  // narrowed to.
  scopes(): string[] {
    return [...new Set(this.components.filter((component) => this.isShown(component)).flatMap((component) => this.scopeOf(component)))];
  }

  // Whether a component stands in the reading as narrowed: of the scope, and
  // offering an action of the intent.
  inLens(component: AgentComponentProviderInterface): boolean {
    if (this.lens.scope && !this.scopeOf(component).includes(this.lens.scope)) {
      return false;
    }

    return !this.lens.intent || (this.describe(component)?.actions ?? []).length > 0;
  }

  // What a component is to the agent, for the exposure the page settled: its
  // contract, joined to what it shows and is set to now and to the way it
  // runs each action. Null when it is not shown. An action declared and not
  // run is left out — said, in the console, for whoever wrote the component.
  describe(component: AgentComponentProviderInterface): AgentComponentInterface | null {
    const exposure = this.exposureOf(component);
    const contract = exposure ? component.getAgentContract() : null;

    if (!contract) {
      return null;
    }

    const implementation = component.getAgentActions();
    const actions = Object.values(contract.actions ?? {})
      .filter((action) => !Array.isArray(exposure) || exposure.includes(action.name))
      .flatMap((action) => {
        // Said not offered here (`null`) — a list no item of which is
        // removed —: left out without a word. Unsaid, it was forgotten.
        if (implementation[action.name] === null) {
          return [];
        }

        if (!implementation[action.name]) {
          console.warn(`"${component.view}" declares the agent action "${action.name}" and does not run it.`);
          return [];
        }

        return [{ ...action, execute: implementation[action.name] }];
      })
      .filter((action) => !this.lens.intent || action.intent === this.lens.intent);

    return {
      type: contract.type,
      ...(contract.view ? { view: contract.view } : {}),
      label: component.getAgentLabel(),
      description: contract.description,
      ...(contract.knowledge?.length ? { knowledge: contract.knowledge } : {}),
      state: component.getAgentState(),
      actions,
    };
  }

  // Whether a component has a contract, and whether it is shown: for whoever
  // checks a page, not for the agent.
  statusOf(component: AgentComponentProviderInterface): { type: string; exposed: boolean } | null {
    const contract = component.getAgentContract();

    return contract ? { type: contract.type, exposed: Boolean(this.exposureOf(component)) } : null;
  }

  // What holds a component in the page, the nearest first.
  ancestors(component: AgentComponentProviderInterface): AgentComponentProviderInterface[] {
    const ancestors = [];

    for (let parent = this.parents.get(component); parent; parent = this.parents.get(parent)) {
      ancestors.push(parent);
    }

    return ancestors;
  }

  // The way to a component from the page's top, the nearest first, told by what
  // a reader would name: the components with a contract, the page, the layout.
  path(component: AgentComponentProviderInterface): string[] {
    return this.ancestors(component).flatMap((ancestor) => {
      const contract = ancestor.getAgentContract();

      if (contract) {
        const label = ancestor.getAgentLabel();

        return [label ? `${contract.type} "${label}"` : contract.type];
      }

      const type = ancestor.getRenderNodeType();

      return type === 'page' || type === 'layout' ? [type] : [];
    });
  }

  // The tree of exposed components under one of them, or under the page's top:
  // a component not shown is skipped, what it holds raised to its place.
  tree(from: AgentComponentProviderInterface | null, depth: number): AgentPageComponent[] {
    if (depth < 0) {
      return [];
    }

    return this.components
      .filter((component) => this.isShown(component) && this.nearestShownAncestor(component) === from)
      .flatMap((component) => {
        // Out of the reading narrowed: what it holds in its place.
        if (!this.inLens(component)) {
          return this.tree(component, depth);
        }

        const children = this.tree(component, depth - 1);
        const hidden = this.hiddenUnder(component);

        return [{
          ...this.toPageComponent(component),
          ...(children.length ? { children } : {}),
          ...(hidden ? { hidden } : {}),
        }];
      });
  }

  // Shown to the agent, and seen by the user now: the agent is given what the
  // user sees. What a closed menu, a folded part hold is not given, and the
  // component holding it says how many there are (`hidden`); opened as the user
  // would open it, they are.
  isShown(component: AgentComponentProviderInterface): boolean {
    return Boolean(this.describe(component)) && this.isSeen(component);
  }

  // The ids of what the page shows the agent now, in the page's order.
  shownIds(): string[] {
    return this.components
      .filter((component) => this.isShown(component))
      .map((component) => this.idOf(component));
  }

  // Whether the user sees a component now, as what holds it says
  // (`isAgentChildShown`): each of them, up to the page's top. Said by the
  // components, not read from the document — a container knows whether it
  // is open, where styles only hint at it.
  isSeen(component: AgentComponentProviderInterface): boolean {
    return this.ancestors(component).every((ancestor) => ancestor.isAgentChildShown(component));
  }

  // The components shown to the agent the user does not see now, counted on the
  // nearest component they do see holding them — the page's top for none.
  hiddenUnder(from: AgentComponentProviderInterface | null): number {
    return this.components.filter((component) => this.describe(component) && !this.isSeen(component) && this.nearestShownAncestor(component) === from).length;
  }

  // The exposed components whose kind, label, description or state holds one
  // of the texts — the same thing said in several languages: a label left
  // untranslated is found all the same —, each with the way to it. Its state
  // by its values, not its keys: a graph naming its slots there is found by
  // a slot's title.
  find(queries: string[], type?: string): AgentPageComponent[] {
    const needles = queries.map((query) => query.trim().toLowerCase()).filter(Boolean);
    const narrowed = Boolean(this.lens.intent || this.lens.scope);

    return this.components
      .filter((component) => {
        const described = this.describe(component);
        const text = described
          ? `${described.type} ${described.label ?? ''} ${described.description ?? ''} ${AgentPage.valuesOf(component.getAgentState()).join(' ')}`.toLowerCase()
          : '';

        return described
          && this.isSeen(component)
          && this.inLens(component)
          && (!type || described.type === type)
          // Narrowed, no text is needed: every component of the scope, of
          // the intent.
          && (needles.length ? needles.some((needle) => text.includes(needle)) : narrowed);
      })
      .map((component) => ({ ...this.toPageComponent(component), path: this.path(component) }));
  }

  // Where the agent's hand goes to run an action of a component: where the
  // component says (`getAgentActionElement`), else the element marked for it
  // inside — `data-agent-action="expand"`, several names apart by spaces —,
  // else its frame. The action runs the same wherever the hand goes: the
  // hand shows the user what is about to change. Its arguments may name the
  // item it acts on — a row, a slot —, which the component finds.
  actionHandle(component: AgentComponentProviderInterface, action: string, args?: Record<string, any>): AgentActionHandle {
    const said = component.getAgentActionElement(action, args);

    if (said) {
      return { el: said, from: 'said' };
    }

    const marked = [...(component.el?.querySelectorAll<HTMLElement>('[data-agent-action]') ?? [])]
      .find((el) => el.dataset.agentAction.split(/\s+/).includes(action) && this.isOwnPart(component, el));

    return marked ? { el: marked, from: 'marked' } : { el: component.getAgentFrameElement(), from: 'frame' };
  }

  toPageComponent(component: AgentComponentProviderInterface): AgentPageComponent {
    const { actions, ...described } = this.describe(component);

    return {
      id: this.idOf(component),
      ...described,
      actions: actions.map(({ execute, ...action }) => action),
    };
  }

  // Whether an element inside a component belongs to it and not to a
  // component it holds: a mark is the template's that wrote it — one on the
  // root of a component held is the holder's, the held one's own marks are
  // further in.
  private isOwnPart(component: AgentComponentProviderInterface, el: HTMLElement): boolean {
    for (let at = el.parentElement; at && at !== component.el; at = at.parentElement) {
      if (this.byEl.has(at)) {
        return false;
      }
    }

    return true;
  }

  private nearestExposedAncestor(component: AgentComponentProviderInterface): AgentComponentProviderInterface | null {
    return this.ancestors(component).find((ancestor) => this.describe(ancestor)) ?? null;
  }

  private nearestShownAncestor(component: AgentComponentProviderInterface): AgentComponentProviderInterface | null {
    return this.ancestors(component).find((ancestor) => this.isShown(ancestor)) ?? null;
  }
}
