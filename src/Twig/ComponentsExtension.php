<?php

namespace Wexample\SymfonyLoader\Twig;

use Exception;
use Twig\Environment;
use Twig\TwigFunction;
use Wexample\PhpHtml\Helper\DomHelper;
use Wexample\SymfonyHelpers\Helper\VariableHelper;
use Wexample\SymfonyHelpers\Twig\AbstractExtension;
use Wexample\SymfonyLoader\Rendering\RenderPass;
use Wexample\SymfonyLoader\Service\ComponentLazySignatureService;
use Wexample\SymfonyLoader\Service\ComponentService;
use Wexample\SymfonyLoader\Twig\TokenParser\ComponentTokenParser;
use Wexample\SymfonyLoader\Twig\TokenParser\SlotTokenParser;

class ComponentsExtension extends AbstractExtension
{
    public function __construct(
        protected readonly ComponentService $componentService,
        protected readonly ComponentLazySignatureService $lazySignature,
    ) {
    }

    public function getFunctions(): array
    {
        $initOptions = [
            self::FUNCTION_OPTION_IS_SAFE => self::FUNCTION_OPTION_IS_SAFE_VALUE_HTML,
            self::FUNCTION_OPTION_NEEDS_ENVIRONMENT => true,
        ];

        return [
            new TwigFunction(
                'component',
                [
                    $this,
                    'component',
                ],
                $initOptions
            ),
            new TwigFunction(
                'component_init_class',
                [
                    $this,
                    'componentInitClass',
                ],
                $initOptions
            ),
            new TwigFunction(
                'component_init_parent',
                [
                    $this,
                    'componentInitParent',
                ],
                $initOptions
            ),
            new TwigFunction(
                'component_frontend',
                [
                    $this,
                    'componentFrontend',
                ],
                $initOptions
            ),
            new TwigFunction(
                'component_init_previous',
                [
                    $this,
                    'componentInitPrevious',
                ],
                $initOptions
            ),
            new TwigFunction(
                'component_lazy',
                [
                    $this,
                    'componentLazy',
                ],
                [
                    self::FUNCTION_OPTION_IS_SAFE => self::FUNCTION_OPTION_IS_SAFE_VALUE_HTML,
                ]
            ),
            new TwigFunction(
                'component_render_tag_attributes',
                [
                    $this,
                    'componentRenderTagAttributes',
                ],
                [
                    self::FUNCTION_OPTION_IS_SAFE => self::FUNCTION_OPTION_IS_SAFE_VALUE_HTML,
                    self::FUNCTION_OPTION_NEEDS_CONTEXT => true,
                ]
            ),
        ];
    }

    public function getTokenParsers(): array
    {
        return [
            new ComponentTokenParser(),
            new SlotTokenParser(),
        ];
    }

    public function componentLazy(
        string $path,
        array $props = [],
        string $trigger = 'visible'
    ): string {
        $attributes = [
            VariableHelper::CLASS_VAR => 'com-lazy',
            'data-component-lazy-path' => $path,
        ];

        $propsJson = empty($props) ? '' : json_encode($props, JSON_THROW_ON_ERROR);

        if ('' !== $propsJson) {
            $attributes['data-component-lazy-props'] = $propsJson;
        }

        // Sent back with the path and the props when the component is asked
        // for: the address rendering it draws what a page signed, nothing else.
        $attributes['data-component-lazy-signature'] = $this->lazySignature->sign($path, $propsJson);

        if ($trigger !== 'visible') {
            $attributes['data-component-lazy-trigger'] = $trigger;
        }

        return DomHelper::buildTag(DomHelper::TAG_SPAN, $attributes);
    }

    /**
     * @throws Exception
     */
    public function component(
        Environment $twig,
        RenderPass $renderPass,
        string $path,
        array $options = [],
        array $templateVars = []
    ): string {
        $component = $this->componentService->componentInitPrevious(
            $twig,
            $renderPass,
            $path,
            $options,
            $templateVars
        );

        return $component->getBody().$component->renderTag();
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
    ): string {
        return $this->componentService->componentInitPrevious(
            $twig,
            $renderPass,
            $name,
            $options,
            $templateVars
        )->renderTag();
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
    ): string {
        return $this
            ->componentService
            ->componentInitClass(
                $twig,
                $renderPass,
                $name,
                $options,
                $templateVars
            )->renderCssClasses();
    }

    /**
     * @throws Exception
     */
    public function componentInitParent(
        Environment $twig,
        RenderPass $renderPass,
        string $name,
        array $options = [],
        array $templateVars = []
    ): string {
        return $this
            ->componentService
            ->componentInitParent(
                $twig,
                $renderPass,
                $name,
                $options,
                $templateVars
            )->renderTag();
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
    ): string {
        return $this
            ->componentService
            ->componentInitLayout(
                $twig,
                $renderPass,
                $name,
                $options,
                $templateVars
            )->renderTag();
    }

    /**
     * @throws Exception
     */
    public function componentFrontend(
        Environment $twig,
        RenderPass $renderPass,
        string $name,
        array $options = []
    ): string {
        $options['frontend'] = true;
        $previousContext = $renderPass->getCurrentContextRenderNode();
        $renderPass->setCurrentContextRenderNode($renderPass->getLayoutRenderNode());

        // Frontend templates are cloned in JS; avoid appending the init placeholder tag.
        $component = $this->componentService->registerComponent(
            $twig,
            $renderPass,
            $name,
            ComponentService::INIT_MODE_TEMPLATE,
            $options
        );

        $body = $component->getBody() ?: '';
        $template = '<template data-component-template="' . $component->getView() . '">' . $body . '</template>';
        $component->setBody($template);

        if ($previousContext) {
            $renderPass->setCurrentContextRenderNode($previousContext);
        }

        return '';
    }

    public function componentRenderTagAttributes(
        array $context,
        array $defaults = []
    ): string {
        $attributes = $defaults['attr'] ?? $defaults;

        // Allow passing options directly (e.g. { el: 'foo' }).
        if (isset($defaults['el']) && is_string($defaults['el']) && $defaults['el'] !== '') {
            $attributes['data-el'] = $defaults['el'];
        }

        $class = trim($attributes[VariableHelper::CLASS_VAR] ?? '');

        $attributes = array_merge([
            VariableHelper::ID => $attributes[VariableHelper::ID] ?? null,
            VariableHelper::CLASS_VAR => '' === $class ? null : $class,
        ], $attributes);


        return DomHelper::buildTagAttributes(
            $attributes
        );
    }
}
