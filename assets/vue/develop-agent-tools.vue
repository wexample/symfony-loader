<script>
// The page as an agent is given it, and the tools it may call — for whoever
// builds a page an agent works in.
//
// Two views of one thing, the selection shared. On the screen, while the
// panel is open, a frame round each component that has a contract — solid when
// the agent is shown it, dashed when it could be —, a short tag on each and
// no more. In the panel, the components as a tree on the left — searched as
// find_components searches —, the one picked in detail on the right: what the
// agent reads of it, its actions each with a form built from its schema.
//
// The page stays usable: frames let clicks through, but their tags. To pick
// a component by pointing at it, the picker: the next click on the page selects
// what is under it instead of pressing it (Escape leaves it).
import AgentFrameLayer from '../js/Class/AgentFrameLayer';
import AgentPage from '../js/Class/AgentPage';

const FRAMES_REFRESH_MS = 600;

// How long the page is left to settle before it is read again.
const REFRESH_SETTLE_MS = 150;

// How long a component an action ran on takes to fade once it ended (Flash),
// and where the choice is kept from one page to the next.
const FLASH_MS = 900;

const FLASH_KEY = 'wexample.develop.agent-tools.flash';

// The room a frame's tag takes above it.
const TAG_HEIGHT_PX = 16;

export default {
  data() {
    return {
      tab: 'page',
      // The components with a contract, as rows of a tree.
      rows: [],
      inspection: null,
      pageRaw: false,
      componentRaw: false,
      query: '',
      exposedOnly: false,
      // The rows narrowed by the panel: a part of
      // the application, a kind of gesture.
      lensScope: '',
      lensIntent: '',
      scopes: [],
      intents: ['read', 'view', 'edit', 'destroy'],
      selectedId: null,
      hoveredId: null,
      // The action under the pointer in the panel, its handle framed on the page.
      hoveredAction: null,
      handle: null,
      picking: false,
      framesShown: true,
      visible: false,
      // The page changed since it was last read: read when the panel is seen.
      stale: true,
      boxes: [],
      forms: {},
      results: {},
      tools: [],
      selectedTool: null,
      // The calls run in the page, the last first (AgentToolsService.calls),
      // the one opened by its id.
      calls: [],
      openedCall: null,
      // A component framed a moment as an action runs on it, whatever the
      // panel shows — or the panel closed: the agent's acts seen as they come.
      flashShown: localStorage.getItem(FLASH_KEY) === '1',
      // The last call flashed, by its id: each flashed once.
      flashedCall: 0,
      // The calls whose targets are framed while they run.
      flashPending: new Set(),
    };
  },

  computed: {
    shownRows() {
      const narrowed = Boolean(this.lensScope || this.lensIntent);
      const rows = (this.exposedOnly || narrowed ? this.rows.filter((row) => row.exposed) : this.rows)
        .filter((row) => !this.lensScope || row.scope.includes(this.lensScope))
        .filter((row) => !this.lensIntent || row.actions.some((action) => action.intent === this.lensIntent));
      const needles = this.query.split(',').map((text) => text.trim().toLowerCase()).filter(Boolean);

      if (!needles.length) {
        // Narrowed, a list as find_components gives it: the tree is the page's.
        return narrowed ? rows.map((row) => ({ ...row, depth: 0, found: true })) : rows;
      }

      // Found as find_components finds: any of the texts, in its kind, label,
      // description or the values of its state.
      return rows
        .filter((row) => needles.some((needle) => `${row.type} ${row.label ?? ''} ${row.description ?? ''} ${AgentPage.valuesOf(row.state).join(' ')}`.toLowerCase().includes(needle)))
        .map((row) => ({ ...row, depth: 0, found: true }));
    },

    selected() {
      return this.rows.find((row) => row.id === this.selectedId) ?? null;
    },

    tool() {
      return this.tools.find((tool) => tool.name === this.selectedTool) ?? null;
    },
  },

  mounted() {
    // The page is read while the panel is seen, never behind it: a change
    // while it is not — components registering as a page draws itself — is
    // read when it is seen again, once.
    this.stopListening = this.app?.services?.agentTools?.onChange(() => {
      this.stale = true;
      this.refreshWhenSeen();
    });
    // A component an action runs on, framed as the agent's frames are — in
    // their layers, following it — with a frame of its own kind: no tag.
    this.flashes = [];
    this.flashFrames = new AgentFrameLayer((el) => {
      const host = this.agentTools()?.pointer.frames.hostOf(el);

      return host === document.body ? null : host;
    }, 'agent-frame--component');
    // What was called before the panel came is not flashed.
    this.flashedCall = Math.max(0, ...(this.agentTools()?.calls ?? []).map((call) => call.id));
    this.readCalls();
    this.stopCalls = this.app?.services?.agentTools?.onCall(() => this.readCalls());

    // Framed while the panel is seen: another tab, the toolbar folded, none.
    this.visibility = new IntersectionObserver((entries) => {
      this.visible = entries.some((entry) => entry.isIntersecting);
    });
    this.visibility.observe(this.$el);

    this.onViewportChange = () => {
      cancelAnimationFrame(this.viewportFrame);
      this.viewportFrame = requestAnimationFrame(() => this.placeBoxes());
    };
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('resize', this.onViewportChange);
    // What changes without any tool coming or going — a menu folded, a
    // component's state, a list growing —: followed while the panel is seen.
    this.framesTimer = window.setInterval(() => this.followPage(), FRAMES_REFRESH_MS);
  },

  beforeUnmount() {
    this.stopListening?.();
    window.clearTimeout(this.refreshTimer);
    this.stopCalls?.();
    this.visibility?.disconnect();
    this.stopPicking();
    cancelAnimationFrame(this.viewportFrame);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange);
    window.clearInterval(this.framesTimer);
    this.flashes.forEach((flash) => this.flashFrames.hide(flash.el));
  },

  watch: {
    // Narrowed otherwise: the reading as the agent would get it, read again.
    lensScope() {
      this.refreshPage();
    },

    lensIntent() {
      this.refreshPage();
    },

    visible() {
      this.refreshWhenSeen();
      this.placeBoxes();
    },

    framesShown() {
      this.placeBoxes();
    },

    hoveredAction() {
      this.placeBoxes();
    },

    selectedId(id) {
      this.componentRaw = false;
      this.$nextTick(() => {
        this.rowEls[id ?? '']?.scrollIntoView({ block: 'nearest' });
      });
    },
  },

  created() {
    // Each row of the list, by its id: brought into view as it is chosen.
    this.rowEls = {};
  },

  methods: {
    setRow(id, el) {
      if (el) {
        this.rowEls[id] = el;
      } else {
        delete this.rowEls[id];
      }
    },

    agentTools() {
      return this.app?.services?.agentTools ?? null;
    },

    // Read again once seen and the page settled: changes coming one after
    // another are one reading.
    refreshWhenSeen() {
      window.clearTimeout(this.refreshTimer);

      if (!this.visible || !this.stale) {
        return;
      }

      this.refreshTimer = window.setTimeout(() => {
        this.stale = false;
        this.refresh();
      }, REFRESH_SETTLE_MS);
    },

    async refresh() {
      // With what the server declares of each: a tool it does not is marked,
      // and offered to no agent.
      this.tools = (this.agentTools()?.definitions() ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
      this.selectedTool = this.selectedTool ?? this.tools[0]?.name ?? null;
      await this.refreshPage();
    },

    // Read again by hand too: a component's state changes without any tool
    // coming or going.
    async refreshPage() {
      const tools = this.agentTools();

      if (!tools) {
        return;
      }

      // The page's frame, as the agent is handed it with each message
      // (`pageOutline()`): page_outline reads a part only.
      this.inspection = tools.pageOutline?.() ?? null;
      this.scopes = tools.page().scopes();
      this.rows = this.readRows(tools.page());
      this.placeBoxes();
    },

    // The page read again as it stands: the tree when something of it
    // changed, the frames where the components are now.
    followPage() {
      const tools = this.agentTools();

      if (!tools || !this.visible) {
        return;
      }

      const rows = this.readRows(tools.page());

      if (JSON.stringify(rows) !== JSON.stringify(this.rows)) {
        this.rows = rows;
      }

      this.placeBoxes();
    },

    // Every component with a contract, nested by the nearest one holding it,
    // each with what the agent reads of it — nothing for one not shown.
    readRows(page) {
      const withContract = page.all().filter((component) => page.statusOf(component));
      const holder = new Map(withContract.map((component) => [component, page.ancestors(component).find((ancestor) => page.statusOf(ancestor)) ?? null]));
      const rows = [];

      const walk = (parent, depth) => {
        for (const component of withContract.filter((candidate) => holder.get(candidate) === parent)) {
          const status = page.statusOf(component);
          const described = status.exposed ? page.describe(component) : null;

          rows.push({
            id: page.idOf(component),
            depth,
            exposed: status.exposed,
            // Seen by the user now, as what holds it says: what is not, the
            // agent is not given — and how many this one hides.
            seen: page.isSeen(component),
            hides: page.hiddenUnder(component),
            type: status.type,
            // The part of the application it serves, its own or inherited.
            scope: page.scopeOf(component),
            label: described?.label ?? component.getAgentLabel?.() ?? null,
            description: described?.description ?? component.getAgentContract()?.description ?? null,
            state: described?.state ?? null,
            // Each with where the agent's hand goes to run it, and who said.
            actions: (described?.actions ?? []).map(({ execute, ...action }) => ({ ...action, hand: page.actionHandle(component, action.name).from })),
            path: page.path(component),
            ancestors: page.ancestors(component).filter((ancestor) => page.statusOf(ancestor)).map((ancestor) => page.idOf(ancestor)),
            view: component.view,
            agentComponent: described ? page.toPageComponent(component) : null,
          });
          walk(component, depth + 1);
        }
      };
      walk(null, 0);

      return rows;
    },

    // How long the reading the agent would be given is, in characters.
    inspectionSize() {
      return this.inspection ? JSON.stringify(this.inspection).length : 0;
    },

    // The log read again: each call as a line — when, what, with what, how
    // it ended, how long it took, who called it.
    readCalls() {
      this.flashCalls();
      this.calls = (this.agentTools()?.calls ?? []).map((call) => ({
        ...call,
        time: new Date(call.at).toLocaleTimeString(),
        said: this.callSaid(call.args),
        status: call.pending ? 'running' : call.error !== undefined ? 'error' : 'done',
        by: call.caller ? 'agent' : 'panel',
      }));
    },

    toggleFlash() {
      this.flashShown = !this.flashShown;
      localStorage.setItem(FLASH_KEY, this.flashShown ? '1' : '0');
    },

    // What each call touched, read from the log alone — no tool named, no
    // tool asked: the components its arguments name (`component`,
    // `components`, `ids`), framed while it runs — the agent's hand
    // travelling to it —; else, once it answered, what its answer lists
    // first (`components`, `outline`: components, regions). Faded once ended.
    flashCalls() {
      const calls = this.agentTools()?.calls ?? [];
      const fresh = calls.filter((call) => call.id > this.flashedCall);
      this.flashedCall = Math.max(this.flashedCall, ...calls.map((call) => call.id));

      if (this.flashShown) {
        for (const call of fresh) {
          this.flashTargets(call, this.namedIn(call.args), false);
        }
      }

      // Ended: first framed from the answer when nothing was framed as it ran;
      // then faded — the frames follow what they frame meanwhile.
      for (const call of calls.filter((candidate) => !candidate.pending && this.flashPending.has(candidate.id))) {
        this.flashPending.delete(call.id);

        if (!this.flashes.some((flash) => flash.call === call.id) && call.error === undefined) {
          this.flashTargets(call, this.listedIn(call.value), true);
        }

        this.flashes.filter((flash) => flash.call === call.id).forEach((flash) => this.flashFrames.fade(flash.el, FLASH_MS));
        this.flashes = this.flashes.filter((flash) => flash.call !== call.id);
      }
    },

    flashTargets(call, targets, ended) {
      const action = typeof call.args?.action === 'string' ? call.args.action : null;

      if (!ended) {
        this.flashPending.add(call.id);
      }

      targets.forEach((target) => {
        const el = this.flashElement(target, action);

        if (el) {
          this.flashFrames.show(el);
          this.flashes.push({ call: call.id, el });
        }
      });
    },

    // The components a call's arguments name.
    namedIn(args) {
      const ids = [args?.component, ...(Array.isArray(args?.components) ? args.components : []), ...(Array.isArray(args?.ids) ? args.ids : [])];

      return ids.filter((id) => typeof id === 'string' && id).map((id) => ({ id }));
    },

    // What an answer lists first: components by their id, regions by their
    // name and label.
    listedIn(value) {
      const nodes = Array.isArray(value) ? value : (value?.components ?? value?.outline ?? []);

      return (Array.isArray(nodes) ? nodes : [])
        .map((node) => (node?.zone ? { zone: node.zone, label: node.label ?? null } : { id: node?.id }))
        .filter((target) => target.zone || typeof target.id === 'string');
    },

    // A target's element: a region marked in the page, or a component — folded
    // to nothing, a side menu closed, the handle of the action run on it: the
    // button the agent's hand goes to.
    flashElement(target, action = null) {
      const seen = (el) => {
        const rect = el?.getBoundingClientRect();

        return rect && rect.width && rect.height ? el : null;
      };

      if (target.zone) {
        return seen([...document.querySelectorAll(`[data-agent-zone="${CSS.escape(target.zone)}"]`)]
          .find((el) => !target.label || el.getAttribute('data-agent-zone-label') === target.label));
      }

      const page = this.agentTools()?.page();
      const component = page?.get(target.id);

      return seen(component?.getAgentFrameElement?.() ?? component?.el)
        ?? (component && action ? seen(page.actionHandle(component, action).el) : null);
    },

    callSaid(args) {
      return Object.entries(args ?? {})
        .filter(([key]) => key !== 'label')
        .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
        .join(' · ')
        .slice(0, 160);
    },

    clearCalls() {
      this.agentTools()?.clearCalls();
      this.openedCall = null;
    },

    rowLabel(id) {
      const row = this.rows.find((candidate) => candidate.id === id);

      return row ? [row.type, row.label].filter(Boolean).join(' · ') : id;
    },

    select(id) {
      this.tab = 'page';
      this.selectedId = id;
    },

    // Where each component stands on the screen, while frames are shown.
    placeBoxes() {
      const tools = this.agentTools();

      if (!tools || !this.visible) {
        this.boxes = [];
        this.handle = null;

        return;
      }

      const page = tools.page();
      this.handle = this.placeHandle(page);

      if (!this.framesShown) {
        this.boxes = [];

        return;
      }

      const boxes = [];

      for (const component of page.all()) {
        const status = page.statusOf(component);
        // What holds it closed, it is not on the screen: no frame.
        const el = status && page.isSeen(component) ? (component.getAgentFrameElement?.() ?? component.el) : null;
        const rect = el?.getBoundingClientRect();

        if (!rect || !(rect.width || rect.height)) {
          continue;
        }

        const label = component.getAgentLabel?.();

        boxes.push({
          id: page.idOf(component),
          exposed: status.exposed,
          tag: label ? `${status.type} · ${label}` : status.type,
          // Against the window's top, its tag goes inside, to be read.
          tagInside: rect.top < TAG_HEIGHT_PX,
          style: { top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` },
        });
      }

      this.boxes = boxes;
    },

    // Where the agent's hand would go to run the action hovered in the panel.
    placeHandle(page) {
      const component = this.hoveredAction ? page.get(this.hoveredAction.id) : null;
      const rect = component ? page.actionHandle(component, this.hoveredAction.name).el?.getBoundingClientRect() : null;

      if (!rect || !(rect.width || rect.height)) {
        return null;
      }

      return { style: { top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` } };
    },

    // The picker: the next click on the page selects instead of pressing.
    togglePicking() {
      if (this.picking) {
        this.stopPicking();

        return;
      }

      this.picking = true;
      this.onPickMove = (event) => {
        const hovered = this.componentAt(event.target);
        this.hoveredId = hovered ? this.agentTools().page().idOf(hovered) : null;
      };
      this.onPickClick = (event) => {
        if (this.$el.contains(event.target)) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();
        const component = this.componentAt(event.target);
        if (component) {
          this.select(this.agentTools().page().idOf(component));
        }
        this.stopPicking();
      };
      this.onPickKey = (event) => {
        if (event.key === 'Escape') {
          this.stopPicking();
        }
      };
      document.addEventListener('mousemove', this.onPickMove, true);
      document.addEventListener('click', this.onPickClick, true);
      document.addEventListener('keydown', this.onPickKey, true);
    },

    stopPicking() {
      this.picking = false;
      this.hoveredId = null;
      document.removeEventListener('mousemove', this.onPickMove, true);
      document.removeEventListener('click', this.onPickClick, true);
      document.removeEventListener('keydown', this.onPickKey, true);
    },

    // The nearest component with a contract holding an element of the page.
    componentAt(target) {
      const tools = this.agentTools();
      const page = tools?.page();

      if (!page || !(target instanceof Element) || this.$el.contains(target)) {
        return null;
      }

      const byEl = new Map(page.all().filter((component) => page.statusOf(component)).map((component) => [component.el, component]));

      for (let el = target; el; el = el.parentElement) {
        if (byEl.has(el)) {
          return byEl.get(el);
        }
      }

      return null;
    },

    // An action's or a tool's arguments, as its schema lays them out.
    fieldsOf(schema) {
      const required = schema?.required ?? [];

      return Object.entries(schema?.properties ?? {}).map(([name, property]) => ({
        name,
        required: required.includes(name),
        description: property.description ?? null,
        kind: property.enum ? 'enum' : ['boolean', 'integer', 'number', 'array', 'string'].includes(property.type) ? property.type : 'json',
        options: property.enum ?? [],
      }));
    },

    formOf(key) {
      if (!this.forms[key]) {
        this.forms = { ...this.forms, [key]: {} };
      }

      return this.forms[key];
    },

    // What the form holds, as the schema takes it: a list split on commas,
    // a number read, JSON parsed where the schema says no more.
    argumentsOf(key, schema) {
      const form = this.formOf(key);
      const args = {};

      for (const field of this.fieldsOf(schema)) {
        const value = form[field.name];

        if (value === undefined || value === '' || value === null) {
          continue;
        }

        if (field.kind === 'boolean') {
          args[field.name] = Boolean(value);
        } else if (field.kind === 'integer' || field.kind === 'number') {
          args[field.name] = Number(value);
        } else if (field.kind === 'array') {
          args[field.name] = String(value).split(',').map((item) => item.trim()).filter(Boolean);
        } else if (field.kind === 'json') {
          args[field.name] = JSON.parse(value);
        } else {
          args[field.name] = value;
        }
      }

      return args;
    },

    async act(row, action) {
      const key = `${row.id}:${action.name}`;

      try {
        const value = await this.agentTools().call('act', { component: row.id, action: action.name, arguments: this.argumentsOf(key, action.inputSchema) });
        this.results = { ...this.results, [key]: { value: JSON.stringify(value ?? null, null, 2) } };
      } catch (error) {
        this.results = { ...this.results, [key]: { error: this.errorText(error) } };
      }

      await this.refreshPage();
    },

    async run(tool) {
      const key = `tool:${tool.name}`;

      try {
        const value = await this.agentTools().call(tool.name, this.argumentsOf(key, tool.inputSchema));
        this.results = { ...this.results, [key]: { value: JSON.stringify(value ?? null, null, 2) } };
      } catch (error) {
        this.results = { ...this.results, [key]: { error: this.errorText(error) } };
      }

      await this.refreshPage();
    },

    // What its annotations say of a tool — and, for a tool of the page,
    // that the server declares it nowhere: no agent is given it.
    hints(tool) {
      return [
        ...(tool.declared === false ? ['undeclared'] : []),
        ...Object.entries(tool.annotations ?? {})
          .filter(([name, value]) => name.endsWith('Hint') && value)
          .map(([name]) => name.replace(/Hint$/, '')),
      ];
    },

    // An error as the agent is answered it: a tool's own by its code and
    // its facts (AgentToolError), anything else by what it says.
    errorText(error) {
      return typeof error?.answer === 'function' ? JSON.stringify(error.answer(), null, 2) : error.message;
    },

    stateEntries(state) {
      return Object.entries(state ?? {}).map(([key, value]) => ({ key, value: typeof value === 'string' ? value : JSON.stringify(value) }));
    },

    async copy(text) {
      await navigator.clipboard?.writeText(text);
    },

    asJson(value) {
      return JSON.stringify(value, null, 2);
    },
  },
};
</script>
