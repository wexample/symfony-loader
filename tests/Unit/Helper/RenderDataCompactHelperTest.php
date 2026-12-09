<?php

declare(strict_types=1);

namespace Wexample\SymfonyLoader\Tests\Unit\Helper;

use PHPUnit\Framework\TestCase;
use Wexample\SymfonyLoader\Helper\RenderDataCompactHelper;

/**
 * What a layout's render data repeats, said once: the page puts it back
 * (`renderDataExpand`, RenderDataHelper.ts).
 */
class RenderDataCompactHelperTest extends TestCase
{
    private const array USAGES = ['color_scheme' => 'light'];

    private static function asset(string $path, bool $initial = true): array
    {
        return ['ok' => true, 'responseType' => 'render', 'path' => $path, 'initialLayout' => $initial];
    }

    private static function link(string $id): array
    {
        return [
            'ok' => true,
            'responseType' => 'render',
            'id' => $id,
            'view' => '@Bundle/components/link/link',
            'usages' => self::USAGES,
            'translationDomains' => [
                'layout' => ['@front/layout' => 'front.layout'],
                'component' => ['@Bundle/components/link/link' => 'bundle.link'],
            ],
            'agent' => ['type' => 'link', 'view' => '@Bundle/components/link/link'],
            'assets' => ['css' => [], 'js' => [self::asset('build/link.js')]],
            'options' => [],
        ];
    }

    private static function layout(array $components): array
    {
        return [
            'ok' => true,
            'responseType' => 'render',
            'id' => 'layout',
            'view' => '@front/layout',
            'usages' => self::USAGES,
            'translationDomains' => ['layout' => ['@front/layout' => 'front.layout']],
            'agentPageTools' => ['inspect' => []],
            'vueContracts' => [],
            'assets' => ['css' => [self::asset('build/layout.css')], 'js' => []],
            'components' => $components,
        ];
    }

    public function testANodeKeepsWhatItAddsToWhatHoldsIt(): void
    {
        $compact = RenderDataCompactHelper::compact(self::layout([self::link('a')]), true);
        $link = $compact['components'][0];

        $this->assertTrue($compact[RenderDataCompactHelper::KEY_COMPACT]);
        $this->assertArrayNotHasKey('ok', $link);
        $this->assertArrayNotHasKey('usages', $link);
        $this->assertArrayNotHasKey('translationDomains', $link);
        $this->assertSame(
            ['component' => ['@Bundle/components/link/link' => 'bundle.link']],
            $link[RenderDataCompactHelper::KEY_DOMAINS_ADDED]
        );
        // The layout, the whole response, says what it is.
        $this->assertTrue($compact['ok']);
    }

    public function testAContractIsSaidOnceByItsView(): void
    {
        $compact = RenderDataCompactHelper::compact(self::layout([self::link('a'), self::link('b')]), true);

        $this->assertSame('@Bundle/components/link/link', $compact['components'][0]['agent']);
        $this->assertSame('@Bundle/components/link/link', $compact['components'][1]['agent']);
        $this->assertSame(['type' => 'link', 'view' => '@Bundle/components/link/link'], $compact[RenderDataCompactHelper::KEY_AGENT_CONTRACTS]['@Bundle/components/link/link']);
        $this->assertArrayHasKey('agentPageTools', $compact);
    }

    public function testAPageNoAgentReadsCarriesNothingForOne(): void
    {
        $compact = RenderDataCompactHelper::compact(self::layout([self::link('a')]), false);

        $this->assertArrayNotHasKey('agent', $compact['components'][0]);
        $this->assertArrayNotHasKey(RenderDataCompactHelper::KEY_AGENT_CONTRACTS, $compact);
        $this->assertArrayNotHasKey('agentPageTools', $compact);
        $this->assertArrayNotHasKey('vueContracts', $compact);
    }

    public function testAComponentExposedWhereItIsDrawnKeepsTheAgentsData(): void
    {
        $exposed = self::link('a');
        $exposed['options'] = ['agent' => true];

        $compact = RenderDataCompactHelper::compact(self::layout([$exposed]), false);

        $this->assertSame('@Bundle/components/link/link', $compact['components'][0]['agent']);
        $this->assertArrayHasKey('agentPageTools', $compact);
    }

    public function testAFileSeveralNodesListIsSharedEachVariantApart(): void
    {
        $other = self::link('c');
        $other['assets']['js'] = [self::asset('build/link.js', false)];

        $compact = RenderDataCompactHelper::compact(self::layout([self::link('a'), self::link('b'), $other, $other]), true);
        $shared = $compact[RenderDataCompactHelper::KEY_ASSETS];

        $this->assertSame('build/link.js', $compact['components'][0]['assets']['js'][0]);
        $this->assertSame('build/link.js#2', $compact['components'][2]['assets']['js'][0]);
        $this->assertSame(['path' => 'build/link.js', 'initialLayout' => true], $shared['build/link.js']);
        $this->assertSame(['path' => 'build/link.js', 'initialLayout' => false], $shared['build/link.js#2']);
        // Listed once, a file stays where it is, without what a response says.
        $this->assertSame(['path' => 'build/layout.css', 'initialLayout' => true], $compact['assets']['css'][0]);
    }

    public function testDomainsNotHoldingThoseOfTheParentAreSentWhole(): void
    {
        $link = self::link('a');
        unset($link['translationDomains']['layout']);

        $compact = RenderDataCompactHelper::compact(self::layout([$link]), true);

        $this->assertSame($link['translationDomains'], $compact['components'][0]['translationDomains']);
        $this->assertArrayNotHasKey(RenderDataCompactHelper::KEY_DOMAINS_ADDED, $compact['components'][0]);
    }

    public function testWhatAFilesPathSaysIsDroppedOnlyWhenItSaysExactlyThat(): void
    {
        $layout = self::layout([]);
        $layout['assets']['js'] = [
            ['path' => 'build/@Bundle/js/components/link/link.js', 'type' => 'js', 'view' => '@Bundle/components/link/link', 'publicPath' => '/build/@Bundle/js/components/link/link.js'],
            // Versioned: its public address is not its path, and stays.
            ['path' => 'build/@Bundle/js/components/tab/tab.js', 'type' => 'js', 'view' => '@Bundle/components/tab/tab', 'publicPath' => '/build/@Bundle/js/components/tab/tab.6dc78917.js'],
        ];

        $assets = RenderDataCompactHelper::compact($layout, true)['assets']['js'];

        $this->assertSame(['path' => 'build/@Bundle/js/components/link/link.js'], $assets[0]);
        $this->assertSame(['path' => 'build/@Bundle/js/components/tab/tab.js', 'publicPath' => '/build/@Bundle/js/components/tab/tab.6dc78917.js'], $assets[1]);
    }
}
