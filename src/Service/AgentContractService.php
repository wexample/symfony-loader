<?php

namespace Wexample\SymfonyLoader\Service;

use InvalidArgumentException;
use stdClass;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Yaml\Yaml;
use Twig\Environment;
use Wexample\SymfonyHelpers\Attribute\WorkerSafe;
use Wexample\SymfonyLoader\Rendering\RenderNode\ComponentRenderNode;
use Wexample\SymfonyLoader\Twig\VueExtension;
use Wexample\SymfonyTemplate\Helper\TemplateHelper;

/**
 * What an agent is told about a component, read from the `.ai.yml` beside its
 * template: the kind of piece it is, what it is for, and the actions it offers,
 * each with the schema of its arguments. The script beside it runs the actions;
 * this file says which there are, so that they can be read without a page — by
 * the inventory, the server, another language.
 *
 * A contract may extend another component's (`extends`): a switch for the
 * colour scheme is a switch, and only says what it is for. It may name what
 * the application knows of it (`knowledge`, keys of its knowledge base), for
 * the agent to read when the description is not enough.
 *
 * Written in english and never translated: a description is an instruction, as
 * a schema is, and one wording is what gets tested. What the agent finds in the
 * user's language is what the user sees — the labels, the content.
 */
class AgentContractService
{
    final public const string FILE_EXTENSION = '.ai.yml';

    /**
     * The view whose contract a component takes, in place of its own view's:
     * a form, drawn from the application's template, is the loader's form to
     * an agent — and a component whose purpose its kind does not say, where
     * it is drawn, takes a contract extending its own that does (a board is
     * the scenario's editor here, a pipeline's there). A vue takes it as its
     * `agentContract` prop. Always a file: what an agent is told is written
     * on the server, never handed to a page as a text to send back.
     */
    final public const string OPTION_AGENT_CONTRACT = 'agent_contract';

    /**
     * What an action does, as an agent picks its tools by it (`intent`):
     * reads and changes nothing; changes what is shown and no data — opens,
     * selects, moves through pages —; changes data; takes data away. Said
     * on the action, else read from its hints (`readOnlyHint`,
     * `destructiveHint`), else a change of data.
     */
    final public const string INTENT_READ = 'read';
    final public const string INTENT_VIEW = 'view';
    final public const string INTENT_EDIT = 'edit';
    final public const string INTENT_DESTROY = 'destroy';
    final public const array INTENTS = [self::INTENT_READ, self::INTENT_VIEW, self::INTENT_EDIT, self::INTENT_DESTROY];

    /**
     * How an action is named: lower case, words joined by `_` — `toggle`,
     * `pick_slot`. One norm, so that whatever drives an agent may write a name
     * the model wrote otherwise back into it (`Toggle`, `pick slot`).
     */
    final public const string ACTION_NAME_PATTERN = '/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/';

    /**
     * The files already read, by view, with the time they were read at: one
     * changed since — while developing, a worker serving on — is read again.
     * Out of debug the files are the ones deployed with the code, and what
     * was read stays without asking the disk again.
     *
     * @var array<string, array{mtime: int|null, declaration: array|null}>
     */
    #[WorkerSafe('A cache of what the component files say, checked against the files in debug.')]
    private array $declarations = [];

    /**
     * Where each view's contract would be, found once: finding it means
     * loading the template's whole source to learn its path.
     *
     * @var array<string, string|null>
     */
    #[WorkerSafe('Template locations, fixed for the code deployed; a missing one is looked for again in debug.')]
    private array $paths = [];

    public function __construct(
        #[Autowire('%kernel.debug%')]
        private readonly bool $debug = true,
    ) {
    }

    /**
     * The contract the browser is handed for a component that has one, null
     * otherwise. Whether an agent is shown it is settled in the page, where
     * nesting is known: a component saying nothing follows what holds it —
     * an item of an exposed menu is exposed —, so every one carries its own.
     */
    public function forComponent(
        Environment $twig,
        ComponentRenderNode $component,
    ): ?array {
        return $this->resolve($twig, $component->options[self::OPTION_AGENT_CONTRACT] ?? $component->getView());
    }

    /**
     * The contract of a view, its parent's merged under it — with the view
     * it was read from (`view`): what a page names it by when it reads
     * itself, for the server to read it again (AgentPageReadingService).
     */
    public function resolve(
        Environment $twig,
        string $view,
    ): ?array {
        $declaration = $this->read($twig, $view);

        if (null === $declaration) {
            return null;
        }

        $parent = isset($declaration['extends'])
            ? $this->resolve($twig, $declaration['extends']) ?? []
            : [];

        $actions = $parent['actions'] ?? [];

        foreach ($declaration['actions'] ?? [] as $name => $action) {
            $actions[$name] = $this->buildAction($name, $action ?? []);
        }

        // What the application knows of it, by the keys of its knowledge base
        // (symfony-knowledge): read by the agent when it needs more than the
        // description — its own keys, else the contract it extends.
        $knowledge = array_values(array_filter(array_map(strval(...), (array) ($declaration['knowledge'] ?? $parent['knowledge'] ?? []))));

        // What part of the application it serves (`scope`) — the scenario's
        // editing, the navigation… —, by which an agent narrows a reading:
        // its own, else the contract it extends; a component that says none
        // takes the one of what holds it, on the page.
        $scope = array_values(array_filter(array_map(strval(...), (array) ($declaration['scope'] ?? $parent['scope'] ?? []))));

        return [
            'type' => $declaration['type'] ?? $parent['type'] ?? null,
            'view' => $view,
            'description' => $declaration['description'] ?? $parent['description'] ?? null,
            ...($knowledge ? ['knowledge' => $knowledge] : []),
            ...($scope ? ['scope' => $scope] : []),
            'actions' => $actions,
        ];
    }

