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

    public function testAPartOfThePageReadIsReadTheSameInTheFrameAndInWhatZoomAnswers(): void
    {
        $part = ['zoomed' => 'body', 'components' => [['zone' => 'body', 'id' => 'body', 'children' => [
            ['type' => 'text-field', 'id' => 'text-field:content', 'state' => ['value' => 'Lorem…'], 'cut' => true, 'more' => 3],
        ]]]];

        $said = $this->service->forAnswer(AgentPageToolsService::TOOL_ZOOM, [$part]);

        $this->assertSame($said, $this->service->forFrame($part));
        $this->assertCount(4, $said);
        $this->assertStringStartsWith('`zone`:', $said[0]);
        $this->assertStringStartsWith('`more`:', $said[1]);
        $this->assertStringStartsWith('`zoomed`:', $said[2]);
        $this->assertStringStartsWith('`cut`:', $said[3]);
        // A frame of the whole page says nothing of a zoom.
        $this->assertSame([], $this->service->forFrame(['outline' => [['type' => 'button', 'id' => 'button:save']]]));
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
