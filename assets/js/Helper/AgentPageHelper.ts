import type { AgentPageComponent } from '../Class/AgentPage';

// The page as `inspect_page` hands it to an agent, made to be read in full
// without drowning it: each kind of component described once (`types`), each
// component carrying only what is its own; and a long page read down to
// where it fits, the parts left out counted on what holds them (`inside`).

// How many components a reading of the page holds before its deeper parts
// are folded away.
export const AGENT_PAGE_BUDGET = 80;

export type AgentPageType = {
  description?: string;
  knowledge?: string[];
  actions: Record<string, { description?: string; inputSchema?: Record<string, any>; annotations?: Record<string, any> }>;
};

export type AgentPageNode = {
  id: string;
  type: string;
  label?: string;
  // Said when it differs from its kind's: where it is drawn says better.
  description?: string;
  knowledge?: string[];
  state?: Record<string, any>;
  actions?: string[];
  children?: AgentPageNode[];
  hidden?: number;
  // How many components it holds that this reading leaves out: read it alone
  // to see them.
  inside?: number;
};

// A schema saying nothing: an object of no property.
function isEmptySchema(schema: Record<string, any> | undefined): boolean {
  return !schema || (schema.type === 'object' && !Object.keys(schema.properties ?? {}).length && !schema.required?.length);
}

// The kinds described once, the components each by what is its own.
export function agentPageCompact(tree: AgentPageComponent[]): { types: Record<string, AgentPageType>; components: AgentPageNode[] } {
  const types: Record<string, AgentPageType> = {};

  const visit = (component: AgentPageComponent): AgentPageNode => {
    const known = types[component.type];
    const type: AgentPageType = known ?? (types[component.type] = {
      ...(component.description ? { description: component.description } : {}),
      ...(component.knowledge?.length ? { knowledge: component.knowledge } : {}),
      actions: {},
    });

    for (const action of component.actions ?? []) {
      if (!type.actions[action.name]) {
        type.actions[action.name] = {
          ...(action.description ? { description: action.description } : {}),
          ...(!isEmptySchema(action.inputSchema) ? { inputSchema: action.inputSchema } : {}),
          ...(action.annotations && Object.keys(action.annotations).length ? { annotations: action.annotations } : {}),
        };
      }
    }

    const ownKnowledge = component.knowledge?.length && JSON.stringify(component.knowledge) !== JSON.stringify(type.knowledge ?? []);

    return {
      id: component.id,
      type: component.type,
      ...(component.label ? { label: component.label } : {}),
      ...(component.description && component.description !== type.description ? { description: component.description } : {}),
      ...(ownKnowledge ? { knowledge: component.knowledge } : {}),
      ...(component.state && Object.keys(component.state).length ? { state: component.state } : {}),
      ...(component.actions?.length ? { actions: component.actions.map((action) => action.name) } : {}),
      ...(component.children?.length ? { children: component.children.map(visit) } : {}),
      ...(component.hidden ? { hidden: component.hidden } : {}),
    };
  };

  const components = tree.map(visit);

  return { types, components };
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

// How a reading of the page reads, said with it and only for what it holds
// — parts not seen, parts left out, knowledge named —: the tool's
// description is sent with every turn, a note only when it applies.
export function agentPageNotes(reading: { types: Record<string, AgentPageType>; components: AgentPageNode[]; hidden?: number }): string[] {
  const holds = { hidden: Boolean(reading.hidden), inside: false, knowledge: Object.values(reading.types).some((type) => type.knowledge?.length) };
  const visit = (nodes: AgentPageNode[]): void => nodes.forEach((node) => {
    holds.hidden = holds.hidden || Boolean(node.hidden);
    holds.inside = holds.inside || Boolean(node.inside);
    holds.knowledge = holds.knowledge || Boolean(node.knowledge?.length);
    visit(node.children ?? []);
  });
  visit(reading.components);

  return [
    ...(holds.hidden ? ['`hidden`: components the user does not see now — a closed menu, a tab not shown, a folded part. Open what holds them as the user would, then read again.'] : []),
    ...(holds.inside ? ['`inside`: parts left out of this reading, for its length. Read that component alone (`component`) to see them.'] : []),
    ...(holds.knowledge ? ['`knowledge`: keys of what the application knows of a component — read them with read_knowledge, when it is offered, before acting on what you do not know well.'] : []),
  ];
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
