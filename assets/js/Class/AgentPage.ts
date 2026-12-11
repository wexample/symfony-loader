import { agentMatchAny } from '../Helper/AgentMatchHelper';
import type AgentComponentInterface from '../Interfaces/AgentComponentInterface';
import type { AgentComponentProviderInterface } from '../Interfaces/AgentComponentInterface';
import type { AgentToolDefinition } from '../Interfaces/AgentToolInterface';
import AgentZone from './AgentZone';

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
  // Found a slip off what was looked for: the words found (AgentMatchHelper).
  near?: string;
};

// A passage of the page holding words looked for (find_text): where it
// stands — the component, or the region —, and the passage as its holder
// reads it (a row with its cells and actions, an item, a region's words).
export type AgentPageText = Record<string, any> & { in: string };

// A region of the screen in the outline of the page (AgentZone): its name, the
// same on every application — `header`, `menu-left`, `body` —, its label when
// it gives one; whether the user sees it — said only when they do not —;
// what it holds, and how many of the components it holds the user does not
// see.
export type AgentPageZone = {
  zone: string;
  id: string;
  label?: string;
  // How many levels the page's frame shows whole in it (AgentZone.outlinedDepth).
  outlined?: number;
  seen?: false;
  // Whether it says something of itself (AgentZone.getAgentDescription):
  // flagged in the page's frame, given whole when the region is read
  // (`readZone()`).
  described?: true;
  description?: string;
  children?: AgentPageOutlineNode[];
  hidden?: number;
};

