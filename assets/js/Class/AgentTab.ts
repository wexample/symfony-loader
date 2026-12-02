// The browser tab this page stands in, by an id of its own — what an agent
// conversation names as the tab it acts in, its calls run there alone.
//
// Kept in the tab's session (sessionStorage): it holds across the pages the
// tab goes through — an agent that navigates stays in the tab it acts in —
// and differs from any other tab's. A duplicated tab copies the session, id
// and all: the page asks the tabs of the site, on a channel they share,
// whether another one holds its id, and takes a new one when one answers.
export default class AgentTab {
  private static readonly KEY: string = 'wexample-agent-tab';

  private static readonly CHANNEL: string = 'wexample-agent-tabs';

  // How long a page waits for another to say it holds the same id.
  private static readonly ASK_MS: number = 1000;

  public id: string;

  private asking: boolean = false;

  constructor() {
    this.id = window.sessionStorage.getItem(AgentTab.KEY) ?? this.renew();

    if (typeof BroadcastChannel === 'undefined') {
      return;
    }

    const channel = new BroadcastChannel(AgentTab.CHANNEL);

    channel.onmessage = ({ data }) => {
      if (data?.ask === this.id) {
        channel.postMessage({ have: this.id });
      } else if (data?.have === this.id && this.asking) {
        this.asking = false;
        this.renew();
      }
    };

    this.asking = true;
    channel.postMessage({ ask: this.id });
    window.setTimeout(() => {
      this.asking = false;
    }, AgentTab.ASK_MS);
  }

  // A new id, kept for the tab. Drawn from the browser's random source —
  // `randomUUID` wants a secure page, which a local one served over http is not.
  private renew(): string {
    const bytes = window.crypto.getRandomValues(new Uint8Array(16));

    this.id = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    window.sessionStorage.setItem(AgentTab.KEY, this.id);

    return this.id;
  }
}