    /**
     * The parameter a component of this view is named by for an agent
     * (`named_by`, `label` most often) — its own, else the contract it
     * extends —, null when its name is made of what it holds (a table by its
     * columns) or it needs none. Never handed to the browser: the loader
     * reads the parameter, checked against the component's schema, into
     * what the agent is told (`agent_said.label`).
     */
    public function namedBy(
        Environment $twig,
        string $view,
    ): ?string {
        $declaration = $this->read($twig, $view);

        if (null === $declaration) {
            return null;
        }

        return $declaration['named_by']
            ?? (isset($declaration['extends']) ? $this->namedBy($twig, $declaration['extends']) : null);
    }

    /**
     * How to read what an action of a view's contract answers: by what the
     * answer holds (`answer`) and by the code it failed on (`errors`) — the
     * action's own, over the contract's, over those of the contract it
     * extends. Never handed to the browser nor said with the contract: said
     * with an answer that calls for them (AgentToolNoticeService).
     *
     * @return array{answer: array<string, string>, errors: array<string, string>}
     */
    public function notices(
        Environment $twig,
        string $view,
        string $action,
    ): array {
        $declaration = $this->read($twig, $view);

        if (null === $declaration) {
            return ['answer' => [], 'errors' => []];
        }

        $parent = isset($declaration['extends'])
            ? $this->notices($twig, $declaration['extends'], $action)
            : ['answer' => [], 'errors' => []];
        $own = $declaration['actions'][$action] ?? [];

        return [
            'answer' => ($own['answer'] ?? []) + ($declaration['answer'] ?? []) + $parent['answer'],
            'errors' => ($own['errors'] ?? []) + ($declaration['errors'] ?? []) + $parent['errors'],
        ];
    }

    /**
     * The file beside the template — a component's, or a vue's —, null when
     * there is none.
     */
    private function read(
        Environment $twig,
        string $view,
    ): ?array {
        $cached = $this->declarations[$view] ?? null;

        if (null !== $cached && ! $this->debug) {
            return $cached['declaration'];
        }

        $path = $this->findPath($twig, $view);
        $mtime = null !== $path && is_file($path) ? filemtime($path) : null;

        if (null !== $cached && $cached['mtime'] === $mtime) {
            return $cached['declaration'];
        }

        $declaration = null !== $mtime ? Yaml::parseFile($path) : null;
        $this->declarations[$view] = ['mtime' => $mtime, 'declaration' => $declaration];

        return $declaration;
    }

    private function findPath(
        Environment $twig,
        string $view,
    ): ?string {
        if (array_key_exists($view, $this->paths)) {
            return $this->paths[$view];
        }

        $path = $this->findFile($twig, $view);

        // While developing, a template not there yet may be by the next page.
        if (null !== $path || ! $this->debug) {
            $this->paths[$view] = $path;
        }

        return $path;
    }

    /**
     * Where the file would be, beside the template — a component's, or a
     * vue's —, null when there is no template to stand beside.
     */
    private function findFile(
        Environment $twig,
        string $view,
    ): ?string {
        $loader = $twig->getLoader();

        foreach ([TemplateHelper::TEMPLATE_FILE_EXTENSION, VueExtension::TEMPLATE_FILE_EXTENSION] as $extension) {
            if ($loader->exists($view . $extension)) {
                return substr(
                    $loader->getSourceContext($view . $extension)->getPath(),
                    0,
                    -strlen($extension)
                ) . self::FILE_EXTENSION;
            }
        }

        // A contract standing alone, beside a script and no template: the
        // loader's form, whose markup is the application's.
        if ($loader->exists($view . self::FILE_EXTENSION)) {
            return $loader->getSourceContext($view . self::FILE_EXTENSION)->getPath();
        }

        return null;
    }

    /**
     * An action as MCP describes a tool, its arguments an object schema even
     * when it takes none.
     */
    private function buildAction(
        string $name,
        array $action,
    ): array {
        if (! preg_match(self::ACTION_NAME_PATTERN, $name)) {
            throw new InvalidArgumentException(sprintf('The agent action "%s" is not named as actions are: lower case, words joined by "_".', $name));
        }

        $schema = $action['input_schema'] ?? [];
        $schema['type'] ??= 'object';
        $schema['properties'] = empty($schema['properties'])
            ? new stdClass()
            : $schema['properties'];

        $annotations = $action['annotations'] ?? [];
        $intent = $action['intent'] ?? match (true) {
            (bool) ($annotations['readOnlyHint'] ?? false) => self::INTENT_READ,
            (bool) ($annotations['destructiveHint'] ?? false) => self::INTENT_DESTROY,
            default => self::INTENT_EDIT,
        };

        if (! in_array($intent, self::INTENTS, true)) {
            throw new InvalidArgumentException(sprintf('The agent action "%s" says an intent "%s" there is not: %s.', $name, $intent, implode(', ', self::INTENTS)));
        }

        return array_filter([
            'name' => $name,
            'description' => $action['description'] ?? null,
            'inputSchema' => $schema,
            'annotations' => $action['annotations'] ?? null,
            'intent' => $intent,
        ], fn (mixed $value) => null !== $value);
    }
}
