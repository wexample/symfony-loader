<?php

namespace Wexample\SymfonyLoader\Rendering;

use Wexample\SymfonyHelpers\Helper\VariableHelper;
use Wexample\SymfonyLoader\Helper\LoaderHelper;
use Wexample\SymfonyLoader\Helper\RenderingHelper;
use Wexample\SymfonyLoader\Rendering\RenderNode\AbstractLayoutRenderNode;
use Wexample\SymfonyLoader\Rendering\RenderNode\AbstractRenderNode;
use Wexample\SymfonyLoader\Rendering\RenderNode\AjaxLayoutRenderNode;
use Wexample\SymfonyLoader\Rendering\RenderNode\InitialLayoutRenderNode;
use Wexample\SymfonyLoader\Rendering\Traits\WithRenderRequestId;
use Wexample\SymfonyLoader\Rendering\Traits\WithView;
use Wexample\SymfonyLoader\Service\Usage\ResponsiveAssetUsageService;

class RenderPass
{
    use WithView;
    use WithRenderRequestId;

    public const BASE_DEFAULT = VariableHelper::DEFAULT;

    public const BASE_MODAL = VariableHelper::MODAL;

    public const BASE_PANEL = 'panel';

    // A window docked at the foot of the screen, beside the page rather than
    // over it: the page stays usable while it is open.
    public const BASE_DOCK = 'dock';

    public const BASE_OVERLAY = 'overlay';

    public const BASE_EMBED = 'embed';

    public const BASE_PAGE = VariableHelper::PAGE;

    public const BASES_MAIN_DIR = LoaderHelper::FOLDER_FRONT_ALIAS.'bases/';

    public const OUTPUT_TYPE_RESPONSE_HTML = VariableHelper::HTML;

    public const OUTPUT_TYPE_RESPONSE_JSON = VariableHelper::JSON;

    public const RENDER_PARAM_NAME_BASE = 'adaptive_base';

    public const RENDER_PARAM_NAME_OUTPUT_TYPE = 'adaptive_output_type';

    public const OUTPUT_TYPES = [
        self::OUTPUT_TYPE_RESPONSE_HTML,
        self::OUTPUT_TYPE_RESPONSE_JSON,
    ];

    protected InitialLayoutRenderNode|AjaxLayoutRenderNode $layoutRenderNode;

    protected array $contextRenderNodeRegistry = [];

    protected array $contextRenderNodeStack = [];

    public array $usagesConfig = [];

    public array $developTabs = [];

    private bool $debug = false;

    private bool $developToolbar = false;

    // The layout shows the application to an agent (`layout_agent`).
    private bool $agent = false;

    private string $outputType = self::OUTPUT_TYPE_RESPONSE_HTML;

    protected string $layoutBase = self::BASE_DEFAULT;

    /**
     * @var array<string|null>
     */
    public array $usages = [];

    /**
     * The usages decided for this very page — by its visitor, its controller —,
     * which no default replaces.
     *
     * @var array<string, true>
     */
    private array $usagesDecided = [];

    public array $registry = [
        RenderingHelper::CONTEXT_COMPONENT => [],
        RenderingHelper::CONTEXT_PAGE => [],
        RenderingHelper::CONTEXT_LAYOUT => [],
        RenderingHelper::CONTEXT_VUE => [],
    ];

    private bool $useJs = true;

    public function __construct(
        string $view,
        protected AssetsRegistry $assetsRegistry
    ) {
        $this->setView($view);
        $this->createRenderRequestId();
    }

    public function registerRenderNode(
        AbstractRenderNode $renderNode
    ) {
        $this->registry[$renderNode->getContextType()][$renderNode->getView()] = $renderNode;
    }

    public function createRenderRequestId(): string
    {
        $this->setRenderRequestId(uniqid());

        return $this->getRenderRequestId();
    }

    public function registerContextRenderNode(
        AbstractRenderNode $renderNode
    ) {
        $this->contextRenderNodeRegistry[$renderNode->getContextRenderNodeKey()] = $renderNode;
    }

    public function setCurrentContextRenderNode(
        AbstractRenderNode $renderNode
    ) {
        $this->setCurrentContextRenderNodeByTypeAndName(
            $renderNode->getContextType(),
            $renderNode->getView()
        );
    }

