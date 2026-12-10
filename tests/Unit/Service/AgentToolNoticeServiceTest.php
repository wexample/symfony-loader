<?php

namespace Wexample\SymfonyLoader\Tests\Unit\Service;

use PHPUnit\Framework\TestCase;
use Twig\Environment;
use Twig\Loader\FilesystemLoader;
use Wexample\SymfonyLoader\Service\AgentContractService;
use Wexample\SymfonyLoader\Service\AgentPageToolsService;
use Wexample\SymfonyLoader\Service\AgentToolNoticeService;

/**
 * What the server joins to a page's answer from its own files: the notices
 * it calls for, and what the arguments an action lacked are.
 */
class AgentToolNoticeServiceTest extends TestCase
{
    private const string SWITCH = '@Fixtures/components/switch/switch';

    private AgentToolNoticeService $service;

    protected function setUp(): void
    {
        $loader = new FilesystemLoader();
        $loader->addPath(__DIR__.'/../../Fixtures/AgentContracts', 'Fixtures');

        $this->service = new AgentToolNoticeService(new AgentPageToolsService(), new AgentContractService(), new Environment($loader));
    }

    public function testAnActionRefusedForWantOfArgumentsSaysWhatTheyAre(): void
    {
        $results = $this->service->withExpectedArguments(
            [['component' => 'switch', 'action' => 'set', 'missing' => ['checked'], 'error' => 'argument_missing']],
            self::SWITCH,
            'set',
        );

        $this->assertSame(['checked' => ['type' => 'boolean']], $results[0]['expects']);
    }

    public function testAnyOtherAnswerIsLeftAsItIs(): void
    {
        $answered = [['checked' => true]];

        $this->assertSame($answered, $this->service->withExpectedArguments($answered, self::SWITCH, 'set'));
        // No contract named, or a text that is no view: nothing read.
        $refused = [['missing' => ['checked'], 'error' => 'argument_missing']];
        $this->assertSame($refused, $this->service->withExpectedArguments($refused, null, 'set'));
        $this->assertSame($refused, $this->service->withExpectedArguments($refused, '../etc/passwd', 'set'));
    }
}
