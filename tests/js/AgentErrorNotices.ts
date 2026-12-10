// The error codes an agent may be answered, read off the sources, against the
// notices the contracts declare for them (`errors:` in a `.ai.yml`): a code
// with no notice reaches a model bare. Read as text, nothing run — no
// component, no model. Shared by the packages declaring contracts, each
// pointing it at its own sources and at the contracts it builds on.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = /\.(ts|vue|js)$/;
const CONTRACT = /\.ai\.yml$/;

async function filesIn(dir: URL, pattern: RegExp): Promise<string[]> {
  const root = fileURLToPath(dir);
  const found: string[] = [];

  const walk = async (path: string): Promise<void> => {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) {
        continue;
      }

      const child = join(path, entry.name);

      if (entry.isDirectory()) {
        await walk(child);
      } else if (pattern.test(entry.name)) {
        found.push(child);
      }
    }
  };

  await walk(root);

  return found;
}

// The arguments of a call, split where the call's own commas stand: what
// brackets, parentheses or quotes hold is left whole.
function argumentsOf(source: string, open: number): string[] {
  const args: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = '';

  for (let index = open + 1; index < source.length; index++) {
    const char = source[index];

    if (quote) {
      current += char;
      if (char === quote && source[index - 1] !== '\\') {
        quote = null;
      }
    } else if (char === '\'' || char === '"' || char === '`') {
      quote = char;
      current += char;
    } else if ('([{'.includes(char)) {
      depth++;
      current += char;
    } else if (')]}'.includes(char)) {
      if (depth === 0) {
        args.push(current.trim());

        return args;
      }
      depth--;
      current += char;
    } else if (char === ',' && depth === 0) {
      args.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  return args;
}

const LITERAL = /^['"`]([a-z][a-z0-9_]*)['"`]$/;

// The codes a source throws or answers: `new AgentToolError('code')`, the
// same by a constant, `agentFail('code')`, `{ error: CONSTANT }`, and what
// `agentNamed(items, wanted, 'kind')` throws — `unknown_<kind>`,
// `<kind>_name_shared`. A code built otherwise is not seen.
export function codesIn(source: string, constants: Record<string, string> = {}): string[] {
  const codes = new Set<string>();
  const known = { ...constants, ...Object.fromEntries([...source.matchAll(/\b(?:export\s+)?const\s+([A-Z][A-Z0-9_]*)\s*=\s*'([a-z][a-z0-9_]*)'/g)].map((match) => [match[1], match[2]])) };
  const valueOf = (arg: string | undefined): string | null => {
    if (!arg) {
      return null;
    }

    return arg.match(LITERAL)?.[1] ?? known[arg] ?? null;
  };

  for (const match of source.matchAll(/\b(AgentToolError|agentFail|agentNamed)\s*\(/g)) {
    const args = argumentsOf(source, match.index + match[0].length - 1);

    if (match[1] === 'agentNamed') {
      const kind = valueOf(args[2]);

      if (kind) {
        codes.add(`unknown_${kind}`);
        codes.add(`${kind}_name_shared`);
      }
    } else {
      const code = valueOf(args[0]);

      if (code) {
        codes.add(code);
      }
    }
  }

  for (const match of source.matchAll(/\berror:\s*([A-Z][A-Z0-9_]*)\b/g)) {
    const code = known[match[1]];

    if (code) {
      codes.add(code);
    }
  }

  return [...codes];
}

// The codes a contract gives a notice to: the keys of each `errors:` block,
// the contract's or an action's, a tool's of the page.
export function notedIn(yaml: string): string[] {
  const codes: string[] = [];
  let block: number | null = null;

  for (const line of yaml.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) {
      continue;
    }

    const indent = line.length - line.trimStart().length;

    if (block !== null && indent > block) {
      const key = line.trim().match(/^([a-z][a-z0-9_]*):/);

      if (key && indent === block + 2) {
        codes.push(key[1]);
      }

      continue;
    }

    block = /^\s*errors:\s*$/.test(line) ? indent : null;
  }

  return codes;
}

// Every code the sources may answer that no contract of `contracts` notes,
// each with the files throwing it.
export async function codesWithoutNotice(sources: URL[], contracts: URL[], constants: Record<string, string> = {}): Promise<Record<string, string[]>> {
  const noted = new Set<string>();

  for (const dir of contracts) {
    for (const file of await filesIn(dir, CONTRACT)) {
      notedIn(await readFile(file, 'utf8')).forEach((code) => noted.add(code));
    }
  }

  const missing: Record<string, string[]> = {};

  for (const dir of sources) {
    const root = fileURLToPath(dir);

    for (const file of await filesIn(dir, SOURCE)) {
      for (const code of codesIn(await readFile(file, 'utf8'), constants)) {
        if (!noted.has(code)) {
          (missing[code] ??= []).push(file.slice(root.length));
        }
      }
    }
  }

  return missing;
}

// The codes the page's tools answer (`ERROR_*` of AgentToolsService.ts), by
// constant: a component throwing one by its name is read as the loader's.
export async function loaderConstants(loader: URL): Promise<Record<string, string>> {
  const source = await readFile(new URL('assets/js/Services/AgentToolsService.ts', loader), 'utf8');

  return Object.fromEntries([...source.matchAll(/export const (ERROR_[A-Z0-9_]+) = '([a-z][a-z0-9_]*)'/g)].map((match) => [match[1], match[2]]));
}
