# What an agent may do in a page

An agent talking to the user from a chat of the page — Syrtis, Claude through symfony-ai — acts in the page through tools the page itself offers, and reads the page as a tree of the components it shows. The loader holds the mechanics; the design system writes what each component says of itself. Nothing is listed by hand: a component declares what it is and what may be done to it, and the agent discovers it.

## The tools of the page

`AgentToolsService` registers six tools of its own, and whatever tools the components of the page add while they are mounted (`getAgentTools()` on a render node), each by its name and the way it runs. `list()` is what the page can do, by name: the chat sends it to the server with each message and each answer, and the agent's model is given those tools as functions, beside the server's (symfony-ai, `AgentToolCatalogService`). What a tool is — its description, the schema of its arguments — is declared on the server, in the `.ai.yml` beside the script (`AgentToolsService.ai.yml`, read by `AgentPageToolsService`); a name declared nowhere is refused (`AgentPageToolUnknownException`). The model calls them by their name; some write their own namespace before it (`functions.find_components`), which `toolName()` takes off.

| Tool | What it does |
|---|---|
| `act({component, action, arguments})` | Runs an action of a component. An argument its schema requires left out answers `argument_missing` (`missing`: their names — never `arguments`, which a model copies as the call's own), the action not run. |
| `find_components({ids?, queries?})` | A closer look at the page. By ids — read in the page's frame, in an action's `page` —: a component with its state and actions, a region with what it says of itself (`description`); each with what it holds two levels down, as the frame shows a part, the components there with their state (`children`, `more` for what is further). By texts: the components whose kind, label or state holds one. It took over `find_components`, which showed a part without the states: a model read the properties there, found no value, and stopped. |
| `find_text({queries, strict?})` | Searches what the page shows, as grep searches files: a table's rows, a list's items, properties, figures, a region's words — each passage with where it stands (`in`), and for a row or an item its own id (`<component id>/<part>`) and what may be done to it. |
| `show({target, how?, label?})` | Shows the user something with the agent's hand, without changing the page: a component, a region, a part by its own id, a table's column by its header. Unfolds what hides it, scrolls to it; nothing is left framed after. |
| `zoom({target?})` | Reads a part of the page whole — a component or a region, by its id —, exactly as `find_components` reads it by that id, every level down instead of two: each component with its state and its actions, a region with its words; a long text of a state cut short (`cut`, `agentPageState`). The page's frame then stays on it (`zoomed`), the rest folded to each region and how many components it holds, until the agent zooms elsewhere, zooms out (no `target`), or it is gone (`zoom_lost`, said once). The user sees it framed while the agent works (`zoomFrames`, `agent-frame--zoom`). What is long — a table's rows, a list's items — stays behind the component's own action. |
| `navigate({route, parameters?})` | Off where an application says so (`disabled: [navigate]`). Opens a page by its route, among those the server opens to an agent — never by an address: a route says it is for an agent with its option `agent`, its description in english (`#[Route(…, options: ['agent' => 'The versions of a scenario.'])]`). A package's route is opened by the application, never by the package: listed by name in its configuration, with the same words (`wexample_symfony_loader.agent_routes: { user_profile_index: "The user's account…" }`); a name there that no route bears fails the reading, said. The server lists them in the tool's `route` (`enum`, each with what it is and the parameters it needs: `AgentRoutesService`, read from the router, kept in the system cache), and hands the page their path patterns (`agentRoutes`, with the layout's render data): the page writes the path from them, answered from the page reached. The page the user is on already is not reloaded — a form under way would be lost —: answered `already_here: true`, unless `reload: true` asks it. No route named answers `route_required` (`found_in: parameters` when it was put there instead); a route it does not list, `unknown_route` with those it does; a parameter left out, `route_parameter_missing`. |

## Who says what

Three layers, each saying only what is its own:

- **The page sends data.** What it alone knows: ids, labels, states, the names of tools and of actions, counts (`hidden`), what changed (`page`), the view a contract is read from. Never a sentence written for a model — a text a browser sends is a text anyone may have written, and it would reach the most listened-to place of a prompt. A call the same as the last one — tool and arguments —, which failed, is not run again when it would fail the same: a tool saying the same call answers the same (`deterministicHint: true`, `navigate`), or a call refused for how it is written — a tool, an id, an action, an argument there is not (`unknown_component`, `unknown_action`, `argument_missing`…), whatever the tool. It answers `repeated_failure` with how it failed (`failed_with`); a model repeating it would loop until its turns run out. A tool that may answer otherwise once the page has moved — an action on a component still loading — says nothing, and runs again. A tool that cannot do what was asked answers a code and facts (`AgentToolError`): `{error: "unknown_component", component, shown_of_its_kind: [...]}`, `{error: "unknown_action", component, action, actions, offered_inside_by}`.
- **The server completes it** with what the application says, from files deployed with the code: what a tool is (`AgentPageToolsService`), what a kind of component is and what its actions do (`AgentPageReadingService`, joining `types` to a reading from the `.ai.yml` contracts), and how to use what a tool answered (`AgentToolNoticeService`, below). A tool, a view, an action it knows nothing of is refused.
- **The scenario writes** what is its own: how its agent behaves, and what depends on the model it runs on. Nothing about a tool — a tool carries its notice wherever it is used.

### A tool's notice: before the call, after the answer

A tool says two things, both in its declaration — a page tool in `AgentToolsService.ai.yml`, a component's action in its `.ai.yml` contract:

```yaml
rows:
  description: "The rows shown now…"     # before: what it is for, with its arguments' schema
  answer:                                # after: how to read what it answered
    count: "`count`: how many rows these are… never count rows yourself."
    partial: "`partial`: these are only the rows shown…"
  errors:
    unknown_column: "`unknown_column`: the table has no column of that key or label…"
```

- `description` is sent to the model with every turn: one line, what the tool is for, and no more.
- `answer` is keyed by what the answer holds — a key (`partial`), or a key and its value written as JSON (`saved=false`, `components=[]`), looked for at any depth; `errors` by the code the answer failed on. Neither is ever sent ahead: the server says, with an answer, the ones it calls for (`usage`, a list of sentences beside `results`), so a notice is read when it serves.
- A file's own `answer` and `errors`, beside `tools` or `actions`, hold for all of them: what any page tool may answer (`hidden`, `unknown_component`), the codes of a table's actions.
- `act` runs a component's action: the notices of that action (its contract's, and those of the contract it extends) are said first, then `act`'s own. The page names the contract acted by (the view, as for a reading); the action is read from the call's own line.

