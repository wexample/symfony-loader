import AgentHeldResults from '../Class/AgentHeldResults';
import AgentTab from '../Class/AgentTab';
import AgentNavigation from '../Class/AgentNavigation';
import AgentPointer from '../Class/AgentPointer';
import AgentCursor from '../Class/AgentCursor';
import AgentPresence from '../Class/AgentPresence';
import AgentUserEvents, { EVENT_AGENT, type AgentUserEventDetail } from '../Class/AgentUserEvents';
import AgentPage, { type AgentPageComponent } from '../Class/AgentPage';
import App from '../Class/App';
import AppService from '../Class/AppService';
import LocaleService from './LocaleService';
import type { AgentComponentProviderInterface } from '../Interfaces/AgentComponentInterface';
import AgentToolInterface, { type AgentCallContext, type AgentToolDefinition } from '../Interfaces/AgentToolInterface';

export const TOOL_LIST = 'list_tools';
export const TOOL_CALL = 'call_tool';
export const TOOL_INSPECT = 'inspect_page';
export const TOOL_ACT = 'act';
export const TOOL_FIND = 'find_components';
export const TOOL_FOCUS = 'focus';
export const TOOL_NAVIGATE = 'navigate';
export const SCOPE_FRONT = 'front';
// The tools the application runs on its server: listed by it, not by the
// page — it completes the page's answer to list_tools on its way to the agent.
export const SCOPE_BACK = 'back';

// Said on the document when the user stops the agent (AgentToolsService.stop()).
export const EVENT_AGENT_STOP = 'agent:stop';

// What an agent says it is doing, shown beside its pointer.
const LABEL_DESCRIPTION = 'What you are doing, in a few words in the page\'s language — "Archiving the report": shown beside your pointer while you do it.';

// What a call made after the user stopped the agent is answered.
const STOPPED_BY_USER = 'The user stopped you: do nothing more in the page until they write again.';

interface AgentToolEntry {
  owner: object;
  tool: AgentToolInterface;
}

