<?php

namespace Wexample\SymfonyLoader\Service;

use stdClass;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Yaml\Yaml;
use Wexample\SymfonyHelpers\Attribute\WorkerSafe;
use Wexample\SymfonyLoader\Exception\AgentPageToolUnknownException;

/**
 * The tools a page offers an agent, as the server declares them: what each
 * is for and the schema of its arguments, read from the `.ai.yml` beside the
 * script running them (AgentToolsService.ts).
 *
 * The page names the tools it offers — it knows which are there, a
 * navigation may change them —, and names only: what a model is told of a
 * tool is read here, never taken from the page. A name declared nowhere is
 * refused (AgentPageToolUnknownException).
 */
class AgentPageToolsService
{
    final public const string FILE = '/assets/js/Services/AgentToolsService.ai.yml';

    /** The tool looking closer at the page: by ids, its answer holds a frame, as the page's own. */
    final public const string TOOL_FIND_COMPONENTS = 'find_components';

    /** The tool reading a part of the page whole: its answer holds a frame too. */
    final public const string TOOL_ZOOM = 'zoom';

    /** The tool opening a page, by a route the server lists (AgentRoutesService). */
    final public const string TOOL_NAVIGATE = 'navigate';

    /**
     * @var array<string, array<string, mixed>>|null
     */
    #[WorkerSafe('What a file deployed with the code says; read again at each call in debug.')]
    private ?array $definitions = null;

    /**
     * @var array<string, mixed>|null
     */
    #[WorkerSafe('What a file deployed with the code says; read again at each call in debug.')]
    private ?array $file = null;

    public function __construct(
        #[Autowire('%kernel.debug%')]
        private readonly bool $debug = true,
        private readonly ?AgentRoutesService $routes = null,
    ) {
    }

    /**
     * Every tool declared, by name, as MCP describes a tool.
     *
     * @return array<string, array{name: string, description: string, inputSchema: array<string, mixed>, annotations?: array<string, mixed>}>
     */
    public function all(): array
    {
        if (null !== $this->definitions && ! $this->debug) {
            return $this->definitions;
        }

        $definitions = [];

        foreach ($this->file()['tools'] ?? [] as $name => $tool) {
            $schema = $tool['input_schema'] ?? [];
            $schema['type'] ??= 'object';
            $schema['properties'] = empty($schema['properties']) ? new stdClass() : $schema['properties'];

            $definitions[$name] = [
                'name' => $name,
                'description' => $tool['description'] ?? '',
                'inputSchema' => $schema,
                ...(isset($tool['annotations']) ? ['annotations' => $tool['annotations']] : []),
            ];
        }

        if (isset($definitions[self::TOOL_NAVIGATE]) && null !== $this->routes) {
            $definitions[self::TOOL_NAVIGATE] = $this->withRoutes($definitions[self::TOOL_NAVIGATE], $this->routes->all());
        }

        return $this->definitions = $definitions;
    }

    /**
     * How to read what a tool answers: by what the answer holds (`answer`)
     * and by the code it failed on (`errors`) — the tool's own, over those
     * any tool of the page may answer (the file's). Never sent with the
     * tool's definition: said with an answer that calls for them
     * (AgentToolNoticeService).
     *
     * @return array{answer: array<string, string>, errors: array<string, string>}
     */
    public function notices(string $name): array
    {
        $file = $this->file();
        $tool = $file['tools'][$this->get($name)['name']] ?? [];

        return [
            'answer' => ($tool['answer'] ?? []) + ($file['answer'] ?? []),
            'errors' => ($tool['errors'] ?? []) + ($file['errors'] ?? []),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function file(): array
    {
        if (null === $this->file || $this->debug) {
            $this->file = Yaml::parseFile(dirname(__DIR__, 2).self::FILE);
        }

        return $this->file;
    }

    /**
     * `navigate` given the routes it reaches: each a value of `route`, said
     * beside itself — what it is, what it needs (`anyOf` of `const`s) —,
     * never an address, which a model would take to compose others.
     *
     * @param array<string, mixed>                                                  $definition
     * @param array<string, array{description: string, parameters: list<string>}> $routes
     *
     * @return array<string, mixed>
     */
    private function withRoutes(array $definition, array $routes): array
    {
        if ([] === $routes) {
            return $definition;
        }

        $definition['inputSchema']['properties']['route'] = [
            'description' => $definition['inputSchema']['properties']['route']['description'] ?? '',
            'anyOf' => array_map(
                static fn (string $name, array $route): array => [
                    'const' => $name,
                    'description' => $route['description'].($route['parameters'] ? ' ('.implode(', ', $route['parameters']).')' : ''),
                ],
                array_keys($routes),
                $routes,
            ),
        ];

        return $definition;
    }

    /**
     * @return array{name: string, description: string, inputSchema: array<string, mixed>, annotations?: array<string, mixed>}
     */
    public function get(string $name): array
    {
        $definitions = $this->all();

        return $definitions[$name] ?? throw new AgentPageToolUnknownException($name, array_keys($definitions));
    }

    /**
     * The names a page sent, each one a tool declared here: a list of
     * strings, or a failure naming the first that is not.
     *
     * @param array<int, mixed> $names
     *
     * @return list<string>
     */
    public function known(array $names): array
    {
        $known = [];

        foreach ($names as $name) {
            $known[] = $this->get(is_string($name) ? $name : get_debug_type($name))['name'];
        }

        return array_values(array_unique($known));
    }
}
