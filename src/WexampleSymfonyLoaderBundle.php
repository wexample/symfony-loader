<?php

namespace Wexample\SymfonyLoader;

use Symfony\Component\DependencyInjection\ContainerBuilder;
use Wexample\SymfonyHelpers\Class\AbstractBundle;
use Wexample\SymfonyHelpers\Interface\LoaderBundleInterface;
use Wexample\SymfonyLoader\DependencyInjection\Compiler\LoaderTemplatesCompilerPass;

class WexampleSymfonyLoaderBundle extends AbstractBundle implements LoaderBundleInterface
{
    public function build(ContainerBuilder $container): void
    {
        parent::build($container);

        $container->addCompilerPass(
            new LoaderTemplatesCompilerPass()
        );
    }
}
