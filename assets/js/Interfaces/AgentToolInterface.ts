// Something an agent may do in the page, described as MCP describes a tool —
// and WebMCP, its browser counterpart — so that whatever reads the list, our
// own chat or an agent from outside, reads a shape it already knows.
export interface AgentToolAnnotationsInterface {
  title?: string;
  // Reads the page and changes nothing.
  readOnlyHint?: boolean;
  // Changes something that cannot be taken back.
  destructiveHint?: boolean;
  // Called twice with the same arguments, leaves the page as called once.
  idempotentHint?: boolean;
}

// Who a call is made for: the conversation that asked, so that what a tool
// leaves in the page — an outline — is that agent's, beside another's.
// Absent for a call made by hand (the develop toolbar).
export type AgentCallContext = {
  caller?: string;
  // The tab the call is to be run in (BrowserTab), as its message names it.
  tab?: string | null;
  // Not written in the calls' log: a reading of the page for whoever checks
  // it — the develop panel's own —, not a call worth following.
  quiet?: boolean;
};

// A call as the page's log keeps it (AgentToolsService.calls): what was
// called, with what, what came of it, how long it took, and who called it —
// an agent's conversation, or the develop panel.
export type AgentCallRecord = {
  id: number;
  at: number;
  name: string;
  args: Record<string, any>;
  caller: string | null;
  // The component it acts on: by the id the agent gave, for an action run on
  // it (`act`); the component offering the tool else — held loosely, its id
  // read only by whoever asks (the develop panel's Flash).
  component?: string;
  owner?: WeakRef<object>;
  pending: boolean;
  ms?: number;
  value?: any;
  error?: string;
};

// What is said of a tool, or of a component's action: everything but the way
// it runs.
export type AgentToolDefinition = {
  // What it does, as an agent picks its tools by it: `read`, `view` (what is
  // shown, no data), `edit`, `destroy` — said by the server (AgentContractService).
  intent?: 'read' | 'view' | 'edit' | 'destroy';
  name: string;
  description: string;
  // A JSON schema of the arguments, `type: object` at its root.
  inputSchema: Record<string, any>;
  annotations?: AgentToolAnnotationsInterface;
};

// Said and run: an action of a component, described by its contract.
export default interface AgentToolInterface extends AgentToolDefinition {
  execute(args: Record<string, any>, context?: AgentCallContext): any | Promise<any>;
}

// A tool of the page as the page registers it: its name, and how it runs.
// What it is — its description, its schema — the server declares
// (AgentPageToolsService, the `.ai.yml` beside the script): the page names its
// tools to the server and sends nothing more of them.
export type AgentPageTool = Pick<AgentToolInterface, 'name' | 'execute'>;

// A tool of the page with what the server declares of it, for whoever reads
// the page's tools here — the develop panel. Not declared, it is offered to
// no agent: the server refuses the name.
export type AgentPageToolDefinition = AgentToolDefinition & { declared: boolean };
