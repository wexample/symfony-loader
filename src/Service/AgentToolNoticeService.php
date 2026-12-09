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
     * How to read the page's own frame (`pageOutline()`, handed to the agent
     * with each turn): what page_outline answers is a frame too, its notices
     * read both — said by the tool, never by whoever shows the frame.
     *
     * @param array<string, mixed> $frame
     *
     * @return list<string>
     */
    public function forFrame(array $frame): array
    {
        return $this->forAnswer(AgentPageToolsService::TOOL_PAGE_OUTLINE, [$frame]);
    }

    /** A view as a page may name one: a text a browser sends, checked before a file is looked for. */
    private function isView(mixed $view): bool
    {
        return is_string($view) && preg_match(AgentPageReadingService::VIEW_PATTERN, $view) && ! str_contains($view, '..');
    }
}