    public function setCurrentContextRenderNodeByTypeAndName(
        string $renderNodeType,
        string $renderNodeName
    ) {
        $key = RenderingHelper::buildRenderContextKey(
            $renderNodeType,
            $renderNodeName
        );

        $this->contextRenderNodeStack[] = $this->contextRenderNodeRegistry[$key];
    }

    public function getCurrentContextRenderNode(): ?AbstractRenderNode
    {
        return empty($this->contextRenderNodeStack) ? null : end($this->contextRenderNodeStack);
    }

    public function revertCurrentContextRenderNode(): void
    {
        array_pop($this->contextRenderNodeStack);
    }

    public function isUseJs(): bool
    {
        return $this->useJs;
    }

    public function setUseJs(bool $useJs): void
    {
        $this->useJs = $useJs;
    }

    public function getDisplayBreakpoints(): array
    {
        $usagesTypes = $this->usagesConfig[ResponsiveAssetUsageService::getName()]['list'];
        $breakpoints = [];

        foreach ($usagesTypes as $name => $config) {
            $breakpoints[$name] = $config['breakpoint'];
        }

        return $breakpoints;
    }

    public function getUsage(
        string $usageName,
    ): ?string {
        return $this->usages[$usageName];
    }

    public function setUsage(
        string $usageName,
        ?string $usageValue
    ): void {
        if ($this->applyUsage($usageName, $usageValue)) {
            $this->usagesDecided[$usageName] = true;
        }
    }

    /**
     * What an axis is when nobody decided it: the application's default, then
     * the one of the layout drawing the page (`layout_usages`), closer to it.
     */
    public function setDefaultUsage(
        string $usageName,
        ?string $usageValue
    ): void {
        if (! isset($this->usagesDecided[$usageName])) {
            $this->applyUsage($usageName, $usageValue);
        }
    }

    private function applyUsage(
        string $usageName,
        ?string $usageValue
    ): bool {
        // Not found
        if (! isset($this->usagesConfig[$usageName])) {
            return false;
        }

        // A value the axis does not declare is a value no file answers to, and
        // a page with no file for an axis has none of that axis at all — no
        // spacing, no font. It comes from a session that remembers a value
        // since renamed, or from a controller asking for one that is gone:
        // either way the axis keeps what it had rather than going blank. An
        // axis that declares no values constrains none.
        $list = $this->usagesConfig[$usageName]['list'] ?? [];

        if (null !== $usageValue && $list && ! isset($list[$usageValue])) {
            return false;
        }

        $this->usages[$usageName] = $usageValue;

        return true;
    }

    public function isDebug(): bool
    {
        return $this->debug;
    }

    public function setDebug(bool $debug): void
    {
        $this->debug = $debug;
    }

    // The developer's toolbar is drawn: a debug kernel, and an app asking for
    // it (`develop_toolbar`).
    public function isDevelopToolbar(): bool
    {
        return $this->developToolbar;
    }

    public function setDevelopToolbar(bool $developToolbar): void
    {
        $this->developToolbar = $developToolbar;
    }

    // Said by the layout (`layout_agent`, bases/base.html.twig): what an agent
    // is told of the page is sent only to a page one reads — or to the
    // develop panel, which shows it.
    public function setAgent(bool $agent): void
    {
        $this->agent = $agent;
    }

    public function isAgentRead(): bool
    {
        return $this->agent || $this->developToolbar;
    }

    public function setOutputType(string $type): self
    {
        $this->outputType = $type;

        return $this;
    }

    public function getOutputType(): string
    {
        return $this->outputType;
    }

    public function isJsonRequest(): bool
    {
        return self::OUTPUT_TYPE_RESPONSE_JSON === $this->getOutputType();
    }

    public function isHtmlRequest(): bool
    {
        return self::OUTPUT_TYPE_RESPONSE_HTML === $this->getOutputType();
    }

    public function getLayoutBase(): string
    {
        return $this->layoutBase;
    }

    public function setLayoutBase(string $layoutBase): void
    {
        $this->layoutBase = $layoutBase;
    }

    /**
     * @return AbstractLayoutRenderNode
     */
    public function getLayoutRenderNode(): InitialLayoutRenderNode|AjaxLayoutRenderNode
    {
        return $this->layoutRenderNode;
    }

    public function setLayoutRenderNode(InitialLayoutRenderNode|AjaxLayoutRenderNode $layoutRenderNode): void
    {
        $this->layoutRenderNode = $layoutRenderNode;
    }

    public function getAssetsRegistry(): AssetsRegistry
    {
        return $this->assetsRegistry;
    }
}
