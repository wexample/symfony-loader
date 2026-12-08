<?php

namespace Wexample\SymfonyLoader\Service;

use Wexample\SymfonyLoader\Interface\LayoutRenderDataProviderInterface;

/**
 * Hands the page what the server declares of its agent tools, with the
 * layout's render data (`agentPageTools`): what the develop panel shows of a
 * tool, and builds its form from; and the pages `navigate` opens
 * (`agentRoutes`). The page sends none of it back — it names
 * its tools, the server reads its own file again.
 */
final readonly class LayoutAgentPageToolsProvider implements LayoutRenderDataProviderInterface
{
    public function __construct(
        private AgentPageToolsService $pageTools,
        private AgentRoutesService $routes,
    ) {
    }

    public function provideLayoutRenderData(): array
    {
        return [
            'agentPageTools' => $this->pageTools->all(),
            // The patterns of the pages an agent may open, by route: `navigate`
            // writes the path from them, never from an address it was given.
            'agentRoutes' => array_map(
                static fn (array $route): array => ['path' => $route['path'], 'parameters' => $route['parameters'], 'defaults' => $route['defaults']],
                $this->routes->all(),
            ),
        ];
    }
}
