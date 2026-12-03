<?php

namespace Wexample\SymfonyLoader\Service;

use Wexample\SymfonyLoader\Interface\LayoutRenderDataProviderInterface;

/**
 * Hands the page what the server declares of its agent tools, with the
 * layout's render data (`agentPageTools`): what the develop panel shows of a
 * tool, and builds its form from. The page sends none of it back — it names
 * its tools, the server reads its own file again.
 */
final readonly class LayoutAgentPageToolsProvider implements LayoutRenderDataProviderInterface
{
    public function __construct(
        private AgentPageToolsService $pageTools,
    ) {
    }

    public function provideLayoutRenderData(): array
    {
        return ['agentPageTools' => $this->pageTools->all()];
    }
}
