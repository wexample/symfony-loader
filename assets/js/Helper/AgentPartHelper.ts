// A part of a component an agent acts on as on a component of its own — an
// item of a list —, by the id find_text gives it (`list:tasks/item:<key>`,
// AgentPage.partIdOf): named `<kind>:<key>`, the kind the name of the
// argument the component's actions take it by. What may be done to it is
// the component's actions taking that argument, named as `act` names
// actions, run with it.

import { agentNormalize } from './AgentMatchHelper';

// An action as `act` names it: « Copy link », `copy_link`.
export function agentPartActionName(name: unknown): string {
  return agentNormalize(name).replace(/ /g, '_');
}

// A part as find_text reads it: the part, its words, what may be done to it.
export function agentPartText(kind: string, key: string, words: Record<string, unknown>, actions: string[]): Record<string, unknown> {
  return {
    part: `${kind}:${key}`,
    ...words,
    ...(actions.length ? { actions: actions.map(agentPartActionName) } : {}),
  };
}

// The component's action run for the one asked of a part of this kind — the
// same action, the part as its argument —; null for a part of another kind,
// or an action the component does not run on its parts.
export function agentPartAction(part: string, action: string, kind: string, actions: string[]): { action: string; arguments: Record<string, unknown> } | null {
  const prefix = `${kind}:`;

  return part.startsWith(prefix) && actions.includes(action)
    ? { action, arguments: { [kind]: part.slice(prefix.length) } }
    : null;
}
