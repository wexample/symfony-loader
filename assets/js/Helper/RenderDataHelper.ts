// A layout's render data as the server sends it, compact (RenderDataCompactHelper):
// what every node of the tree repeated said once beside it. Put back as it is
// received, in place, before anything reads it: each node holds again what it
// inherits from the one holding it — its translation domains, its usages —,
// the contract of its kind, the description of a file several list. Render data
// not marked compact is left as it is.

const KEY_COMPACT = 'compact';
const KEY_AGENT_CONTRACTS = 'agentContracts';
const KEY_DOMAINS_ADDED = 'translationDomainsAdded';
const KEY_ASSETS = 'assetsShared';

type Tables = {
  contracts: Record<string, any>;
  assets: Record<string, any>;
};

export function renderDataExpand<T extends Record<string, any>>(layout: T): T {
  if (!layout?.[KEY_COMPACT]) {
    return layout;
  }

  const tables: Tables = {
    contracts: layout[KEY_AGENT_CONTRACTS] ?? {},
    assets: layout[KEY_ASSETS] ?? {},
  };

  delete layout[KEY_COMPACT];
  delete layout[KEY_AGENT_CONTRACTS];
  delete layout[KEY_ASSETS];

  renderDataExpandNode(layout, null, tables);

  return layout;
}

function renderDataExpandNode(node: Record<string, any>, parent: Record<string, any> | null, tables: Tables): void {
  if (parent) {
    // What a response says of itself, said by the whole response only.
    node.ok ??= true;
    node.responseType ??= 'render';

    if (!('usages' in node) && 'usages' in parent) {
      node.usages = parent.usages;
    }

    if (!('translationDomains' in node)) {
      node.translationDomains = renderDataMergeDomains(parent.translationDomains ?? {}, node[KEY_DOMAINS_ADDED] ?? {});
    }

    delete node[KEY_DOMAINS_ADDED];
  }

  // A file named by its path is the one several nodes list: each its own
  // copy, as each was sent before — what one does with it touches no other's.
  for (const type of Object.keys(node.assets ?? {})) {
    if (Array.isArray(node.assets[type])) {
      node.assets[type] = node.assets[type].map((asset: any) => {
        const described = typeof asset === 'string' ? { ...tables.assets[asset] } : asset;

        return described && typeof described === 'object'
          ? { ok: true, responseType: 'render', ...renderDataAssetDerived(described.path), ...described }
          : described;
      });
    }
  }

  if (typeof node.agent === 'string') {
    node.agent = tables.contracts[node.agent] ?? null;

    if (!node.agent) {
      delete node.agent;
    }
  }

  if (node.page && typeof node.page === 'object') {
    renderDataExpandNode(node.page, node, tables);
  }

  if (Array.isArray(node.components)) {
    node.components.forEach((child: any) => {
      if (child && typeof child === 'object') {
        renderDataExpandNode(child, node, tables);
      }
    });
  }
}

// The domains of what holds a node, with those it adds, by alias then view.
function renderDataMergeDomains(inherited: Record<string, any>, added: Record<string, any>): Record<string, any> {
  const merged: Record<string, any> = {};

  for (const [alias, views] of Object.entries(inherited)) {
    merged[alias] = views && typeof views === 'object' ? { ...views } : views;
  }

  for (const [alias, views] of Object.entries(added)) {
    merged[alias] = views && typeof views === 'object' && merged[alias] && typeof merged[alias] === 'object'
      ? { ...merged[alias], ...views }
      : views;
  }

  return merged;
}

// What a file's description says that its path says already, dropped as it
// was sent when exactly this (RenderDataCompactHelper::derivedFromPath, its
// twin): its type, the view it serves, its public address when it is the
// path itself.
export function renderDataAssetDerived(path: unknown): Record<string, string> {
  if (typeof path !== 'string') {
    return {};
  }

  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  const hasExtension = dot !== -1 && dot > slash;
  let identity = hasExtension ? path.slice(0, dot) : path;

  if (identity.startsWith('build/')) {
    identity = identity.slice('build/'.length);
  }

  const parts = identity.split('/');

  return {
    type: hasExtension ? path.slice(dot + 1) : '',
    view: [parts[0], ...parts.slice(2)].join('/'),
    publicPath: `/${path}`,
  };
}
