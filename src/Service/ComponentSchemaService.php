<?php

namespace Wexample\SymfonyLoader\Service;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Twig\Environment;
use Wexample\PhpJsonSchema\Class\JsonSchemaRegistry;
use Wexample\PhpJsonSchema\Helper\JsonSchemaHelper;
use Wexample\SymfonyHelpers\Attribute\WorkerSafe;
use Wexample\SymfonyLoader\Exception\ComponentParametersException;
use Wexample\SymfonyLoader\Helper\ComponentPathHelper;
use Wexample\SymfonyLoader\Twig\VueExtension;
use Wexample\SymfonyTemplate\Helper\TemplateHelper;

/**
 * What a component takes, checked as it is drawn: the parameters a template
 * calling it hands over, against the schema beside its template
 * (`<name>.schema.json`, the design system's `schema` format) — a twig
 * component's as it is registered, a vue's props as `vue()` draws it. Only
 * while developing: a schema is the contract, not a guard a page pays for.
 *
 * The parameters are what the template is handed, less what the loader
 * hands every component besides (NOT_PARAMETERS) and what a template's
 * markup takes (TemplateHelper::stripTwigContextKeys, as symfony-forms reads
 * a field's context); a nested `options` bag — a twig helper's last
 * argument — is read as parameters of their own, those given beside it
 * first; a parameter given as null is one not given, as `|default` reads it.
 * A vue's props are read as the schema names things, `iconOnly` as
 * `icon_only`, its `modelValue` as the `value` it holds. A property the
 * schema fixes (`const`, a field's `type`) is what the component is: given
 * by the schema when the call does not say it, checked when it does.
 *
 * The schema is the file itself, or a file pointing into a directory of
 * schemas (`{"$ref": "../../schemas/web/button.schema.json"}`, a copy of the
 * json-schema norm), resolved there with what it refers to.
 */
class ComponentSchemaService
{
    final public const string FILE_EXTENSION = '.schema.json';

    /**
     * What a template is handed beside the component's parameters: the
     * render pass and the node, the markup's own (`class`, `attr`, `id`…),
     * what tells the browser how to mount it and what an agent is told.
     */
    private const array NOT_PARAMETERS = [
        'render_pass',
        'component',
        'class',
        'attr',
        'agent',
        'agent_contract',
        'agent_description',
        ComponentService::OPTION_AGENT_SAID,
        'frontend',
        'slots',
        'body',
        'adaptiveResponsePageManager',
    ];

    private const string OPTIONS = 'options';

    // What a vue holds through `v-model`, the value the schema names.
    private const string VUE_MODEL_VALUE = 'model_value';

    private const string CHECKED = 'checked';

    /**
     * A vue's props named otherwise than the schema names the same thing:
     * a field read and never written is `readonly` to a vue, `frozen` to the
     * norm (`field_base.schema.json`).
     */
    private const array VUE_NAMES = [
        self::VUE_MODEL_VALUE => self::VALUE,
        'readonly' => 'frozen',
    ];

    /**
     * What a vue is told about drawing itself, not about what it is: whether
     * it translates its own labels (`translate`, false when the page already
     * did). No schema names it.
     */
    private const array VUE_NOT_PARAMETERS = [
        'translate',
    ];

    private const string VALUE = 'value';

    /**
     * The schemas read, by the file they were read from, with the time it
     * was last changed: read again when it changes.
     *
     * @var array<string, array{mtime: int|false, schema: object}>
     */
    #[WorkerSafe('Schemas read from the files beside the templates, the same for every request; only read while developing.')]
    private array $schemas = [];

    public function __construct(
        #[Autowire('%kernel.debug%')]
        private readonly bool $debug = false,
    ) {
    }

    /**
     * @param array<string, mixed> $parameters what the template of the component is handed
     *
     * @throws ComponentParametersException when the schema refuses them
     */
    public function check(
        Environment $twig,
        string $view,
        array $parameters,
    ): void {
        $this->checkData($twig, $view, $this->parametersOf($parameters));
    }

