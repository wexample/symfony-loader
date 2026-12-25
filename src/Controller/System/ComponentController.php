<?php

namespace Wexample\SymfonyLoader\Controller\System;

use Exception;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\KernelInterface;
use Symfony\Component\Routing\Attribute\Route;
use Twig\Environment;
use Twig\Error\RuntimeError;
use Wexample\SymfonyLoader\Controller\AbstractLoaderController;
use Wexample\SymfonyLoader\Rendering\RenderNode\AjaxLayoutRenderNode;
use Wexample\SymfonyLoader\Rendering\RenderPass;
use Wexample\SymfonyLoader\Service\AdaptiveRendererService;
use Wexample\SymfonyLoader\Service\ComponentLazySignatureService;
use Wexample\SymfonyLoader\Service\ComponentService;

#[Route(path: '/_system/component', name: 'system_component_')]
class ComponentController extends AbstractLoaderController
{
    public function __construct(
        AdaptiveRendererService $adaptiveRendererService,
        private readonly ComponentService $componentService,
        private readonly ComponentLazySignatureService $lazySignature,
        private readonly Environment $twig,
        private readonly KernelInterface $kernel,
    ) {
        parent::__construct($adaptiveRendererService);
    }

    #[Route(path: '/render', name: 'render', methods: ['GET'])]
    public function load(Request $request): JsonResponse
    {
        $path = $request->query->get('path', '');

        if (! $path) {
            return new JsonResponse(
                ['ok' => false, 'error' => 'Missing path parameter'],
                Response::HTTP_BAD_REQUEST
            );
        }

        // A component is named, never reached by walking the tree: a path
        // climbing out of it is refused here rather than by the template
        // loader, which would answer it with an error.
        if (str_contains($path, '..')) {
            return new JsonResponse(
                ['ok' => false, 'error' => 'Invalid path parameter'],
                Response::HTTP_BAD_REQUEST
            );
        }

        // A component a page left for later, asked for as the page wrote it:
        // its path and its props signed (component_lazy()). Anything else —
        // another template, other variables — is not this address's to draw.
        $propsJson = $request->query->getString('props');

        if (! $this->lazySignature->isValid($path, $propsJson, $request->query->getString('signature'))) {
            return new JsonResponse(
                ['ok' => false, 'error' => 'Unsigned component'],
                Response::HTTP_FORBIDDEN
            );
        }

        if (! $this->componentService->exists($this->twig, $path)) {
            return new JsonResponse(
                ['ok' => false, 'error' => 'Unknown component'],
                Response::HTTP_NOT_FOUND
            );
        }

        $props = '' === $propsJson ? [] : json_decode($propsJson, true, flags: JSON_THROW_ON_ERROR);

        $renderPass = $this->adaptiveRendererService->createRenderPass('_system/component/render');
        $renderPass->setOutputType(RenderPass::OUTPUT_TYPE_RESPONSE_JSON);

        $layoutNode = new AjaxLayoutRenderNode($this->kernel->getEnvironment());
        $renderPass->setLayoutRenderNode($layoutNode);
        $this->componentService->initRenderNode($layoutNode, $renderPass, '_system/component');

        try {
            $component = $this->componentService->registerComponent(
                $this->twig,
                $renderPass,
                $path,
                ComponentService::INIT_MODE_LAYOUT,
                $props,
            );
        } catch (Exception $exception) {
            // The props come from the client: a template that cannot run with
            // them is a request it got wrong, not a failure of the server.
            for ($cause = $exception; $cause; $cause = $cause->getPrevious()) {
                if ($cause instanceof RuntimeError) {
                    return new JsonResponse(
                        ['ok' => false, 'error' => 'Invalid props for this component'],
                        Response::HTTP_BAD_REQUEST
                    );
                }
            }

            throw $exception;
        }

        $renderData = $component->toRenderData()->toArray();
        $renderData['body'] = $component->getBody();
        $renderData['vueTemplates'] = $layoutNode->vueTemplates;
        $renderData['vueContracts'] = $layoutNode->vueContracts;
        // The rule the page applies to the components it lists: one with no
        // script is drawn and styled, and the browser has nothing to build.
        $renderData['clientSide'] = $component->hasClientSide();

        return new JsonResponse($renderData);
    }
}
