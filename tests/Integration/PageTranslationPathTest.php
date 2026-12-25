<?php

declare(strict_types=1);

namespace Wexample\SymfonyLoader\Tests\Integration;

use App\Controller\Pages\Demo\SampleAppController;
use App\Controller\Pages\Demo\SampleAppTemplatesController;
use Symfony\Component\Routing\Route;
use Wexample\SymfonyLoader\Service\PageService;
use Wexample\SymfonyLoader\Tests\Fixtures\Controller\Pages\Demo\SampleSectionController;
use Wexample\SymfonyLoader\Tests\Fixtures\Controller\Pages\Demo\SampleTemplatesController;
use Wexample\SymfonyTesting\Tests\AbstractSymfonyKernelTestCase;

/**
 * The translation path of a page, from the controller method answering it:
 * the template location, then what follows the `Controller` namespace, the
 * method last, snake cased and joined by dots.
 */
class PageTranslationPathTest extends AbstractSymfonyKernelTestCase
{
    private function getPageService(): PageService
    {
        self::bootKernel();

        return self::getContainer()->get(PageService::class);
    }

    public function testABundleControllerStartsAfterItsControllerNamespace(): void
    {
        $this->assertSame(
            '@WexampleSymfonyLoaderBundle.pages.demo.sample_section.show_item',
            $this->getPageService()->buildTranslationPathFromClassPath(
                SampleSectionController::class.'::showItem',
                '@WexampleSymfonyLoaderBundle'
            )
        );
    }

    public function testAnApplicationControllerStartsAfterAppController(): void
    {
        require_once __DIR__.'/../Fixtures/AppNamespace/Controller/Pages/Demo/SampleAppController.php';

        $this->assertSame(
            '@front.pages.demo.sample_app.show_item',
            $this->getPageService()->buildTranslationPathFromClassPath(
                SampleAppController::class.'::showItem',
                '@front'
            )
        );
    }

    /**
     * A page answered by its template alone, its controller naming no route
     * of its own: the route is named after the controller's namespace
     * (symfony-routing's TemplateBasedRouteLoader), and read back from it.
     */
    public function testAnApplicationPageAnsweredByItsTemplateIsReadFromItsRoute(): void
    {
        require_once __DIR__.'/../Fixtures/AppNamespace/Controller/Pages/Demo/SampleAppTemplatesController.php';

        $this->assertSame(
            'front.pages.demo.sample_app_templates.show_item',
            $this->translationPathOfTemplateRoute(
                'demo_sample_app_templates_show_item',
                SampleAppTemplatesController::class
            )
        );
    }

    /**
     * The route of a bundle's page takes the vendor and the bundle as its
     * head, before what the controller's namespace says.
     */
    public function testABundlePageAnsweredByItsTemplateIsReadFromItsRoute(): void
    {
        $this->assertSame(
            'WexampleSymfonyLoaderBundle.pages.demo.sample_templates.show_item',
            $this->translationPathOfTemplateRoute(
                'wexample_symfony_loader_fixtures_controller_pages_demo_sample_templates_show_item',
                SampleTemplatesController::class
            )
        );
    }

    private function translationPathOfTemplateRoute(string $route, string $controllerClass): string
    {
        $pageService = $this->getPageService();

        self::getContainer()->get('router')->getRouteCollection()->add(
            $route,
            new Route('/'.$route, ['_controller' => $controllerClass.'::resolveSimpleRoute'])
        );

        // A debug kernel answers a warning with an error page: so does this.
        set_error_handler(
            static fn (int $type, string $message) => throw new \ErrorException($message, 0, $type),
            E_WARNING
        );

        try {
            return $pageService->pageTranslationPathFromRoute($route);
        } finally {
            restore_error_handler();
        }
    }
}
