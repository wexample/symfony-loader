<?php

namespace Wexample\SymfonyLoader\Service;

use Symfony\Component\Routing\RouterInterface;
use Wexample\Helpers\Helper\ClassHelper;
use Wexample\Helpers\Helper\TextHelper;
use Wexample\SymfonyHelpers\Attribute\SimpleMethodResolver;
use Wexample\SymfonyHelpers\Class\AbstractBundle;
use Wexample\SymfonyHelpers\Controller\Traits\HasSimpleRoutesControllerTrait;
use Wexample\SymfonyHelpers\Helper\BundleHelper;
use Wexample\SymfonyHelpers\Helper\RouteHelper;
use Wexample\SymfonyLoader\Controller\AbstractLoaderController;
use Wexample\SymfonyLoader\Controller\AbstractPagesController;
use Wexample\SymfonyLoader\Rendering\RenderNode\PageRenderNode;
use Wexample\SymfonyLoader\Rendering\RenderPass;
use Wexample\SymfonyTemplate\Helper\TemplateHelper;
use Wexample\SymfonyTranslations\Translation\Translator;

class PageService extends AbstractRenderNodeService
{
    public function __construct(
        AssetsService $assetsService,
        protected readonly Translator $translator,
        protected readonly RouterInterface $router
    ) {
        parent::__construct(
            $assetsService,
        );
    }

    public function pageInit(
        RenderPass $renderPass,
        PageRenderNode $page,
        string $view
    ): void {
        $this->initRenderNode(
            $page,
            $renderPass,
            $view
        );

        $domain = $page->getContextType();
        $page->addTranslationDomain(
            $domain,
            $this->translator->setDomainFromTemplatePath(
                $domain,
                $view
            ),
            $view
        );
    }

    public function getControllerClassPathFromRouteName(string $routeName): string
    {
        return $this->router->getRouteCollection()->get($routeName)->getDefault('_controller');
    }

    public function pageTranslationPathFromRoute(string $route): string
    {
        $controllerMethodPath = $this->getControllerClassPathFromRouteName($route);
        /** @var AbstractLoaderController $controllerClass */
        $controllerClass = ClassHelper::getClassPath($controllerMethodPath);

        // Passed nothing, the controller answers with its own bundle through
        // getControllerBundle(), which asks for the generic BundleClassTrait
        // and so works for whichever bundle the controller belongs to. This
        // named one bundle in particular, and named it without importing it:
        // the constant resolved inside this namespace, matched nothing, and the
        // branch had never run.
        $templateLocationPrefix = $controllerClass::getTemplateLocationPrefix();

        if (ClassHelper::hasAttributes(
            $controllerMethodPath,
            SimpleMethodResolver::class
        )) {
            /** @var HasSimpleRoutesControllerTrait $classPath */
            $classPath = TextHelper::getFirstChunk(
                $controllerMethodPath,
                ClassHelper::METHOD_SEPARATOR,
            );

            $controllerRouteAttribute = $classPath::getControllerRouteAttribute();
            $controllerRouteName = $controllerRouteAttribute
                ? RouteHelper::getRouteAttributeName($controllerRouteAttribute)
                : null;

            if (! $controllerRouteName) {
                // The name the route was given (symfony-routing's
                // TemplateBasedRouteLoader): what the controller's namespace
                // says after its bundle and, for a bundle's controller, the
                // vendor and the bundle as its head.
                $bundle = $classPath::getControllerBundle();
                $controllerNamespaceParts = TemplateHelper::explodeControllerNamespaceSubParts(
                    $classPath,
                    $bundle
                );
                if (! empty($controllerNamespaceParts) && $controllerNamespaceParts[0] === 'Pages') {
                    $controllerNamespaceParts = array_slice($controllerNamespaceParts, 1);
                }

                $controllerRouteName = RouteHelper::buildRouteNameFromParts(
                    [
                        ...($bundle ? explode('/', BundleHelper::getBundlePackageNameFromClassName($bundle)) : []),
                        ...$controllerNamespaceParts,
                    ],
                    ''
                );
            }

            if ($controllerRouteName !== '') {
                $methodAlias = TextHelper::removePrefix($route, $controllerRouteName);
            } else {
                $methodAlias = TextHelper::getLastChunk($route, '_');
            }

            /** @var string $classPath */
            $controllerMethodPath = ($classPath . ClassHelper::METHOD_SEPARATOR . TextHelper::toCamel($methodAlias));
        }

        return $this->buildTranslationPathFromClassPath(
            $controllerMethodPath,
            $templateLocationPrefix
        );
    }

    public function buildTranslationPathFromClassPath(
        string $classPath,
        ?string $templateLocationPrefix = null
    ): string {
        $controllerFullPath = ClassHelper::getClassPath($classPath);
        $methodName = ClassHelper::getMethodNameFromClassPath($classPath);

        // Remove useless namespace part.
        $controllerName = AbstractLoaderController::removeSuffix($controllerFullPath);

        /** @var AbstractPagesController $controllerFullPath */
        /** @var AbstractBundle $controllerBundle */
        if ($controllerFullPath::getControllerBundle()) {
            $explodeController = explode(
                ClassHelper::NAMESPACE_SEPARATOR,
                $controllerName
            );

            // What follows the bundle's `Controller` namespace, however deep
            // the bundle's own namespace is: `Vendor\Bundle\Controller\…`
            // as well as `Bundle\Controller\…`.
            $controllerIndex = array_search('Controller', $explodeController, true);
            $explodeController = array_slice(
                $explodeController,
                false === $controllerIndex ? 3 : $controllerIndex + 1
            );

            // Append method name.
            $explodeController[] = $methodName;

            return $templateLocationPrefix . '.' . TemplateHelper::joinNormalizedParts(
                $explodeController,
                '.'
            );
        }
        // Remove useless namespace part.
        $controllerRelativePath = TextHelper::removePrefix(
            $controllerName,
            AbstractPagesController::NAMESPACE_CONTROLLER
        );

        // Cut parts.
        $explodeController = explode(
            ClassHelper::NAMESPACE_SEPARATOR,
            $controllerRelativePath
        );

        // Append method name.
        $explodeController[] = $methodName;

        return $templateLocationPrefix . '.' . TemplateHelper::joinNormalizedParts(
            $explodeController,
            '.'
        );
    }
}
