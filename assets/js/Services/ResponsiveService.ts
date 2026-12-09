import AssetsService from './AssetsService';
import AppService from '../Class/AppService';
import EventsService from '../Services/EventsService';
import { EVENT } from '@wexample/js-helpers/Helper/Event';
import RenderNode from '../Class/RenderNode';
import AssetUsage from '../Class/AssetUsage';
import Page from "../Class/Page";
import { objectCallPrototypeMethodIfExists } from "@wexample/js-helpers/Helper/Object";

export class ResponsiveServiceEvents {
  public static RESPONSIVE_CHANGE_SIZE: string = 'responsive-change-size';
}

export type RenderNodeResponsiveType = {
  responsiveSizeCurrent?: string;
  responsiveSizePrevious?: string;
  responsiveDependsOnSize(): boolean;
  responsiveSupportsBreakpoint(letter: string): boolean;
  responsiveDetect(): string;
  responsiveBreakpointSupported(): object;
  responsiveSet(size: string, propagate: boolean): Promise<void>;
  responsiveUpdateClass(): void;
  responsiveUpdate(propagate: boolean): Promise<void>;
};

export default class ResponsiveService extends AppService {
  public static dependencies: typeof AppService[] = [AssetsService, EventsService];
  public static serviceName: string = 'responsive';

  registerHooks() {
    return {
      app: {
        async hookLoadLayoutRenderData() {
          window.addEventListener(
            EVENT.RESIZE,
            async () => await this.app.layout.responsiveUpdate(true)
          );
        },
      },

      renderNode: {
        async hookMounted(renderNode: RenderNode | any) {
          // Measured only when its size chooses something: reading a box
          // makes the browser lay the page out, and each node then marked
          // with its size makes the next reading lay it out again — seconds
          // on a page of a few hundred components.
          if (!renderNode.responsiveDependsOnSize()) {
            return;
          }

          await renderNode.responsiveUpdate(
            // Do not propagate as children might not be created.
            false
          );
        },
      },
    };
  }

  registerMethods(object: any, group: string) {
    const methods = {
      renderNode: {
        // Whether its size chooses something: the layout and the pages —
        // their displays, their class read by sheets —, or a node with sheets
        // or scripts of a size (`usages.responsive`). A node that has none
        // keeps the size it is told when the window is resized.
        responsiveDependsOnSize(): boolean {
          return this === this.app.layout || this instanceof Page || Object.values(this.renderData?.assets ?? {}).some(
            (assets: any) => Array.isArray(assets) && assets.some((asset) => asset?.usages?.responsive)
          );
        },

        responsiveSupportsBreakpoint(letter: string): boolean {
          return this.responsiveBreakpointSupported().hasOwnProperty(letter);
        },

        responsiveDetect() {
          const supported = this.responsiveBreakpointSupported();

          return Object.entries(supported).reduce(
            (prev, current) => {
              // Return the greater one.
              return current[1] > prev[1] ? current : prev;
            }
          )[0];
        },

        responsiveBreakpointSupported(): object {
          const supported = {};
          const width = this.getElWidth();

          Object.entries(this.app.layout.vars.displayBreakpoints).forEach(
            (entry) => {
              if (width >= entry[1]) {
                supported[entry[0]] = entry[1];
              }
            }
          );

          return supported;
        },

        async responsiveSet(size: string, propagate: boolean) {
          const changed = size !== this.responsiveSizeCurrent;

          if (changed) {
            this.responsiveSizePrevious = this.responsiveSizeCurrent;
            this.responsiveSizeCurrent = size;

            await this.assetsUpdate(AssetUsage.USAGE_RESPONSIVE);
          }

          // Set even when the size stays: a node mounted again keeps its size
          // but has a new element, which has no class yet.
          this.responsiveUpdateClass();

          if (changed) {
            this.app.services.events.trigger(
              ResponsiveServiceEvents.RESPONSIVE_CHANGE_SIZE,
              {
                renderNode: this,
                current: size,
                previous: this.responsiveSizePrevious,
              }
            );
          }

          if (propagate) {
            await this.forEachTreeChildRenderNode(
              async (renderNode: RenderNode | any) => {
                await renderNode.responsiveSet(size, propagate);
              }
            );
          }
        },

        responsiveUpdateClass() {
          // Unmounted while its stylesheets loaded: the class goes on the
          // element it is mounted with next.
          if (!this.el) {
            return;
          }

          // Remove all responsive class names.
          const classList = this.el.classList;

          classList.remove(`responsive-${this.responsiveSizePrevious}`);
          classList.add(`responsive-${this.responsiveSizeCurrent}`);
        },

        async responsiveUpdate(propagate: boolean) {
          await this.responsiveSet(this.responsiveDetect(), propagate);
        },
      },
    };

    if (object instanceof Page) {
      methods.renderNode = Object.assign(methods.renderNode, {
        responsiveDisplays: [],

        activateListeners(...args) {
          objectCallPrototypeMethodIfExists(this, 'activateListeners', args);
          this.onChangeResponsiveSizeProxy = this.onChangeResponsiveSize.bind(this);

          this.app.services.events.listen(
            ResponsiveServiceEvents.RESPONSIVE_CHANGE_SIZE,
            this.onChangeResponsiveSizeProxy
          );
        },

        deactivateListeners(...args) {
          objectCallPrototypeMethodIfExists(this, 'deactivateListeners', args);

          this.app.services.events.forget(
            ResponsiveServiceEvents.RESPONSIVE_CHANGE_SIZE,
            this.onChangeResponsiveSizeProxy
          );
        },

        async onChangeResponsiveSize(event) {
          if (event.detail.renderNode === this) {
            await this.updateCurrentResponsiveDisplay();
          }
        },

        async updateCurrentResponsiveDisplay(...args) {
          objectCallPrototypeMethodIfExists(this, 'updateCurrentResponsiveDisplay', args);

          const previous = this.responsiveSizePrevious;
          const current = this.responsiveSizeCurrent;
          const displays = this.responsiveDisplays;

          if (previous !== current) {
            if (displays[current] === undefined) {
              const display = this.app.getBundleClassDefinition(
                `${this.view}-${current}`,
                true
              );

              displays[current] = display ? new display(this) : null;

              if (displays[current]) {
                displays[current].init();
              }
            }

            if (displays[previous]) {
              await displays[previous].onResponsiveExit();
            }

            if (displays[current]) {
              await displays[current].onResponsiveEnter();
            }

            this.responsiveDisplayCurrent = displays[current];
          }
        }
      })
    }

    return methods;
  }
}
