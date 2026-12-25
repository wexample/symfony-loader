<?php

namespace Wexample\SymfonyLoader\Service;

use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * What a page hands the browser beside a component it leaves for later: the
 * proof that the page itself asked for that component, with those props. The
 * address that renders it takes nothing else — it would otherwise draw any
 * template of the application, with any variables, for whoever asks.
 */
final readonly class ComponentLazySignatureService
{
    public function __construct(
        #[Autowire('%kernel.secret%')]
        private string $secret,
    ) {
    }

    /**
     * @param string $props the props as the page wrote them, or nothing
     */
    public function sign(
        string $path,
        string $props
    ): string {
        return hash_hmac('sha256', $path."\n".$props, $this->secret);
    }

    public function isValid(
        string $path,
        string $props,
        string $signature
    ): bool {
        return hash_equals($this->sign($path, $props), $signature);
    }
}
