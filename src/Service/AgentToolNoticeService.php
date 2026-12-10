<?php

namespace Wexample\SymfonyLoader\Service;

use Twig\Environment;
use Wexample\SymfonyHelpers\Attribute\WorkerSafe;
use Wexample\SymfonyLoader\Helper\AgentToolNoticeHelper;

/**
 * What to say with a page tool's answer for an agent to use it: the notices
 * the tool declares beside its description — how to call it is said before,
 * with its definition; how to read what it answers, after, with the answer
 * that calls for it. A tool carries its own notice wherever it is used:
 * nothing of it is whoever drives the agent's to know.
 *
 * `act` runs a component's action: the notices of that action, in the
 * component's contract, are said first, then the tool's own.
 */
#[WorkerSafe('Holds services only.')]
final readonly class AgentToolNoticeService
{
    /** The code the page answers an action asked without arguments its schema requires. */
    public const string ERROR_ARGUMENT_MISSING = 'argument_missing';

    public function __construct(
        private AgentPageToolsService $tools,
        private AgentContractService $contracts,
        private Environment $twig,
    ) {
    }

    /**
     * @param string            $tool     The page tool that answered, by name.
     * @param array<int, mixed> $results  What it answered.
     * @param mixed             $contract The view of the contract of the component it acted on, as the page names it.
     * @param mixed             $action   The action it ran of it.
     *
     * @return list<string>
     */
    public function forAnswer(string $tool, array $results, mixed $contract = null, mixed $action = null): array
    {
        $notices = $this->tools->notices($tool);

        if ($this->isView($contract) && is_string($action)) {
            $own = $this->contracts->notices($this->twig, $contract, $action);
            $notices = [
                'answer' => $own['answer'] + $notices['answer'],
                'errors' => $own['errors'] + $notices['errors'],
            ];
        }

        return AgentToolNoticeHelper::matching($results, $notices['answer'], $notices['errors']);
    }

    /**
     * An action refused for want of arguments (`argument_missing`, `missing`
     * naming them), given what each is, as the action's contract declares
     * it (`expects`): the agent is shown an action's name in the frame, never
     * its arguments — what it lacks, it learns here, in the same answer.
     * Read from the server's files, never from what the page sent.
     *
     * @param array<int, mixed> $results
     *
     * @return array<int, mixed>
     */
    public function withExpectedArguments(array $results, mixed $contract, mixed $action): array
    {
        if (! $this->isView($contract) || ! is_string($action)) {
            return $results;
        }

        $properties = (array) ($this->contracts->resolve($this->twig, $contract)['actions'][$action]['inputSchema']['properties'] ?? []);

        return array_map(static function (mixed $result) use ($properties): mixed {
            if (! is_array($result) || self::ERROR_ARGUMENT_MISSING !== ($result['error'] ?? null) || ! is_array($result['missing'] ?? null)) {
                return $result;
            }

            $expects = array_intersect_key($properties, array_flip(array_filter($result['missing'], is_string(...))));

            return $expects ? $result + ['expects' => $expects] : $result;
        }, $results);
    }

    /**
     * How to read the page's own frame (`pageOutline()`, handed to the agent
     * with each turn): what find_components answers by ids holds a frame too, its notices
     * read both — said by the tool, never by whoever shows the frame.
     *
     * @param array<string, mixed> $frame
     *
     * @return list<string>
     */
    public function forFrame(array $frame): array
    {
        return $this->forAnswer(AgentPageToolsService::TOOL_FIND_COMPONENTS, [$frame]);
    }

    /** A view as a page may name one: a text a browser sends, checked before a file is looked for. */
    private function isView(mixed $view): bool
    {
        return is_string($view) && preg_match(AgentPageReadingService::VIEW_PATTERN, $view) && ! str_contains($view, '..');
    }
}
