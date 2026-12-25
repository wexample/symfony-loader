import AppService from '../Class/AppService';
import AssetsService from './AssetsService';
import ComponentsService from './ComponentsService';
import VueService from './VueService';
import RenderNode from '../Class/RenderNode';
import Component from '../Class/Component';
import type Page from '../Class/Page';

export default class ComponentLazyLoaderService extends AppService {
  public static serviceName = 'componentLazyLoader';
  public static dependencies: typeof AppService[] = [AssetsService];

  private observer: IntersectionObserver | null = null;
  // Tracks which render node owns each placeholder, set in observeRoot.
  private placeholderParents = new WeakMap<HTMLElement, RenderNode>();

  registerHooks() {
    return {
      app: {
        hookInit() {
          this.initObserver();
          this.observeRoot(document);
        },
      },
      page: {
        async hookInitPage(page: Page) {
          if (page.el) {
            this.observeRoot(page.el, page);
          }
        },
      },
    };
  }

  private initObserver(): void {
    if (typeof IntersectionObserver === 'undefined') return;

    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const el = entry.target as HTMLElement;
            this.observer?.unobserve(el);
            void this.loadFromElement(el);
          }
        }
      },
      { rootMargin: '50px' }
    );
  }

  observeRoot(root: Document | Element, parentRenderNode?: RenderNode): void {
    const selector = '[data-component-lazy-path]:not([data-component-lazy-observed])';
    // The root itself counts: a lazy body can be nothing but another placeholder.
    const placeholders = Array.from(root.querySelectorAll<HTMLElement>(selector));

    if (root instanceof HTMLElement && root.matches(selector)) {
      placeholders.unshift(root);
    }

    placeholders
      .forEach((el) => {
        el.setAttribute('data-component-lazy-observed', '1');
        if (parentRenderNode) {
          this.placeholderParents.set(el, parentRenderNode);
        }

        const trigger = el.dataset.componentLazyTrigger;
        if (trigger) {
          const triggerEl = document.querySelector<HTMLElement>(trigger);
          if (triggerEl) {
            const handler = () => {
              triggerEl.removeEventListener('click', handler);
              void this.loadFromElement(el).then(() => triggerEl.click());
            };
            triggerEl.addEventListener('click', handler);
          }
        } else if (this.observer) {
          this.observer.observe(el);
        }
      });
  }

  // The path, the props and the signature are sent as the page wrote them
  // (component_lazy()): the server draws what a page signed, nothing else.
  async load(
    path: string,
    props: string = '',
    signature: string = '',
    placeholder?: HTMLElement,
    parentRenderNode?: RenderNode,
  ): Promise<void> {
    const url = new URL('/_system/component/render', window.location.origin);
    url.searchParams.set('path', path);
    url.searchParams.set('signature', signature);

    if (props) {
      url.searchParams.set('props', props);
    }

    const response = await fetch(url.toString());
    const data = await response.json();

    if (!data.ok) return;

    const assetsService = this.app.services.assets as AssetsService;
    const allAssets = this.collectAllAssets(data);
    const registered = assetsService.registerAssetsInCollection(allAssets);
    await assetsService.appendAssets(registered, AssetsService.createEmptyAssetsCollection());

    let inserted: Element[] = [];

    if (placeholder && data.body) {
      // Add cssClassName so attachHtmlElements can locate this placeholder via querySelector.
      // Insert body before (not replacing) — placeholder stays in DOM during init,
      // then attachHtmlElements removes it naturally as part of the mount lifecycle.
      placeholder.classList.add(data.cssClassName);
      const tmp = document.createElement('div');
      tmp.innerHTML = data.body;
      inserted = Array.from(tmp.children);
      placeholder.before(...Array.from(tmp.childNodes));
    }

    if (data.vueTemplates && this.app.services.vue) {
      (this.app.services.vue as VueService).addTemplatesHtml(data.vueTemplates);
    }

    if (data.vueContracts && this.app.services.vue) {
      (this.app.services.vue as VueService).addContracts(data.vueContracts);
    }

    let owner: RenderNode | undefined = parentRenderNode;

    // Only a component with a script has a class to build; the others are done
    // once their markup is in place and their stylesheet loaded.
    if (data.view && data.clientSide !== false && parentRenderNode) {
      const componentsService = this.app.services.components as ComponentsService;
      const component = await componentsService.createRenderNode(
        parentRenderNode.renderRequestId,
        data.view,
        data,
        parentRenderNode,
      );

      if (component) {
        await component.mountTree();
        await component.setNewTreeRenderNodeReady();
        parentRenderNode.components.push(component as Component);
        owner = component;
      }
    } else if (placeholder && data.body) {
      // No mount to take the placeholder away: its body stands in its place.
      placeholder.remove();
    }

    // The two scans at start-up have already run: a placeholder arriving inside
    // a lazy body — a lazy tab in the lazy develop toolbar — is seen here or
    // never. It hangs from the component that just brought it.
    for (const el of inserted) {
      if (el.isConnected) {
        this.observeRoot(el, owner);
      }
    }
  }

  private collectAllAssets(data: any): { css: any[]; js: any[] } {
    const assets = {
      css: [...(data.assets?.css ?? [])],
      js: [...(data.assets?.js ?? [])],
    };

    for (const sub of data.components ?? []) {
      const subAssets = this.collectAllAssets(sub);
      assets.css.push(...subAssets.css);
      assets.js.push(...subAssets.js);
    }

    return assets;
  }

  private async loadFromElement(el: HTMLElement): Promise<void> {
    const path = el.dataset.componentLazyPath ?? '';
    if (!path) return;

    const parentRenderNode = this.placeholderParents.get(el)
      ?? (this.app as any).layout;

    await this.load(
      path,
      el.dataset.componentLazyProps ?? '',
      el.dataset.componentLazySignature ?? '',
      el,
      parentRenderNode,
    );
  }
}
