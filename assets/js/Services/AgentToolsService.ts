import { domReadText } from '@wexample/js-helpers/Helper/Dom';
import AgentHeldResults from '../Class/AgentHeldResults';
import BrowserTab from '../Class/BrowserTab';
import AgentNavigation from '../Class/AgentNavigation';
import AgentFrameLayer from '../Class/AgentFrameLayer';
import AgentPointer from '../Class/AgentPointer';
import AgentCursor from '../Class/AgentCursor';
import type { AgentHandShowKind } from '@wexample/js-pointer/Common/AgentHand';
import AgentPresence from '../Class/AgentPresence';
import AgentUserEvents, { EVENT_AGENT, type AgentUserEventDetail } from '../Class/AgentUserEvents';
import AgentPage, { type AgentPageComponent, type AgentPageOutlineNode } from '../Class/AgentPage';
import { agentPageChange, agentPageCompact, agentPageState } from '../Helper/AgentPageHelper';
import type { AgentPageNode } from '../Helper/AgentPageHelper';
import App from '../Class/App';
import AppService from '../Class/AppService';
import LocaleService from './LocaleService';
import type { AgentComponentProviderInterface } from '../Interfaces/AgentComponentInterface';
import AgentToolError from '../Class/AgentToolError';
import type { AgentCallContext, AgentCallRecord, AgentPageTool, AgentPageToolDefinition, AgentToolDefinition } from '../Interfaces/AgentToolInterface';

export const TOOL_ACT = 'act';
export const TOOL_FIND = 'find_components';
export const TOOL_FIND_TEXT = 'find_text';

// How many plain links of a page an agent is told, the first ones.
const AGENT_PAGE_LINKS = 20;
export const TOOL_SHOW = 'show';
export const TOOL_ZOOM = 'zoom';

// How the hand shows something (js-pointer's AgentHand), when said; unsaid,
// the hand chooses from what it is on screen.
const SHOW_KINDS: AgentHandShowKind[] = ['frame', 'circle', 'underline', 'side'];

// How long a scroll to what is shown may take before the hand goes anyway.
const SCROLL_SETTLE_MS = 700;

// How many levels down what the agent zooms on is read: all it holds, in
// practice.
const ZOOM_WHOLE = 12;

// How many levels down a component or a region asked by its id is read
// (find_components).
const READ_DEPTH = 2;
export const TOOL_NAVIGATE = 'navigate';

// A node of the page at a glance: a region (`zone`) or a component (`type`),
// and what it holds — in the frame of the page (find_components by id), the
// components it holds that the frame leaves out, counted (`more`).
type AgentPageGlance = {
  zone?: string;
  type?: string;
  id: string;
  label?: string;
  // What this one is, said where it is drawn, beside its kind's description.
  about?: string;
  // What it holds at a glance: a table's columns, a dock's panels.
  overview?: Record<string, any>;
  // In a part read (find_components by id, zoom): what the component is set
  // to and shows now, a long text of it cut short (`cut`).
  state?: Record<string, any>;
  cut?: true;
  // In the frame, a component's actions by name, each with the arguments it
  // takes — `{"open": ["tab"], "sort": ["column", "direction (optional)"]}`,
  // one it may leave out said so, with its value then
  // (`"where (optional, default null)"`) —:
  // what each does, find_components says.
  actions?: Record<string, string[]>;
  seen?: false;
  // A region saying something of itself: flagged in the page's frame, its
  // words given when it is read (find_components on its id).
  described?: true;
  description?: string;
  hidden?: number;
  more?: number;
  children?: AgentPageGlance[];
};

// Said on the document when the user stops the agent (AgentToolsService.stop()).
export const EVENT_AGENT_STOP = 'agent:stop';

// What a tool answers when it cannot do what was asked, by code
// (AgentToolError): what each means to an agent, the tool's declaration says
// (`errors` in AgentToolsService.ai.yml, or the contract of the action).
export const ERROR_STOPPED_BY_USER = 'stopped_by_user';
export const ERROR_UNKNOWN_TOOL = 'unknown_tool';
export const ERROR_UNKNOWN_COMPONENT = 'unknown_component';
export const ERROR_COMPONENT_REQUIRED = 'component_required';
export const ERROR_UNKNOWN_ACTION = 'unknown_action';
export const ERROR_QUERIES_REQUIRED = 'queries_required';

export const ERROR_UNKNOWN_ROUTE = 'unknown_route';
export const ERROR_ROUTE_REQUIRED = 'route_required';
// An action called without an argument its schema requires: not run.
export const ERROR_ARGUMENT_MISSING = 'argument_missing';
// A call the same as the last one, which failed, of a tool saying the same
// call answers the same (`deterministicHint`): not run again.
export const ERROR_REPEATED_FAILURE = 'repeated_failure';
export const ERROR_ROUTE_PARAMETER_MISSING = 'route_parameter_missing';

interface AgentToolEntry {
  owner: object;
  tool: AgentPageTool;
}

// What an agent may do in the page as it stands: the tools, each registered
// by whoever offers it as it mounts and taken back as it goes, and the components
// — the components with a contract, whatever draws them — read as a page
// (AgentPage) by the tools of the page itself: inspecting, finding, acting,
// zooming. So the list is what the page shows at the moment it is read, and
// nobody keeps it by hand.
//
// Two components may offer a tool of the same name — the same component drawn
// twice —: it is listed once, and run by the one registered last.
//
// What a call leaves behind is kept apart: the answers of calls that left
// the page (`held`), and what the agents point the user at (`pointer`).
// What the user does meanwhile is written down (`events`), for the agent to
// read at its next turn: the pages reached, the veils opened, what the
// components say they were done (`agent:event`) — not what the agent did
// itself, which it knows.
export default class AgentToolsService extends AppService {
  public static serviceName: string = 'agentTools';

  public readonly held: AgentHeldResults = new AgentHeldResults();

  // Frames drawn on the layer of the page their element stands on: an
  // overlay's, or the page's.
  // What the agent zoomed on (`zoom`): its id, and the page it was on —
  // another page, and it is gone.
  private zoomed: { id: string; address: string; el: HTMLElement | null } | null = null;

