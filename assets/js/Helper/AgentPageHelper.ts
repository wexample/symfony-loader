import type { AgentPageComponent } from '../Class/AgentPage';

// Components as `find_components` hands them to an agent: each carrying only
// what is its own, its kind's contract named once; and what an action
// changed of the page.

export type AgentPageNode = {
  id: string;
  type: string;
  label?: string;
  // What this one is, said where it is drawn.
  about?: string;
  // What it holds at a glance.
  overview?: Record<string, any>;
  // Found a slip off what was looked for: the words found.
  near?: string;
  // The view its contract is read from, when it is not its kind's: a kind
  // of field saying what it is for. The server reads it (AgentPageReadingService).
  contract?: string;
  state?: Record<string, any>;
  // The names of its actions: what each does, the server says.
  actions?: string[];
  // What it holds: of a component asked for by its id (find_components), at
  // a glance — a region or a component, its id, its label.
  children?: (AgentPageNode | Record<string, any>)[];
  path?: string[];
  hidden?: number;
};

// A reading of the page as the page sends it: what it alone knows. Each
// component by its id, its kind, its label, its state and the names of its
// actions — and, for each kind, the view its contract is read from
// (`contracts`). What a kind is, what its actions do, the page does not
// say: the server joins it from its own files before a model reads it
// (`types`, AgentPageReadingService) — a text a browser sends is a text
// anyone may have written.
export function agentPageCompact(tree: AgentPageComponent[]): { contracts: Record<string, string>; components: AgentPageNode[] } {
  const contracts: Record<string, string> = {};

  const visit = (component: AgentPageComponent): AgentPageNode => {
    contracts[component.type] ??= component.view ?? '';

    return {
      id: component.id,
      type: component.type,
      ...(component.label ? { label: component.label } : {}),
      ...(component.about ? { about: component.about } : {}),
      ...(component.overview ? { overview: component.overview } : {}),
      ...(component.near ? { near: component.near } : {}),
      ...(component.view && component.view !== contracts[component.type] ? { contract: component.view } : {}),
      ...(component.state && Object.keys(component.state).length ? { state: component.state } : {}),
      ...(component.actions?.length ? { actions: component.actions.map((action) => action.name) } : {}),
      ...(component.path?.length ? { path: component.path } : {}),
      ...(component.children?.length ? { children: component.children.map(visit) } : {}),
      ...(component.hidden ? { hidden: component.hidden } : {}),
    };
  };

  const components = tree.map(visit);

  return { contracts, components };
}

// How many components that appeared, or went, an action's answer names.
export const AGENT_PAGE_CHANGE_BUDGET = 30;

export type AgentPageChange = {
  appeared?: string[];
  gone?: string[];
  // How many more appeared, or went, than are named.
  more?: number;
};

// What an action changed of the page: the components shown after it that
// were not before, the ones gone — for the agent to go on from the ids it
// now holds, without reading the page again. Null when nothing did.
export function agentPageChange(before: string[], after: string[]): AgentPageChange | null {
  const was = new Set(before);
  const is = new Set(after);
  const appeared = after.filter((id) => !was.has(id));
  const gone = before.filter((id) => !is.has(id));

  if (!appeared.length && !gone.length) {
    return null;
  }

  const named = appeared.slice(0, AGENT_PAGE_CHANGE_BUDGET);
  const left = Math.max(AGENT_PAGE_CHANGE_BUDGET - named.length, 0);
  const goneNamed = gone.slice(0, left);
  const more = appeared.length + gone.length - named.length - goneNamed.length;

  return {
    ...(named.length ? { appeared: named } : {}),
    ...(goneNamed.length ? { gone: goneNamed } : {}),
    ...(more ? { more } : {}),
  };
}
