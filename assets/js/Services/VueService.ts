import { createApp, Plugin } from "vue";
import AppService from '../Class/AppService';
import MixinsAppService from '../Class/MixinsAppService';
import LayoutInterface from '../Interfaces/RenderData/LayoutInterface';
import { domAppendInnerHtml } from '@wexample/js-helpers/Helper/Dom';
import Component from '../Class/Component';
import App from '../Class/App';
import ComponentInterface from '../Interfaces/RenderData/ComponentInterface';
import { stringBuildIdentifier, stringToKebab } from '@wexample/js-helpers/Helper/String';
import { objectDeepAssign } from "@wexample/js-helpers/Helper/Object";
import ErrorService from './ErrorService';
import InvariantViolationError from '../Errors/InvariantViolationError';
import VueAgentComponent from '../Class/VueAgentComponent';
import { EVENT_AGENT, type AgentUserEventDetail } from '../Class/AgentUserEvents';
import type { AgentContractInterface } from '../Interfaces/AgentComponentInterface';

export default class VueService extends AppService {
  public static readonly CLASS_NAME_PREFIX: string = 'vue:';

  public static dependencies: typeof AppService[] = [ErrorService];
  protected componentRegistered: { [key: string]: object } = {};
  protected elTemplates: HTMLElement;
  public vueRenderDataCache: { [key: string]: ComponentInterface } = {};
  public static serviceName: string = 'vue';
  public globalConfig: object = {}
  public store: Plugin | null = null;

  protected globalMixin: object = {
    props: {
      app: {
        default: null,
      },
      // Whether an agent is shown this vue: as a component's `agent` option
      // (VueAgentComponent). Unsaid, the vue follows what holds it.
      agent: {
        default: undefined,
      },
      // The view whose contract this vue takes, in place of its own view's —
      // a component's `agent_contract`: a board is the scenario's editor
      // here, a pipeline's there, each said by a contract extending the
      // board's. A file on the server, handed with the page: no text an
      // agent is told is written where a vue is drawn.
      agentContract: {
        default: undefined,
      },
    },

    methods: {
      // Says the user did something to this vue, for the agent to read at
      // its next turn — as RenderNode.logAgentEvent() says it of a component.
      logAgentEvent(summary: string, options: { key?: string; detail?: Record<string, any> } = {}): void {
        const component = this.agentComponent;
        const detail: AgentUserEventDetail = {
          summary,
          kind: 'component',
          key: `${component?.id ?? this.$.uid}:${options.key ?? summary}`,
          component: { type: component?.getAgentContract()?.type, label: component?.getAgentLabel() ?? this.getAgentLabel?.() },
          ...(options.detail ? { detail: options.detail } : {}),
        };

        (this.$el instanceof Element ? this.$el : document).dispatchEvent(new CustomEvent(EVENT_AGENT, { bubbles: true, detail }));
      },
    },

    // A vue drawn from a view that has a contract is a component of the page to
    // the agent tools, from the moment it stands to the moment it goes.
    mounted() {
      const found = this.app?.services?.vue?.contractFor(this);

      if (found && this.app.services.agentTools) {
        this.agentComponent = new VueAgentComponent(this, found.view, found.contract);
        this.app.services.agentTools.registerComponent(this.agentComponent);
      }
    },

    beforeUnmount() {
      if (this.agentComponent) {
        this.app.services.agentTools?.unregisterComponent(this.agentComponent);
        this.agentComponent = null;
      }
    },

    async updated() {
      if (this !== this.$root) {
        return;
      }

      const rootComponent = this.rootComponent ?? this.$root?.rootComponent;
      if (!rootComponent || typeof rootComponent.forEachTreeRenderNode !== 'function') {
        return;
      }

      await rootComponent.forEachTreeRenderNode((renderNode) => {
        renderNode.updateMounting();
      });
    },
  };

  public renderedTemplates: { [key: string]: boolean } = {};

  // What an agent is told of each vue, by view, as the pages handed it over
  // — and by the id of the view's template, which is what a vue imported by
  // another rather than registered by name still carries.
  public contracts: { [view: string]: AgentContractInterface } = {};

  private contractsByTemplate: { [templateId: string]: { view: string; contract: AgentContractInterface } } = {};

