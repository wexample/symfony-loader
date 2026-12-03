import type { AgentPageComponent } from '../Class/AgentPage';

// The page as `inspect_page` reads it for an agent, made to be read in full
// without drowning it: each component carrying only what is its own, its
// kind's contract named once; and a long page read down to where it fits,
// the parts left out counted on what holds them (`inside`).

// How many components a reading of the page holds before its deeper parts
// are folded away.
export const AGENT_PAGE_BUDGET = 80;

export type AgentPageNode = {
  id: string;
  type: string;
  label?: string;
  // The view its contract is read from, when it is not its kind's: a kind
  // of field saying what it is for. The server reads it (AgentPageReadingService).
  contract?: string;
  state?: Record<string, any>;
  // The names of its actions: what each does, the server says.
  actions?: string[];
  children?: AgentPageNode[];
  path?: string[];
  hidden?: number;
  // How many components it holds that this reading leaves out: read it alone
  // to see them.
  inside?: number;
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

function count(nodes: AgentPageNode[]): number {
  return nodes.reduce((total, node) => total + 1 + count(node.children ?? []), 0);
}

// The page read down to the deepest level that fits the budget — and no
// deeper than asked —: what lies below is folded, counted on its holder.
export function agentPageFold(nodes: AgentPageNode[], budget: number = AGENT_PAGE_BUDGET, depth: number = Infinity): AgentPageNode[] {
  const perLevel: number[] = [];
  const measure = (list: AgentPageNode[], level: number) => list.forEach((node) => {
    perLevel[level] = (perLevel[level] ?? 0) + 1;
    measure(node.children ?? [], level + 1);
  });
  measure(nodes, 0);

  let deepest = 0;
  let total = 0;

  for (let level = 0; level < perLevel.length; level++) {
    total += perLevel[level];

    if (total > budget && level > 0) {
      break;
    }

    deepest = level;
  }

  const cut = Math.min(deepest, depth);

  if (cut >= perLevel.length - 1) {
    return nodes;
  }

  const fold = (list: AgentPageNode[], level: number): AgentPageNode[] => list.map((node) => {
    if (!node.children?.length) {
      return node;
    }

    if (level < cut) {
      return { ...node, children: fold(node.children, level + 1) };
    }

    const { children, ...kept } = node;

    return { ...kept, inside: count(children) };
  });

  return fold(nodes, 0);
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
