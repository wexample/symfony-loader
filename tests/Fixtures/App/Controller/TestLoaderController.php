<?php

namespace Wexample\SymfonyLoader\Tests\Fixtures\App\Controller;

use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Twig\Environment;
use Wexample\SymfonyLoader\Controller\AbstractLoaderController;

final class TestLoaderController extends AbstractLoaderController
{
    #[Route('/page', name: 'symfony_loader_test_page')]
    public function page(): Response
    {
        return $this->adaptiveRender('@front/pages/test-page.html.twig');
    }

    #[Route('/page/themed', name: 'symfony_loader_test_page_themed')]
    public function themed(): Response
    {
        return $this->adaptiveRender('@front/pages/themed-page.html.twig');
    }

    #[Route('/page/broken', name: 'symfony_loader_test_page_broken')]
    public function broken(): Response
    {
        return $this->adaptiveRender('@front/pages/broken-page.html.twig');
    }

    #[Route('/page/twice-the-same-vue', name: 'symfony_loader_test_page_twice_the_same_vue')]
    public function twiceTheSameVue(): Response
    {
        return $this->adaptiveRender('@front/pages/twice-the-same-vue.html.twig');
    }

    /**
     * A controller sending a mail before answering: the mail body is rendered
     * through the shared Twig environment before the page is.
     */
    #[Route('/page/after-mail', name: 'symfony_loader_test_page_after_mail')]
    public function afterMail(Environment $twig): Response
    {
        $twig->render('@front/mails/activation.html.twig');

        return $this->adaptiveRender('@front/pages/test-page.html.twig');
    }

    /**
     * A page handing the front-end a value it was given, as an application
     * does with what it stored: a name, a label, the name of a file.
     */
    #[Route('/page/exported-value', name: 'symfony_loader_test_page_exported_value')]
    public function exportedValue(Request $request): Response
    {
        return $this->adaptiveRender('@front/pages/exported-value.html.twig', [
            'value' => $request->query->get('value'),
        ]);
    }
}
