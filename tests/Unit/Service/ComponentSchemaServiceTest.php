<?php

namespace Wexample\SymfonyLoader\Tests\Unit\Service;

use PHPUnit\Framework\TestCase;
use Twig\Environment;
use Twig\Loader\FilesystemLoader;
use Wexample\SymfonyLoader\Exception\ComponentParametersException;
use Wexample\SymfonyLoader\Service\ComponentSchemaService;

/**
 * The schemas are read off the fixtures' components, the way a bundle's are:
 * the `.schema.json` beside a twig template, or beside a vue's — the file
 * itself, or a pointer into a directory of schemas.
 */
class ComponentSchemaServiceTest extends TestCase
{
    private Environment $twig;

    private ComponentSchemaService $service;

    protected function setUp(): void
    {
        $loader = new FilesystemLoader();
        $loader->addPath(__DIR__.'/../../Fixtures/ComponentSchemas', 'Fixtures');

        $this->twig = new Environment($loader);
        $this->service = new ComponentSchemaService(true);
    }

    public function testParametersFollowingTheSchemaPass(): void
    {
        $this->service->check($this->twig, '@Fixtures/components/badge/badge', ['label' => 'Medium', 'tone' => 'info']);

        $this->addToAssertionCount(1);
    }

    public function testAMissingParameterIsSaid(): void
    {
        $this->expectException(ComponentParametersException::class);
        $this->expectExceptionMessageMatches('/"@Fixtures\/components\/badge\/badge".*badge\.schema\.json.*label/');

        $this->service->check($this->twig, '@Fixtures/components/badge/badge', ['tone' => 'info']);
    }

    public function testAParameterOfTheWrongKindIsSaid(): void
    {
        $this->expectException(ComponentParametersException::class);

        $this->service->check($this->twig, '@Fixtures/components/badge/badge', ['label' => 'Medium', 'tone' => 'loud']);
    }

    public function testAParameterTheComponentDoesNotTakeIsSaid(): void
    {
        $this->expectException(ComponentParametersException::class);
        $this->expectExceptionMessageMatches('/color/');

        $this->service->check($this->twig, '@Fixtures/components/badge/badge', ['label' => 'Medium', 'color' => 'red']);
    }

    // What the loader hands every component besides, a helper's options bag
    // read as parameters, a null as nothing given.
    public function testWhatIsNotAParameterIsLeftOut(): void
    {
        $this->service->check($this->twig, '@Fixtures/components/badge/badge', [
            'render_pass' => new \stdClass(),
            'class' => 'wide',
            'attr' => ['title' => 'x'],
            'agent' => false,
            'agent_said' => ['label' => 'Medium'],
            'label' => 'Medium',
            'tone' => null,
            'options' => ['compact' => true],
        ]);

        $this->assertSame(
            ['label' => 'Medium', 'compact' => true],
            $this->service->parametersOf(['label' => 'Medium', 'tone' => null, 'class' => 'wide', 'options' => ['compact' => true, 'class' => 'x']])
        );
    }

    public function testAParameterGivenBesideTheOptionsBagWins(): void
    {
        $this->assertSame(
            ['label' => 'Given', 'compact' => true],
            $this->service->parametersOf(['label' => 'Given', 'options' => ['label' => 'Bagged', 'compact' => true]])
        );
    }

    public function testAPointerIsReadInTheDirectoryItPointsInto(): void
    {
        $this->service->check($this->twig, '@Fixtures/components/chip/chip', ['label' => 'Tag', 'removable' => true]);

        $this->expectException(ComponentParametersException::class);
        $this->expectExceptionMessageMatches('/label/');

        // `label` comes from a schema the pointed one inherits.
        $this->service->check($this->twig, '@Fixtures/components/chip/chip', ['removable' => true]);
    }

    public function testAVueIsCheckedByItsPropsAsTheSchemaNamesThem(): void
    {
        $this->service->checkVue($this->twig, '@Fixtures/components/pill/pill', ['label' => 'Run', 'iconOnly' => true]);

        $this->expectException(ComponentParametersException::class);

        $this->service->checkVue($this->twig, '@Fixtures/components/pill/pill', ['iconOnly' => true]);
    }

    // What the component is, said by its schema: not to be repeated by every
    // call, still refused when a call says otherwise.
    public function testAFixedPropertyIsGivenByTheSchema(): void
    {
        $this->service->check($this->twig, '@Fixtures/components/toggle/toggle', ['name' => 'on', 'id' => 'form_on', 'error_text' => 'x']);

        $this->expectException(ComponentParametersException::class);
        $this->expectExceptionMessageMatches('/type/');

        $this->service->check($this->twig, '@Fixtures/components/toggle/toggle', ['name' => 'on', 'type' => 'select']);
    }

    public function testAVueModelValueIsTheValueItHolds(): void
    {
        $this->service->checkVue($this->twig, '@Fixtures/components/toggle/toggle', ['name' => 'on', 'modelValue' => 'yes']);

        $this->expectException(ComponentParametersException::class);

        $this->service->checkVue($this->twig, '@Fixtures/components/toggle/toggle', ['name' => 'on', 'modelValue' => 3]);
    }

    // A switch's v-model: on or off, never what it posts.
    public function testAVueModelHoldingYesOrNoIsWhetherItIsChecked(): void
    {
        $this->service->checkVue($this->twig, '@Fixtures/components/toggle/toggle', ['name' => 'on', 'modelValue' => true]);

        $this->expectException(ComponentParametersException::class);
        $this->expectExceptionMessageMatches('/checked/');

        $this->service->checkVue($this->twig, '@Fixtures/components/pill/pill', ['label' => 'Run', 'modelValue' => false]);
    }

    // As a page names it: the component's folder, its files named after it.
    public function testAVueReadOnlyFieldIsTheFrozenOneOfTheNorm(): void
    {
        $this->service->checkVue($this->twig, '@Fixtures/components/toggle/toggle', ['name' => 'on', 'readonly' => true]);

        $this->expectException(ComponentParametersException::class);

        $this->service->checkVue($this->twig, '@Fixtures/components/toggle/toggle', ['name' => 'on', 'readonly' => 'yes']);
    }

    public function testAComponentIsFoundByItsFolder(): void
    {
        $this->expectException(ComponentParametersException::class);

        $this->service->check($this->twig, '@Fixtures/components/badge', ['tone' => 'info']);
    }

    public function testAComponentWithoutASchemaTakesAnything(): void
    {
        $this->assertNull($this->service->find($this->twig, '@Fixtures/components/plain/plain'));

        $this->service->check($this->twig, '@Fixtures/components/plain/plain', ['anything' => 1]);
        $this->service->check($this->twig, '@Fixtures/components/missing/missing', ['anything' => 1]);
    }

    public function testNothingIsCheckedOutsideDevelopment(): void
    {
        (new ComponentSchemaService(false))->check($this->twig, '@Fixtures/components/badge/badge', []);

        $this->addToAssertionCount(1);
    }
}
