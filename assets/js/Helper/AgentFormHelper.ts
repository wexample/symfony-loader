import AgentToolError from '../Class/AgentToolError';
// What a form answers an agent, written once for its two drawings — the
// server's (Class/Form) and the vue's (the design system's abstract form) —:
// one contract (`components/form.ai.yml`), one answer, whichever draws it.

// What a form is, as an agent reads it.
export type AgentFormFacts = {
  name: string;
  // Its fields, by the names their state says.
  fields: string[];
  // Changed and not sent: nothing written is saved until it is.
  unsaved: boolean;
  submitting?: boolean;
  readonly?: boolean;
  formErrors: string[];
  fieldErrors: Record<string, string[]>;
};

// A field of the form, as filling it needs it: its name and label, and how
// its own contract writes it (its `set`) — a select taking a label, a tags
// field a list.
export type AgentFormField = {
  name: string;
  label?: string | null;
  set: (value: unknown) => Promise<unknown>;
};

// What the page told the user of a sending, and where it led.
export type AgentFormAnswer = {
  ok?: boolean;
  notification?: { type?: string; message: string } | null;
  redirect?: string | null;
};

// What the form was told of its last sending: for the form, and for each
// field holding some.
export function agentFormErrors(facts: Pick<AgentFormFacts, 'formErrors' | 'fieldErrors'>): { form: string[]; fields: Record<string, string[]> } {
  return {
    form: facts.formErrors.filter(Boolean),
    fields: Object.fromEntries(Object.entries(facts.fieldErrors)
      .map(([name, errors]) => [name, (errors ?? []).filter(Boolean)])
      .filter(([, errors]) => errors.length)),
  };
}

function hasErrors(errors: { form: string[]; fields: Record<string, string[]> }): boolean {
  return errors.form.length > 0 || Object.keys(errors.fields).length > 0;
}

export function agentFormState(facts: AgentFormFacts): Record<string, any> {
  const errors = agentFormErrors(facts);

  return {
    name: facts.name,
    fields: facts.fields,
    unsaved: facts.unsaved,
    ...(facts.submitting ? { submitting: true } : {}),
    ...(facts.readonly ? { readonly: true } : {}),
    ...(hasErrors(errors) ? { errors } : {}),
  };
}

// Writes the values named, one after the other, as a person fills a form:
// each field found by its name — the state's — or its label, written by its
// own `set`. A name no field answers to is said, with the names there are.
export async function agentFormFill(values: Record<string, unknown>, fields: AgentFormField[]): Promise<Record<string, any>> {
  const unknown = Object.keys(values ?? {}).filter((name) => !agentFormFieldFind(fields, name));

  if (unknown.length) {
    throw new AgentToolError('unknown_field', { fields_asked: unknown, fields: fields.map((field) => field.label ? { name: field.name, label: field.label } : { name: field.name }) });
  }

  const filled: string[] = [];

  for (const [name, value] of Object.entries(values ?? {})) {
    const field = agentFormFieldFind(fields, name) as AgentFormField;

    await field.set(value);
    filled.push(field.name);
  }

  return { filled, saved: false };
}

function agentFormFieldFind(fields: AgentFormField[], wanted: string): AgentFormField | null {
  const needle = String(wanted).toLowerCase();

  return fields.find((field) => field.name === wanted)
    ?? fields.find((field) => field.name.toLowerCase().endsWith(`[${needle}]`))
    ?? fields.find((field) => (field.label ?? '').toLowerCase() === needle)
    ?? null;
}

// What came of a sending answered in place, as the agent is told it: taken
// or refused — the errors then, for the form and each field —, what the
// page told the user, and where it leads.
export function agentFormOutcome(name: string, answer: AgentFormAnswer | null, facts: Pick<AgentFormFacts, 'formErrors' | 'fieldErrors'>): Record<string, any> {
  const errors = agentFormErrors(facts);
  const refused = answer?.ok === false || hasErrors(errors);

  return {
    submitted: name,
    saved: !refused,
    ...(refused ? { errors } : {}),
    ...(answer?.notification?.message ? { notification: { type: answer.notification.type ?? 'info', message: answer.notification.message } } : {}),
    ...(answer?.redirect ? { redirect: answer.redirect } : {}),
  };
}
