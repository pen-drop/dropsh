# dropsh

dropsh is a CLI for Drupal JSON:API with JSON Schema output and request
validation. It is meant to give agents enough structure to build reliable Drupal
payloads instead of guessing field names, required properties, component shapes,
or authentication details.

The CLI can read and search existing content, print schemas for create and update
payloads, validate data locally, and then send the JSON:API request. Plugins can
extend those schemas with site-specific fields, component metadata, builder
constraints, and other context the agent needs to do the job. Authentication for
common Drupal setups is handled through plugins as well.

## Concept

dropsh is built for workflows where an agent or script needs to work with Drupal
content without hard-coding every content model.

- `dropsh schema` returns JSON Schema for targets like `node/article`.
- `create` and `update` validate payloads before sending them to Drupal.
- Agents can inspect existing records with `search` and `read` before generating
  new data.
- Plugins can replace shallow inferred schemas with authoritative Drupal schemas
  and enrich payload schemas with the extra context an agent needs.
- Auth plugins support common Drupal authentication systems without changing the
  commands that use them.
- A skill can use dropsh as its Drupal execution layer and focus on the workflow.

## Install

Install dropsh globally to put the `dropsh` binary on `PATH`. No local project,
`package.json`, or `node_modules` is required — dropsh runs from anywhere:

```bash
npm i -g dropsh          # or: pnpm add -g dropsh
dropsh --help            # binary now on PATH, no project needed
```

dropsh needs Node.js 20 or newer.

