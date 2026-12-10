<?php

namespace Wexample\SymfonyLoader\Service;

use Exception;
use InvalidArgumentException;
use Twig\Environment;
use Wexample\PhpHtml\Helper\DomHelper;
use Wexample\SymfonyHelpers\Helper\BundleHelper;
use Wexample\SymfonyHelpers\Helper\VariableHelper;
use Wexample\SymfonyLoader\Helper\ComponentPathHelper;
use Wexample\SymfonyLoader\Rendering\ComponentManagerLocatorService;
use Wexample\SymfonyLoader\Rendering\RenderNode\ComponentRenderNode;
use Wexample\SymfonyLoader\Rendering\RenderPass;
use Wexample\SymfonyLoader\WexampleSymfonyLoaderBundle;
use Wexample\SymfonyTemplate\Helper\TemplateHelper;
use Wexample\SymfonyTranslations\Translation\Translator;

class ComponentService extends AbstractRenderNodeService
{
    // Component is loaded with a css class.
    public const INIT_MODE_CLASS = VariableHelper::CLASS_VAR;

    // Component is simply loaded from PHP or from backend adaptive event. It may have no target tag.
    public const INIT_MODE_LAYOUT = VariableHelper::LAYOUT;

    // Component is loaded from template into the target tag.
    public const INIT_MODE_PARENT = VariableHelper::PARENT;

    // Component is loaded from template, just after target tag.
    public const INIT_MODE_PREVIOUS = VariableHelper::PREVIOUS;

    // Component is loaded from a frontend template clone.
    public const INIT_MODE_TEMPLATE = 'template';

    public const COMPONENT_NAME_VUE = 'components/vue';

    // What the agent is told of a component, beside its contract: its name
    // (`label`), and what a component says of itself (a marker's tone, a
    // figure's value). Read in the browser (Component.ts), never a parameter.
    public const OPTION_AGENT_SAID = 'agent_said';

    public const COMPONENT_NAME_MODAL = 'components/modal';

    public const COMPONENT_NAME_PANEL = 'components/panel';

    public const COMPONENT_NAME_OVERLAY = 'components/overlay';

    public function __construct(
        AssetsService $assetsService,
        protected readonly ComponentManagerLocatorService $componentManagerLocatorService,
        protected readonly Translator $translator,
        protected readonly AgentContractService $agentContractService,
        protected readonly ComponentSchemaService $componentSchemaService,
    ) {
        parent::__construct(
            $assetsService,
        );
    }

    public static function buildCoreComponentName(string $shortName): string
    {
        return BundleHelper::ALIAS_PREFIX . WexampleSymfonyLoaderBundle::getAlias() . '/' . $shortName;
    }

    /**
     * @throws Exception
     */
    public function componentRenderBody(
        RenderPass $renderPass,
        Environment $twig,
        ComponentRenderNode $component,
        array $templateVars = []
    ): string {
        $loader = $twig->getLoader();

        try {
            if ($loader->exists($component->getTemplatePath())) {
                $renderPass->setCurrentContextRenderNode(
                    $component
                );

                // Both the context node and the translation domain are put
                // back whatever the render does: the exception is rethrown
                // below, and a caller catching it — an error page drawn
                // instead — would otherwise go on in this component's
                // context and with its words.
                try {
                    $domain = $component->getContextType();
                    $translationDomain = $this->translator->setDomainFromTemplatePath(
                        $domain,
                        $component->getView()
                    );

                    try {
                        $component->addTranslationDomain(
                            $domain,
                            $translationDomain,
                            $component->getView()
                        );

                        $component->render(
                            $twig,
                            [
                                'render_pass' => $renderPass,
                                'component' => $component,
                            ] + $templateVars
                        );
                    } finally {
                        $this->translator->revertDomain(
                            Translator::DOMAIN_TYPE_COMPONENT
                        );
                    }
                } finally {
                    $renderPass->revertCurrentContextRenderNode();
                }
            } else {
                $component->setBody(null);
            }

            return DomHelper::buildTag(
                tagName: DomHelper::TAG_SPAN,
                attributes: [
                    'style' => 'display:none',
                ]
            );
        } catch (Exception $exception) {
            throw new Exception('Error during rendering component ' . $component->getView() . ' : ' . $exception->getMessage(), $exception->getCode(), $exception);
        }
    }

    /**
     * Init a components and provide a class name to retrieve dom element.
     *
     * @throws Exception
     */
    public function componentInitClass(
        Environment $twig,
        RenderPass $renderPass,
        string $name,
        array $options = [],
        array $templateVars = []
    ): ComponentRenderNode {
        return $this->registerComponent(
            $twig,
            $renderPass,
            $name,
            self::INIT_MODE_CLASS,
            $options,
            $templateVars,
            // The markup is already there — the caller is the component's own
            // template, asking for the class that will bind it. Rendering the
            // body here would draw the element a second time, inside itself,
            // with none of the options it was called with.
            renderBody: false,
        );
    }

