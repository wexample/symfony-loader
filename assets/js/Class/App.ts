import Page from './Page';
import { renderDataExpand } from '../Helper/RenderDataHelper';

import AppService from './AppService';
import AssetsService from '../Services/AssetsService';
import ApiService from '../Services/ApiService';
import LayoutsService from '../Services/LayoutsService';
import MixinsService from '../Services/MixinsService';
import OverlayService from '../Services/OverlayService';
import PagesService from '../Services/PagesService';
import RoutingService from '../Services/RoutingService';
import EntityService from '../Services/EntityService';
import ErrorService from '../Services/ErrorService';
import ComponentLazyLoaderService from '../Services/ComponentLazyLoaderService';
import DevelopToolbarService from '../Services/DevelopToolbarService';
import AgentToolsService from '../Services/AgentToolsService';
import PollingService from '../Services/PollingService';
import MissingServiceError from '../Errors/MissingServiceError';
import RenderDataInterface from '../Interfaces/RenderData/RenderDataInterface';
import LayoutInitial from './LayoutInitial';
import LayoutInterface from '../Interfaces/RenderData/LayoutInterface';
import AsyncConstructor from './AsyncConstructor';
import ServicesRegistryInterface from '../Interfaces/ServicesRegistryInterface';
import AssetsCollectionInterface from "../Interfaces/AssetsCollectionInterface";
import { arrayUnique } from "@wexample/js-helpers/Helper/Array";
import ElementListenersMixin, { type ElementListenersType } from "../Class/Mixins/ElementListenersMixin";

interface AppRegistryInterface {
  bundles: {
    classes: {}
  };
  layoutRenderData: LayoutInterface;
  assetsRegistry: AssetsCollectionInterface;
}

// Methods grafted at runtime by ElementListenersMixin.apply(this).
interface App extends ElementListenersType {
}

class App extends AsyncConstructor {
  public hasCoreLoaded: boolean = false;
  public layout: LayoutInitial = null;
  public lib: object = {};
  public services: ServicesRegistryInterface = {};
  public registry = {} as AppRegistryInterface;

  constructor(
    readyCallback?: any | Function,
    globalName: string = 'app'
  ) {
    super();

    window[globalName] = this;

    ElementListenersMixin.apply(this);

    // Allow callback as object definition.
    if (typeof readyCallback === 'object') {
      Object.assign(this, readyCallback);
      // Allow object.readyCallback property.
      readyCallback = readyCallback.readyCallback || readyCallback;
    }

    let doc = window.document;

    let run = async () => {
      // Allow children to perform setup before main boot sequence.
      await this.beforeReady();

      const registry = this.registry = window['appRegistry'] as AppRegistryInterface;
      // Sent compact: put back whole before anything reads it.
      renderDataExpand(registry.layoutRenderData);
      // Save layout class definition to allow loading it as a normal render node definition.
      registry.bundles.classes[registry.layoutRenderData.view] = LayoutInitial;

      this.layout = (await this.services.layouts.createRenderNode(
        registry.layoutRenderData.renderRequestId,
        registry.layoutRenderData.view,
        registry.layoutRenderData
      )) as LayoutInitial;

      // The main functionalities are ready,
      // but first data has not been loaded.
      this.hasCoreLoaded = true;

      // Every core properties has been set,
      // block any try to add extra property.
      this.seal();

      await this.loadLayoutRenderData(this.layout.renderData);

      // Activate layout listeners.
      this.activateElListeners();

      // Display page content.
      this.layout.el.classList.remove('layout-loading');

      // Execute ready callbacks.
      await this.readyComplete();

      // Activate every new render node.
      await this.layout.setNewTreeRenderNodeReady();

      readyCallback && (await readyCallback());
    };

    // Parsed is not enough: the page's scripts are deferred, and they run while
    // the document already says `interactive` — this one first, the classes of
    // the components after it, between which the browser may run anything. So
    // the app waits for DOMContentLoaded, which comes once they have all run;
    // `load`, for a script added after it, when the document no longer emits
    // it. Already complete, nothing is left to wait for.
    let started = false;
    const start = () => {
      if (!started) {
        started = true;
        this.async(run);
      }
    };

    if (doc.readyState === 'complete') {
      start();
    } else {
      doc.addEventListener('DOMContentLoaded', start, { once: true });
      window.addEventListener('load', start, { once: true });
    }
  }

  // Hook for children: executed after DOM is ready but before seal().
  protected async beforeReady(): Promise<void> {
    await this.loadAndInitServices(this.getServices());
  }

  async loadLayoutRenderData(renderData: RenderDataInterface): Promise<any> {
    // These elements can't be mounted during regular mount pass.
    this.layout.attachCoreHtmlElements();

    await this.services.mixins.invokeUntilComplete(
      'hookLoadLayoutRenderData',
      'app',
      [renderData]
    );

    // Pass through the whole tree to find unmounted nodes.
    await this.layout.mountTree();
  }

