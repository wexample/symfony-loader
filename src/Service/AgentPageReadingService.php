<?php

namespace Wexample\SymfonyLoader\Service;

use Twig\Environment;
use Wexample\SymfonyLoader\Exception\AgentContractUnknownException;

/**
 * What a page read of itself for an agent, completed with what the server
 * says of it before a model reads it.
 *
 * A page sends what it alone knows: its components — their ids, their
 * labels, their state, the names of their actions — and, for each kind, the
 * view its contract is read from (`contracts`). What a kind is and what its
 * actions do — the descriptions, the schemas — is read here, from the
 * `.ai.yml` files deployed with the code (AgentContractService), and joined
 * as `types`: a text a browser sends is a text anyone may have written, and
 * none of a contract's travels through one.
 *
 * A view with no contract, a contract of another kind, an action it does
 * not declare: refused (AgentContractUnknownException).
 */
class AgentPageReadingService
{
    /** What a page names a contract by: a view, as twig names a template. */
    final public const string VIEW_PATTERN = '#^@?[A-Za-z0-9_\-]+(/[A-Za-z0-9_\-.]+)*$#';

    /** What a component says of itself in a reading that only the server may say. */
    private const array CONTRACT_KEYS = ['description', 'knowledge'];

    public function __construct(
        private readonly AgentContractService $contracts,
        private readonly Environment $twig,
    ) {
    }

    /**
     * A tool's answer as the page sent it; given back as it is when it names
     * no contract.
     */
    public function complete(mixed $reading): mixed
    {
        if (! is_array($reading) || ! is_array($reading['contracts'] ?? null)) {
            return $reading;
        }

        $contracts = [];

        foreach ($reading['contracts'] as $type => $view) {
            $contracts[$type] = $this->contract($view, (string) $type);
        }

        $used = [];
        $components = $this->components(is_array($reading['components'] ?? null) ? $reading['components'] : [], $contracts, $used);
        $completed = [];

        // In the page's order, the kinds where it named their contracts.
        foreach ($reading as $key => $value) {
            if ('contracts' === $key) {
                $completed['types'] = $this->types($contracts, $used);
            } elseif ('components' === $key) {
                $completed['components'] = $components;
            } else {
                $completed[$key] = $value;
            }
        }

        return $completed;
    }

    /**
     * The components as the page sent them, each checked against the
     * contract of its kind: what it says of itself that a contract says is
     * the server's — its own contract's, when it has one apart
     * (`contract`, a kind of field saying what it is for).
     *
     * @param array<int, mixed> $components
     * @param array<string, array<string, mixed>> $contracts
     * @param array<string, array<string, true>> $used The actions the reading names, by kind.
     *
     * @return list<array<string, mixed>>
     */
    private function components(array $components, array $contracts, array &$used): array
    {
        $completed = [];

        foreach ($components as $component) {
            // A region among what a component holds is no component: kept as
            // the page sent it, what stands in it completed.
            if (is_array($component) && is_string($component['zone'] ?? null)) {
                if (is_array($component['children'] ?? null)) {
                    $component['children'] = $this->components($component['children'], $contracts, $used);
                }

                $completed[] = $component;

                continue;
            }

            $type = is_array($component) && is_string($component['type'] ?? null) ? $component['type'] : null;
            $contract = $contracts[$type] ?? throw new AgentContractUnknownException(sprintf('A component of kind "%s" in a reading that names no contract for it.', $type ?? get_debug_type($component)));

            foreach (self::CONTRACT_KEYS as $key) {
                unset($component[$key]);
            }

            if (isset($component['contract'])) {
                $own = $this->contract($component['contract'], $type);

                foreach (self::CONTRACT_KEYS as $key) {
                    if (($own[$key] ?? null) && ($own[$key] ?? null) !== ($contract[$key] ?? null)) {
                        $component[$key] = $own[$key];
                    }
                }

                $contract = $own;
                unset($component['contract']);
            }

            // Its actions by name — a list, or, as a frame gives them, by name
            // with their arguments.
            $actions = is_array($component['actions'] ?? null) ? $component['actions'] : [];

            foreach (array_is_list($actions) ? $actions : array_keys($actions) as $action) {
                if (! is_string($action) || ! isset($contract['actions'][$action])) {
                    throw new AgentContractUnknownException(sprintf('No action "%s" in the contract of "%s".', is_string($action) ? $action : get_debug_type($action), $type));
                }

                $used[$type][$action] = true;
            }

            if (is_array($component['children'] ?? null)) {
                $component['children'] = $this->components($component['children'], $contracts, $used);
            }

            $completed[] = $component;
        }

        return $completed;
    }

    /**
     * Each kind described once, with the actions the reading names of it.
     *
     * @param array<string, array<string, mixed>> $contracts
     * @param array<string, array<string, true>> $used
     *
     * @return array<string, array<string, mixed>>
     */
    private function types(array $contracts, array $used): array
    {
        $types = [];

        foreach ($contracts as $type => $contract) {
            $actions = [];

            foreach (array_intersect_key($contract['actions'] ?? [], $used[$type] ?? []) as $name => $action) {
                $schema = $action['inputSchema'] ?? [];
                $actions[$name] = [
                    ...(isset($action['description']) ? ['description' => $action['description']] : []),
                    // A schema saying nothing — an object of no property — is left out.
                    ...((array) ($schema['properties'] ?? []) || ($schema['required'] ?? []) ? ['inputSchema' => $schema] : []),
                    ...(($action['annotations'] ?? []) ? ['annotations' => $action['annotations']] : []),
                    ...(isset($action['intent']) ? ['intent' => $action['intent']] : []),
                ];
            }

            $types[$type] = [
                ...(($contract['description'] ?? null) ? ['description' => $contract['description']] : []),
                ...(($contract['knowledge'] ?? []) ? ['knowledge' => $contract['knowledge']] : []),
                ...(($contract['scope'] ?? []) ? ['scope' => $contract['scope']] : []),
                // Empty, an object all the same: `[]` is a list to whoever reads the JSON.
                'actions' => $actions ?: new \stdClass(),
            ];
        }

        return $types;
    }

    /**
     * The contract a view holds, for a component of the kind given.
     *
     * @return array<string, mixed>
     */
    private function contract(mixed $view, string $type): array
    {
        $contract = is_string($view) && preg_match(self::VIEW_PATTERN, $view) && ! str_contains($view, '..')
            ? $this->contracts->resolve($this->twig, $view)
            : null;

        if (null === $contract) {
            throw new AgentContractUnknownException(sprintf('No agent contract at "%s".', is_string($view) ? $view : get_debug_type($view)));
        }

        if ($contract['type'] !== $type) {
            throw new AgentContractUnknownException(sprintf('The contract at "%s" is a "%s", not a "%s".', $view, $contract['type'] ?? '', $type));
        }

        return $contract;
    }
}