  public readonly pointer: AgentPointer = new AgentPointer((el) => this.app.services.overlay?.layerOf(el) ?? null);

  // The components an agent's call acts on — named by its arguments —,
  // framed while it runs and faded once it ended (`agent-frame--component`):
  // whoever reads the page sees where the agent works, besides what its hand
  // points at or presses (`pointer`).
  public readonly componentFrames: AgentFrameLayer = new AgentFrameLayer((el) => this.app.services.overlay?.layerOf(el) ?? null, 'agent-frame--component');

  // What the agent zoomed on (`zoom`), framed for the user while it works:
  // what it is about, seen as it goes.
  public readonly zoomFrames: AgentFrameLayer = new AgentFrameLayer((el) => this.app.services.overlay?.layerOf(el) ?? null, 'agent-frame--zoom');

  public readonly events: AgentUserEvents = new AgentUserEvents();

  // That an agent is at work, over the whole window (AgentPresence): held by
  // each call while it runs, and by a chat while it awaits the agent's
  // answer. Its Stop is the user's: `stop()`.
  public readonly presence: AgentPresence = new AgentPresence(
    () => {
      const locale = this.app.getServiceOrFail(LocaleService) as LocaleService;

      return {
        working: locale.trans('WexampleSymfonyLoaderBundle.common.system::frontend.agent.presence.working'),
        stop: locale.trans('WexampleSymfonyLoaderBundle.common.system::frontend.agent.presence.stop'),
      };
    },
    () => this.stop(),
  );

  // The agent's hand (AgentCursor): it goes to what the agent is about to act
  // on or point at, before it does — the user sees where it is.
  // Its hand comes out of its presence, and waits there while it lasts.
  public readonly cursor: AgentCursor = new AgentCursor(() => this.presence.origin, () => this.presence.shown);

  // The presence going, the hand goes back into it.
  private readonly cursorHome = this.presence.onHidden((origin) => void this.cursor.returnHome(origin));

  // What the agent zoomed on is framed while it works — thinking or acting,
  // as its presence says —, not left on the page once it is done: the zoom
  // is kept, seen again as soon as the agent is back at it.
  private readonly zoomShown = this.presence.onShown(() => this.frameZoom(true));

  private readonly zoomHidden = this.presence.onHidden(() => this.frameZoom(false));

  // The element whose zoom frame is drawn now.
  private zoomFramed: HTMLElement | null = null;

  // Stopped by the user: every call refused until they speak again
  // (`resume()`, a chat sending their next message).
  private stopped: boolean = false;

  // The last call that failed, by its tool and arguments, and how: made
  // again, of a tool answering the same to the same call, it would fail the
  // same way — it is refused, not run.
  private lastFailure: { call: string; error: string } | null = null;

  // The codes refusing a call for how it is written — a tool, an id, an
  // action, an argument there is not —: written the same, refused the same.
  private static readonly CALL_ERRORS: Set<string> = new Set([
    ERROR_UNKNOWN_TOOL,
    ERROR_UNKNOWN_COMPONENT,
    ERROR_COMPONENT_REQUIRED,
    ERROR_UNKNOWN_ACTION,
    ERROR_ARGUMENT_MISSING,
    ERROR_QUERIES_REQUIRED,
  ]);

  // How many of the agent's calls are running: what the components say
  // meanwhile is the agent's doing.
  private acting: number = 0;

  // How long after an agent's action left the page — or pressed what opens a
  // veil — the page is still taken to act on its behalf.
  private static readonly AGENT_ACTION_SETTLE_MS = 3000;

  // How long the frame of a component a call acted on takes to fade.
  private static readonly COMPONENT_FRAME_FADE_MS = 900;

  private entries: AgentToolEntry[] = [];

  // What a model may write before a tool's name: the namespace of its own.
  private static readonly MODEL_NAMESPACE: RegExp = /^functions\./;

  private listeners: Set<() => void> = new Set();

  // The calls run in this page, the last ones first kept: what was called,
  // what came of it — for whoever follows the agent (the develop panel).
  public readonly calls: AgentCallRecord[] = [];

  private static readonly CALLS_KEPT = 200;

  private callListeners: Set<() => void> = new Set();

  private callCount: number = 0;

  private callsRun: Set<string> = new Set();

  // The tab this page stands in: a call is run in the tab it names (`tab`, the
  // one the person last wrote from), only shown in the others.
  public readonly tab: BrowserTab = BrowserTab.current();

  private components: Set<AgentComponentProviderInterface> = new Set();

  constructor(app: App) {
    super(app);

    document.addEventListener(EVENT_AGENT, this.onAgentEvent);
    this.recordNavigation();

    // Each tool by its name and how it runs: what a model is told of it —
    // its description, the schema of its arguments — is the server's to say
    // (AgentToolsService.ai.yml beside this file, read by AgentPageToolsService).

    this.register(this, {
      name: TOOL_ACT,
      // Arguments given flat beside the component and the action are taken as
      // the action's, as they were meant.
      execute: ({ component, action, arguments: given, label, ...flat }, context) => this.act(component, action, given ?? flat, context, label),
    });

    // What the page says, searched as `grep` searches files: the passages the
    // user sees holding the words, where each stands (AgentPage.findText).
    this.register(this, {
      name: TOOL_FIND_TEXT,
      execute: (args) => {
        const queries = (Array.isArray(args.queries) ? args.queries : [])
          .map((query) => String(query ?? '').trim())
          .filter(Boolean);

        if (!queries.length) {
          throw new AgentToolError(ERROR_QUERIES_REQUIRED);
        }

        const { found, more } = this.page().findText(queries, args.strict === true);

        return { found, ...(more ? { more } : {}) };
      },
    });

    this.register(this, {
      name: TOOL_FIND,
      execute: (args) => {
        // One text alone, as the tool took it before: one of the texts.
        const queries = [...(Array.isArray(args.queries) ? args.queries : []), ...(args.query !== undefined ? [args.query] : [])]
          .map((query) => String(query ?? '').trim())
          .filter(Boolean);

        const ids = (Array.isArray(args.ids) ? args.ids : [])
          .map((id) => String(id ?? '').trim())
          .filter(Boolean);

        // Nothing looked for: no answer worth giving.
        if (!queries.length && !ids.length) {
          throw new AgentToolError(ERROR_QUERIES_REQUIRED);
        }

        const page = this.page();

        return this.read(page, ids, READ_DEPTH, page.find(queries, args.strict === true).filter((component) => !ids.includes(component.id)));
      },
    });

    this.register(this, {
      name: TOOL_SHOW,
      execute: (args, context) => this.show(String(args.target ?? ''), args.how, args.label ?? null, context),
    });

    // A part of the page read whole, as find_components reads it by its id,
    // every level down; the page's frame then stays on it, the rest folded
    // (pageOutline). Without a target, the whole page again.
    this.register(this, {
      name: TOOL_ZOOM,
      execute: (args) => this.zoom(args.target ? String(args.target) : null),
    });

    // Straight to a page, its address read on the page — a link, a menu
    // item — or given by whatever lists them: answered from the page reached,
    // as a link is.
    this.register(this, {
      name: TOOL_NAVIGATE,
      execute: (args) => this.navigate(String(args.route ?? ''), args.parameters ?? {}, args.reload === true),
    });
  }

