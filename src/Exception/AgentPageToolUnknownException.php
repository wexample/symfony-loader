<?php

namespace Wexample\SymfonyLoader\Exception;

use RuntimeException;

/**
 * A page named a tool the server declares nowhere: refused, rather than
 * handed to a model on the page's word.
 */
class AgentPageToolUnknownException extends RuntimeException
{
    /**
     * @param list<string> $known
     */
    public function __construct(
        public readonly string $name,
        public readonly array $known,
    ) {
        parent::__construct(sprintf(
            'No page tool "%s": the tools a page may offer an agent are declared on the server (%s).',
            $name,
            implode(', ', $known)
        ));
    }
}
