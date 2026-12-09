<?php

namespace Wexample\SymfonyLoader\Helper;

/**
 * A layout's render data as it is sent, said once what every node of it
 * repeats: each node held what it inherits from the one holding it — its
 * translation domains, its usages —, each instance of a component the
 * contract of its kind, the description of a file several of them list. Sent, a node
 * keeps what it adds; the rest is said once, beside the tree, and the page
 * puts it back as it receives it (`renderDataExpand`, RenderDataHelper.ts):
 * what reads the render data reads it as it was built.
 *
 * What an agent is told — the contracts of the components, the page's tools,
 * the routes it may open — is sent only to a page an agent reads (`$agent`):
 * an application with none, the develop panel aside, carries none of it.
 */
final class RenderDataCompactHelper
{
    // Marks render data sent compact: the page expands only what says so.
    public const string KEY_COMPACT = 'compact';

    // The contracts of the components, by the view they are read from: a node
    // names its own (`agent`).
    public const string KEY_AGENT_CONTRACTS = 'agentContracts';

    // The translation domains a node adds to those of what holds it.
    public const string KEY_DOMAINS_ADDED = 'translationDomainsAdded';

    // The files several nodes list, by path: each of them lists the path.
    public const string KEY_ASSETS = 'assetsShared';

    // What the layout carries for an agent alone.
    private const array AGENT_LAYOUT_KEYS = ['agentPageTools', 'agentRoutes', 'vueContracts'];

    // What a response says of itself, said by the whole response only.
    private const array RESPONSE_KEYS = ['ok', 'responseType'];

    public static function compact(array $layout, bool $agent): array
    {
        $agent = $agent || self::exposesToAgent($layout);
        $tables = [self::KEY_AGENT_CONTRACTS => [], self::KEY_ASSETS => []];
        $repeated = array_filter(self::countAssets($layout), static fn (int $count): bool => $count > 1);

        $keys = [];
        $compacted = self::compactNode($layout, null, $agent, $tables, $keys, $repeated);

        if (! $agent) {
            foreach (self::AGENT_LAYOUT_KEYS as $key) {
                unset($compacted[$key]);
            }
        }

        foreach ($tables as $key => $table) {
            if ($table) {
                $compacted[$key] = $table;
            }
        }

        $compacted[self::KEY_COMPACT] = true;

        return $compacted;
    }