  // The frame of the page as it stands: its title and address, its regions
  // — what stands right in each, the components holding others; a region
  // saying so shown whole, levels down (`data-agent-zone-outlined`) —, the
  // plain links of its text. What a chat hands whoever drives its agent with
  // each message and each answer, never asked for by the agent.
  //
  // While the agent zooms on something (`zoom`), that one is shown whole —
  // every level of it, each component with its state —, with the way down
  // to it; the rest of the page folded, each region by its name and how
  // many components it holds (`more`), its plain links left out. Gone — the
  // page changed, or it is no longer there —, the zoom is dropped and the
  // frame says so once (`zoom_lost`).
  pageOutline(): { title: string; address: string; outline: AgentPageGlance[]; links?: { link: string; href: string }[]; zoomed?: string; zoom_lost?: string } {
    const page = this.page();
    const address = `${location.pathname}${location.search}`;
    const nodes = page.outline();
    const zoomed = this.zoomed;
    const along = zoomed && zoomed.address === address ? AgentToolsService.pathTo(nodes, zoomed.id) : null;

    if (zoomed && !along) {
      this.setZoom(null);
    }

    if (along) {
      // A region zoomed on is shown as find_components reads it: its words
      // of its own included.
      const last = along[along.length - 1];
      const whole = ('zone' in last ? page.readZone(last.id) : null) ?? last;

      return {
        title: document.title,
        address,
        zoomed: zoomed!.id,
        outline: nodes.map((node) => (node === along[0] ? AgentToolsService.frameAlong(along, whole) : AgentToolsService.folded(node))),
      };
    }

    const links = this.pageLinks(page);

    return {
      title: document.title,
      address,
      ...(zoomed ? { zoom_lost: zoomed.id } : {}),
      outline: nodes.map((node) => AgentToolsService.frameOf(node, true, 0)).filter((node): node is AgentPageGlance => node !== null),
      ...(links.length ? { links } : {}),
    };
  }

  // The nodes from the top of the frame down to the one of this id, null
  // when the frame holds none.
  private static pathTo(nodes: AgentPageOutlineNode[], id: string): AgentPageOutlineNode[] | null {
    for (const node of nodes) {
      if (node.id === id) {
        return [node];
      }

      const below = AgentToolsService.pathTo(node.children ?? [], id);

      if (below) {
        return [node, ...below];
      }
    }

    return null;
  }

  // The way down to what is zoomed on, each node with the next one alone —
  // the others counted (`more`) —, and that one whole, each component with
  // its state (`whole`: as read, for a region).
  private static frameAlong(path: AgentPageOutlineNode[], whole: AgentPageOutlineNode): AgentPageGlance {
    const [node, ...rest] = path;

    if (!rest.length) {
      return AgentToolsService.frameOf(whole, true, ZOOM_WHOLE, true)!;
    }

    const others = (node.children ?? []).filter((child) => child !== rest[0]);
    const more = AgentToolsService.componentsIn(others);

    return {
      ...AgentToolsService.frameOf({ ...node, children: [] }, true, 0)!,
      ...(more ? { more } : {}),
      children: [AgentToolsService.frameAlong(rest, whole)],
    };
  }

  // A node away from what is zoomed on: its name, and how many components it
  // holds.
  private static folded(node: AgentPageOutlineNode): AgentPageGlance {
    const more = AgentToolsService.componentsIn(node.children ?? []);

    return {
      ...('zone' in node ? { zone: node.zone } : { type: node.type }),
      id: node.id,
      ...(node.label ? { label: node.label } : {}),
      ...(more ? { more } : {}),
    };
  }

  // A part of the page zoomed on, by an id the frame or a tool gave: a
  // component or a region, made visible — what holds it opened —, and read
  // whole in the answer, as find_components reads it by its id, every level
  // down. Null: the whole page again.
  private async zoom(targetId: string | null): Promise<Record<string, any>> {
    if (!targetId) {
      this.setZoom(null);

      return { zoomed: null };
    }

    const page = this.page();
    const component = page.get(targetId);
    let el: HTMLElement | null;

    if (component && page.describe(component)) {
      for (const ancestor of page.ancestors(component).reverse()) {
        await ancestor.revealAgentChild(component);
      }

      el = component.getAgentFrameElement();
    } else if (page.readZone(targetId)) {
      el = page.zoneElement(targetId);
    } else {
      throw this.unknownComponent(page, targetId);
    }

    this.setZoom({ id: targetId, address: `${location.pathname}${location.search}`, el });

    // Read once what holds it opened: what it shows now.
    return { zoomed: targetId, ...this.read(this.page(), [targetId], ZOOM_WHOLE) };
  }