  getClassPage() {
    return Page;
  }

  getServices(): (typeof AppService | [typeof AppService, any[]])[] {
    return [
      ApiService,
      AssetsService,
      LayoutsService,
      MixinsService,
      OverlayService,
      PagesService,
      RoutingService,
      EntityService,
      ErrorService,
      ComponentLazyLoaderService,
      DevelopToolbarService,
      AgentToolsService,
      // What a page reads again on a clock, where it chose to poll.
      PollingService,
    ];
  }

  loadServices(services: (typeof AppService | [typeof AppService, any[]])[]): AppService[] {
    services = this.getServicesAndDependencies(services);
    let instances = [];

    services.forEach((service: (typeof AppService | [typeof AppService, any[]])) => {
      let serviceClass
      let serviceArgs: any[] = [];

      if (Array.isArray(service)) {
        serviceClass = service[0];
        serviceArgs = service[1];
      } else {
        serviceClass = service;
      }

      let name = serviceClass.serviceName;
      const current = this.services[name];

      // First registration wins, with one exception: a service extending the
      // one already there is a specialisation of it and takes its place. It is
      // how an application swaps a service of the loader for the one its design
      // system ships — the base arrives first, through super.getServices() or
      // as somebody's dependency, and would otherwise be the one that stayed.
      if (current && !(serviceClass.prototype instanceof (current.constructor as any))) {
        return;
      }

      this.services[name] = new serviceClass(this, ...serviceArgs);
      instances.push(this.services[name]);
    });

    return instances;
  }

  async loadAndInitServices(
    services: (typeof AppService | [typeof AppService, any[]])[]
  ): Promise<any> {
    let loadedServices = this.loadServices(services);

    // Init mixins.
    return this.services.mixins.invokeUntilComplete(
      'hookInit',
      'app',
      [],
      undefined,
      loadedServices
    );
  }

  getServicesAndDependencies(
    services: (typeof AppService | [typeof AppService, any[]])[]
  ): (typeof AppService | [typeof AppService, any[]])[] {

    services.forEach((serviceDef: typeof AppService | [typeof AppService, any[]]) => {
      let serviceClass: typeof AppService;

      if (Array.isArray(serviceDef)) {
        serviceClass = serviceDef[0];
      } else {
        serviceClass = serviceDef;
      }

      if (serviceClass.dependencies) {
        services = [
          ...services,
          ...this.getServicesAndDependencies(serviceClass.dependencies),
        ];
      }
    });

    return arrayUnique(services) as (typeof AppService | [typeof AppService, any[]])[];
  }

  /**
   * @param classRegistryName
   * @param bundled
   */
  getBundleClassDefinition(
    classRegistryName: string,
    bundled: boolean = false
  ): object | null {
    let bundle = this.registry.bundles.classes[classRegistryName];

    if (bundled) {
      return bundle ? bundle : null;
    }

    return bundle;
  }

  createApiClient(): any {
    return null;
  }

  getService(name: string | object): AppService {
    name = (typeof name === 'string' ? name : (name as any).serviceName) as string

    if (!this.services[name]) {
      throw new MissingServiceError(name);
    }
    return this.services[name];
  }

  getServiceOrFail(name: string | object): AppService {
    const serviceName = (typeof name === 'string' ? name : (name as any).serviceName) as string;
    const service = this.services[serviceName];

    if (!service) {
      throw new MissingServiceError(serviceName);
    }

    return service;
  }

  addLib(name: string, object: any) {
    this.lib[name] = object;
  }

  addLibraries(libraries) {
    // Initialize preexisting libs.
    Object.entries(libraries).forEach((data) => {
      this.addLib(data[0], data[1]);
    });
  }

  onTriggerError(_payload: unknown): void {
    // To override in concrete apps.
  }

  // Called when a collapsible menu panel changes state.
  // menuId matches data-menu-id on the panel element.
  onMenuStateChange(menuId: string, open: boolean): void {
    this.persistUiState(`ui.layout.menu.${menuId}`, open);
  }

  // Persists a UI state key/value pair server-side, as a preference
  // (symfony-preference): where it is kept — a cookie, the session, or the
  // database per user or for everybody — is the server's choice, never the
  // client's.
  persistUiState(key: string, value: unknown): void {
    this.persistUiStates({ [key]: value });
  }

  // Several keys in one request — a theme setting its axes together —, the
  // request kept alive by the browser if the page is left before it is
  // answered, so a choice made just before following a link is not lost.
  // One after the other all the same: each request reads what is kept — a
  // cookie, the session —, adds its keys and writes it back whole, so two
  // sent together lose one of the two.
  persistUiStates(values: Record<string, unknown>): void {
    this.uiStateQueue = this.uiStateQueue
      .then(() => fetch('/_api/preference/set', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values }),
        keepalive: true,
      }))
      .catch(() => undefined);
  }

  private uiStateQueue: Promise<unknown> = Promise.resolve();
}

export default App;
