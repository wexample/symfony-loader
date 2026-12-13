<?php

namespace Wexample\SymfonyLoader\DependencyInjection;

use Symfony\Component\DependencyInjection\ContainerBuilder;
use Wexample\Helpers\Helper\ClassHelper;
use Wexample\SymfonyHelpers\DependencyInjection\AbstractWexampleSymfonyExtension;
use Wexample\SymfonyHelpers\Helper\FileHelper;
use Wexample\SymfonyHelpers\Helper\VariableHelper;
use Wexample\SymfonyHelpers\Interface\HeadLinkProviderInterface;
use Wexample\SymfonyHelpers\Interface\HeadMetaProviderInterface;
use Wexample\SymfonyHelpers\Interface\HeadStructuredDataProviderInterface;
use Wexample\SymfonyHelpers\Interface\LoaderBundleInterface;
use Wexample\SymfonyLoader\Controller\System\ErrorController;
use Wexample\SymfonyLoader\Interface\DevelopTabInterface;
use Wexample\SymfonyLoader\Interface\LayoutRenderDataProviderInterface;
use Wexample\SymfonyLoader\Interface\RequirementProviderInterface;

class WexampleSymfonyLoaderExtension extends AbstractWexampleSymfonyExtension
{
    /**
     * Prepended, not set: an application that names its own error controller
     * keeps it, since its own configuration is read after this one.
     */
    public function prepend(ContainerBuilder $container): void
    {
        parent::prepend($container);

        $container->prependExtensionConfig('framework', [
            'error_controller' => ErrorController::class,
        ]);
    }

    public function load(
        array $configs,
        ContainerBuilder $container
    ): void {
        $this->loadConfig(
            __DIR__,
            $container
        );

        // A bundle adds a tab to the develop toolbar by implementing the
        // interface, and nothing more: the tag the registry collects follows.
        $container
            ->registerForAutoconfiguration(DevelopTabInterface::class)
            ->addTag('wexample_symfony_loader.develop_tab');

        // Same for what a bundle adds to the head of every page.
        $container
            ->registerForAutoconfiguration(HeadMetaProviderInterface::class)
            ->addTag(HeadMetaProviderInterface::TAG);
        $container
            ->registerForAutoconfiguration(HeadLinkProviderInterface::class)
            ->addTag(HeadLinkProviderInterface::TAG);
        $container
            ->registerForAutoconfiguration(HeadStructuredDataProviderInterface::class)
            ->addTag(HeadStructuredDataProviderInterface::TAG);

        // And for what a bundle adds to the render data of every layout.
        $container
            ->registerForAutoconfiguration(LayoutRenderDataProviderInterface::class)
            ->addTag(LayoutRenderDataProviderInterface::TAG);

        // And for what a bundle needs the application to give it.
        $container
            ->registerForAutoconfiguration(RequirementProviderInterface::class)
            ->addTag(RequirementProviderInterface::TAG);

        $configuration = new Configuration();
        $config = $this->processConfiguration($configuration, $configs);
        $translationPaths = $container->hasParameter('translations_paths')
            ? (array) $container->getParameter('translations_paths')
            : [];

        $container->setParameter(
            'wexample_symfony_loader.tsconfig_path',
            $config['tsconfig_path'] ?? null
        );

        $container->setParameter(
            'loader.date_locale',
            $config['date_locale'] ?? null
        );

        $container->setParameter(
            'loader.develop_toolbar',
            $config['develop_toolbar'] ?? false
        );

        $container->setParameter(
            'loader.agent_routes',
            $config['agent_routes'] ?? []
        );

        $container->setParameter(
            'loader.themes',
            $config['themes'] ?? []
        );

        if (! empty($config['default_color_scheme'])) {
            $colorSchemeConfig = $container->hasParameter('loader.usages.color_scheme')
                ? (array) $container->getParameter('loader.usages.color_scheme')
                : [];
            $colorSchemeConfig['default'] = $config['default_color_scheme'];
            $container->setParameter('loader.usages.color_scheme', $colorSchemeConfig);
        }

        // What a bundle loaded before this one added (mergeLoaderLayoutBasesParameter),
        // then this one's configuration: the order of the bundles does not matter.
        $layoutBases = $container->hasParameter('loader.layout_bases')
            ? (array) $container->getParameter('loader.layout_bases')
            : [];
        foreach (($config['layout_bases'] ?? []) as $name => $layoutConfig) {
            $layoutBases[$name] = array_merge(
                $layoutBases[$name] ?? [],
                (array) $layoutConfig
            );
        }
        $container->setParameter('loader.layout_bases', $layoutBases);

        $bundles = $container->getParameter('kernel.bundles');
        $paths = [];

        foreach ($config['front_paths'] ?? [] as $frontAlias => $frontPath) {
            $normalizedAlias = str_starts_with($frontAlias, '@')
                ? $frontAlias
                : '@'.$frontAlias;
            $normalizedPath = FileHelper::normalizeDirectoryPath((string) $frontPath);

            $paths[VariableHelper::APP][$normalizedAlias] = $normalizedPath;
            $translationPaths[] = $normalizedPath;
        }

        foreach ($bundles as $class) {
            if (ClassHelper::classImplementsInterface(
                $class,
                LoaderBundleInterface::class
            )) {
                $bundleFronts = $class::getLoaderFrontPaths();

                $realPaths = [];
                foreach ($bundleFronts as $alias => $frontPath) {
                    $realPath = realpath($frontPath);
                    // A directory the bundle declares but does not ship — a
                    // package published without its assets: nothing to load.
                    // Kept as "", it read as the filesystem's root, which the
                    // manifest then walked whole, into /proc.
                    if ($realPath === false) {
                        continue;
                    }
                    $relativePath = FileHelper::normalizeDirectoryPath($realPath);

                    if (is_string($alias)) {
                        $realPaths[$alias] = $relativePath;
                    } else {
                        $realPaths[] = $relativePath;
                    }

                    $translationPaths['@'.$class::getAlias()] = $relativePath;
                }

                $paths[$class] = $realPaths;
            }
        }

        // Save new paths
        $container->setParameter('translations_paths', $translationPaths);
        $container->setParameter('loader_packages_front_paths', $paths);
    }
}
