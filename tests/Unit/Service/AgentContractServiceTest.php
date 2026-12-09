<?php

namespace Wexample\SymfonyLoader\Tests\Unit\Service;

use PHPUnit\Framework\TestCase;
use Twig\Environment;
use Twig\Loader\FilesystemLoader;
use Wexample\SymfonyLoader\Rendering\RenderNode\ComponentRenderNode;
use Wexample\SymfonyLoader\Service\AgentContractService;

/**
 * The contracts are read off the fixtures' components, the way a bundle's are:
 * the `.ai.yml` beside a twig template, or beside a vue's.
 */
class AgentContractServiceTest extends TestCase
{
    private Environment $twig;

    private AgentContractService $service;

    protected function setUp(): void
    {
        $loader = new FilesystemLoader();
        $loader->addPath(__DIR__.'/../../Fixtures/AgentContracts', 'Fixtures');

        $this->twig = new Environment($loader);
        $this->service = new AgentContractService();
    }

    public function testAComponentReadsItsContract(): void
    {
        $contract = $this->service->resolve($this->twig, '@Fixtures/components/switch/switch');

        $this->assertSame('switch', $contract['type']);
        $this->assertSame('A switch, on or off.', $contract['description']);
        $this->assertSame(['get', 'set'], array_keys($contract['actions']));

        $get = $contract['actions']['get'];
        $this->assertSame('get', $get['name']);
        $this->assertTrue($get['annotations']['readOnlyHint']);
        // An action taking nothing still describes an object: what MCP expects.
        $this->assertSame('object', $get['inputSchema']['type']);
        $this->assertEquals(new \stdClass(), $get['inputSchema']['properties']);

        $set = $contract['actions']['set'];
        $this->assertSame(['checked'], $set['inputSchema']['required']);
        $this->assertSame('boolean', $set['inputSchema']['properties']['checked']['type']);
        $this->assertArrayNotHasKey('annotations', $set);
    }

    // How to read what an action answers, never part of the contract a page
    // is handed: the action's own notices, over its contract's, over those of
    // the contract it extends.
    public function testAnActionSaysHowToReadWhatItAnswers(): void
    {
        $notices = $this->service->notices($this->twig, '@Fixtures/components/switch/switch', 'set');

        $this->assertSame(['checked'], array_keys($notices['answer']));
        $this->assertSame('`locked`: held by someone else — ask them.', $notices['errors']['locked']);
        $this->assertArrayHasKey('not_boolean', $notices['errors']);

        // Another action of the contract: the contract's alone.
        $this->assertSame(
            ['answer' => [], 'errors' => ['locked' => '`locked`: the switch cannot be changed now.']],
            $this->service->notices($this->twig, '@Fixtures/components/switch/switch', 'get'),
        );

        // Inherited by the contract extending it.
        $this->assertArrayHasKey('checked', $this->service->notices($this->twig, '@Fixtures/components/color-scheme-switch/color-scheme-switch', 'set')['answer']);

        $contract = $this->service->resolve($this->twig, '@Fixtures/components/switch/switch');
        $this->assertArrayNotHasKey('errors', $contract);
        $this->assertArrayNotHasKey('answer', $contract['actions']['set']);
    }

    // One norm for every action's name — lower case, words joined by `_` —:
    // whatever drives an agent may write a name back into it.
    public function testAnActionNamedAgainstTheNormIsRefused(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('showDetails');

        $this->service->resolve($this->twig, '@Fixtures/components/badly-named/badly-named');
    }

    public function testAContractExtendsAnother(): void
    {
        $contract = $this->service->resolve($this->twig, '@Fixtures/components/color-scheme-switch/color-scheme-switch');

        // The kind and the actions of the parent, the description its own.
        $this->assertSame('switch', $contract['type']);
        $this->assertSame('Light or dark colours for the interface.', $contract['description']);
        $this->assertSame(['get', 'set'], array_keys($contract['actions']));
        // An action written again replaces the parent's.
        $this->assertSame('Shows the interface in light (on) or dark (off) colours.', $contract['actions']['set']['description']);
        $this->assertSame('Tells whether the switch is on.', $contract['actions']['get']['description']);
    }

