import type AgentToolInterface from './AgentToolInterface';
import type { AgentCallContext, AgentToolDefinition } from './AgentToolInterface';

// What a component says of itself to an agent, written in english in the
// `.ai.yml` beside its template and handed over by the server: its kind, what
// it is for, the actions it offers. The script runs them.
export interface AgentContractInterface {
  type: string;
  // The view it was read from, on the server: what the page names it by
  // when it reads itself — the server reads the contract again from its own
  // file, and takes none of its text from the page.
  view?: string;
  description?: string;
  // What the application knows of it: keys of its knowledge base, read with
  // the server's `read_knowledge`.
  knowledge?: string[];
  // What part of the application it serves — the scenario's editing, the
  // navigation —: none, the one of what holds it on the page.
  scope?: string[];
  actions?: Record<string, AgentToolDefinition>;
}

// How a component runs the actions its contract declares, by name — `null`
// for one this instance does not offer: a contract says all a kind can do,
// an instance what it was given to do.
export type AgentActionsImplementation = Record<string, ((args: Record<string, any>, context?: AgentCallContext) => any | Promise<any>) | null>;

// A component of the page as the agent tools read it, whatever draws it — a
// render node of the loader, a vue —: where it stands, what it says of itself,
// how it runs. Each kind registers its instances with AgentToolsService as
// they mount, and the page is read from that register and the document.
export interface AgentComponentProviderInterface {
  id: string;
  view: string;
  el: HTMLElement | null;
  // `layout`, `page`, `component`, `vue`: what the way to a component names.
  getRenderNodeType(): string;
  getAgentContract(): AgentContractInterface | null;
  // All its actions (true), some by name, none (false), or nothing said —
  // undefined —, the component then shown when what holds it in the page is.
  getAgentExposure(): boolean | string[] | undefined;
  getAgentActions(): AgentActionsImplementation;
  getAgentState(): Record<string, any> | undefined;
  getAgentLabel(): string | undefined;
  // What this one is for an agent, said where it is drawn (`agent_description`):
  // completing what its contract says of every component of its kind.
  getAgentDescription?(): string | undefined;
  // What it holds at a glance, for the page's frame: a few words, never its
  // data — `{ columns: [...] }`, `{ panels: [...] }`. Undefined when its name
  // says enough.
  getAgentOverview?(): Record<string, any> | undefined;
  // Whether a component it holds is shown to the user now: a folded container, a
  // closed menu say no — what they hold is then not given to the agent, who
  // is told how many components there are and opens it as the user would.
  isAgentChildShown(child: AgentComponentProviderInterface): boolean;
  // Makes a component it holds visible, before an agent points at it: a folded
  // container unfolds.
  revealAgentChild(child: AgentComponentProviderInterface): Promise<void>;
  // A region standing in the component, when the component acts for it — a
  // dock opening the panel a region is —: the arguments naming that region
  // in the component's own actions. An action asked of the region is then
  // the component's; null, or the method left out, for a region it does not
  // act for.
  getAgentRegionArguments?(region: HTMLElement): Record<string, any> | null;
  // What it shows to be read — a table's rows, a list's items, the keys and
  // values of properties, a figure —, each entry as its own reading gives
  // it, read by `find_text` (its words searched) where it stands: from what
  // it was given, never from its markup. Left out when it shows nothing of
  // its own to read.
  // An entry naming a part of it (`part`: `row:<key>`) is one the agent acts
  // on as on a component: find_text gives it an id of its own.
  getAgentText?(): Record<string, any>[];
  // A part of it acted on as a component of its own — a table's row, by the
  // id find_text gives it (`table/row:<key>`) —: which of its own actions
  // runs the one asked of that part, with what arguments. Null for a part it
  // has none of: the id is then unknown.
  getAgentPartAction?(part: string, action: string): { action: string; arguments: Record<string, any> } | null;
  // Where a part of it stands, for `focus` to point the user to it — a
  // table's row —: null for a part it has none of, or does not show.
  getAgentPartElement?(part: string): HTMLElement | null;
  // The part of the component a frame goes round: the component, unless the reader
  // sees it as one of its parts — the link of a menu entry.
  getAgentFrameElement(): HTMLElement | null;
  // Where the agent's hand goes to run one of its actions — the button that
  // opens it, the chevron that folds it, the item its arguments name —, when
  // the component says so: null leaves it to the element marked for it
  // inside (`data-agent-action`), or to its frame (AgentPage.actionHandle).
  getAgentActionElement(action: string, args?: Record<string, any>): HTMLElement | null;
}

// A component of the page as an agent reads it: the contract, with what this one
// shows and is set to, and its actions ready to run. The actions are tools
// without a name of their own in the page: they are reached through the component
// holding them, so two switches each offer their `toggle` without one hiding
// the other.
export default interface AgentComponentInterface {
  // The kind of component: `switch`, `input`, `menu`…
  type: string;
  // The view its contract is read from (AgentContractInterface.view).
  view?: string;
  label?: string;
  description?: string;
  // What this one is, said where it is drawn (`agent_description`), beside
  // what every component of its kind is (`description`): « searches the
  // whole application ».
  about?: string;
  // What it holds at a glance, in the page's frame — a table's columns, a
  // dock's panels, tabs' tabs —: what its actions take named there, its
  // name (`label`) left to say what it is.
  overview?: Record<string, any>;
  knowledge?: string[];
  state?: Record<string, any>;
  actions: AgentToolInterface[];
}