Every error code an agent may be answered has its notice: a JS test in each package declaring contracts (`tests/js/agent-error-notices.test.ts`, `node --test`) reads the codes its sources throw — `new AgentToolError('…')`, `agentFail('…')`, `agentNamed(…, 'kind')`, `{ error: CONSTANT }` — and fails on any no contract notes, its own or those of the packages it builds on. Text read, nothing run, no model called: the checker is the loader's `tests/js/AgentErrorNotices.ts`.

Whoever drives the agent shows `usage` beside the answer and knows nothing of the tools. The page's own frame (`pageOutline()`), handed to the agent with its turns, reads as what `find_components` answers — a frame too —: its notices are `find_components`'s (`AgentToolNoticeService::forFrame()`), shown beside it the same way.

A call reaches the page as a message of the conversation; `AgentToolsService.run(callId, name, args, context)` runs it once whatever publishes it twice, and the chat sends the answer back. `context.caller` names the conversation, so that what a tool leaves in the page — a frame — is that agent's beside another's.

## A component

What the agent calls a component is any mounted render node or vue that has a contract — a layout and a page included: a `.ai.yml` beside its template, read by `AgentContractService`.

```yaml
# components/switch/switch.ai.yml
type: switch
description: A switch, on or off.
actions:
  get:
    description: Tells whether the switch is on.
    annotations: { readOnlyHint: true }
  set:
    description: Turns the switch on or off.
    input_schema:
      properties: { checked: { type: boolean } }
      required: [checked]
  toggle:
    description: Turns the switch to the other state, as a click does.
```

