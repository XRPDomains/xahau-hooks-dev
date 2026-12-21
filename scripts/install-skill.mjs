import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {args, main, print, required} from './lib.mjs';

const root = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const agents = new Map([['codex','.agents'], ['antigravity','.agents'], ['claude','.claude'], ['cursor','.cursor']]);

main(() => {
  const a = args(process.argv.slice(2), ['--project','--agent'], ['--help']);
  if (a['--help']) return print({usage:'node scripts/install-skill.mjs --project EXISTING_DIRECTORY --agent codex|antigravity|claude|cursor'});
  const folder = agents.get(required(a['--agent'], '--agent'));
  if (!folder) throw new Error('Choose codex, antigravity, claude or cursor');
  const project = fs.realpathSync(required(a['--project'], '--project'));
  if (!fs.statSync(project).isDirectory()) throw new Error('Expected a project directory');
  const target = path.join(project, folder, 'skills', 'xahau-hooks-dev');
  // Only ship package files, even when local wallets and builds exist.
  const files = fs.readFileSync(path.join(root,'package-files.txt'),'utf8').trim().split(/\r?\n/);
  const payload = files.map(name => {
    if (!/^[a-zA-Z0-9_./-]+$/.test(name) || name.split('/').some(p => !p || p === '.' || p === '..'))
      throw new Error('Unsafe package path: '+name);
    const source = path.join(root,name);
    if (fs.realpathSync(source) !== source || !fs.statSync(source).isFile()) throw new Error('Expected regular file: '+name);
    return [name, fs.readFileSync(source)];
  });
  for (const parent of [path.join(project,folder),path.dirname(target)]) {
    if (!fs.existsSync(parent)) fs.mkdirSync(parent);
    if (!fs.lstatSync(parent).isDirectory()) throw new Error('Expected real directory: '+parent);
  }
  if (fs.existsSync(target)) throw new Error('Skill already exists; no files replaced: '+target);
  fs.mkdirSync(target);
  for (const [name, bytes] of payload) {
    const file = path.join(target,name);
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file, bytes, {flag:'wx'});
  }
  print({result:'INSTALLED', agent:a['--agent'], directory:target, files:payload.length,
    entry:path.join(target,'SKILL.md'), builder:path.join(target,'scripts/build-hook.mjs')});
});