  constructor(app: App, globalConfig: object = {}) {
    super(app);

    this.globalConfig = objectDeepAssign(
      {},
      {
        compilerOptions: {
          delimiters: ['[[', ']]'],
        },
      },
      globalConfig
    );
    this.globalConfig['globalProperties'] = this.globalConfig['globalProperties'] ? this.globalConfig['globalProperties']: {};
    this.globalConfig['globalProperties']['app'] = app;
    (this.globalMixin as any).props.app.default = () => app;

    this.elTemplates = document.getElementById('vue-templates');
  }

  registerHooks(): { app?: {}; page?: {} } {
    return {
      app: {
        hookInit(registry) {
          // Wait for vue to be loaded.
          if (
            registry.assets === MixinsAppService.LOAD_STATUS_COMPLETE &&
            registry.pages === MixinsAppService.LOAD_STATUS_COMPLETE
          ) {
            this.app.services.mixins.applyMethods(this.globalMixin, 'vue');

            return;
          }
          return MixinsAppService.LOAD_STATUS_WAIT;
        },

        hookLoadLayoutRenderData(renderData: LayoutInterface) {
          this.app.services.vue.addTemplatesHtml(renderData.vueTemplates);
          this.app.services.vue.addContracts(renderData.vueContracts);
        },
      },
    };
  }

  registerMethods() {
    const app = this.app;

    return {
      vue: {
        props: {
          app: {
            default: () => {
              return app;
            },
          },
        },
      },
    };
  }

  createApp(rootComponent: Record<string, any>, props: Record<string, unknown> = {}) {
    const vueApp = createApp(
      rootComponent,
      props,
    );

    objectDeepAssign(
      vueApp.config,
      this.globalConfig);

    this.captureVueFailures(vueApp);

    vueApp.mixin(this.globalMixin as any);

    const globalMixin = this.globalMixin as any;
    objectDeepAssign(
      vueApp.config.globalProperties as any,
      globalMixin.methods || {}
    );

    if (this.store) {
      vueApp.use(this.store);
    }

    if (rootComponent.vueAppInit) {
      rootComponent.vueAppInit(vueApp)
    }

    this.registerComponentsRecursively(vueApp, this.componentRegistered);

    return vueApp;
  }

  // Vue turns what throws inside a hook or an event handler into a console line
  // and keeps going, so a broken component looks like a component that does
  // nothing. Routed here, the failure comes out as the payload every other error
  // of the app produces, naming the view it died in and the hook it died under.
  protected captureVueFailures(vueApp: ReturnType<typeof createApp>) {
    vueApp.config.errorHandler = (error: unknown, instance: any, hook: string) => {
      this.app.services.error?.capture(error, {
        context: {
          source: 'vue.error-handler',
          details: {
            view: this.describeVueInstance(instance),
            hook,
          },
        },
      });
    };

    vueApp.config.warnHandler = (message: string, instance: any, trace: string) => {
      this.app.services.error?.capture(message, {
        severity: 'warning',
        context: {
          source: 'vue.warn-handler',
          details: {
            view: this.describeVueInstance(instance),
            trace,
          },
        },
      });
    };
  }

  // Read through $props: reading `viewPath` on the proxy of a component that
  // has no such prop — one a parent imports itself — raises a warning of its
  // own from inside the handler, which then replaces the one being reported.
  protected describeVueInstance(instance: any): string | null {
    return instance?.$props?.viewPath ?? instance?.$options?.__name ?? null;
  }

  inherit(vueComponent: Record<string, any>, rootComponent: Component) {
    let componentsFinal = vueComponent.components || {};
    let extend: Record<string, any> = {components: {}};

    if (vueComponent.extends) {
      extend = this.inherit(vueComponent.extends, rootComponent);
    }

    let componentsStrings = {
      ...extend.components,
      ...componentsFinal,
    };

    // Convert initial strings to initialized component.
    Object.entries(componentsStrings).forEach((data) => {
      // Prevent to initialize already converted object.
      if (typeof data[1] === 'string') {
        vueComponent.components[data[0]] = this.initComponent(
          data[1],
          rootComponent
        );
      }
    });

    return vueComponent;
  }