- Written in english and never translated: a description is an instruction, as a schema is, and one wording is what gets tested. What the agent finds in the user's language is what the user sees — the labels.
- `extends: '@Bundle/components/switch/switch'` makes a contract another's, with its own `description`: `color-scheme-switch` is a switch, and only says what it is for.
- `knowledge: [scenario/job]` names what the application knows of it, by keys of its knowledge base (symfony-knowledge): `find_components` gives them with the component, and the agent reads them with `read_knowledge` (symfony-ai) when the description is not enough. Inherited through `extends` unless the contract names its own.
- `annotations` say what kind of call an action is, as MCP's hints do: `readOnlyHint` (reads, changes nothing), `idempotentHint` (called again with the same arguments, changes nothing more), `destructiveHint` — and a hint of our own, `exclusiveHint`: in one turn, the last call replaces the others (a `set` on one field, a slot opened, a page navigated to), so one call is made, the one meant. They reach the model as data — with the action in a reading's `types`, after a tool's description as `{exclusiveHint: true}` (`AgentToolCatalogService`) —, and what each means is said once, in the agent's scenario.
- One contract serves every twin of the component's directory — `switch.ts` and `switch.vue` alike — and each has to run every action it declares; one that does not is left out of the page, and said in the console.

The script runs the actions and says the rest, through the same hooks whatever draws the component:

| Hook | Render node (`.ts`) | Vue (`.vue`, as methods) |
|---|---|---|
| The actions, by name | `getAgentActions(): AgentActionsImplementation` | `getAgentActions()` |
| The state, read at each inspection | `getAgentState()` | `getAgentState()` |
| The label, as the user reads it | `getAgentLabel()` | `getAgentLabel()` |
| The element a frame goes round | `getAgentFrameElement()` | `getAgentFrameElement()` |
| Where the agent's hand goes to run an action | `getAgentActionElement(action, args?)` — `args` naming the item acted on, a row, a slot | `getAgentActionElement(action, args)` |
| Whether a component it holds is shown to the user now | `isAgentChildShown(child): boolean` | `isAgentChildShown(child)` |
| Making a component it holds visible before an agent points at it | `revealAgentChild(child)` | `revealAgentChild(child)` |

Before an action that changes the page, the agent's hand goes where the user would press: the handle of the action (`AgentPage.actionHandle()`). The component says it (`getAgentActionElement`: the side menu's open button, which stands outside it), or its template marks it — `data-agent-action="expand collapse"` on the chevron, a component held inside keeping its own marks —, or the hand goes to the frame. Where the hand goes changes nothing of how the action runs. The develop panel says, for each action, where its hand comes from (`hand: said | marked | frame`) and frames the handle while the action is hovered.

An action that changes the page answers with what it changed of it, once it is done: the ids of the components that appeared and of those gone (`page: {appeared, gone, more}`, 30 named at most), added to its own answer. The agent goes on from those ids rather than reading the page again — or guessing them, as a small model does once the page it read is gone. Done is the action's to say: its promise is kept once what it did has landed — the job editor's `open` waits for the slot editor to have loaded the slot, through the workspace's `emit` —; the page is read once the next task has drawn it, never polled. A component asked for by an id the page has none of — made up, or gone with what showed it — is answered with the ones of its kind the page shows (`unknown_component`). A write the page holds but has not saved — a field of a form answering `saved: false` — names what saves it: the nearest component holding it that offers `submit` (`submit: "form:slot-configs-form"`).

