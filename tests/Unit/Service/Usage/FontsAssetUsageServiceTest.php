<?php

namespace Wexample\SymfonyLoader\Tests\Unit\Service\Usage;

use PHPUnit\Framework\TestCase;
use Wexample\SymfonyLoader\Exception\AssetsNotBuiltException;
use Wexample\SymfonyLoader\Rendering\Asset;
use Wexample\SymfonyLoader\Rendering\AssetsRegistry;
use Wexample\SymfonyLoader\Rendering\RenderNode\AbstractRenderNode;
use Wexample\SymfonyLoader\Rendering\RenderPass;
use Wexample\SymfonyLoader\Service\AssetsRegistryService;
use Wexample\SymfonyLoader\Service\Usage\FontsAssetUsageService;

class FontsAssetUsageServiceTest extends TestCase
{
    public function testAssetNeedsInitialRenderMatchesUsage(): void
    {
        $service = new FontsAssetUsageService($this->createStub(AssetsRegistryService::class));

        $renderPass = new RenderPass('view', new AssetsRegistry(sys_get_temp_dir()));
        $renderPass->usagesConfig = [
            FontsAssetUsageService::getName() => ['list' => []],
        ];
        $renderPass->setUsage(FontsAssetUsageService::getName(), 'default');

        $asset = new Asset('build/bundle/css/view.css', '/build/bundle/css/view.css', FontsAssetUsageService::getName(), Asset::CONTEXT_LAYOUT);
        $asset->usages[FontsAssetUsageService::getName()] = 'default';

        $this->assertTrue($service->assetNeedsInitialRender($asset, $renderPass));

        $renderPass->setUsage(FontsAssetUsageService::getName(), 'other');
        $this->assertFalse($service->assetNeedsInitialRender($asset, $renderPass));
    }

    /**
     * Listed in the manifest and absent from disk: a build still being
     * written. The typed exception is what lets the renderer show its
     * "assets need to be built" page instead of a bare 500.
     */
    public function testCreateAssetIfExistsThrowsWhenRealPathMissing(): void
    {
        $assetsRegistryService = $this->createStub(AssetsRegistryService::class);
        $assetsRegistryService->method('assetExists')->willReturn(true);
        $assetsRegistryService->method('getRealPath')->willReturn('');

        $service = new FontsAssetUsageService($assetsRegistryService);

        $renderNode = new class () extends AbstractRenderNode {
            public function getContextType(): string
            {
                return Asset::CONTEXT_LAYOUT;
            }
        };

        $this->expectException(AssetsNotBuiltException::class);
        $this->invokeCreateAssetIfExists($service, 'build/bundle/css/view.css', $renderNode);
    }

    /**
     * Every instance of a component asks for the same files: what the
     * manifest says of its view is asked once, not again for each of them.
     */
    public function testTheFilesOfAViewAreLookedUpOnceForAllItsInstances(): void
    {
        // Three values on the axis: three files to look for, none of them built.
        $assetsRegistryService = $this->createMock(AssetsRegistryService::class);
        $assetsRegistryService->expects($this->exactly(3))->method('assetExists')->willReturn(false);

        $service = new FontsAssetUsageService($assetsRegistryService);
        $renderPass = $this->renderPassWithFonts(['system', 'editorial', 'mono']);

        foreach (range(1, 4) as $instance) {
            $this->assertFalse($service->addAssetsForRenderNodeAndType(
                $renderPass,
                $this->renderNode(),
                Asset::EXTENSION_CSS,
                '@Bundle/components/badge/badge'
            ));
        }
    }

    /**
     * Looked up once, and still given to each: an instance keeps its own
     * description of the file built for its view.
     */
    public function testEachInstanceIsGivenTheFileBuiltForItsView(): void
    {
        $assetsRegistryService = $this->createStub(AssetsRegistryService::class);
        $assetsRegistryService->method('assetExists')->willReturnCallback(
            static fn (string $path): bool => 'build/@Bundle/css/components/badge/badge.fonts.mono.css' === $path
        );
        $assetsRegistryService->method('getRealPath')->willReturn('/public/build/badge.fonts.mono.css');
        $assetsRegistryService->method('getBuiltPath')->willReturnArgument(0);

        $service = new FontsAssetUsageService($assetsRegistryService);
        $renderPass = $this->renderPassWithFonts(['system', 'editorial', 'mono']);

        foreach (range(1, 2) as $instance) {
            $renderNode = $this->renderNode();

            $this->assertTrue($service->addAssetsForRenderNodeAndType(
                $renderPass,
                $renderNode,
                Asset::EXTENSION_CSS,
                '@Bundle/components/badge/badge'
            ));
            $this->assertCount(1, $renderNode->assets[Asset::EXTENSION_CSS]);
            $this->assertSame(['fonts' => 'mono'], $renderNode->assets[Asset::EXTENSION_CSS][0]->usages);
        }
    }

    /**
     * @param string[] $values
     */
    private function renderPassWithFonts(array $values): RenderPass
    {
        $renderPass = new RenderPass('view', new AssetsRegistry(sys_get_temp_dir()));
        $renderPass->usagesConfig = [
            FontsAssetUsageService::getName() => ['list' => array_fill_keys($values, ['allow_switch' => true])],
        ];

        return $renderPass;
    }

    private function renderNode(): AbstractRenderNode
    {
        return new class () extends AbstractRenderNode {
            public function getContextType(): string
            {
                return Asset::CONTEXT_COMPONENT;
            }
        };
    }

    private function invokeCreateAssetIfExists(
        FontsAssetUsageService $service,
        string $path,
        AbstractRenderNode $renderNode,
    ): mixed {
        $ref = new \ReflectionMethod($service, 'createAssetIfExists');

        return $ref->invoke($service, $path, $renderNode);
    }
}