Plugins are **separate published packages** and are **not** bundled in the
`dropsh` tarball. To use one, install it next to dropsh — either globally
(`npm i -g dropsh @dropsh/plugin-oauth2`) or for a single command via
`npx -p dropsh -p @dropsh/plugin-oauth2 dropsh …`. See [Plugins](#plugins) for
how names resolve.

<details>
<summary>From source (contributors)</summary>

This repository is a pnpm workspace containing the root CLI, packages, and
plugins. Build it from source when developing dropsh itself:

```bash
corepack enable
pnpm install
pnpm run build
```

The required Node.js and pinned pnpm versions are declared in `package.json`.
Inside the workspace, plugins resolve from the local `node_modules`, so config
may import the plugin factories directly (see the workspace variant under
[Configuration](#configuration)).

</details>

## Drupal Prerequisites

The base CLI expects a Drupal site with JSON:API enabled and reachable from the
machine running dropsh.

Minimum Drupal setup:

- Drupal 10 or 11
- JSON:API enabled
- A user or OAuth client with permissions for the entities you want to access

Optional modules unlock stricter schemas or builder-specific support:

| Feature | Drupal modules |
| --- | --- |
| OAuth2 login | `simple_oauth` |
| Authoritative schemas (Drupal 10.1+/11) | `jsonapi_schema` |
| Authoritative schemas (legacy; 500s on D11/PHP 8.4) | `schemata`, `schemata_json_schema` |
| Canvas schemas | `canvas`, `jsonapi_sdc` |
| Display Builder schemas | `display_builder`, `display_builder_entity_view`, `jsonapi_sdc` |

dropsh works without an authoritative-schema module. In that case, `dropsh
schema` falls back to a shallow schema inferred from JSON:API sample records.
Installing `jsonapi_schema` lets `@dropsh/plugin-jsonapi-schema` return a more
precise schema with Drupal's required fields, formats, and constraints — so
`create`/`update` reject malformed payloads client-side. On **Drupal 11 / PHP
8.4** prefer `jsonapi_schema`: the older `schemata_json_schema` endpoint returns
HTTP 500 there.

### Installing the Drupal modules

JSON:API ships with Drupal core; enable it together with the optional modules
you need:

```bash
# Minimum: JSON:API (Drupal core)
drush en jsonapi

# Optional: OAuth2 login
composer require drupal/simple_oauth
drush en simple_oauth

# Optional: authoritative schemas (Drupal 10.1+/11, PHP 8.4) — recommended
composer require drupal/jsonapi_schema
drush en jsonapi_schema

# Legacy alternative — the schemata endpoint returns HTTP 500 on
# Drupal 11 / PHP 8.4; prefer jsonapi_schema there.
# composer require drupal/schemata
# drush en schemata schemata_json_schema
# drush role:perm:add "content_editor" "access schemata data models"
```

`jsonapi_schema` serves its routes under the JSON:API prefix (`/jsonapi/*`), so
the role/consumer used by dropsh needs no extra permission beyond JSON:API
access. (The legacy `schemata` endpoint instead needs `access schemata data
models` on that role.)

By default JSON:API only accepts read operations. To create, update, or delete
entities through dropsh, set **Accept all JSON:API create, read, update, and
delete operations** at `/admin/config/services/jsonapi` (or via
`drush config:set jsonapi.settings read_only 0`).

## Configuration

Create a `dropsh.config.js` in the directory where you run dropsh. The config
holds only non-secret connection settings. Passwords, client secrets, and tokens
are prompted during login and stored outside the project in the per-host session
store.

Register plugins as **descriptor objects** — `{ plugin, with?, export? }` — that
name a package by string. dropsh resolves and constructs each plugin itself, so
the config needs **no `import` statements** and **no local `node_modules`**. This
is the path a global install uses:

```js
export default {
  site: {
    base_url: "https://my-drupal.example.com",
    jsonapi_prefix: "/jsonapi",
  },
  defaults: {
    dry_run: false,
    timeout_ms: 30000,
  },
  plugins: [
    { plugin: "dropsh/plugin", export: "basicAuthPlugin" },
    {
      plugin: "@dropsh/plugin-oauth2",
      export: "oauth2Plugin",
      with: {
        type: "oauth2_authcode",
        client_id: "my-client",
        token_url: "https://my-drupal.example.com/oauth/token",
      },
    },
    { plugin: "@dropsh/plugin-jsonapi-schema", export: "jsonapiSchemaPlugin" },
  ],
};
```

Each descriptor's `with` is passed to the plugin factory (legacy alias:
`options`). `export` names the factory to call and is **required** for every
`@dropsh/plugin-*` package — they export named factories with no default export
(see [Plugins](#plugins)). Basic auth lives on the `dropsh/plugin` entry, so its
descriptor names `dropsh/plugin` with `export: "basicAuthPlugin"`.

Use `dropsh.config.example.js` as a fuller starting point. Override the config
path with `--config <path>` or `DROPSH_CONFIG`, or address a config file by name
with `--connection <id>` — see [Named connections](#named-connections--one-config-file-per-site).

<details>
<summary>Workspace variant — importing factories directly</summary>

Inside the pnpm workspace or any project that has the plugin packages in its
local `node_modules`, you may skip descriptors and import the factories instead.
The `plugins[]` array then holds constructed plugins:

```js
import { basicAuthPlugin } from "dropsh/plugin";
import { oauth2Plugin } from "@dropsh/plugin-oauth2";
import { jsonapiSchemaPlugin } from "@dropsh/plugin-jsonapi-schema";

export default {
  site: { base_url: "https://my-drupal.example.com", jsonapi_prefix: "/jsonapi" },
  plugins: [
    basicAuthPlugin(),
    oauth2Plugin({
      type: "oauth2_authcode",
      client_id: "my-client",
      token_url: "https://my-drupal.example.com/oauth/token",
    }),
    jsonapiSchemaPlugin(),
  ],
};
```

The two forms may be mixed in one `plugins[]` array. `import` resolves relative
to the config file, so it only works when the packages are installed there.

</details>

### Named connections — one config file per site

A *named connection* is a config file addressed by id instead of by path. A
connection is a file: `<connections-dir>/<id>.js`, carrying exactly the shape
`dropsh.config.js` has (`site`, `defaults`, `plugins`), and its basename is its
id. There is no registry, index or map — adding a connection is adding a file.
Only `.js` files are connections.

```bash
dropsh --connection staging read node/article/<uuid>
```

**The connections directory** defaults to `~/.config/dropsh/connections/`,
beside the per-host auth store. It is overridable, and the flag wins over the
environment variable:

| # | Selector | Kind |
|---|----------|------|
| 1 | `--connections-dir <path>` | flag |
| 2 | `$DROPSH_CONNECTIONS_DIR`  | environment |
| 3 | `~/.config/dropsh/connections` | default |

**Which config file a run uses**, highest first:

| # | Selector | Kind |
|---|----------|------|
| 1 | `--config <path>` | names a **file** |
| 2 | `--connection <id>` | names an **entry** |
| 3 | `$DROPSH_CONFIG` | names a **file** |
| 4 | `$DROPSH_CONNECTION` | names an **entry** |
| 5 | existing default config | `./dropsh.config.js` by default |
| 6 | sole named connection | only when the default is absent |
| 7 | default config path | lets loading report the missing config |

`--config` and `--connection` given together is not an error: `--config` names a
file and wins. When no selector is set and the default config does not exist,
exactly one `.js` file in the connections directory is selected automatically.
Two or more named connections remain ambiguous and require a selector.

An unknown id is a hard error — non-zero exit, naming the id, the directory
searched and the available ids. Nothing is prompted and nothing is created, so
an unattended run fails rather than hangs:

```
Unknown connection 'stagng'. Available in /home/me/.config/dropsh/connections: production, staging.
```

**List them** with `dropsh connections list`: one row per connection with its
`site.base_url`, a `*` on the one the current invocation would resolve to, and
the resolved path stated instead when that is a path rather than an id. A
connection whose file cannot be read is listed with its error in place of the
URL and the listing still exits 0. Listing reads `site` only, so a connection
naming an uninstalled plugin package cannot abort the listing of the others.

```bash
dropsh connections list
dropsh connections list --format json
```

Auth is unchanged by connections: the session store keys on the host of
`site.base_url`, so two connections against different hosts keep their tokens
apart and two against the same host share them. `--auth-profile` keeps selecting
the identity *within* whichever connection is in force.

## Authentication

Authentication is configured through plugins. Each plugin that contributes an
auth provider appears as a login option.

```bash
dropsh auth login
dropsh auth login --provider basic
dropsh auth status
dropsh auth logout
```

Secrets and tokens are never written to `dropsh.config.js`. Sessions are stored
per host under `~/.config/dropsh/<host>.json` with file mode `0600`.

### Named profiles — many identities per host

A host can hold several **named auth profiles** at once (e.g. two OAuth2 scopes)
and you switch between them without logging in again. Each auth provider is one
profile, identified by its `id`. For OAuth2, give each `oauth2Plugin` an explicit
`id` (it defaults to the grant `type` when omitted) so two profiles of the same
grant flow can coexist:

```js
plugins: [
  oauth2Plugin({
    id: "session",
    default: true,                       // used when none is selected/active
    type: "oauth2_client_credentials",
    client_id: "my-client",
    client_secret,                       // enables headless auto-renew (see below)
    token_url: "https://my-drupal.example.com/oauth/token",
    scope: "some:scope",
  }),
  oauth2Plugin({
    id: "pm",
    type: "oauth2_client_credentials",
    client_id: "my-client",
    client_secret,
    token_url: "https://my-drupal.example.com/oauth/token",
    scope: "other:scope",
  }),
],
```

```bash
dropsh auth login --provider session     # log in and store the "session" profile
dropsh auth login --provider pm          # log in and store the "pm" profile too
dropsh auth status                       # list all profiles; * marks the active one
dropsh auth use pm                       # switch the persistent active profile
dropsh --auth-profile session read …     # override the profile for one command
dropsh auth logout --profile pm          # drop one profile
dropsh auth logout --all                 # drop every profile for this host
```

Profile selection precedence (highest first):

1. `--auth-profile <id>` (global flag)
2. `$DROPSH_AUTH_PROFILE`
3. the stored active profile (`auth use`)
4. the provider marked `default: true`
5. the sole configured profile, if there is only one

With more than one profile and none active/default/selected, dropsh asks you to
run `auth use <id>` or pass `--auth-profile <id>`.

The on-disk format holds every profile in one file; legacy single-session files
are upgraded automatically on first write.

### Token renewal

dropsh renews expiring tokens automatically — both **proactively** (before a token
lapses) and **reactively** (if the server rejects a token with `401`, dropsh renews
once and retries the request). Renewal uses the credentials already available:

- **`oauth2_authcode`** — the stored `refresh_token`.
- **`oauth2_client_credentials`** — re-mints from `client_secret`, so keep the
  secret in config (e.g. `conductor.config.local.js`) for unattended runs. Without
  it, an interactive login cannot be renewed and you must `auth login` again.

Renewal is isolated per profile: refreshing one profile never touches another's
session or the active pointer.

## Commands

All commands write JSON to stdout, structured errors to stderr, and use stable
exit codes.

```bash
dropsh read <entity_type>/<bundle>/<uuid> [--include=<field>,…]
dropsh search <entity_type> [--bundle=<b>] [--filter=key:value]… [--limit=N] [--include=<field>,…]
dropsh create <entity_type> --bundle=<b> (--data=<json|@file> | <field parameters>) [--dry-run] [--no-validate]
dropsh update <entity_type>/<bundle>/<uuid> (--data=<json|@file> | <field parameters>) [--dry-run] [--no-validate]
dropsh delete <entity_type>/<bundle>/<uuid> [--dry-run]
dropsh upload-file --target=<entity_type>/<bundle>/<uuid>/<field> --file=<path> [--dry-run]
dropsh schema [--refresh]
dropsh schema <entity_type>/<bundle> [--for=create|update] [--refresh] [--fields]
dropsh connections list
```

Every command accepts the global `--config <path>`, `--connection <id>` and
`--connections-dir <path>` selectors described under
[Named connections](#named-connections--one-config-file-per-site).

`create` and `update` validate payloads against the current schema by default.
Pass `--no-validate` when you intentionally want to skip local validation.

### Field parameters on `create` / `update`

Instead of handing `create`/`update` a finished JSON:API document via `--data`,
you can name the fields directly. The CLI reads the bundle's operation schema and
builds the document itself, so it knows which name is an attribute and which is a
relationship:

| Form | Meaning |
|---|---|
| `--<field> <value>` | set a field |
| `--<field>=<value>` | same; required when the value itself starts with `--` |
| `--<field>.<sub> <value>` | set a sub-property, e.g. `--body.value "Text"` |
| `--<relationship> <uuid>` | reference by UUID; repeat for a multi-valued field |
| `--json <field>=<json>` | raw JSON value, for arrays of objects |

Any number of fields goes into a single invocation; the `--<field>=<value>` pair
form and the spaced form are interchangeable and produce identical output.

**`--fields` lists the bundle's actual fields.** `--help` documents the forms;
`--fields` resolves the bundle's schema and prints every settable parameter,
then exits without sending anything:

```bash
dropsh schema node/article_test --fields          # the introspection route
dropsh create node --bundle=article_test --fields  # same listing, on the command
```

```
node--article_test — field parameters

Attributes:
  --drupal_internal__nid <value>                integer  ID
  --drupal_internal__vid <value>                integer  Revision ID
  --langcode.value <value>                      string  Language code
  --langcode.language <value>                   Language object
  --revision_timestamp <value>                  number  Revision create time
  --revision_log <value>                        string  Revision log message
  --status [true|false]                         boolean  Published
  --title <value>                               string  required  Title
  --created <value>                             number  Authored on
  --changed <value>                             number  Changed
  --promote [true|false]                        boolean  Promoted to front page
  --sticky [true|false]                         boolean  Sticky at top of lists
  --default_langcode [true|false]               boolean  Default translation
  --revision_default [true|false]               boolean  Default revision
  --revision_translation_affected [true|false]  boolean  Revision translation affected
  --path.alias <value>                          string  Path alias
  --path.pid <value>                            integer  Path id
  --path.langcode <value>                       string  Language Code
  --body.value <value>                          string  Text
  --body.format <value>                         string  Text format
  --body.summary <value>                        string  Summary
  --field_test_text <value>                     string  Test Text

Relationships (take a UUID):
  --node_type <uuid>                            node_type--node_type  Content type
  --revision_uid <uuid>                         user--user  Revision user
  --uid <uuid>                                  user--user  Authored by
  --field_image <uuid>                          file--file  Image
```

The listing is the schema's, not a curated subset: Drupal's base fields
(`--drupal_internal__nid`, `--langcode.*`, `--path.*`, `--node_type`,
`--revision_uid`, …) are settable parameters and appear alongside the
bundle's own fields.

Each row carries the schema type, whether the field is required, and the field's
human label. Object attributes appear as their dotted leaves (`--body.value`,
never `--body`), array attributes as their `--json` form, and a relationship that
allows several target types is spelled `<type>:<uuid>`. The same listing is reachable three ways, all derived from the schema alone with
no extra request: `dropsh schema <entity>/<bundle> --fields` (honouring `--for`
and `--refresh`), and `--fields` on `create` and `update`.

Add an explicit `--format json` to get the same listing as JSON — `parameter`,
`path`, `type`, `label`, `required`, `bare_flag` per attribute, and `targets`,
`multiple`, `requires_type_prefix` per relationship — for a caller that wants to
consume it rather than read it.

Rules worth knowing:

- **Field names come from the schema** (`dropsh schema <entity>/<bundle>`), so an
  unknown name is **rejected** with exit code `4` instead of being ignored. The
  error names the rejected parameter and lists the known attributes and
  relationships.
- **Relationships take a bare UUID**; the resource type comes from the schema.
  When a relationship allows several target types, pass `<type>:<uuid>`.
  Repeating the flag accumulates values on a multi-valued relationship; a second
  value on a single-valued one is an error.
- **Values are typed by the schema** — `boolean`, `integer`/`number`, else
  string. A bare `--flag` means `true` only on a boolean field. Values are never
  comma-split, so `--title "a, b"` survives intact.
- **`--data` and field parameters are mutually exclusive**; giving neither is an
  error.
- **`--dry-run` prints the generated document** and sends nothing. Output keys are
  emitted in schema declaration order, so two dry-runs of the same fields are
  byte-identical and diffable.
- **`--no-validate` skips Ajv, not the schema.** In parameter mode the schema is
  always loaded — attribute/relationship placement is impossible without it.
- A field whose name collides with a reserved option (`--bundle`, `--data`,
  `--dry-run`, `--no-validate`, `--fields`, `--format`, `--auth-profile`,
  `--config`, `--view-mode`, `--json`) is out of reach as a bare `--<field>`, but
  `--json <field>=<json>` still sets it (write the value as JSON), and so does
  `--data`. No Drupal base field name collides with that list in practice.
- Fields contributed by a plugin's `extendOperationSchema` hook are usable as
  parameters like any native field.

Worked example:

```bash
dropsh create node --bundle=article_test \
  --title "Hello" --body.value "Text" \
  --uid c8e0b5d2-9e66-4caf-ac43-337f3b3af62d --dry-run | jq
```

```json
{
  "dry_run": true,
  "method": "POST",
  "path": "node/article_test",
  "payload": {
    "data": {
      "type": "node--article_test",
      "attributes": {
        "title": "Hello",
        "body": {
          "value": "Text"
        }
      },
      "relationships": {
        "uid": {
          "data": {
            "type": "user--user",
            "id": "c8e0b5d2-9e66-4caf-ac43-337f3b3af62d"
          }
        }
      }
    }
  }
}
```

`update` works the same way and puts the target UUID into `data.id`, sending a
PATCH with only the fields you named:

```bash
dropsh update node/article_test/<uuid> --title "changed title"
```

The builder is also available programmatically — `buildPayloadFromParameters`,
`indexSchemaFields` and `propertiesOf` are exported from `dropsh/plugin`, so a
plugin can turn (schema, parameters) into the same document without invoking the
CLI.

### `--include` on `read` / `search`

Pass `--include` to embed related resources in the response's JSON:API
`included` array (the standard `?include=` query parameter). Accepts a
comma-separated list or repeated/space-separated values, and nested paths with
dots:

```bash
dropsh read node/article/<uuid> --include field_related,field_image
dropsh search node --bundle=article --include field_related --filter status:1
dropsh read node/article/<uuid> --include field_related.uid
```

`read` and `search` are the only commands that accept `--include`. Without it,
the response contains only the primary resource(s).

### Output formats

By default every command emits JSON. Load a renderer plugin and pass a global
`--format <id>` (before the subcommand) to render entities differently:

```bash
dropsh --format md read node/article/<uuid>      # Markdown detail view
dropsh --format table search node --bundle=article  # aligned table
```

`--format` applies only to entity commands (`read`, `search`, `create`,
`update`). Using it on `delete`, `upload-file`, or `schema` exits with code 2.

The `@dropsh/plugin-tui` plugin adds an interactive full-screen format,
selected the same way via `--format tui` (requires a TTY — an interactive
terminal):

```bash
dropsh --format tui read node/article/<uuid>          # opens straight into the detail pane
dropsh --format tui search node --bundle=article      # list → Enter → detail pane
```

`read --format tui` boots directly into the detail pane for the single
entity. `search --format tui` shows a navigable list (↑/↓, Enter opens the
detail pane, Esc/q goes back or quits). `--include` flows through to the
detail pane in both cases.

## Plugins

Plugins are regular JavaScript or TypeScript modules that return a `dropshPlugin`.
A plugin can contribute one or more of these capabilities:

- an auth provider
- schema extensions
- operation-specific schema changes for `create` or `update`
- additional CLI commands

Schema plugins are the main way to make dropsh useful for agents on real sites.
dropsh can generate a basic schema without them, but plugins can make that schema
more precise by adding required fields, component definitions, builder-specific
structures, allowed values, and other metadata that helps the agent produce a
valid payload. Auth plugins keep the same command interface while supporting
common Drupal authentication systems such as basic auth or OAuth2.

Plugins developed in this repository (**"bundled"** = part of this repo, **not**
shipped inside the `dropsh` npm tarball — each is a separately published package):

| Package | Factory export | Purpose |
| --- | --- | --- |
| [`@dropsh/plugin-oauth2`](plugins/oauth2/README.md) | `oauth2Plugin` | OAuth2 auth provider for Drupal `simple_oauth` |
| [`@dropsh/plugin-jsonapi-schema`](plugins/jsonapi-schema/README.md) | `jsonapiSchemaPlugin` | authoritative JSON Schema from Drupal `jsonapi_schema` |
| [`@dropsh/plugin-schemata`](plugins/schemata/README.md) | `schemataPlugin` | authoritative JSON Schema from Drupal `schemata` (legacy) |
| [`@dropsh/plugin-canvas`](plugins/canvas/README.md) | `canvasPlugin` | Canvas component schemas from `jsonapi_sdc` |
| [`@dropsh/plugin-display-builder`](plugins/display-builder/README.md) | `displayBuilderPlugin` | Display Builder operation schemas and metadata |
| [`@dropsh/plugin-mcp`](plugins/mcp/README.md) | `mcpPlugin` | Model Context Protocol server (stdio and loopback HTTP) |
| [`@dropsh/plugin-tool`](plugins/tool/README.md) | `toolPlugin` | list and call Drupal Tool API tools over the site's `mcp_server` endpoint |

Basic auth is not a separate package — its `basicAuthPlugin` factory ships in the
core CLI's `dropsh/plugin` entry.

### Installing and resolving plugins

`@dropsh/plugin-*` packages are **not** dependencies of `dropsh` and are **not**
part of its tarball, so a global dropsh does not carry them. Install the ones you
use next to dropsh:

```bash
npm i -g dropsh @dropsh/plugin-oauth2        # globally, alongside a global dropsh
npx -p dropsh -p @dropsh/plugin-oauth2 dropsh …   # or one-off, no global install
```

A descriptor's `plugin` name is resolved like ESLint resolves its plugins, by
string name against these locations **in order**:

1. the directory of the `dropsh.config.js` file
2. the current working directory
3. dropsh's own install location

Location 3 is what lets a plugin installed globally next to a global `dropsh` be
found with no local project. If the name cannot be resolved from any of them,
dropsh reports which package to install.

`export` selects the factory to call and defaults to `"default"`. Every
`@dropsh/plugin-*` factory is a **named** export with **no default**, so a
descriptor for one of these packages **must** set `export` (e.g.
`export: "oauth2Plugin"` — see the table above). Basic auth uses
`{ plugin: "dropsh/plugin", export: "basicAuthPlugin" }`.

Plugin APIs are exported from `dropsh/plugin`:

```ts
import type { dropshPlugin } from "dropsh/plugin";

export function examplePlugin(): dropshPlugin {
  return {
    id: "example",
    requiredModules: [],
    async extendSchema(_entityType, _bundle, schema) {
      return schema;
    },
  };
}
```

Register a package plugin with a descriptor (no import needed), and a local
plugin either by descriptor (path name) or by importing it:

```js
import { examplePlugin } from "./plugins/example.js";

export default {
  site: { base_url: "https://my-drupal.example.com", jsonapi_prefix: "/jsonapi" },
  plugins: [
    { plugin: "dropsh/plugin", export: "basicAuthPlugin" }, // packaged, resolved by name
    examplePlugin(), // local module, imported directly
  ],
};
```

`dropsh/plugin` ships its own TypeScript declarations (as do the
`@dropsh/plugin-*` packages), so `import { DropSHPlugin } from "dropsh/plugin"`
is typed with no ambient `declare module`.

The connection-resolution API is available to embedders as well:

```ts
import {
  resolveConfigSource,
  resolveConnectionsDir,
} from "dropsh/plugin";

const connectionsDir = resolveConnectionsDir({
  flag: "/home/me/.config/dropsh/connections",
});
const config = resolveConfigSource({
  connection: "staging",
  connectionsDir,
});
// config.path and config.source identify the selected config file and selector.
```

Embedders whose default config is not `./dropsh.config.js` can pass its path as
`defaultConfig`. An existing default wins over implicit sole-connection
selection; when it is absent, a sole named connection is selected instead.

The same entry point also exports `CWD_CONFIG_FILE`, `listConnectionIds`, and
`listConnections`, plus the `ConfigSource`, `ConfigSourceKind`,
`ConnectionEntry`, `ResolveConfigSourceInput`, and `ResolveConnectionsDirInput`
types. These exports use the same selector precedence and connections-directory
semantics as the CLI; see [Named connections](#named-connections--one-config-file-per-site)
for the full documentation.

### Composing plugins

`composePlugins(...children)` bundles several plugins into one flat list, so an
aggregator plugin can present N children from a **single** `plugins[]` entry
without hand-merging their hooks. dropsh flattens a nested array — or an array
returned by a plugin factory — into separate entries; each child's own
`dependencies` still expand first, and duplicate ids are de-duplicated.

```ts
import { composePlugins } from "dropsh/plugin";
import { markdownPlugin } from "@dropsh/plugin-markdown";
import { jsonapiSchemaPlugin } from "@dropsh/plugin-jsonapi-schema";

export function essentials() {
  return composePlugins(markdownPlugin(), jsonapiSchemaPlugin());
}
// config: plugins: [essentials()]  ← one entry, flattened into N children
```

## Example Skills

A dropsh skill does not need to know every Drupal internal. Keep `SKILL.md` as a
small orchestrator that decides when the skill applies, which dropsh plugins are
expected, and which workflow file to load. Put the concrete command sequences,
schema checks, payload rules, and error handling into separate workflow files.

See [docs/examples/skills](docs/examples/skills/README.md) for three example
skill structures:

- Article publishing over standard JSON:API nodes
- Canvas pages driven by component schemas
- Display Builder pages driven by display metadata and override fields

## Development

```bash
pnpm test
pnpm run typecheck
pnpm run build
```

Integration tests require DDEV:

```bash
pnpm run drupal:up
pnpm run test:integration
pnpm run drupal:down
```

## Publishing

Releases run in GitHub Actions (`.github/workflows/release.yml`), the same model as designbook. Nothing is committed back to a branch; the CLI and all workspace packages are published in lockstep under one version.

- Push to `next`: publishes `<last tag, patch + 1>-next.<run>` under the npm dist-tag `next`.
- Merge the `next` -> `1.x` pull request: the version and release notes come from the Conventional Commits since the last `v*` tag (`scripts/release-version.mjs`). Publishes as `latest`, tags the merge commit and creates the GitHub release.
- Pull requests into `next` or `1.x` run the same plan and build as a dry run; the job log shows the version, the notes and each tarball's contents.

PR titles must be Conventional Commits (`pr-title.yml` enforces it); the squash commit takes the title, and only `feat`, `fix` and breaking changes bump the version. The workflow needs an `NPM_TOKEN` repository secret with publish rights for `dropsh` and `@dropsh/*`.
