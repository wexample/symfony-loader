<?php

namespace Wexample\SymfonyLoader\Tests\Fixtures\Controller\Pages\Demo;

use Wexample\SymfonyHelpers\Traits\BundleClassTrait;
use Wexample\SymfonyLoader\Controller\AbstractPagesController;
use Wexample\SymfonyLoader\WexampleSymfonyLoaderBundle;

/**
 * A controller a bundle ships whose pages are its templates alone: no method
 * for each of them, and no route of its own to name theirs after.
 */
class SampleTemplatesController extends AbstractPagesController
{
    use BundleClassTrait;

    public static function getBundleClassName(): string
    {
        return WexampleSymfonyLoaderBundle::class;
    }
}
