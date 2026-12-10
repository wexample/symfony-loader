import Component from '../js/Class/Component';

const HEIGHT_VAR = '--develop-toolbar-height';
const WIDTH_VAR = '--develop-toolbar-width';

// Where the bar stands, kept from one page to the next, with its size there.
const DOCK_KEY = 'develop-toolbar:dock';
const DOCKS = ['bottom', 'right', 'floating'] as const;
type Dock = typeof DOCKS[number];

export default class DevelopToolbar extends Component {
  private activeTab: string = 'assets';

  private dock: Dock = 'bottom';

  async activateListeners() {
    super.activateListeners();

    this.el.querySelectorAll<HTMLElement>('[data-tab]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        this.switchTab(el.dataset.tab);
      });
    });

    this.el.querySelector('[data-symfony-toolbar-toggle]')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.toggleSymfonyToolbar();
    });

    this.el.querySelectorAll<HTMLElement>('[data-develop-dock]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        this.setDock(el.dataset.developDock as Dock);
      });
    });

    this.initResize();
    this.initMove();
    this.initHeightObserver();
    this.setDock(this.readDock().dock, false);
  }

  // Where the bar was left, and its size in each place.
  private readDock(): { dock: Dock; sizes: Record<string, Record<string, number>> } {
    try {
      const saved = JSON.parse(localStorage.getItem(DOCK_KEY) ?? '{}');

      return {
        dock: DOCKS.includes(saved.dock) ? saved.dock : 'bottom',
        sizes: saved.sizes ?? {},
      };
    } catch {
      return { dock: 'bottom', sizes: {} };
    }
  }

  // Its size and place as they are on the screen, kept for the place it
  // stands in: read, never written back — the bar keeps what it has.
  private saveDock(): void {
    const saved = this.readDock();
    const rect = this.el.getBoundingClientRect();

    saved.dock = this.dock;

    if (rect.width) {
      saved.sizes[this.dock] = {
        bottom: { height: rect.height },
        right: { width: rect.width },
        floating: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      }[this.dock];
    }

    localStorage.setItem(DOCK_KEY, JSON.stringify(saved));
  }

  // The bar moved to a place: its size there as it was left, the page told
  // how much of it the bar takes (HEIGHT_VAR, WIDTH_VAR).
  private setDock(dock: Dock, save: boolean = true): void {
    const sizes = this.readDock().sizes[dock] ?? {};

    this.dock = dock;
    DOCKS.forEach((candidate) => this.el.classList.toggle(`develop-toolbar--dock-${candidate}`, candidate === dock));
    this.el.querySelectorAll<HTMLElement>('[data-develop-dock]').forEach((el) => {
      el.classList.toggle('develop-toolbar__dock--active', el.dataset.developDock === dock);
    });

    this.el.style.height = dock === 'right' ? '' : (sizes.height ? `${sizes.height}px` : '');
    this.el.style.width = dock === 'bottom' ? '' : (sizes.width ? `${sizes.width}px` : '');
    // Where it was left, kept in the window as dragging keeps it: left on a
    // larger screen, or zoomed out, it would open out of sight.
    this.el.style.left = dock === 'floating' && sizes.left !== undefined ? `${Math.max(0, Math.min(window.innerWidth - 80, sizes.left))}px` : '';
    this.el.style.top = dock === 'floating' && sizes.top !== undefined ? `${Math.max(0, Math.min(window.innerHeight - 40, sizes.top))}px` : '';

    this.updateTaken();

    if (save) {
      this.saveDock();
    }
  }

  // Floating, the bar is moved by its tabs' bar — not by a tab or a button.
  private initMove() {
    const bar = this.el.querySelector<HTMLElement>('.develop-toolbar__tabs-bar');

    bar?.addEventListener('mousedown', (e) => {
      if (this.dock !== 'floating' || (e.target as Element).closest('a, button')) {
        return;
      }

      e.preventDefault();
      const rect = this.el.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const offsetY = e.clientY - rect.top;

      const onMove = (e: MouseEvent) => {
        this.el.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, e.clientX - offsetX))}px`;
        this.el.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, e.clientY - offsetY))}px`;
      };

      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        this.saveDock();
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  private toggleSymfonyToolbar() {
    document.querySelector('.sf-toolbar')?.classList.toggle('sf-toolbar--visible');
  }

  private initResize() {
    const handle = this.el.querySelector<HTMLElement>('.develop-toolbar__resize-handle');
    if (!handle) return;

    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const startHeight = this.el.offsetHeight;
      const startWidth = this.el.offsetWidth;

      // Along the bottom, its top edge sets its height; along the right,
      // its left edge its width.
      const onMove = (e: MouseEvent) => {
        if (this.dock === 'right') {
          this.el.style.width = `${Math.max(240, startWidth - (e.clientX - startX))}px`;
        } else {
          this.el.style.height = `${Math.max(80, startHeight - (e.clientY - startY))}px`;
        }
        this.updateTaken();
      };

      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        this.saveDock();
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  // Its size followed — opened, closed, resized by its corner when floating.
  private initHeightObserver() {
    let saving: number | null = null;

    new ResizeObserver(() => {
      this.updateTaken();

      // Sized by its corner while floating: kept once it settles.
      if (this.dock === 'floating') {
        window.clearTimeout(saving);
        saving = window.setTimeout(() => this.saveDock(), 300);
      }
    }).observe(this.el);
  }

  // What the bar takes of the window: its height along the bottom, its
  // width along the right, nothing floating — over the page, not beside it.
  private updateTaken() {
    const shown = this.el.offsetWidth > 0;

    document.documentElement.style.setProperty(HEIGHT_VAR, `${shown && this.dock === 'bottom' ? this.el.offsetHeight : 0}px`);
    document.documentElement.style.setProperty(WIDTH_VAR, `${shown && this.dock === 'right' ? this.el.offsetWidth : 0}px`);
  }

  private async switchTab(tab: string) {
    this.activeTab = tab;

    this.el.querySelectorAll('[data-tab]').forEach((el: HTMLElement) => {
      el.classList.toggle('tabs--item--active', el.dataset.tab === tab);
    });

    this.el.querySelectorAll('[data-tab-panel]').forEach((el: HTMLElement) => {
      el.classList.toggle('develop-toolbar__mount--hidden', el.dataset.tabPanel !== tab);
    });
  }
}