  registerComponentsRecursively(vueApp: ReturnType<typeof createApp>, componentObj: Record<string, unknown>) {
    for (const [name, value] of Object.entries(componentObj)) {
      const kebabName = stringToKebab(name);
      if (!vueApp.component(kebabName)) {
        vueApp.component(kebabName, value);
      }

      if ((value as any).components) {
        this.registerComponentsRecursively(vueApp, (value as any).components);
      }
    }
  }

  createVueAppForComponent(component: Component) {
    return this.createApp(
      this.initComponent(
        component.renderData.options.name,
        component
      ),
      {
        ...component.renderData.options.props,
        // Given to each app, not left to the defaults: the definition is
        // registered once, with the node of its first render as default, and
        // a vue rendered again would talk to a node already destroyed.
        rootComponent: component,
        translations: component.translations,
        // A component declaring `app` itself — required, as the data table
        // does — overrides the global mixin's default: it only gets one when
        // the app is handed over as any other prop.
        app: this.app,
      });
  }

  initComponent(view: string, rootComponent: Component): object {
    const vueName = stringBuildIdentifier(view);

    if (!this.componentRegistered[vueName]) {
      const domId = 'vue-template-' + vueName;
      // Registered apart from a component class of the same name: one
      // directory holds both, and the registry would keep whichever loaded
      // first.
      const vueClassDefinition = this.app.getBundleClassDefinition(
        VueService.CLASS_NAME_PREFIX + view
      ) as any;

      if (!vueClassDefinition) {
        this.app.services.error?.capture('Missing vue definition for component.', {
          severity: 'error',
          context: {
            source: 'vue.init-component',
            details: {
              view,
            },
          },
        });
      } else {
        vueClassDefinition.template = document.getElementById(domId);

        vueClassDefinition.props = {
          ...vueClassDefinition.props,
          ...{
            rootComponent: {
              type: Object,
              default: rootComponent,
            },
            translations: {
              type: Object,
              default: rootComponent.translations,
            },
            viewPath: {
              type: String,
              default: view,
            },
          },
        };

        vueClassDefinition.mixins = (vueClassDefinition.mixins || []).concat([
          this.globalMixin,
        ]);

        if (!vueClassDefinition.template) {
          throw new InvariantViolationError({
            message: `Unable to load vue component as template item ${domId} has not been found.`,
            code: 'ERR_VUE_TEMPLATE_MISSING',
            context: {
              view,
              domId,
            },
          });
        }

        this.componentRegistered[vueName] = vueClassDefinition;

        this.inherit(vueClassDefinition, rootComponent);
      }
    }

    return this.componentRegistered[vueName];
  }

  addContracts(contracts?: { [view: string]: AgentContractInterface }) {
    for (const [view, contract] of Object.entries(contracts ?? {})) {
      this.contracts[view] = contract;
      this.contractsByTemplate[`#vue-template-${stringBuildIdentifier(view)}`] = { view, contract };
    }
  }

  // The contract of the view a vue is drawn from, with that view: by its
  // `viewPath` when it was registered by name, by its template otherwise.
  contractFor(instance: any): { view: string; contract: AgentContractInterface } | null {
    // The one it was told to take, where it is drawn.
    const named = instance.$props?.agentContract;

    if (named && this.contracts[named]) {
      return { view: named, contract: this.contracts[named] };
    }

    // Its own template before the view it was registered by: a vue extending
    // another — a picker extending the search — inherits its `viewPath`, and
    // its template is what says what it is.
    const template = instance.$options?.template;
    const byTemplate = typeof template === 'string' ? this.contractsByTemplate[template] ?? null : null;

    if (byTemplate) {
      return byTemplate;
    }

    const viewPath = instance.$props?.viewPath;

    return viewPath && this.contracts[viewPath] ? { view: viewPath, contract: this.contracts[viewPath] } : null;
  }

  addTemplatesHtml(renderedTemplates: string[]) {
    let elContainer = this.elTemplates;

    for (let name in renderedTemplates) {
      if (!this.renderedTemplates[name]) {
        domAppendInnerHtml(elContainer, renderedTemplates[name]);
        this.renderedTemplates[name] = true;
      }
    }
  }
}