    public function testAVueReadsItsContractBesideItsVueTemplate(): void
    {
        $contract = $this->service->resolve($this->twig, '@Fixtures/components/pagination/pagination');

        $this->assertSame('pagination', $contract['type']);
        $this->assertSame(['next'], array_keys($contract['actions']));
    }

    public function testAComponentWithoutContractHasNone(): void
    {
        $this->assertNull($this->service->resolve($this->twig, '@Fixtures/components/plain/plain'));
        $this->assertNull($this->service->resolve($this->twig, '@Fixtures/components/missing/missing'));
    }

    public function testAContractMayStandAloneAndBeNamedWhereAComponentIsDrawn(): void
    {
        // A contract beside no template: the loader's form, whose markup is
        // the application's.
        $contract = $this->service->resolve($this->twig, '@Fixtures/components/form');

        $this->assertSame('form', $contract['type']);
        $this->assertSame(['submit'], array_keys($contract['actions']));

        // A component drawn from a template of its own, told to be a form.
        $component = new ComponentRenderNode('previous', [AgentContractService::OPTION_AGENT_CONTRACT => '@Fixtures/components/form']);
        $component->setDefaultView('@Fixtures/components/plain/plain');

        $this->assertSame('form', $this->service->forComponent($this->twig, $component)['type']);
    }

    // Where a component is drawn may say what it is for better than its
    // kind: by a contract extending its own (`agent_contract`), a file on
    // the server — never a text handed to the page. The contract says the
    // view it was read from, for the page to name it by.
    public function testWhereAComponentIsDrawnMaySayWhatItIsFor(): void
    {
        $component = new ComponentRenderNode('class', [AgentContractService::OPTION_AGENT_CONTRACT => '@Fixtures/components/color-scheme-switch/color-scheme-switch']);
        $component->setDefaultView('@Fixtures/components/switch/switch');

        $contract = $this->service->forComponent($this->twig, $component);

        $this->assertSame('Light or dark colours for the interface.', $contract['description']);
        $this->assertSame('switch', $contract['type']);
        $this->assertSame('@Fixtures/components/color-scheme-switch/color-scheme-switch', $contract['view']);
        $this->assertSame(['get', 'set'], array_keys($contract['actions']));

        $plain = new ComponentRenderNode('class');
        $plain->setDefaultView('@Fixtures/components/plain/plain');

        $this->assertNull($this->service->forComponent($this->twig, $plain));
    }

    /**
     * A contract written to a temporary bundle, its description changed and
     * its time moved on after the first read.
     */
    private function resolveTwiceWithAChangeBetween(bool $debug): array
    {
        $dir = sys_get_temp_dir().'/agent-contract-test-'.uniqid();
        mkdir($dir.'/components', 0777, true);
        file_put_contents($dir.'/components/probe.html.twig', '<div></div>');
        file_put_contents($dir.'/components/probe.ai.yml', "type: probe\ndescription: First.\n");

        $loader = new FilesystemLoader();
        $loader->addPath($dir, 'Probe');
        $twig = new Environment($loader);
        $service = new AgentContractService($debug);

        $first = $service->resolve($twig, '@Probe/components/probe');

        file_put_contents($dir.'/components/probe.ai.yml', "type: probe\ndescription: Second.\n");
        touch($dir.'/components/probe.ai.yml', time() + 10);
        clearstatcache();

        $second = $service->resolve($twig, '@Probe/components/probe');

        unlink($dir.'/components/probe.ai.yml');
        unlink($dir.'/components/probe.html.twig');
        rmdir($dir.'/components');
        rmdir($dir);

        return [$first['description'], $second['description']];
    }

    public function testWhileDevelopingAChangedContractIsReadAgain(): void
    {
        $this->assertSame(['First.', 'Second.'], $this->resolveTwiceWithAChangeBetween(true));
    }

    public function testOutOfDebugAContractIsReadOnce(): void
    {
        // The files are those deployed with the code: no stat for each page.
        $this->assertSame(['First.', 'First.'], $this->resolveTwiceWithAChangeBetween(false));
    }
}