// What an agent may do in the page as it stands: the tools, each registered
// by whoever offers it as it mounts and taken back as it goes, and the components
// — the components with a contract, whatever draws them — read as a page
// (AgentPage) by the tools of the page itself: inspecting, finding, acting,
// focusing. So the list is what the page shows at the moment it is read, and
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
  public readonly pointer: AgentPointer = new AgentPointer((el) => this.app.services.overlay?.layerOf(el) ?? null);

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

  // Stopped by the user: every call refused until they speak again
  // (`resume()`, a chat sending their next message).
  private stopped: boolean = false;

  // How many of the agent's calls are running: what the components say
  // meanwhile is the agent's doing.
  private acting: number = 0;

  // How long after an agent's action left the page — or pressed what opens a
  // veil — the page is still taken to act on its behalf.
  private static readonly AGENT_ACTION_SETTLE_MS = 3000;

  private entries: AgentToolEntry[] = [];

  // What a model may write before a tool's name: the namespace of its own.
  private static readonly MODEL_NAMESPACE: RegExp = /^functions\./;

  private listeners: Set<() => void> = new Set();

  private callsRun: Set<string> = new Set();

  // The tab this page stands in: a call is run in the tab its conversation
  // names (`tab`, the one the person last wrote from), only shown in the others.
  public readonly tab: AgentTab = new AgentTab();

  private components: Set<AgentComponentProviderInterface> = new Set();

  constructor(app: App) {
    super(app);

    document.addEventListener(EVENT_AGENT, this.onAgentEvent);
    this.recordNavigation();

    // What the agent is told of in advance — whatever the page holds, these
    // two —: the others come and go with the page, so it finds them by asking
    // for the list, and runs them through the second.
    this.register(this, {
      name: TOOL_LIST,
      description: 'Lists the tools available right now, with what each does and the arguments it takes. Call it before calling any tool.',
      inputSchema: {
        type: 'object',
        properties: {
          scope: {
            type: 'string',
            enum: [SCOPE_FRONT, SCOPE_BACK],
            description: 'Where the tools run: "front" for the page the user is looking at, "back" for the application\'s server. Both when left out.',
          },
          filter: {
            type: 'string',
            description: 'Only the tools whose name or description contains this text.',
          },
        },
      },
      annotations: { readOnlyHint: true },
      execute: (args) => this.listFor(args.scope, args.filter),
    });

    this.register(this, {
      name: TOOL_CALL,
      description: `Calls one of the tools ${TOOL_LIST} returned, by its name, with the arguments its schema describes — {name: "${TOOL_ACT}", arguments: {component, action, arguments}}: the tool's arguments go in "arguments", never beside the name.`,
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          arguments: { type: 'object' },
        },
        required: ['name'],
      },
      // Arguments given flat beside the name — `{name, query}` — are taken
      // as the tool's, as they were meant; a component and an action given with
      // no name at all are what `act` takes.
      execute: ({ name, arguments: given, ...flat }, context) => {
        const args = given ?? flat;

        if (!name && (args.component || flat.component) && (args.action || flat.action)) {
          return this.call(TOOL_ACT, { ...flat, ...args }, context);
        }

        return this.call(name, args, context);
      },
    });

    // The page as a tree of what it shows the agent, each component with its state
    // and what may be done to it — where a component sits is read from the tree.
    this.register(this, {
      name: TOOL_INSPECT,
      description: `Describes the page the user is looking at: the language it is shown in, and the components it shows, nested as they are in the page, each with its state and the actions ${TOOL_ACT} may run on it. Only what the user sees now: a component holding others the user does not see — a menu closed, a tab not shown, a part folded — says how many (\`hidden\`); open it as the user would, then read it again. Labels are in the page's language, as the user reads them. A component may name what the application knows of it (\`knowledge\`): keys to read with read_knowledge, when it is offered, before acting on what you do not know well.`,
      inputSchema: {
        type: 'object',
        properties: {
          component: { type: 'string', description: 'Only this component and what it holds, by its id.' },
          depth: { type: 'integer', minimum: 0, description: 'How many levels of components to return, all of them by default.' },
        },
      },
      annotations: { readOnlyHint: true },
      execute: (args) => this.inspect(args.component, args.depth ?? Infinity),
    });

    this.register(this, {
      name: TOOL_ACT,
      description: `Runs an action on a component of the page, both named as ${TOOL_INSPECT} returned them, with the arguments the action's schema describes.`,
      inputSchema: {
        type: 'object',
        properties: {
          component: { type: 'string' },
          action: { type: 'string' },
          arguments: { type: 'object' },
          label: { type: 'string', description: LABEL_DESCRIPTION },
        },
        required: ['component', 'action'],
      },
      // Arguments given flat beside the component and the action are taken as
      // the action's, as they were meant.
      execute: ({ component, action, arguments: given, label, ...flat }, context) => this.act(component, action, given ?? flat, context, label),
    });

    this.register(this, {
      name: TOOL_FIND,
      description: `Finds, among the components the user sees now, those whose kind, label or description holds one of the texts asked, each with its id, its state, its actions and the way to it from the top of the page (what holds it, the nearest first). The page is a tree folded as the user sees it: what is inside a closed menu, a tab not shown, a folded part is not found until what holds it is opened. Nothing found does not mean it is not in the page, and asking again finds nothing again: read the page with ${TOOL_INSPECT} — the components holding others not seen say how many (\`hidden\`) —, open the one that should hold it, then look again. It finds components, not what they hold — the rows of a table, the slots of a graph, the entries of a list —: those are read and acted on through the actions of the component holding them, which ${TOOL_INSPECT} lists. Labels are in the page's language (${TOOL_INSPECT} says which), and one may be left untranslated: ask for the same thing in the user's words, in the page's language and in English at once — ["compte", "mon compte", "account"]. Cheaper than ${TOOL_INSPECT} when looking for one thing in sight.`,
      inputSchema: {
        type: 'object',
        properties: {
          queries: {
            type: 'array',
            items: { type: 'string' },
            description: 'The texts looked for, any of them finding a component: the same thing in the user\'s words, the page\'s language and English.',
          },
          type: { type: 'string', description: 'Only components of this kind: "menu-item", "switch"…' },
        },
        required: ['queries'],
      },
      annotations: { readOnlyHint: true },
      execute: (args) => {
        // One text alone, as the tool took it before: one of the texts.
        const queries = [...(Array.isArray(args.queries) ? args.queries : []), ...(args.query !== undefined ? [args.query] : [])]
          .map((query) => String(query ?? '').trim())
          .filter(Boolean);

        if (!queries.length) {
          throw new Error('find_components needs queries: the texts looked for in the components\' kind, label or description.');
        }

        return this.page().find(queries, args.type);
      },
    });

    this.register(this, {
      name: TOOL_FOCUS,
      description: 'Shows the user components of the page: opens what hides them — a folded menu, a closed group —, scrolls to the first and outlines them all, until the user does something in the page or this tool is called again. Called with no component, takes the outlines back. Changes nothing else.',
      inputSchema: {
        type: 'object',
        properties: {
          components: {
            type: 'array',
            items: { type: 'string' },
            description: `The ids of the components, as ${TOOL_FIND} or ${TOOL_INSPECT} returned them.`,
          },
        },
        required: ['components'],
      },
      annotations: { idempotentHint: true },
      execute: (args, context) => this.focus(args.components ?? [], context),
    });

    // Straight to a page, its address read on the page — a link, a menu
    // item — or given by whatever lists them: answered from the page reached,
    // as a link is.
    this.register(this, {
      name: TOOL_NAVIGATE,
      description: 'Opens a page of the application, by its address — a link\'s or a menu item\'s, its parameters filled in: "/models/12/edit". Answered from the page reached, with where it arrived. Only addresses of this application.',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The address of the page, from the root of the application: "/models/".' },
        },
        required: ['url'],
      },
      execute: (args) => this.navigate(String(args.url ?? '')),
    });
  }

  // An address of this application, whole: one leading elsewhere, or with
  // a parameter left unfilled, is refused with what to do instead.
  private navigate(url: string): AgentNavigation {
    if (!url.trim()) {
      throw new Error(`${TOOL_NAVIGATE} needs the address of a page, as list_pages gives it.`);
    }

    if (/\{[^}]+\}/.test(url)) {
      throw new Error(`"${url}" still holds a parameter to fill in: replace each {name} with its value.`);
    }

    const target = new URL(url, window.location.href);

    if (target.origin !== window.location.origin) {
      throw new Error(`"${url}" is not an address of this application.`);
    }

    return new AgentNavigation(target.href, { url: target.pathname + target.search + target.hash });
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

  register(owner: object, tool: AgentToolInterface): void {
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

  private changed(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  list(): AgentToolDefinition[] {
    const definitions = new Map<string, AgentToolDefinition>();

    for (const { tool } of this.entries) {
      if (!this.isAllowed(tool.name)) {
        continue;
      }

      const { execute, ...definition } = tool;
      definitions.set(tool.name, definition);
    }

    return [...definitions.values()];
  }

  // The list the agent reads: the page's own tools, not the two it reads them
  // through.
  // The server's tools are added by the server, to this very answer.
  private listFor(scope: string | undefined, filter?: string): AgentToolDefinition[] {
    if (scope === SCOPE_BACK) {
      return [];
    }

    // A text, or nothing: arguments come as the model wrote them.
    const needle = typeof filter === 'string' ? filter.toLowerCase() : null;

    return this.list().filter((tool) => tool.name !== TOOL_LIST
      && tool.name !== TOOL_CALL
      && (!needle || `${tool.name} ${tool.description}`.toLowerCase().includes(needle)));
  }

  has(name: string): boolean {
    return this.find(name) !== null;
  }

  async call(name: string, args: Record<string, any> = {}, context: AgentCallContext = {}): Promise<any> {
    const tool = this.find(name);

    if (!name) {
      throw new Error(`${TOOL_CALL} needs the name of the tool to run, as ${TOOL_LIST} returned it, and its arguments beside: {name: "${TOOL_ACT}", arguments: {component, action, arguments}}.`);
    }

    if (!tool) {
      throw new Error(`No agent tool "${name}" in the page: ${TOOL_LIST} returns the ones there are.`);
    }

    return await tool.execute(args, context);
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
  async run(callId: string, name: string, args: Record<string, any> = {}, context: AgentCallContext = {}): Promise<{ value?: any; error?: string; navigation?: AgentNavigation; readOnly?: boolean } | null> {
    if (!(await this.take(callId, context.tab ?? null))) {
      return null;
    }

    if (this.stopped) {
      return { error: STOPPED_BY_USER, readOnly: true };
    }

    // Read before the call: one that leaves the page takes its components with it.
    const readOnly = this.isReadOnly(name, args);

    this.acting += 1;
    this.presence.hold(`call:${callId}`);

    try {
      const value = await this.call(name, args, context);

      return value instanceof AgentNavigation
        ? { value: value.value, navigation: this.leavingAs(value), readOnly }
        : { value, readOnly };
    } catch (error) {
      return { error: String((error as Error)?.message ?? error), readOnly };
    } finally {
      this.acting -= 1;
      this.presence.release(`call:${callId}`);
      if (!readOnly) {
        this.events.ignoreFor(AgentToolsService.AGENT_ACTION_SETTLE_MS);
      }
    }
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

  // Whether a call only reads, as its tool says — or, through `call_tool`
  // and `act`, as the tool or the action it reaches says.
  private isReadOnly(name: string, args: Record<string, any>): boolean {
    if (name === TOOL_CALL) {
      const { name: target, arguments: given, ...flat } = args;

      return this.isReadOnly(target, given ?? flat);
    }

    if (name === TOOL_ACT) {
      const page = this.page();
      const component = args.component ? page.get(args.component) : null;
      const action = component ? page.describe(component)?.actions.find((candidate) => candidate.name === args.action) : null;

      return Boolean(action?.annotations?.readOnlyHint);
    }

    return Boolean(this.find(name)?.annotations?.readOnlyHint);
  }

  // The components, and the language they are labelled in: the contracts are in
  // english, what the user reads is not.
  private inspect(componentId: string | undefined, depth: number): { locale: string; components: AgentPageComponent[]; hidden?: number } {
    const page = this.page();
    const from = componentId ? page.get(componentId) : null;

    if (componentId && !from) {
      throw new Error(`No component "${componentId}" in the page: it is gone, or the page was drawn again since it was read — read it again.`);
    }

    const hidden = page.hiddenUnder(from);

    return {
      locale: document.documentElement.lang,
      components: page.tree(from, depth),
      ...(hidden ? { hidden } : {}),
    };
  }

  private async act(componentId: string, actionName: string, args: Record<string, any>, context: AgentCallContext = {}, label: string | null = null): Promise<any> {
    const page = this.page();
    const component = page.get(componentId);
    const described = component ? page.describe(component) : null;

    if (!described) {
      throw new Error(`No component "${componentId}" in the page: it is gone, or the page was drawn again since it was read — read it again.`);
    }

    const action = described.actions.find((candidate) => candidate.name === actionName);

    if (!action) {
      throw new Error(`No action "${actionName}" on "${componentId}": ${described.actions.map((candidate) => candidate.name).join(', ')}.`);
    }

    // The hand goes there first — to the action's handle, a button, a
    // chevron (AgentPage.actionHandle) —, for an action that changes the page: the
    // user sees what is about to change. One that only reads or shows —
    // `rows`, `point` — moves no hand: the hand means the agent acts.
    if (!action.annotations?.readOnlyHint) {
      await this.cursor.moveTo(page.actionHandle(component, actionName, args).el, { label });
    }

    return await action.execute(args, context);
  }

  // Each container holding a component, the outermost first, makes way for it;
  // then the page brings the first into view, and frames them all for the
  // agent that asked.
  private async focus(componentIds: string[], context: AgentCallContext = {}): Promise<AgentPageComponent[]> {
    const page = this.page();
    const components = componentIds.map((componentId) => {
      const component = page.get(componentId);

      if (!component || !page.describe(component)) {
        throw new Error(`No component "${componentId}" in the page: it is gone, or the page was drawn again since it was read — read it again.`);
      }

      return component;
    });

    for (const component of components) {
      for (const ancestor of page.ancestors(component).reverse()) {
        await ancestor.revealAgentChild(component);
      }
    }

    // Shown, not touched: framed and brought into view, no hand — the hand
    // means the agent acts.
    this.pointer.point(components.map((component) => component.getAgentFrameElement()), context);

    return components.map((component) => ({ ...page.toPageComponent(component), path: page.path(component) }));
  }

  // What the application lets the page offer (`wexample_symfony_loader.agent_tools`):
  // nothing when the page's tools are off — the server then answers every
  // call —, nor a tool turned off by name.
  private isAllowed(name: string): boolean {
    const settings = (window as any).appRegistry?.layoutRenderData?.agentTools ?? {};

    return settings.enabled !== false && !(settings.disabled ?? []).includes(name);
  }

  // The tool a call runs in the end, by its own name: the one call_tool
  // reaches through — `act` for a component and an action given with no
  // name —, the model's namespace taken off. What its result is told as:
  // what reads it back knows which tool it was, not that it went through
  // call_tool.
  toolRunBy(name: string, args: Record<string, any> = {}): string {
    const own = String(name ?? '').replace(AgentToolsService.MODEL_NAMESPACE, '');

    if (own !== TOOL_CALL) {
      return own;
    }

    const { name: inner, arguments: given, ...flat } = args ?? {};

    // As call_tool's own execute reads it: a component and an action given
    // with no name — beside, or inside `arguments` — are what `act` takes.
    if (!inner) {
      return (flat.component ?? given?.component) && (flat.action ?? given?.action) ? TOOL_ACT : own;
    }

    return this.toolRunBy(inner, given ?? flat);
  }

  private find(name: string): AgentToolInterface | null {
    // As some models write it — `functions.find_components`, the namespace their
    // own tools stand in —: the tool it names.
    name = String(name ?? '').replace(AgentToolsService.MODEL_NAMESPACE, '');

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