  // What the page holds at these ids, read (find_components by ids, zoom):
  // a component with its state and actions, a region with what it says of
  // itself; each with what it holds that many levels down, as the frame
  // shows a part, the components there with their state (`more` for what
  // is further). After the components asked for, those found besides.
  private read(page: AgentPage, ids: string[], depth: number, found: AgentPageComponent[] = []): { contracts: Record<string, string>; components: AgentPageNode[] } {
    const named = ids.map((id) => {
      const component = page.get(id);

      if (component && page.describe(component)) {
        return { component, region: null };
      }

      const region = page.readZone(id);

      if (!region) {
        throw this.unknownComponent(page, id);
      }

      return { component: null, region };
    });
    const components = named.flatMap(({ component }) => (component ? [component] : []));

    // As a reading of the page: what the page knows, the contracts named
    // for the server to join (agentPageCompact).
    const reading = agentPageCompact([
      ...components.map((component) => ({ ...page.toPageComponent(component), path: page.path(component) })),
      ...found,
    ]);

    components.forEach((component, index) => {
      const held = page.outline(component);
      const part = AgentToolsService.frameOf({ ...page.toPageComponent(component), children: held } as AgentPageOutlineNode, true, depth, true);

      if (part?.children?.length || part?.more) {
        reading.components[index] = {
          ...reading.components[index],
          ...(part.children?.length ? { children: part.children } : {}),
          ...(part.more ? { more: part.more } : {}),
        };
        // The kinds it holds named too: the server describes each kind a
        // reading shows, and refuses one it is not told the contract of.
        AgentToolsService.viewsIn(held, reading.contracts);
      }
    });

    // The regions asked for, after the components: each as the frame
    // shows a part, its description with it.
    for (const { region } of named) {
      if (region) {
        const framed = AgentToolsService.frameOf(region, true, depth, true);

        if (framed) {
          reading.components.push(framed as any);
          AgentToolsService.viewsIn(region.children ?? [], reading.contracts);
        }
      }
    }

    return reading;
  }

  // The zoom moved, or dropped: its frame with it.
  private setZoom(zoomed: { id: string; address: string; el: HTMLElement | null } | null): void {
    this.zoomed = zoomed;
    this.frameZoom(this.presence.shown);
  }

  // The zoom framed, or not: drawn round what is zoomed on while the agent
  // works, taken away otherwise.
  private frameZoom(shown: boolean): void {
    const el = shown ? this.zoomed?.el ?? null : null;

    if (el === this.zoomFramed) {
      return;
    }

    this.zoomFrames.hide(this.zoomFramed);
    this.zoomFramed = el;
    this.zoomFrames.show(el);
  }

  // A page by its route, among those the server opens to an agent
  // (`agentRoutes`, AgentRoutesService): the path written from the pattern
  // Symfony gives, never from an address — a route it does not list, or a
  // parameter left out, is refused with what there is instead.
  private navigate(route: string, parameters: Record<string, any>, reload: boolean = false): AgentNavigation | Record<string, any> {
    const routes: Record<string, { path: string; parameters: string[]; defaults: Record<string, string> }> = (window as any).appRegistry?.layoutRenderData?.agentRoutes ?? {};

    // No route named: said as such — not taken from where it was put
    // instead (`parameters`), which the agent is told of.
    if (!route.trim()) {
      throw new AgentToolError(ERROR_ROUTE_REQUIRED, 'route' in (parameters ?? {}) ? { found_in: 'parameters' } : {});
    }

    const known = routes[route];

    if (!known) {
      throw new AgentToolError(ERROR_UNKNOWN_ROUTE, { route, routes: Object.keys(routes) });
    }

    const values: Record<string, string> = { ...known.defaults, _locale: document.documentElement.lang };

    for (const [name, value] of Object.entries(parameters ?? {})) {
      if (value !== null && value !== undefined && String(value).trim() !== '') {
        values[name] = String(value).trim();
      }
    }

    const missing = known.parameters.filter((name) => values[name] === undefined);

    if (missing.length) {
      throw new AgentToolError(ERROR_ROUTE_PARAMETER_MISSING, { route, parameters: missing });
    }

    const path = known.path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(values[name] ?? ''));
    const target = new URL(path, window.location.origin);

    // The page the user is on already: not reloaded — a form under way would
    // be lost —, unless asked again so (`reload`).
    if (!reload && target.pathname === window.location.pathname) {
      return { route, url: target.pathname, already_here: true };
    }

