<?php

namespace Wexample\SymfonyLoader\Service;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Routing\RouterInterface;
use Symfony\Contracts\Cache\CacheInterface;
use Wexample\SymfonyHelpers\Attribute\WorkerSafe;

/**
 * The pages an agent may open: the routes saying what they are for it
 * (`options: ['agent' => '…']`, in english) — an application's own —, and the
 * routes of packages the application opens in its configuration
 * (`wexample_symfony_loader.agent_routes`, the same words by route name);
 * each with the pattern of its path and its parameters. The only addresses `navigate` reaches — an agent
 * never composes one: it names a route and fills its parameters, the page
 * writes the path from the pattern the server gives.
 *
 * Read from the router once, kept in the system cache — cleared at each
 * deployment —, read again at each call in debug.
 */
#[WorkerSafe('Holds services only; the routes kept in the system cache.')]
final readonly class AgentRoutesService
{
    /** The route option saying what the page is for an agent. */
    public const string OPTION = 'agent';

    private const string CACHE_KEY = 'wexample_symfony_loader.agent_routes';

    public function __construct(
        private RouterInterface $router,
        #[Autowire(service: 'cache.system')]
        private CacheInterface $cache,
        #[Autowire('%kernel.debug%')]
        private bool $debug = true,
        /** @var array<string, string> by route name, what the page is for an agent */
        private array $configured = [],
    ) {
    }

    /**
     * Each route open to an agent, by name: what it is, the pattern of its
     * path, its parameters — those it needs, and the defaults of the others.
     *
     * @return array<string, array{description: string, path: string, parameters: list<string>, defaults: array<string, string>}>
     */
    public function all(): array
    {
        return $this->debug ? $this->read() : $this->cache->get(self::CACHE_KEY, fn (): array => $this->read());
    }

    /**
     * @return array<string, array{description: string, path: string, parameters: list<string>, defaults: array<string, string>}>
     */
    private function read(): array
    {
        $collection = $this->router->getRouteCollection();

        // A route opened by name that there is not: a slip of the configuration, said.
        if ($unknown = array_diff(array_keys($this->configured), array_keys($collection->all()))) {
            throw new \LogicException(sprintf('wexample_symfony_loader.agent_routes names routes there are not: %s.', implode(', ', $unknown)));
        }

        $routes = [];

        foreach ($collection->all() as $name => $route) {
            $description = $this->configured[$name] ?? $route->getOption(self::OPTION);

            if (! is_string($description) || '' === trim($description)) {
                continue;
            }

            $variables = $route->compile()->getPathVariables();
            $defaults = array_map('strval', array_filter(
                array_intersect_key($route->getDefaults(), array_flip($variables)),
                'is_scalar',
            ));

            $routes[$name] = [
                'description' => trim($description),
                'path' => $route->getPath(),
                'parameters' => array_values(array_diff($variables, array_keys($defaults), ['_locale'])),
                'defaults' => $defaults,
            ];
        }

        return $routes;
    }
}