    /**
     * @throws Exception
     */
    public function componentInitLayout(
        Environment $twig,
        RenderPass $renderPass,
        string $name,
        array $options = [],
        array $templateVars = []
    ): ComponentRenderNode {
        $component = $this->registerComponent(
            $twig,
            $renderPass,
            $name,
            ComponentService::INIT_MODE_LAYOUT,
            $options,
            $templateVars
        );

        $component->setBody(
            ($component->getBody() ?: '') . $component->renderTag()
        );

        return $component;
    }

    /**
     * Add component to the global page requirements.
     * It adds components assets to page assets.
     *
     * @throws Exception
     */
    public function componentInitParent(
        Environment $twig,
        RenderPass $renderPass,
        string $name,
        array $options = [],
        array $templateVars = []
    ): ComponentRenderNode {
        return $this->registerComponent(
            $twig,
            $renderPass,
            $name,
            self::INIT_MODE_PARENT,
            $options,
            $templateVars
        );
    }

    /**
     * @throws Exception
     */
    public function componentInitPrevious(
        Environment $twig,
        RenderPass $renderPass,
        string $name,
        array $options = [],
        array $templateVars = []
    ): ComponentRenderNode {
        return $this->registerComponent(
            $twig,
            $renderPass,
            $name,
            self::INIT_MODE_PREVIOUS,
            $options,
            $templateVars
        );
    }

    /**
     * @throws Exception
     */
    /**
     * Whether a component of this name exists, as registerComponent() would
     * look it up; an unknown bundle is a component that does not exist.
     */
    public function exists(Environment $twig, string $name): bool
    {
        try {
            $name = $this->componentManagerLocatorService->normalizeComponentName($name);
            $view = ComponentPathHelper::resolveView($twig, $name, TemplateHelper::TEMPLATE_FILE_EXTENSION);

            return $twig->getLoader()->exists($view . TemplateHelper::TEMPLATE_FILE_EXTENSION);
        } catch (InvalidArgumentException) {
            return false;
        }
    }

    /**
     * What the agent is told the component is called (`agent_said.label`):
     * the parameter its contract names it by, unless the caller said it.
     */
    private function nameForAgent(
        Environment $twig,
        ComponentRenderNode $component,
        array $parameters,
    ): void {
        $parameter = $this->agentContractService->namedBy(
            $twig,
            $component->options[AgentContractService::OPTION_AGENT_CONTRACT] ?? $component->getView()
        );
        $name = null === $parameter ? null : ($this->componentSchemaService->parametersOf($parameters)[$parameter] ?? null);

        if (! is_scalar($name) || '' === (string) $name || isset($component->options[self::OPTION_AGENT_SAID]['label'])) {
            return;
        }

        $component->options[self::OPTION_AGENT_SAID]['label'] = $this->translator->trans((string) $name);
    }

    public function registerComponent(
        Environment $twig,
        RenderPass $renderPass,
        string $name,
        string $initMode,
        array $options = [],
        array $templateVars = [],
        bool $renderBody = true,
    ): ComponentRenderNode {
        $name = $this->componentManagerLocatorService->normalizeComponentName($name);

        // A component may be a file or a directory holding every renderer of
        // the same name. The caller does not say which, so it is settled once,
        // here: the view is what template, assets, translations and dom ids are
        // all derived from.
        $name = ComponentPathHelper::resolveView(
            $twig,
            $name,
            ($options['frontend'] ?? false) === true
                ? '.front' . TemplateHelper::TEMPLATE_FILE_EXTENSION
                : TemplateHelper::TEMPLATE_FILE_EXTENSION
        );

        // What the template will be handed — `$options` over `$templateVars`,
        // as the node renders —, checked against what the component takes.
        $this->componentSchemaService->check(
            $twig,
            $name,
            $options + $templateVars
        );

        $componentManager = $this
            ->componentManagerLocatorService
            ->getComponentService($name);

        $component = $componentManager?->createComponent(
            $initMode,
            $options
        );

        if (! $component) {
            $component = new ComponentRenderNode(
                $initMode,
                $options
            );
        }

        $this->initRenderNode(
            $component,
            $renderPass,
            $name,
        );

        // Whatever draws the markup — this call, or the component's own
        // template asking for its class —, what an agent is told of it.
        $component->agent = $this->agentContractService->forComponent(
            $twig,
            $component
        );

        // Its name, read from the parameter its contract says names it — the
        // one its schema made sure of —, as the page says it: translated.
        if (null !== $component->agent) {
            $this->nameForAgent($twig, $component, $options + $templateVars);
        }

        if ($renderBody) {
            $this->componentRenderBody(
                $renderPass,
                $twig,
                $component,
                $templateVars
            );
        }

        return $component;
    }
}
