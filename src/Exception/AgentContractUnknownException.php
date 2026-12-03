<?php

namespace Wexample\SymfonyLoader\Exception;

use RuntimeException;

/**
 * A page read of itself names a contract the server cannot stand behind: a
 * view with no `.ai.yml`, one of another kind than the component it is given
 * for, an action its contract does not declare. Refused, rather than
 * completed on the page's word.
 */
class AgentContractUnknownException extends RuntimeException
{
}
