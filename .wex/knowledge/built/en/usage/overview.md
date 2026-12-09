`symfony-loader` is a Symfony bundle that replaces the standard `render()` call with `adaptiveRender()`, routing each request through a `RenderPass` that selects between a full HTML response and a JSON envelope depending on whether the request is XHR. Controllers extending `AbstractLoaderController` inherit this pipeline, which also collects and injects Webpack Encore assets — CSS variants for color scheme, responsive breakpoints, density, skin, fonts, and animations — at the end of every HTML response. It targets Symfony developers who need a single rendering path that handles both initial page loads and dynamic partial updates without duplicating controller logic.

## What a page says of itself in the head

Each page names itself in its own translation file, beside what the application says of itself:

| Head | Page key | Application key |
|---|---|---|
| `<title>` | `document_title`, else `page_title` | `front.app.global::name`, appended after a ` \| ` |
| `<meta name="description">`, `og:description` | `page_description` | `front.app.global::meta.description`, in its place when the page has none |

`page_title` also labels the page in the menu, beside its neighbours; `document_title` is what it is called alone, in a search result or a tab — `Data` in the menu, `Tables, file explorers and live lists — Design system` in the head.

A template may still set the `document_title` or `document_meta_description` variable itself, which wins over both. Without `page_description`, every page of a site shares one description, which a search engine then ignores. A page about an entity names it in `document_subject`, which symfony-seo describes in schema.org's words.

## What a bundle needs the application to give it

A bundle names the variables and the keys it cannot work without by implementing `Interface\RequirementProviderInterface` — tagged by the interface alone. Each is a `Class\Requirement`: a name, whether it is met, and how to give it; `Requirement::env('NAME', $hint)` checks a variable set to something.

```php
class MailRequirementProvider implements RequirementProviderInterface
{
    public function getRequirements(): iterable
    {
        yield Requirement::env('MAILER_FROM', 'Set it to the sender address.');
    }
}
```

`RequirementsService` gathers them, and fails on the missing ones all at once:

- in development, the container being built refuses to start (`RequirementsCacheWarmer`): the next page answers 500, naming each one, and `cache:clear` fails the same way. Not in `test`: a fixture application gives what its tests use;
- in production, `bin/console loader:requirements` lists them and exits 1 when one is missing — run it at the container's start, before it takes requests. The cache is not checked there: an image is built where the production environment is not yet.

## The render data, sent compact

A layout's render data — the tree of its nodes, printed in the page (`layout_render_initial_data`) or answered as json to a page loaded into a panel, an embed, the dock — is sent compact (`RenderDataCompactHelper`), and put back whole as the page receives it (`renderDataExpand`, `Helper/RenderDataHelper.ts`): nothing that reads it sees the difference.

- A node keeps the translation domains it adds to those of what holds it (`translationDomainsAdded`), and its usages only when they differ.
- What a response says of itself (`ok`, `responseType`) is said by the whole response alone.
- The contract an agent is told of a component is said once by its view (`agentContracts`), each instance naming it.
- A file's description listed by several nodes is said once (`assetsShared`), each naming it by its path — a second description of the same path by its rank, `path#2`.
- What a file's path says already — its `type`, the `view` it serves, its `publicPath` when it is the path itself (a build not versioned) — is dropped, and only when the page's rule puts back exactly that value (`derivedFromPath` / `renderDataAssetDerived`, twins). Its `domId` stays: built from the path by a slug the two sides do not share.
- What an agent is told — the contracts, the page's tools, its routes, the vues' contracts — is sent only to a page an agent reads: a layout setting `layout_agent`, a component exposed where it is drawn (`agent`), or the develop panel.

The PHP and the script of the loader go together: an application whose front was not built again since receives the tree compact and reads it wrong.
