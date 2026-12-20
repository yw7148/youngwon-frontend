import { readFile, writeFile } from 'node:fs/promises';
import legacy from '../legacy-static.json' with { type: 'json' };

const configFile = '.vercel/output/config.json';
const config = JSON.parse(await readFile(configFile, 'utf8'));
const filesystem = config.routes.findIndex(route => route.handle === 'filesystem');
if (filesystem < 0) throw Error('Astro output is missing its filesystem route');

const base = 'https://assets.youngwon.me/releases/blog/legacy-' + legacy.deployment;
config.routes.splice(filesystem + 1, 0, ...legacy.files.map(({ path }) => ({
  src: '^/' + path.replaceAll('.', '\\.') + '$',
  dest: base + '/' + path,
  methods: ['GET', 'HEAD'],
})));

await writeFile(configFile, JSON.stringify(config, null, 2) + '\n');