    /**
     * @param array<string, mixed> $props what `vue()` hands the vue
     *
     * @throws ComponentParametersException when the schema refuses them
     */
    public function checkVue(
        Environment $twig,
        string $view,
        array $props,
    ): void {
        $parameters = [];

        foreach ($props as $name => $value) {
            if (in_array($name, self::VUE_NOT_PARAMETERS, true)) {
                continue;
            }

            $name = is_string($name) ? $this->snakeCase($name) : $name;
            // A model holding yes or no is a switch's, a box's: whether it is
            // on (`checked`), the norm's `value` what it posts while it is.
            $name = self::VUE_MODEL_VALUE === $name && is_bool($value) ? self::CHECKED : $name;
            $parameters[self::VUE_NAMES[$name] ?? $name] = $value;
        }

        $this->checkData($twig, $view, $this->parametersOf($parameters));
    }

    /**
     * The schema beside a component's template, null when it has none.
     */
    public function find(
        Environment $twig,
        string $view,
    ): ?object {
        $path = $this->findPath($twig, $view);

        return null === $path ? null : $this->read($path);
    }

    /**
     * @param array<string, mixed> $parameters
     *
     * @return array<string, mixed>
     */
    public function parametersOf(array $parameters): array
    {
        $parameters = TemplateHelper::stripTwigContextKeys($parameters, self::NOT_PARAMETERS);

        $options = $parameters[self::OPTIONS] ?? null;

        if (is_array($options) && ([] === $options || ! array_is_list($options))) {
            $options = TemplateHelper::stripTwigContextKeys($options, self::NOT_PARAMETERS);
            unset($parameters[self::OPTIONS]);
            $parameters += $options;
        }

        return array_filter($parameters, fn (mixed $value): bool => null !== $value);
    }

    private function checkData(
        Environment $twig,
        string $view,
        array $parameters,
    ): void {
        if (! $this->debug) {
            return;
        }

        $path = $this->findPath($twig, $view);

        if (null === $path) {
            return;
        }

        $schema = $this->read($path);

        foreach ($schema->properties ?? [] as $name => $property) {
            if (is_object($property) && property_exists($property, 'const') && ! array_key_exists($name, $parameters)) {
                $parameters[$name] = $property->const;
            }
        }

        if ($faults = JsonSchemaHelper::validate($schema, (object) $parameters)) {
            throw ComponentParametersException::forView($view, $path, $faults);
        }
    }

    /**
     * Beside the template — a component's, or a vue's —, null when there is
     * none.
     */
    private function findPath(
        Environment $twig,
        string $view,
    ): ?string {
        $loader = $twig->getLoader();

        foreach ([TemplateHelper::TEMPLATE_FILE_EXTENSION, VueExtension::TEMPLATE_FILE_EXTENSION] as $extension) {
            // `components/button` drawn from `components/button/button`.
            $view = ComponentPathHelper::resolveView($twig, $view, $extension);

            if ($loader->exists($view . $extension)) {
                $path = substr($loader->getSourceContext($view . $extension)->getPath(), 0, -strlen($extension)) . self::FILE_EXTENSION;

                return is_file($path) ? $path : null;
            }
        }

        return null;
    }

    private function read(string $path): object
    {
        $mtime = filemtime($path);

        if (($this->schemas[$path]['mtime'] ?? null) !== $mtime) {
            $this->schemas[$path] = ['mtime' => $mtime, 'schema' => $this->resolve($path)];
        }

        return $this->schemas[$path]['schema'];
    }

    /**
     * The schema whole, read in the directory it lives in: the file itself,
     * or the one a pointer file refers to.
     */
    private function resolve(string $path): object
    {
        $schema = json_decode(file_get_contents($path), false, 512, JSON_THROW_ON_ERROR);
        $reference = $schema->{'$ref'} ?? null;

        if (is_string($reference) && ! str_starts_with($reference, '#')) {
            $path = dirname($path) . '/' . explode('#', $reference, 2)[0];
        }

        return (new JsonSchemaRegistry())
            ->addDirectory(dirname($path))
            ->resolve(basename($path, self::FILE_EXTENSION));
    }

    private function snakeCase(string $name): string
    {
        return strtolower(preg_replace('/(?<!^)[A-Z]/', '_$0', $name));
    }
}