    return new AgentNavigation(target.href, { route, url: target.pathname });
  }

  registerComponent(component: AgentComponentProviderInterface): void {
    this.components.add(component);
  }

  unregisterComponent(component: AgentComponentProviderInterface): void {
    this.components.delete(component);
  }

  // The component drawn on an element, if one is: what a form asks of the button
  // that sends it.
  componentFor(el: Element | null | undefined): AgentComponentProviderInterface | null {
    if (!el) {
      return null;
    }

    for (const component of this.components) {
      if (component.el === el) {
        return component;
      }
    }

    return null;
  }

  // The page as an agent reads it, now.
  page(): AgentPage {
    return new AgentPage(this.components);
  }

  register(owner: object, tool: AgentPageTool): void {
    this.entries.push({ owner, tool });
    this.changed();
  }

  unregisterOwner(owner: object): void {
    const count = this.entries.length;
    this.entries = this.entries.filter((entry) => entry.owner !== owner);

    if (this.entries.length !== count) {
      this.changed();
    }
  }

  // Told each time a tool comes or goes — the page changed, a component was
  // drawn or removed. Returns the way to stop listening.
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  // Told each time the calls' log changes: a call starting, ending.
  onCall(listener: () => void): () => void {
    this.callListeners.add(listener);

    return () => this.callListeners.delete(listener);
  }

  clearCalls(): void {
    this.calls.splice(0);
    this.callListeners.forEach((listener) => listener());
  }

  private changed(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  // What the page can do for an agent, as the server is told: the names of
  // the tools of the page and of its components, sent with each message and
  // each answer. Names only — what a model is told of a tool is the server's
  // to say (symfony-ai's AgentToolCatalogService), which refuses a name it
  // declares nowhere.
  list(): string[] {
    return [...new Set(this.entries.map(({ tool }) => tool.name).filter((name) => this.isAllowed(name)))];
  }

  // The same tools with what the server declares of each, handed with the
  // page (`agentPageTools` of the layout's render data): what the develop
  // panel shows, and builds its forms from.
  definitions(): AgentPageToolDefinition[] {
    const declared = (window as any).appRegistry?.layoutRenderData?.agentPageTools ?? {};

    return this.list().map((name) => ({
      ...(declared[name] ?? { name, description: '', inputSchema: { type: 'object', properties: {} } }),
      declared: Boolean(declared[name]),
    }));
  }

  has(name: string): boolean {
    return this.find(name) !== null;
  }

  async call(name: string, args: Record<string, any> = {}, context: AgentCallContext = {}): Promise<any> {
    const tool = this.find(name);

    if (!tool) {
      throw new AgentToolError(ERROR_UNKNOWN_TOOL, { tool: name ?? null, tools: this.list() });
    }

    if (context.quiet) {
      return await tool.execute(args, context);
    }

    // Written in the log as it starts, and again as it ends.
    const record: AgentCallRecord = {
      id: ++this.callCount,
      at: Date.now(),
      name: tool.name,
      args,
      caller: context.caller ?? null,
      pending: true,
    };
    this.calls.unshift(record);
    this.calls.splice(AgentToolsService.CALLS_KEPT);
    this.callListeners.forEach((listener) => listener());

    try {
      const value = await tool.execute(args, context);
      Object.assign(record, { pending: false, ms: Date.now() - record.at, value });

      return value;
    } catch (error) {
      // A tool's own error with its facts, as the agent is answered them.
      Object.assign(record, { pending: false, ms: Date.now() - record.at, error: (error as Error)?.message ?? String(error), ...(error instanceof AgentToolError ? { value: error.facts } : {}) });

      throw error;
    } finally {
      this.callListeners.forEach((listener) => listener());
    }
  }

  // A call taken by this page, once: false when it already was here — the
  // same message published again, two components listening —, or when it is
  // another tab's (`tab`, the one its conversation acts in): that one runs
  // it, this one only shows it. A call naming no tab is the page's that hears
  // it. Taken to be run (`run`), or to be answered without running it — a
  // call made after one that left the page.
  async take(callId: string, tab: string | null = null): Promise<boolean> {
    if (this.callsRun.has(callId)) {
      return false;
    }
    this.callsRun.add(callId);

    return !tab || tab === this.tab.id;
  }

  // A call an agent made, run once whatever reaches the page twice — the same
  // message published again, two components listening — and in the tab it
  // names alone (`context.tab`, see `take`): what it returned
  // (`value`), or the error it ended on; null when this call already ran,
  // here or in another page.
  //
  // A call leaving the page says where it goes (`navigation`): its value is
  // what to tell the agent, and the caller holds it before going. A call
  // that reads and changes nothing says so (`readOnly`): nothing of the page
  // is worth waiting for after it.
  //
  // A call acting on a component names the contract it acted by (`contract`,
  // the view it is read from): the server reads there how to use what the
  // action answered.
  async run(callId: string, name: string, args: Record<string, any> = {}, context: AgentCallContext = {}): Promise<{ value?: any; error?: string; facts?: Record<string, any>; navigation?: AgentNavigation; readOnly?: boolean; contract?: string } | null> {
    if (!(await this.take(callId, context.tab ?? null))) {
      return null;
    }

    if (this.stopped) {
      return { error: ERROR_STOPPED_BY_USER, readOnly: true };
    }

    // Read before the call: one that leaves the page takes its components with it.
    const readOnly = this.isReadOnly(name, args);
    const contract = this.contractActedBy(name, args);

    // The call that just failed, made again as it was: refused, with how it
    // failed — an agent repeating it would loop until its turns run out.
    // When it would fail the same: a tool answering the same to the same
    // call (`deterministicHint`), or a call refused for how it is written
    // (CALL_ERRORS), whatever the tool. Anything else may answer otherwise
    // once the page has moved: run.
    const call = JSON.stringify([this.toolName(name), args]);

    if (this.lastFailure?.call === call
      && (this.annotationsOf(name).deterministicHint || AgentToolsService.CALL_ERRORS.has(this.lastFailure.error))) {
      return { error: ERROR_REPEATED_FAILURE, facts: { failed_with: this.lastFailure.error }, readOnly: true };
    }

    this.acting += 1;
    this.presence.hold(`call:${callId}`);
    // Read before the call, as the rest: one leaving the page takes them with it.
    const acted = this.componentElementsNamedIn(args);
    acted.forEach((el) => this.componentFrames.show(el));

    try {
      const value = await this.call(name, args, context);
      this.lastFailure = null;

      return value instanceof AgentNavigation
        ? { value: value.value, navigation: this.leavingAs(value), readOnly, ...contract }
        : { value, readOnly, ...contract };
    } catch (error) {
      // A tool's own error by its code, with its facts; anything else by
      // what it says — a fault, not an answer.
      const failed = error instanceof AgentToolError
        ? { error: error.code, facts: error.facts, readOnly, ...contract }
        : { error: String((error as Error)?.message ?? error), readOnly, ...contract };

      this.lastFailure = { call, error: failed.error };

      return failed;
    } finally {
      this.acting -= 1;
      this.presence.release(`call:${callId}`);
      acted.forEach((el) => this.componentFrames.fade(el, AgentToolsService.COMPONENT_FRAME_FADE_MS));
      if (!readOnly) {
        this.events.ignoreFor(AgentToolsService.AGENT_ACTION_SETTLE_MS);
      }
    }
  }

  // The elements of the components a call's arguments name (`component`,
  // `components`, `ids`): each one's frame (`getAgentFrameElement`), else
  // its element.
  private componentElementsNamedIn(args: Record<string, any>): HTMLElement[] {
    const page = this.page();
    const ids = [args?.component, ...(Array.isArray(args?.components) ? args.components : []), ...(Array.isArray(args?.ids) ? args.ids : [])];

    return ids
      .filter((id): id is string => typeof id === 'string' && id !== '')
      .map((id) => page.get(id))
      .map((component) => component?.getAgentFrameElement?.() ?? component?.el)
      .filter((el): el is HTMLElement => el instanceof HTMLElement);
  }

  // The user takes the page back: what the agent asks of it is refused until
  // they speak again, the presence let go, and whoever drives the agent told
  // (`agent:stop`, on the document) — a chat that can cut its answer short.
  stop(): void {
    this.stopped = true;
    this.presence.clear();
    this.cursor.hide();
    document.dispatchEvent(new CustomEvent(EVENT_AGENT_STOP));
  }

  // The user spoke again: the agent may act on what they said.
  resume(): void {
    this.stopped = false;
  }

  // The navigation an action returned, said to be the agent's before it
  // goes: the page reached does not write it down as the user's.
  private leavingAs(navigation: AgentNavigation): AgentNavigation {
    return new AgentNavigation(() => {
      this.events.agentLeaving();
      this.events.ignoreFor(AgentToolsService.AGENT_ACTION_SETTLE_MS);
      navigation.go();
    }, navigation.value);
  }

  // What a component says the user did to it, written down unless an agent
  // is acting.
  private onAgentEvent = (event: Event): void => {
    const detail = (event as CustomEvent<AgentUserEventDetail>).detail;

    if (this.acting > 0 || !detail?.summary) {
      return;
    }

    this.events.record(detail);
  };

  // The page reached, unless the agent brought the user here.
  private recordNavigation(): void {
    if (this.events.arrivedFromAgent()) {
      return;
    }

    const where = `${window.location.pathname}${window.location.search}${window.location.hash}`;

    this.events.record({
      kind: 'navigate',
      key: `navigate:${where}`,
      summary: `Opened the page "${document.title}" (${where})`,
      detail: { url: window.location.href, title: document.title },
    });
  }

  // The contract of the component an `act` reaches, by the view it is read
  // from; nothing for any other tool, or a component there is not.
  private contractActedBy(name: string, args: Record<string, any>): { contract?: string } {
    if (this.toolName(name) !== TOOL_ACT) {
      return {};
    }

    const page = this.page();
    const component = args.component
      ? page.get(args.component)
        ?? this.regionHolder(page, args.component, args.action ?? null)?.component
        ?? this.partTarget(page, args.component, args.action ?? '')?.component
        ?? null
      : null;
    const view = component ? page.describe(component)?.view : null;

    return view ? { contract: view } : {};
  }

  // Whether a call only reads, as its tool says — or, through `act`, as the
  // action it reaches says.
  private isReadOnly(name: string, args: Record<string, any>): boolean {
    if (name === TOOL_ACT) {
      const page = this.page();
      const part = args.component ? this.partTarget(page, args.component, args.action ?? '') : null;
      const component = part?.component ?? (args.component ? page.get(args.component) : null);
      const actionName = part?.action ?? args.action;
      const action = component ? page.describe(component)?.actions.find((candidate) => candidate.name === actionName) : null;

      return Boolean(action?.annotations?.readOnlyHint);
    }

    return Boolean(this.annotationsOf(name).readOnlyHint);
  }

  // What the server declares of a tool's calls (`annotations`, handed with
  // the page in `agentPageTools`): `readOnlyHint`, `deterministicHint`…
  private annotationsOf(name: string): Record<string, any> {
    return (window as any).appRegistry?.layoutRenderData?.agentPageTools?.[this.toolName(name)]?.annotations ?? {};
  }

  // A node of the frame of the page: a region, what stands right in it, a
  // component holding others; the components the frame leaves out — a
  // button, a field, deeper than a region's own — counted on what holds
  // them (`more`). Null for one left out. A region saying so shows its
  // levels whole (`outlined`: its components, fields and buttons included,
  // that many levels down — `whole` counts what is left of them). A part
  // read (`stated`: find_components by id, zoom) shows each component's
  // state with it, a long text of it cut short (agentPageState).
  private static frameOf(node: AgentPageOutlineNode, inRegion: boolean, whole: number, stated: boolean = false): AgentPageGlance | null {
    const isRegion = 'zone' in node;
    const held = node.children ?? [];

    if (!isRegion && !inRegion && !held.length && whole <= 0) {
      return null;
    }

    const childrenWhole = isRegion ? Math.max(whole, ('outlined' in node && node.outlined) || 0) : Math.max(whole - 1, 0);
    const framed = held.map((child) => AgentToolsService.frameOf(child, isRegion, childrenWhole, stated));
    const children = framed.filter((child): child is AgentPageGlance => child !== null);
    // Counted on the nearest node the frame keeps: what is left out right
    // under this one, and what those hold.
    const more = AgentToolsService.componentsIn(held.filter((_, index) => framed[index] === null));
    const actions = isRegion ? [] : (node.actions ?? []).map((action) => [action.name, AgentToolsService.argumentsOf(action)] as const);

    return {
      ...(isRegion ? { zone: node.zone } : { type: node.type }),
      id: node.id,
      ...(node.label ? { label: node.label } : {}),
      ...(!isRegion && 'about' in node && node.about ? { about: node.about } : {}),
      ...(!isRegion && 'overview' in node && node.overview ? { overview: node.overview } : {}),
      ...(stated && !isRegion ? agentPageState(node.state) : {}),
      ...(actions.length ? { actions: Object.fromEntries(actions) } : {}),
      ...('seen' in node && node.seen === false ? { seen: false as const } : {}),
      ...('described' in node && node.described ? { described: true as const } : {}),
      // A region read whole (find_components on its id, or zoomed on); a component's contract
      // is never in a frame.
      ...(isRegion && node.description ? { description: node.description } : {}),
      ...(node.hidden ? { hidden: node.hidden } : {}),
      ...(more ? { more } : {}),
      ...(children.length ? { children } : {}),
    };
  }

  // The view each kind among these nodes reads its contract from, at any
  // depth, added to those a reading already names.
  private static viewsIn(nodes: AgentPageOutlineNode[], contracts: Record<string, string>): void {
    for (const node of nodes) {
      if (!('zone' in node)) {
        contracts[node.type] ??= node.view ?? '';
      }

      AgentToolsService.viewsIn(node.children ?? [], contracts);
    }
  }

  // The arguments an action takes, as the frame shows them beside its name,
  // for a model to fill them at its first call — it reads an action's name,
  // never its schema: those it needs as they are (`"column"`), one it may
  // leave out said so after its name (`"direction (optional)"`), with what
  // it is then when its schema says (`"where (optional, default null)"`,
  // `"global (optional, default false)"`) — left out, a known value, never
  // one to fill for the sake of it. The mark stands apart from the name: a
  // model copies a name as written, and `where?` came back as the key.
  private static argumentsOf(action: AgentToolDefinition): string[] {
    const required: string[] = action.inputSchema?.required ?? [];

    return Object.entries(action.inputSchema?.properties ?? {}).map(([name, property]: [string, any]) => {
      if (required.includes(name)) {
        return name;
      }

      return property && 'default' in property
        ? `${name} (optional, default ${typeof property.default === 'string' ? property.default : JSON.stringify(property.default)})`
        : `${name} (optional)`;
    });
  }

  // How many components stand in these nodes, at any depth — the regions not
  // counted.
  private static componentsIn(nodes: AgentPageOutlineNode[]): number {
    return nodes.reduce((total, node) => total + ('zone' in node ? 0 : 1) + AgentToolsService.componentsIn(node.children ?? []), 0);
  }

  // The plain links of the page — written in its text, held by no component
  // an agent is shown —, each by its words and its address: followed with
  // `navigate`, as their click would. Those of this application only, once
  // each, the first ones.
  private pageLinks(page: AgentPage): { link: string; href: string }[] {
    const held = page.all()
      .filter((component) => page.isShown(component) && page.statusOf(component)?.exposed)
      .map((component) => component.el);
    const seen = new Set<string>();
    const links: { link: string; href: string }[] = [];

    for (const anchor of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      const href = anchor.getAttribute('href') ?? '';
      const words = domReadText(anchor) || anchor.getAttribute('aria-label') || anchor.title;

      if (links.length >= AGENT_PAGE_LINKS || !words || href.startsWith('#') || anchor.origin !== location.origin
        || !anchor.getClientRects().length || anchor.closest('[hidden], .zone--closed')
        || held.some((el) => el?.contains(anchor))) {
        continue;
      }

      const address = `${anchor.pathname}${anchor.search}`;

      if (!seen.has(address)) {
        seen.add(address);
        links.push({ link: words.slice(0, 80), href: address });
      }
    }

    return links;
  }

  // A component asked for by an id the page has none of — made up, or gone
  // with what showed it —, with the ones of its kind it shows now: the id of
  // what a view shows changes with it, a slot editor's with the slot opened.
  private unknownComponent(page: AgentPage, componentId: string | undefined): AgentToolError {
    // Named none at all: no kind to look for, the page to read.
    if (!componentId) {
      return new AgentToolError(ERROR_COMPONENT_REQUIRED);
    }

    const type = String(componentId).split(/[:#/]/)[0];

    return new AgentToolError(ERROR_UNKNOWN_COMPONENT, {
      component: componentId,
      shown_of_its_kind: page.all()
        .filter((candidate) => candidate.getAgentContract()?.type === type && page.isShown(candidate))
        .map((candidate) => page.idOf(candidate))
        .slice(0, 12),
    });
  }

  // An action asked of a component that has none of the name: its own,
  // and — the action often being its parts' — the components inside it
  // the user sees that offer it, for the agent to call it on the right one.
  private unknownAction(page: AgentPage, component: AgentComponentProviderInterface, componentId: string, actionName: string, own: string[]): AgentToolError {
    return new AgentToolError(ERROR_UNKNOWN_ACTION, {
      component: componentId,
      action: actionName,
      actions: own,
      offered_inside_by: page.all()
        .filter((candidate) => candidate !== component
          && page.ancestors(candidate).includes(component)
          && page.isShown(candidate)
          && page.describe(candidate)?.actions.some((offered) => offered.name === actionName))
        .map((candidate) => page.idOf(candidate))
        .slice(0, 12),
    });
  }

  private async act(componentId: string, actionName: string, args: Record<string, any>, context: AgentCallContext = {}, label: string | null = null): Promise<any> {
    const page = this.page();
    const component = page.get(componentId);
    const described = component ? page.describe(component) : null;

    if (!described) {
      // A region has no action of its own: what holds it acts for it when
      // it can — the user says « open the Templates panel », and the panel
      // is a region of the dock.
      const holder = this.regionHolder(page, componentId, actionName);

      if (holder) {
        return this.act(page.idOf(holder.component), actionName, { ...holder.arguments, ...args }, context, label);
      }

      // A part of a component — a row —: the component runs the action asked of it.
      const part = this.partTarget(page, componentId, actionName);

      if (part) {
        return this.act(page.idOf(part.component), part.action, { ...args, ...part.arguments }, context, label);
      }

      throw this.unknownComponent(page, componentId);
    }

    const action = described.actions.find((candidate) => candidate.name === actionName);

    if (!action) {
      throw this.unknownAction(page, component, componentId, actionName, described.actions.map((candidate) => candidate.name));
    }

    // An argument its schema requires left out: not run with a value it
    // would make up — a switch turned off for want of `checked`.
    const missing = ((action.inputSchema?.required ?? []) as string[]).filter((name) => args?.[name] === undefined || args?.[name] === null);

    if (missing.length) {
      throw new AgentToolError(ERROR_ARGUMENT_MISSING, { component: componentId, action: actionName, missing });
    }

    // The hand goes there first — to the action's handle, a button, a
    // chevron (AgentPage.actionHandle) —, for an action that changes the page: the
    // user sees what is about to change. One that only reads or shows —
    // `rows`, `point` — moves no hand: the hand means the agent acts.
    if (action.annotations?.readOnlyHint) {
      return await action.execute(args, context);
    }

    await this.cursor.moveTo(page.actionHandle(component, actionName, args).el, { label });

    const before = page.shownIds();
    const result = this.withSubmit(page, component, await action.execute(args, context));

    // Leaving the page: answered from the page reached — what it changed
    // of this one is gone with it, and the navigation is kept whole to run.
    if (result instanceof AgentNavigation) {
      return result;
    }

    const change = agentPageChange(before, (await this.settled()).shownIds());

    if (!change) {
      return result;
    }

    return result && typeof result === 'object' && !Array.isArray(result)
      ? { ...result, page: change }
      : { ...(result !== undefined ? { result } : {}), page: change };
  }

  // The component a part belongs to, by the part's id (`table/row:01a1…`,
  // AgentPage.partIdOf), and the action of its own running the one asked of
  // that part, with its arguments. Null for an id naming no part.
  private partTarget(page: AgentPage, partId: string, actionName: string): { component: AgentComponentProviderInterface; action: string; arguments: Record<string, any> } | null {
    const found = page.get(partId) ? null : page.partOf(partId);
    const run = found?.component.getAgentPartAction?.(found.part, actionName) ?? null;

    return found && run ? { component: found.component, ...run } : null;
  }

  // The component acting for a region, by the region's id: the innermost
  // one holding it that says how its own actions name it
  // (`getAgentRegionArguments`) — a dock for its panel —; else the one
  // component in it offering the action asked — the side menu, alone in the
  // region of the left. Null for an id that is no region, or a region
  // nothing acts for.
  private regionHolder(page: AgentPage, regionId: string, actionName: string | null = null): { component: AgentComponentProviderInterface; arguments: Record<string, any> } | null {
    const region = page.zoneElement(regionId);

    if (!region) {
      return null;
    }

    if (actionName) {
      const inside = page.all().filter((candidate) => candidate.el && region.contains(candidate.el) && page.isShown(candidate)
        && page.describe(candidate)?.actions.some((action) => action.name === actionName));

      if (inside.length === 1) {
        return { component: inside[0], arguments: {} };
      }
    }

    const holders = page.all()
      .filter((candidate) => candidate.el && candidate.el.contains(region) && page.describe(candidate))
      .sort((a, b) => (a.el.contains(b.el) ? 1 : -1));

    for (const component of holders) {
      const named = component.getAgentRegionArguments?.(region);

      if (named) {
        return { component, arguments: named };
      }
    }

    return null;
  }

  // A write the page holds but has not saved (`saved: false`, a field of a
  // form) names what saves it: the nearest component holding it that offers
  // `submit`.
  private withSubmit(page: AgentPage, component: AgentComponentProviderInterface, result: any): any {
    if (!result || typeof result !== 'object' || result.saved !== false) {
      return result;
    }

    const form = page.ancestors(component)
      .find((ancestor) => page.describe(ancestor)?.actions.some((action) => action.name === 'submit'));

    return form ? { ...result, submit: page.idOf(form) } : result;
  }

  // The page once an action is done: the action answers once what it did
  // has landed — a slot opened, once loaded —, and what it changed is drawn
  // by the next task, the views updated. A timer, not a frame: a tab out of
  // sight draws no frame.
  private async settled(): Promise<AgentPage> {
    await new Promise((resolve) => setTimeout(resolve, 0));

    return this.page();
  }

  // Shown to the user by the agent's hand — framed, circled, underlined or
  // marked along its side (`how`, else chosen from what it is), a few words
  // beside it —, nothing changed: a component, a region
  // by its id as the frame gives it, or a part of a component by its own id
  // (a row). What holds it makes way for it first, the outermost first; it
  // is brought into view, then the hand shows it.
  private async show(targetId: string, how: unknown, label: string | null, context: AgentCallContext = {}): Promise<AgentPageComponent | AgentPageGlance | { id: string; in: string }> {
    const page = this.page();
    const kind: AgentHandShowKind | null = SHOW_KINDS.includes(how as AgentHandShowKind) ? how as AgentHandShowKind : null;
    const target = this.showTarget(page, targetId);

    if (target.component) {
      for (const ancestor of page.ancestors(target.component).reverse()) {
        await ancestor.revealAgentChild(target.component);
      }
    }

    await AgentToolsService.bringIntoView(target.el);
    await this.cursor.show(kind, target.el, { label });

    return target.part
      ? { id: target.part, in: page.idOf(target.component!) }
      : target.component
        ? { ...page.toPageComponent(target.component), path: page.path(target.component) }
        : AgentToolsService.frameOf(target.region, true, 2)!;
  }

  // What an id shown names: a component, a part of one, or a region.
  private showTarget(page: AgentPage, id: string): { component: AgentComponentProviderInterface | null; region: any; el: HTMLElement; part?: string } {
    const component = page.get(id);
    const el = component && page.describe(component) ? component.getAgentFrameElement() : null;

    if (component && el) {
      return { component, region: null, el };
    }

    const part = page.partOf(id);
    const partEl = part ? part.component.getAgentPartElement?.(part.part) ?? null : null;

    if (part && partEl) {
      return { component: part.component, region: null, el: partEl, part: id };
    }

    const region = page.readZone(id);
    const regionEl = region ? page.zoneElement(id) : null;

    if (!region || !regionEl) {
      throw this.unknownComponent(page, id);
    }

    return { component: null, region, el: regionEl };
  }

  // Scrolled to, when the user does not see it whole: the hand shows only
  // what is on screen. Taller than the window, its top is brought in.
  private static async bringIntoView(el: HTMLElement): Promise<void> {
    const box = el.getBoundingClientRect();

    if (box.top >= 0 && box.bottom <= window.innerHeight) {
      return;
    }

    el.scrollIntoView({ behavior: 'smooth', block: box.height > window.innerHeight ? 'start' : 'center' });

    await new Promise<void>((resolve) => {
      const done = () => resolve();
      window.addEventListener('scrollend', done, { once: true, capture: true });
      setTimeout(done, SCROLL_SETTLE_MS);
    });
  }

  // What the application lets the page offer (`wexample_symfony_loader.agent_tools`):
  // nothing when the page's tools are off — the server then answers every
  // call —, nor a tool turned off by name.
  private isAllowed(name: string): boolean {
    const settings = (window as any).appRegistry?.layoutRenderData?.agentTools ?? {};

    return settings.enabled !== false && !(settings.disabled ?? []).includes(name);
  }

  // A tool by its own name, as some models write it otherwise —
  // `functions.find_components`, the namespace their own tools stand in.
  toolName(name: string): string {
    return String(name ?? '').replace(AgentToolsService.MODEL_NAMESPACE, '');
  }

  private find(name: string): AgentPageTool | null {
    name = this.toolName(name);

    if (!this.isAllowed(name)) {
      return null;
    }

    for (let index = this.entries.length - 1; index >= 0; index--) {
      if (this.entries[index].tool.name === name) {
        return this.entries[index].tool;
      }
    }

    return null;
  }
}
