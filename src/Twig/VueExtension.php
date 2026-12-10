<?php

namespace Wexample\SymfonyLoader\Twig;

use Exception;
use Twig\Environment;
use Twig\Error\LoaderError;
use Twig\Error\RuntimeError;
use Twig\Error\SyntaxError;
use Twig\TwigFilter;
use Twig\TwigFunction;
use Wexample\SymfonyHelpers\Twig\AbstractExtension;
use Wexample\SymfonyLoader\Rendering\RenderPass;
use Wexample\SymfonyLoader\Service\ComponentSchemaService;
use Wexample\SymfonyLoader\Service\VueService;

class VueExtension extends AbstractExtension
{
    final public const TEMPLATE_FILE_EXTENSION = '.vue.twig';

    /**
     * Where a compiled vue is built, apart from the scripts it would otherwise
     * collide with.
     */
    final public const ASSET_DIRECTORY = 'vue';

    public function __construct(
        private readonly VueService $vueService,
        private readonly ComponentSchemaService $componentSchemaService,
    ) {
    }

    public function getFilters(): array
    {
        return [
            new TwigFilter(
                'vue_key',
                [
                    $this,
                    'vueKey',
                ]
            ),
        ];
    }

    public function getFunctions(): array
    {
        return [
            new TwigFunction(
                'vue',
                [
                    $this,
                    'vue',
                ],
                [
                    self::FUNCTION_OPTION_NEEDS_ENVIRONMENT => true,
                    self::FUNCTION_OPTION_IS_SAFE => [self::FUNCTION_OPTION_HTML],
                ]
            ),
            new TwigFunction(
                'vue_include',
                [
                    $this,
                    'vueInclude',
                ],
                [
                    self::FUNCTION_OPTION_NEEDS_ENVIRONMENT => true,
                    self::FUNCTION_OPTION_IS_SAFE => [self::FUNCTION_OPTION_HTML],
                ]
            ),
            new TwigFunction(
                'vue_require',
                [
                    $this,
                    'vueRequire',
                ],
                [
                    self::FUNCTION_OPTION_NEEDS_ENVIRONMENT => true,
                    self::FUNCTION_OPTION_IS_SAFE => [self::FUNCTION_OPTION_HTML],
                ]
            ),
            new TwigFunction(
                'vue_render_templates',
                [
                    $this,
                    'vueRenderTemplates',
                ]
            ),
        ];
    }

    /**
     * @throws Exception
     */
    public function vue(
        Environment $env,
        RenderPass $renderPass,
        string $path,
        ?array $props = [],
        string $tagName = VueService::TAG_TEMPLATE,
        ?array $twigContext = [],
        ?array $options = []
    ): string {
        // A vue drawn with its props — not one only declared for others to
        // draw (`vue_require`, `vue_include`) —: they are checked.
        $this->componentSchemaService->checkVue($env, $path, $props ?? []);

        return $this->vueService->vueRender(
            twig: $env,
            renderPass: $renderPass,
            view: $path,
            props: $props,
            twigContext: $twigContext,
            tagName: $tagName,
            options: $options
        );
    }

    public function vueRenderTemplates(): string
    {
        // Add vue js templates.
        return implode('', $this->vueService->renderedTemplates);
    }

    /**
     * @throws LoaderError
     * @throws RuntimeError
     * @throws SyntaxError|Exception
     */
    public function vueRequire(
        Environment $env,
        RenderPass $renderPass,
        string $path,
        ?array $props = [],
        string $tagName = VueService::TAG_TEMPLATE,
        ?array $twigContext = [],
        ?array $options = [],
    ): void {
        // Same behavior but no output tag.
        $this->vueInclude(
            $env,
            $renderPass,
            $path,
            $props,
            tagName: $tagName,
            twigContext: $twigContext,
            options: $options,
        );
    }

    /**
     * @throws Exception
     */
    public function vueInclude(
        Environment $env,
        RenderPass $renderPass,
        string $path,
        ?array $props = [],
        string $tagName = VueService::TAG_TEMPLATE,
        ?array $twigContext = [],
        ?array $options = [],
    ): string {
        return $this->vueService->vueRender(
            $env,
            $renderPass,
            $path,
            $props,
            $twigContext,
            $tagName,
            $options
        );
    }

    public function vueKey(
        string $key,
        ?string $filters = null
    ): string {
        return '[[ ' . $key . ($filters ? ' | ' . $filters : '') . ' ]]';
    }
}