    /**
     * Whether a node of the tree is shown to an agent where it is drawn
     * (`options.agent`): a page exposing one is read by one.
     */
    private static function exposesToAgent(array $node): bool
    {
        if (! empty($node['options']['agent'])) {
            return true;
        }

        foreach (self::childrenOf($node) as $child) {
            if (self::exposesToAgent($child)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @return array<int, array>
     */
    private static function childrenOf(array $node): array
    {
        $children = [];

        if (isset($node['page']) && is_array($node['page'])) {
            $children[] = $node['page'];
        }

        foreach ($node['components'] ?? [] as $child) {
            if (is_array($child)) {
                $children[] = $child;
            }
        }

        return $children;
    }

    /**
     * @param array<string, string> $keys      the key in the shared table of each description put there, by content
     * @param array<string, int>    $repeated  the descriptions several nodes list, by content
     */
    private static function compactNode(array $node, ?array $parent, bool $agent, array &$tables, array &$keys, array $repeated): array
    {
        // Compared against what holds it as it was built, not as it is sent.
        $original = $node;

        if (null !== $parent) {
            foreach (self::RESPONSE_KEYS as $key) {
                unset($node[$key]);
            }

            if (array_key_exists('usages', $node) && $node['usages'] == ($parent['usages'] ?? null)) {
                unset($node['usages']);
            }

            $node = self::compactDomains($node, $parent);
        }

        if (array_key_exists('agent', $node)) {
            if ($agent && is_array($node['agent'])) {
                $view = $node['agent']['view'] ?? $node['view'] ?? null;

                if (is_string($view) && (! isset($tables[self::KEY_AGENT_CONTRACTS][$view]) || $tables[self::KEY_AGENT_CONTRACTS][$view] == $node['agent'])) {
                    $tables[self::KEY_AGENT_CONTRACTS][$view] = $node['agent'];
                    $node['agent'] = $view;
                }
            } elseif (! $agent) {
                unset($node['agent']);
            }
        }

        // A file's description is no response either; one several nodes
        // list is said once, by its path.
        foreach ($node['assets'] ?? [] as $type => $assets) {
            foreach (is_array($assets) ? $assets : [] as $index => $asset) {
                if (is_array($asset)) {
                    $node['assets'][$type][$index] = self::compactAsset($asset, $tables, $keys, $repeated);
                }
            }
        }

        // Loops, not closures: the tables are filled by reference.
        if (isset($node['page']) && is_array($node['page'])) {
            $node['page'] = self::compactNode($node['page'], $original, $agent, $tables, $keys, $repeated);
        }

        if (isset($node['components']) && is_array($node['components'])) {
            foreach ($node['components'] as $index => $child) {
                if (is_array($child)) {
                    $node['components'][$index] = self::compactNode($child, $original, $agent, $tables, $keys, $repeated);
                }
            }
        }

        return $node;
    }

    /**
     * How many times each description of a file is listed by the nodes of
     * the tree, by its content (`assetContent`).
     *
     * @return array<string, int>
     */
    private static function countAssets(array $node): array
    {
        $counts = [];

        foreach ($node['assets'] ?? [] as $assets) {
            foreach (is_array($assets) ? $assets : [] as $asset) {
                if (is_array($asset) && isset($asset['path'])) {
                    $content = self::assetContent($asset);
                    $counts[$content] = ($counts[$content] ?? 0) + 1;
                }
            }
        }

        foreach (self::childrenOf($node) as $child) {
            foreach (self::countAssets($child) as $path => $count) {
                $counts[$path] = ($counts[$path] ?? 0) + $count;
            }
        }

        return $counts;
    }

    /**
     * What a file's description says that its path says already — its type,
     * the view it serves, its public address when it is the path itself (a
     * build not versioned) —, dropped only when the page puts back exactly
     * the same (`renderDataAssetDerived`, RenderDataHelper.ts): a value the
     * rule does not give stays.
     */
    private static function dropDerived(array $asset): array
    {
        $path = $asset['path'] ?? null;

        if (! is_string($path)) {
            return $asset;
        }

        foreach (self::derivedFromPath($path) as $key => $value) {
            if (array_key_exists($key, $asset) && $asset[$key] === $value) {
                unset($asset[$key]);
            }
        }

        return $asset;
    }

    /**
     * The twin of `renderDataAssetDerived` (RenderDataHelper.ts): plain cuts
     * of the path, the same on both sides.
     *
     * @return array{type: string, view: string, publicPath: string}
     */
    private static function derivedFromPath(string $path): array
    {
        $slash = strrpos($path, '/');
        $dot = strrpos($path, '.');
        $hasExtension = false !== $dot && (false === $slash || $dot > $slash);
        $identity = $hasExtension ? substr($path, 0, $dot) : $path;

        if (str_starts_with($identity, 'build/')) {
            $identity = substr($identity, strlen('build/'));
        }

        $parts = explode('/', $identity);

        return [
            'type' => $hasExtension ? substr($path, $dot + 1) : '',
            'view' => implode('/', array_merge([$parts[0]], array_slice($parts, 2))),
            'publicPath' => '/'.$path,
        ];
    }

    /**
     * A file's description as it is compared: without what a response says
     * of itself.
     */
    private static function assetContent(array $asset): string
    {
        foreach (self::RESPONSE_KEYS as $key) {
            unset($asset[$key]);
        }

        return json_encode($asset);
    }

    /**
     * A file's description without what a response says of itself; one listed
     * by several nodes put in the shared table, named by its path — a second
     * description of the same path by its path and its rank (`path#2`).
     *
     * @param array<string, int> $repeated the descriptions several nodes list, by content
     */
    private static function compactAsset(array $asset, array &$tables, array &$keys, array $repeated): array|string
    {
        foreach (self::RESPONSE_KEYS as $key) {
            unset($asset[$key]);
        }

        $asset = self::dropDerived($asset);

        $content = json_encode($asset);

        if (! isset($repeated[$content]) || ! is_string($asset['path'] ?? null)) {
            return $asset;
        }

        if (! isset($keys[$content])) {
            $path = $asset['path'];
            $rank = 1;

            while (isset($tables[self::KEY_ASSETS][1 === $rank ? $path : $path.'#'.$rank])) {
                ++$rank;
            }

            $keys[$content] = 1 === $rank ? $path : $path.'#'.$rank;
            $tables[self::KEY_ASSETS][$keys[$content]] = $asset;
        }

        return $keys[$content];
    }

    /**
     * A node's translation domains, by alias then view, hold those of what
     * holds it: only the ones it adds are sent. One that does not hold them
     * all is sent whole.
     */
    private static function compactDomains(array $node, array $parent): array
    {
        $own = $node['translationDomains'] ?? null;
        $inherited = $parent['translationDomains'] ?? [];

        if (! is_array($own) || ! is_array($inherited)) {
            return $node;
        }

        $added = [];

        foreach ($inherited as $alias => $views) {
            if (! array_key_exists($alias, $own)) {
                return $node;
            }

            if (is_array($views)) {
                if (! is_array($own[$alias])) {
                    return $node;
                }

                foreach ($views as $view => $domain) {
                    if (($own[$alias][$view] ?? null) !== $domain) {
                        return $node;
                    }
                }
            } elseif ($own[$alias] !== $views) {
                return $node;
            }
        }

        foreach ($own as $alias => $views) {
            if (! array_key_exists($alias, $inherited)) {
                $added[$alias] = $views;
            } elseif (is_array($views)) {
                $extra = array_diff_key($views, $inherited[$alias]);

                if ($extra) {
                    $added[$alias] = $extra;
                }
            }
        }

        unset($node['translationDomains']);

        if ($added) {
            $node[self::KEY_DOMAINS_ADDED] = $added;
        }

        return $node;
    }
}