Both kinds implement `AgentComponentProviderInterface` — a vue through `VueAgentComponent` — and register with the service as they mount, a render node in `activateTools()`, a vue from the global mixin. The contracts of the vues drawn in a page travel once per view (`vueContracts` of the layout's render data); a vue finds its own by its `viewPath`, or by the id of its template when it was imported rather than registered by name.

## What the page is to the agent

A component is given to the agent by an id made of its kind and its label — `select-field:model`, `slot-editor:loom-change` —, numbered in the page's order when several are alike (`text-field:title#2`): `AgentPage.idOf()`. Read from what the page shows, it holds from one reading of the page to the next and from one load to the next, where the id a component registers with (`vue-137`) changes each time; `get()` takes either.

`AgentPage` is the page taken at one moment: every registered component standing in the document, nested as its element is — not as any render tree holds it, where an item of the side menu is the layout's and not the menu's. A component not shown is skipped and what it holds raised to its place.

The agent is given what the user sees. A container that folds or closes over what it holds says so (`isAgentChildShown`, yes by default): while it says no, the components it holds are left out of `find_components` and `find_components`, and the nearest component still seen says how many there are (`hidden`) — the agent opens it as the user would, with its own action, then reads again. This is said by the components, never read from the document: a container knows whether it is open, where styles only hint at it. The develop panel lists these components all the same, marked `hidden`, and the container `hides n`.

A component is shown when it says so, or, saying nothing, when what holds it is:

- `{ agent: true }` where a component is drawn, or the actions it offers, `{ agent: ['get', 'toggle'] }`; `{ agent: false }` holds it back — the `button-target`s inside a table's cells say so, reached through the table instead;
- `data-agent` on an element exposes everything under it: `layout_agent = true` in a layout sets it on the body, and the whole application is read;
- `data-agent="false"` holds a region back.

## Regions of the screen

The components say what they are, not where they stand. Whoever draws a region of the screen — a layout its header, its side menu, its body, its dock — marks it: `data-agent-zone="<name>"`, its label beside it when it has one to give (`data-agent-zone-label`). The name is the same on every application drawn by the same layout; an application marks its own regions the same way, without touching the layout. The design system's dashboard marks `header`, `menu-left`, `menu-right`, `body`, `footer` and `dock`, each tool of a dock `tool` labelled with the tool's name.

A region is read as a component's element is (`AgentZone`): placed among the components as the elements nest, the components it holds under it. Whether the user sees it is said as for a component, never read from the document: by what holds it (`isAgentChildShown`) — a tool of the dock closed — and, drawn on a component's own element, by that component — the side menu folded. The component stays inside it, seen: its action opens the region.

`AgentPage.outline(from, depth)` gives the page by its regions: each region holding an exposed component, `{ zone, id, label?, seen?: false, described?: true, children?, hidden? }`, the components under it as the tree gives them. A region takes no step of the depth. `find_components` answers it at a glance.

In a frame, a component's actions are given by name, each with the arguments it takes — `"actions": {"open": ["tab"], "tabs": []}`, an optional one said so after its name, with what it is when left out if its schema says (`"sort": ["column", "direction (optional, default null)"]`) —: a model reads an action's name, never its schema, and guessed its arguments at its first call. Shown as signatures (`open(tab)`), a model wrote the parentheses back into the action's name; marked on the name (`direction?`), it wrote the mark back as the argument's key (`{"state?": "dark"}`, N0 of 2026-12-18).

A region has no action of its own, yet it is what the user names — « open the Templates panel » —, and its id is what the frame shows. An action asked of a region (`act` with its id) is done by the component holding it, when that one says how its own actions name the region (`getAgentRegionArguments(region)`: a dock, `{ panel: 'Templates' }`): the call is then the component's, its answer and its notices with it. Else, the one component in the region offering the action asked does it — the side menu, alone in the region of the left, closed by `close` on `menu-left`. A region nothing acts for answers `unknown_component`. `focus` takes a region's id as a component's.

A region may say what it is about in a sentence or two, written by whoever draws it from what it was given (`data-agent-zone-description`): the design system's `block` its description, the page's body its lead (`page_lead`). The page's frame is sent with every turn, so it only flags it (`described: true`); `find_components` on the region's id gives it (`AgentPage.readZone(id)`), with what the region holds. A region saying something is in the outline even holding no component, where the agent is shown the page.

A titled group of a page is a region, not a component: it offers nothing, and a region takes no level of the frame — the components it holds are shown as they were without it, where a component holding them would push them a level down, out of the two the body shows.

## Where the hand lands

The agent's hand (`AgentCursor`, drawn by `@wexample/js-pointer`) never lands in the middle of what it acts on, where it would hide what the element says (`AgentCursor.spotOf`):

- where the element says, `data-agent-spot`: `end`, `start`, `center`, or two fractions of its box — `0.8,0.5`, a dropdown on its arrow;
- a field one types in or picks from — an input, a select, a textarea, or a box no taller than a line holding one of them, a search with its glass —: at its end, where its text is not;
- anything small enough to be covered whole anyway: its middle;
- anything else: two thirds along, a third down.

The element itself is the action's handle (`AgentPage.actionHandle()`): a component whose action is better shown on one of its parts — its arrow — marks that part (`data-agent-action`) or names it (`getAgentActionElement`).

As the agent's presence goes, the hand goes back into its pill and fades there — unless the agent acts again meanwhile.

## Parts of a component

A row, a cell, an item of a menu are not components: hundreds of them would drown the agent. They are reached through an action of the component holding them — `point_row({row})` on a table, `point({item})` on a menu —, which frames them for the agent that asked:

```ts
this.app.services.agentTools?.pointer.point([element], context);
```

`AgentPointer` keeps what each caller points at: a pointing replaces the caller's last, and a frame stays until the user acts in its layer of the page or the agent points elsewhere. The frames themselves are drawn by `AgentFrameLayer`, in a layer over the page: an outline worn by an element is cut by the first ancestor hiding its overflow, one drawn there never is. One layer per layer of the page — the page's own under the veil of an overlay, one in each modal or panel (`OverlayService.layerOf`) —, so a row pointed at waits dimmed under a panel opened over it, and is there again once the panel closes; the user acting in the panel takes back the panel's frames, not the page's.

## Leaving the page

An action that leaves the page — a link followed, a form sent — returns an `AgentNavigation` (an address, or a press that will leave) rather than acting at once. The chat holds the answer in the tab for its conversation (`AgentHeldResults`, in `sessionStorage`, two minutes), lets the page go, and the chat of the page reached sends it, with where it arrived (`arrived`) and what the page said in toasts (`notifications`). A press that ends up not leaving — a form sent in the background — is answered from where it was made after two seconds.

## Several tabs

A conversation open in several tabs hears each call in each of them; one runs it. The tab is named by an id of its own (`AgentTab`, kept in the tab's `sessionStorage`: it holds across the pages the tab goes through, and a duplicated tab takes a new one). The tab the person writes from becomes the conversation's (`agent-conversation/pilot`, symfony-ai-conversation), and each call the agent makes is written with it (`tab`): `take(callId, tab)` runs it there alone, the other tabs only show it. A call naming no tab is run by the page hearing it.

## What the user did meanwhile

Between two of its turns the agent is blind: the user opens a panel, searches a table, changes page, and the agent reads the difference without its cause. So the page writes down what the user does (`AgentUserEvents`, in `sessionStorage`, the last ten), and the chat sends it with whatever goes to the agent next — a message, a tool's answer — through `takeUserEvents()`, given to `postMessage(content, userEvents)` and `postToolResult(call, callId, results, userEvents)`. An event is `{at, kind, summary, count, component?, detail?}`, the summary a sentence in english: `Switched "Theme" on`. The same thing done again is counted, not written again: a switch flipped forty times is one line.

- The loader writes the pages reached (`navigate`) and the veils opened or closed (`overlay`) on its own.
- A component says the rest: `this.logAgentEvent('Searched "pfn" in the table "Models"', { key: 'search' })` on a render node or a vue, which dispatches `agent:event` on its element with the component's kind and label; `key` says what counts as the same thing again — the component and the action —, the component and the sentence by default. What matters is that it was done, not what it holds: a field says it was edited, once, when the user is done with it.
- What the agent does itself is not written down: nothing is, while one of its calls runs or just after, and the page its action leaves for is told so before it goes.

The develop toolbar's *User events* tab shows the log as it stands.

## Tools of the server, and what the application allows

The tools an application runs for the agent on its server, the pages it opens to it, the regrouping of a turn's answers and what it lets the agents use are `wexample/symfony-ai`'s (*What an application offers to an agent*). The page reads one setting of it with the layout's render data, `agentTools` — `{enabled, disabled}` —, and lists nothing the application turned off.

## Seeing it

The develop toolbar's *Agent tools* tab shows the page's frame as the agent is handed it (`pageOutline()`), runs each action, and *Show on page* frames every component that has a contract: solid when the agent is shown it, dashed when it could be.

*Flash* — kept from one page to the next — frames what each call touches, read from the calls' log alone, no tool named: the components its arguments name (`component`, `components`, `ids`), framed while it runs and faded once it ended — a component folded to nothing, a side menu closed, has the handle of the action framed instead, the button the agent's hand goes to —; else, once it answered, what its answer lists first (`components`, `outline`): components, regions.

The page is read on demand only: by a tool an agent calls, and by the panel while it is seen — a change behind it, components registering as a page draws itself, is read once when it is shown again.
