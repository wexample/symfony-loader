<?php

namespace Wexample\SymfonyLoader\Tests\Integration;

use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Wexample\SymfonyLoader\Tests\Traits\LoaderHttpTestTrait;
use Wexample\SymfonyLoader\Twig\ComponentsExtension;

/**
 * A component a page leaves for later is rendered when the browser asks for
 * it as the page wrote it — and only then: the address draws nothing a page
 * did not sign.
 */
class LazyComponentTest extends WebTestCase
{
    use LoaderHttpTestTrait;

    private const string VIEW = '@front/components/lazy-note';

    protected function setUp(): void
    {
        $this->client = static::createClient();
    }

    public function testAComponentIsRenderedAsThePageAskedForIt(): void
    {
        [$props, $signature] = $this->placeholder(['text' => 'hello']);

        $payload = $this->requestJson($this->address(self::VIEW, $props, $signature), false);

        $this->assertResponseIsSuccessful();
        $this->assertStringContainsString('NOTE hello', $payload['body']);
    }

    public function testOtherPropsThanThePagesAreRefused(): void
    {
        [, $signature] = $this->placeholder(['text' => 'hello']);

        $this->requestJson($this->address(self::VIEW, json_encode(['text' => 'something else']), $signature), false);

        $this->assertResponseStatusCodeSame(403);
    }

    public function testAnotherTemplateThanThePagesIsRefused(): void
    {
        [$props, $signature] = $this->placeholder(['text' => 'hello']);

        $this->requestJson($this->address('@front/pages/test-page', $props, $signature), false);

        $this->assertResponseStatusCodeSame(403);
    }

    public function testATemplateAskedForWithoutASignatureIsRefused(): void
    {
        $this->requestJson($this->address(self::VIEW, '', ''), false);

        $this->assertResponseStatusCodeSame(403);
    }

    /**
     * @param array<string, mixed> $props
     *
     * @return array{string, string} the props and the signature the page writes beside the component
     */
    private function placeholder(array $props): array
    {
        $tag = static::getContainer()->get(ComponentsExtension::class)->componentLazy(self::VIEW, $props);

        $this->assertSame(1, preg_match('/data-component-lazy-props="([^"]*)"/', $tag, $written));
        $this->assertSame(1, preg_match('/data-component-lazy-signature="([^"]*)"/', $tag, $signed));

        return [html_entity_decode($written[1], ENT_QUOTES | ENT_HTML5), $signed[1]];
    }

    private function address(string $path, string $props, string $signature): string
    {
        return '/_system/component/render?'.http_build_query(array_filter(['path' => $path, 'props' => $props, 'signature' => $signature], static fn (string $value) => '' !== $value));
    }
}
