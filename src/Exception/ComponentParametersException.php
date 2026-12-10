<?php

namespace Wexample\SymfonyLoader\Exception;

use InvalidArgumentException;

/**
 * A component drawn with parameters its schema refuses — one missing, one
 * of the wrong type, one it does not take —: said while developing, where
 * the template calling it is, rather than found later as a page drawn
 * wrong or a component an agent cannot name.
 */
class ComponentParametersException extends InvalidArgumentException
{
    /**
     * @param string[] $faults what the schema refused, one line a fault
     */
    public static function forView(string $view, string $schemaPath, array $faults): self
    {
        return new self(sprintf(
            'The component "%s" is drawn with parameters its schema (%s) refuses: %s',
            $view,
            basename($schemaPath),
            implode('; ', $faults)
        ));
    }
}
