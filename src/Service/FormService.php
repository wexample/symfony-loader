<?php

namespace Wexample\SymfonyLoader\Service;

use Exception;
use Symfony\Component\Form\FormView;
use Twig\Environment;
use Wexample\SymfonyLoader\Rendering\ComponentManagerLocatorService;
use Wexample\SymfonyLoader\Rendering\RenderPass;
use Wexample\SymfonyLoader\Service\Usage\DefaultAssetUsageService;
use Wexample\SymfonyTemplate\Helper\TemplateHelper;
use Wexample\SymfonyTranslations\Translation\Translator;

class FormService extends ComponentService
{
    private const FORM_FALLBACK_COMPONENT = '@WexampleSymfonyLoaderBundle/components/form';

    public function __construct(
        AssetsService $assetsService,
        ComponentManagerLocatorService $componentManagerLocatorService,
        Translator $translator,
        AgentContractService $agentContractService,
        ComponentSchemaService $componentSchemaService,
        private readonly AssetsRegistryService $assetsRegistryService,
        private readonly DefaultAssetUsageService $defaultAssetUsageService,
    ) {
        parent::__construct(
            $assetsService,
            $componentManagerLocatorService,
            $translator,
            $agentContractService,
            $componentSchemaService
        );
    }

    /**
     * Render a form template with the component pipeline so assets/domain handling
     * can be unified with components.
     *
     * @throws Exception
     */
    public function formLoad(
        Environment $twig,
        RenderPass $renderPass,
        FormView $formView,
        string $path,
        array $options = []
    ): string {
        $options = $this->mergeFormOptions($formView, $options, ['ajax', 'name']);
        $options['embedType'] = $renderPass->getLayoutBase();
        // To an agent, every form is the loader's form (components/form.ai.yml),
        // whatever template draws it.
        $options[AgentContractService::OPTION_AGENT_CONTRACT] = ComponentService::buildCoreComponentName('components/form');

        // The form tag carries an id, for a button standing outside it — in the
        // foot of a card, of a modal — to send it (`form="…"`).
        $formView->vars['attr']['id'] ??= $formView->vars['id'];
        // `actions: false`: whoever places the form draws its actions where it
        // has room (`form_actions(form, { outside: true })`), and the form's
        // own template leaves them out.
        $formView->vars['actions_outside'] = ($options['actions'] ?? true) === false;

        $templateVars = [
            'form' => $formView,
        ];

        $component = $this->registerComponent(
            $twig,
            $renderPass,
            $path,
            ComponentService::INIT_MODE_PREVIOUS,
            $options,
            $templateVars,
            false
        );

        // Translation.
        // Add frontend domain.
        $component->addTranslationDomain(
            Translator::DOMAIN_TYPE_FORM,
            $formView->vars['translation_domain']
        );
        // Activate backend domain.
        $this->translator->setDomain(
            Translator::DOMAIN_TYPE_FORM,
            $formView->vars['translation_domain']
        );

        $this->componentRenderBody(
            $renderPass,
            $twig,
            $component,
            $templateVars
        );

        // Export the whole form domain to the frontend catalog, so messages
        // built server side (errors, toasts) can be translated by the JS side.
        $component->translations = array_merge(
            $component->translations,
            $this->translator->transFilter('@' . Translator::DOMAIN_TYPE_FORM . '::*')
        );

        // Revert backend domain.
        $this->translator->revertDomain(Translator::DOMAIN_TYPE_FORM);

        if ($this->hasFormSpecificJs($renderPass, $path)) {
            return $component->getBody() . $component->renderTag();
        }

        return $this->renderWithFallbackFormComponent(
            $twig,
            $renderPass,
            $formView,
            $component
        );
    }

    private function mergeFormOptions(
        FormView $formView,
        array $options,
        array $keys
    ): array {
        $defaults = array_intersect_key($formView->vars, array_flip($keys));

        return array_replace($defaults, $options);
    }

    private function hasFormSpecificJs(
        RenderPass $renderPass,
        string $path
    ): bool {
        $view = TemplateHelper::removeExtension($path);
        $jsPath = $this->defaultAssetUsageService
            ->buildPublicAssetPathFromView($view, 'js');

        // The manifest the service read once, rather than the render pass's
        // own copy, read again for every page.
        return $this->assetsRegistryService->assetExists($jsPath);
    }

    private function renderWithFallbackFormComponent(
        Environment $twig,
        RenderPass $renderPass,
        FormView $formView,
        \Wexample\SymfonyLoader\Rendering\RenderNode\ComponentRenderNode $component
    ): string {
        // What a form with a script of its own is told too: where it stands —
        // a modal, a panel —, so a form without one is sent from there and
        // answered there rather than leaving the page.
        $fallbackOptions = [
            'ajax' => (bool) ($formView->vars['ajax'] ?? false),
            'embedType' => $renderPass->getLayoutBase(),
        ];
        if (! empty($formView->vars['name'])) {
            $fallbackOptions['name'] = $formView->vars['name'];
        }

        $fallback = $this->componentInitPrevious(
            $twig,
            $renderPass,
            self::FORM_FALLBACK_COMPONENT,
            $fallbackOptions
        );

        return $component->getBody() . $fallback->renderTag();
    }

}
