// What a tool answers when it cannot do what was asked: a code naming what
// went wrong, and the facts to go on from — the components of that kind the
// page shows, the actions there are. Data, never a sentence: what an agent is
// told is written in its scenario, where it is read and tuned for its model
// — the page says what it knows, in no one's words.
export default class AgentToolError extends Error {
  constructor(
    public readonly code: string,
    public readonly facts: Record<string, any> = {},
  ) {
    super(code);
  }

  // The error as a call is answered with it: its code under `error`, its
  // facts beside it.
  answer(): { error: string } & Record<string, any> {
    return { ...this.facts, error: this.code };
  }
}