// A node of the outline: a region, or a component as the tree gives it, with
// the regions and components it holds.
export type AgentPageOutlineNode = AgentPageZone | (Omit<AgentPageComponent, 'children'> & { children?: AgentPageOutlineNode[] });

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
  // How many passages find_text gives at most: words more precise find the rest.
  public static readonly TEXT_MAX: number = 20;

  // What a passage carries besides its words: where it is, what may be done to it.
  private static readonly TEXT_UNREAD: string[] = ['row', 'actions', 'in', 'part'];

  // Between a component's id and one of its parts', in the id a part is
  // acted on by (`table/row:01a1…`): no component's id holds it.
  static readonly PART_SEPARATOR = '/';

  private readonly components: AgentComponentProviderInterface[];

  private readonly parents = new Map<AgentComponentProviderInterface, AgentComponentProviderInterface | null>();

  private readonly exposures = new Map<AgentComponentProviderInterface, boolean | string[]>();

  private readonly byEl = new Map<Element, AgentComponentProviderInterface>();

  // Each component's id as the agent is given it, and the component by it.
  private readonly ids = new Map<AgentComponentProviderInterface, string>();

  private readonly byId = new Map<string, AgentComponentProviderInterface>();

  // What is read of each component, kept for the page's moment: a reading
  // asks the same of every component many times over — what holds it, whether
  // it is shown —, and a component's contract, state and actions are worth
  // reading once.
  private readonly memo = {
    described: new Map<AgentComponentProviderInterface, AgentComponentInterface | null>(),
    seen: new Map<AgentComponentProviderInterface, boolean>(),
    shown: new Map<AgentComponentProviderInterface, boolean>(),
    nearestShown: new Map<AgentComponentProviderInterface, AgentComponentProviderInterface | null>(),
    nearestOutlined: new Map<AgentComponentProviderInterface, AgentComponentProviderInterface | null>(),
    outlinedZones: null as AgentZone[] | null,
  };

  // The regions of the screen marked in the page (AgentZone), in its order,
  // and each by its element.
  private readonly zones: AgentZone[];

  private readonly zoneByEl = new Map<Element, AgentZone>();

  constructor(registered: Iterable<AgentComponentProviderInterface>, zones: Iterable<AgentZone> = AgentZone.collect()) {
    this.components = [...registered]
      .filter((component) => component.el?.isConnected)
      .sort((a, b) => AgentPage.byDocumentOrder(a.el, b.el));

    this.zones = [...zones].filter((zone) => zone.el.isConnected);

    for (const component of this.components) {
      if (!this.byEl.has(component.el)) {
        this.byEl.set(component.el, component);
      }
    }

    for (const zone of this.zones) {
      if (!this.zoneByEl.has(zone.el)) {
        this.zoneByEl.set(zone.el, zone);
      }
    }

    // What holds each, nested as the elements are. A region drawn on a
    // component's own element — the side menu's — holds that component: the
    // component is what the region shows, and says whether it is seen.
    for (const component of this.components) {
      this.parents.set(component, this.zoneByEl.get(component.el) ?? this.holderAbove(component.el));
    }

    for (const zone of this.zones) {
      this.parents.set(zone, this.holderAbove(zone.el));
    }

    this.nameComponents();
  }

  private static byDocumentOrder(a: Element, b: Element): number {
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  }

  // The nearest component or region above an element: on one element bearing
  // both, the component, which the region holds.
  private holderAbove(from: Element): AgentComponentProviderInterface | null {
    for (let el = from.parentElement; el; el = el.parentElement) {
      const holder = this.byEl.get(el) ?? this.zoneByEl.get(el);

      if (holder) {
        return holder;
      }
    }

    return null;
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

  // The id a part of a component is acted on by, as on a component of its
  // own (getAgentPartAction).
  partIdOf(component: AgentComponentProviderInterface, part: string): string {
    return `${this.idOf(component)}${AgentPage.PART_SEPARATOR}${part}`;
  }

  // The component and the part an id names, null for an id naming no part
  // of a component the page has.
  partOf(id: string): { component: AgentComponentProviderInterface; part: string } | null {
    const at = String(id ?? '').indexOf(AgentPage.PART_SEPARATOR);
    const component = at > 0 ? this.get(id.slice(0, at)) : null;

    return component ? { component, part: id.slice(at + AgentPage.PART_SEPARATOR.length) } : null;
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

  // The scopes the components shown say, each once.
  scopes(): string[] {
    return [...new Set(this.components.filter((component) => this.isShown(component)).flatMap((component) => this.scopeOf(component)))];
  }

  // What a component is to the agent, for the exposure the page settled: its
  // contract, joined to what it shows and is set to now and to the way it
  // runs each action. Null when it is not shown. An action declared and not
  // run is left out — said, in the console, for whoever wrote the component.
  describe(component: AgentComponentProviderInterface): AgentComponentInterface | null {
    if (!this.memo.described.has(component)) {
      this.memo.described.set(component, this.read(component));
    }

    return this.memo.described.get(component);
  }

  private read(component: AgentComponentProviderInterface): AgentComponentInterface | null {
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
      });

    return {
      type: contract.type,
      ...(contract.view ? { view: contract.view } : {}),
      label: component.getAgentLabel(),
      description: contract.description,
      ...(component.getAgentDescription?.() ? { about: component.getAgentDescription() } : {}),
      ...(component.getAgentOverview?.() ? { overview: component.getAgentOverview() } : {}),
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

  // Shown to the agent, and seen by the user now: the agent is given what the
  // user sees. What a closed menu, a folded part hold is not given, and the
  // component holding it says how many there are (`hidden`); opened as the user
  // would open it, they are.
  isShown(component: AgentComponentProviderInterface): boolean {
    if (!this.memo.shown.has(component)) {
      this.memo.shown.set(component, Boolean(this.describe(component)) && this.isSeen(component));
    }

    return this.memo.shown.get(component);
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
    if (!this.memo.seen.has(component)) {
      this.memo.seen.set(component, this.ancestors(component).every((ancestor) => ancestor.isAgentChildShown(component)));
    }

    return this.memo.seen.get(component);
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
  // The components the words name: by their kind, label or state — what to
  // act on. What they show to be read is find_text's. A word a slip off is
  // found too, said so (`near`), unless the exact words are asked (`strict`).
  find(queries: string[], strict: boolean = false): AgentPageComponent[] {
    const needles = AgentPage.needles(queries);

    return this.components.flatMap((component) => {
      const described = this.describe(component);

      if (!described || !this.isSeen(component)) {
        return [];
      }

      const match = agentMatchAny(`${described.type} ${described.label ?? ''} ${described.about ?? ''} ${described.description ?? ''} ${AgentPage.valuesOf(component.getAgentState()).join(' ')}`, needles, strict);

      return match ? [{ ...this.toPageComponent(component), path: this.path(component), ...(match.near ? { near: match.near } : {}) }] : [];
    });
  }

  // The passages of the page the user sees holding one of the words, as
  // `grep` finds lines: what each component shown says it shows to be read
  // (getAgentText), and each region seen, by its name and its words — where
  // each stands, so that what is found can be acted on. At most TEXT_MAX,
  // how many more are left counted.
  findText(queries: string[], strict: boolean = false): { found: AgentPageText[]; more: number } {
    const needles = AgentPage.needles(queries);
    // Its words, never its key nor what may be done to it: « open » names no row.
    const holds = (entry: Record<string, any>) => agentMatchAny(
      AgentPage.valuesOf(Object.fromEntries(Object.entries(entry).filter(([key]) => !AgentPage.TEXT_UNREAD.includes(key)))).join(' '),
      needles,
      strict
    );
    const exact: AgentPageText[] = [];
    const near: AgentPageText[] = [];
    const keep = (passage: AgentPageText, match: ReturnType<typeof holds>): void => {
      if (match) {
        (match.near ? near : exact).push(match.near ? { ...passage, near: match.near } : passage);
      }
    };
    const zones = this.outlinedZones();

    for (const zone of zones) {
      const read = Object.fromEntries(Object.entries({ label: zone.getAgentLabel(), description: zone.getAgentDescription() }).filter(([, value]) => value));

      if (this.isZoneSeen(zone)) {
        keep({ in: this.zoneIdOf(zone, zones), ...read }, holds(read));
      }
    }

    for (const component of this.components) {
      if (!component.getAgentText || !this.describe(component) || !this.isSeen(component)) {
        continue;
      }

      for (const { part, ...entry } of component.getAgentText()) {
        // A part it acts on as on a component of its own — a row —: by its id.
        keep({ in: this.idOf(component), ...(part ? { id: this.partIdOf(component, part) } : {}), ...entry }, holds(entry));
      }
    }

    // What holds the words as written first, a slip off after.
    const found = [...exact, ...near];

    return { found: found.slice(0, AgentPage.TEXT_MAX), more: Math.max(found.length - AgentPage.TEXT_MAX, 0) };
  }

  private static needles(queries: string[]): string[] {
    return queries.map((query) => query.trim()).filter(Boolean);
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

  // Whether the user sees a region now: the component drawn on its element,
  // if one is — a side menu folded hides what it shows —, and each of what
  // holds it, up to the page's top, say so.
  isZoneSeen(zone: AgentZone): boolean {
    const drawnOn = this.byEl.get(zone.el);

    return (!drawnOn || drawnOn.isAgentChildShown(zone)) && this.ancestors(zone).every((ancestor) => ancestor.isAgentChildShown(zone));
  }

  // The outline of the page, under a component or region, or under the
  // page's top: the regions of the screen, each holding the exposed components
  // standing in it, as the tree gives them — a region the user does not see
  // said so, what it holds that the user does not see counted. A region
  // holding nothing exposed is left out. The regions take no step of the
  // depth: it counts components.
  outline(from: AgentComponentProviderInterface | null = null, depth = Infinity): AgentPageOutlineNode[] {
    if (depth < 0) {
      return [];
    }

    const zones = this.outlinedZones();
    const nodes: AgentComponentProviderInterface[] = [
      ...zones,
      ...this.components.filter((component) => this.isShown(component)),
    ].sort((a, b) => (a.el === b.el ? (a instanceof AgentZone ? -1 : 1) : AgentPage.byDocumentOrder(a.el, b.el)));

    return nodes
      .filter((node) => this.nearestOutlined(node, zones) === from)
      .flatMap((node): AgentPageOutlineNode[] => {
        const hidden = this.hiddenInOutline(node, zones);

        if (node instanceof AgentZone) {
          const zone = this.zoneNode(node, zones, depth, hidden);

          return zone ? [zone] : [];
        }

        const children = this.outline(node, depth - 1);

        return [{
          ...this.toPageComponent(node),
          ...(children.length ? { children } : {}),
          ...(hidden ? { hidden } : {}),
        }];
      });
  }

  // A region in the outline: what it holds, and that it says something of
  // itself — its words are the region's to give when it is read. Left out
  // when it holds nothing and says nothing.
  private zoneNode(zone: AgentZone, zones: AgentZone[], depth: number, hidden: number): AgentPageZone | null {
    const children = this.outline(zone, depth);
    const described = Boolean(zone.getAgentDescription());

    if (!children.length && !hidden && !described) {
      return null;
    }

    const label = zone.getAgentLabel();

    return {
      zone: zone.name,
      id: this.zoneIdOf(zone, zones),
      ...(label ? { label } : {}),
      ...(zone.outlinedDepth() ? { outlined: zone.outlinedDepth() } : {}),
      ...(this.isZoneSeen(zone) ? {} : { seen: false as const }),
      ...(described ? { described: true as const } : {}),
      ...(children.length ? { children } : {}),
      ...(hidden ? { hidden } : {}),
    };
  }

  // A region by the id the outline gives it, read whole: what it holds, as
  // the outline gives it, and what it says of itself. Null for an id no
  // region of the outline bears.
  readZone(id: string): AgentPageZone | null {
    const zones = this.outlinedZones();
    const zone = zones.find((candidate) => this.zoneIdOf(candidate, zones) === id);
    const node = zone ? this.zoneNode(zone, zones, Infinity, this.hiddenInOutline(zone, zones)) : null;

    if (!node) {
      return null;
    }

    const { described, ...read } = node;

    return { ...read, ...(described ? { description: zone.getAgentDescription() } : {}) };
  }

  // The element a region of the outline stands on, by its id: what points
  // the user to it.
  zoneElement(id: string): HTMLElement | null {
    const zones = this.outlinedZones();

    return zones.find((candidate) => this.zoneIdOf(candidate, zones) === id)?.el ?? null;
  }

  // The regions the outline gives: those holding a component shown to the
  // agent, and those saying something of themselves where the agent is shown
  // the page.
  private outlinedZones(): AgentZone[] {
    return this.memo.outlinedZones ??= this.zones.filter((zone) => this.zoneHoldsExposed(zone)
      || (zone.getAgentDescription() !== undefined && this.inheritedExposure(zone.el)));
  }

  // Whether a region holds a component shown to the agent, seen or not.
  private zoneHoldsExposed(zone: AgentZone): boolean {
    return this.components.some((component) => zone.el.contains(component.el) && this.describe(component));
  }

  // The nearest of what holds a component or region that the outline gives:
  // a region holding something, or a component shown.
  private nearestOutlined(node: AgentComponentProviderInterface, zones: AgentZone[]): AgentComponentProviderInterface | null {
    if (!this.memo.nearestOutlined.has(node)) {
      this.memo.nearestOutlined.set(node, this.ancestors(node).find((ancestor) => (ancestor instanceof AgentZone ? zones.includes(ancestor) : this.isShown(ancestor))) ?? null);
    }

    return this.memo.nearestOutlined.get(node);
  }

  // The components shown to the agent the user does not see now, counted on
  // the nearest node of the outline holding them.
  private hiddenInOutline(from: AgentComponentProviderInterface, zones: AgentZone[]): number {
    return this.components.filter((component) => this.describe(component) && !this.isSeen(component) && this.nearestOutlined(component, zones) === from).length;
  }

  // A region's id, as a component's is made: its name and its label —
  // `dock-panel:knowledge` —, numbered in the page's order when several are alike.
  private zoneIdOf(zone: AgentZone, zones: AgentZone[]): string {
    const baseOf = (of: AgentZone) => {
      const label = AgentPage.slug(of.getAgentLabel() ?? '');

      return label ? `${of.name}:${label}` : of.name;
    };
    const base = baseOf(zone);
    const count = zones.slice(0, zones.indexOf(zone) + 1).filter((other) => baseOf(other) === base).length;

    return count === 1 ? base : `${base}#${count}`;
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
    if (!this.memo.nearestShown.has(component)) {
      this.memo.nearestShown.set(component, this.ancestors(component).find((ancestor) => this.isShown(ancestor)) ?? null);
    }

    return this.memo.nearestShown.get(component);
  }
}
