// Downloads doom.wasm and its GPL-2.0 corresponding source from this repository's GitHub release. They stay out of
// git because the binary embeds the DOOM shareware WAD.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RELEASE_URL = 'https://github.com/graphysdk/doom-graphy/releases/download/doom-wasm-v1';

const ASSETS = [
  { path: 'src/doom.wasm', sha256: '71f19433477ab688a30c64fd66ea9234604a0f17e1bfd9d024804a0d80e4b60b' },
  {
    path: 'public/source/doom-wasm-sound-source.tar.gz',
    sha256: '56ba7d9a60897f4382291993fa25d85ca13f5eb70223813db0eb566d1c2058ab',
  },
  {
    path: 'public/source/doom-wasm-sound.patch',
    sha256: 'fa31937861e91c736cca61f99cc8eed4aeee822f3288990c30b33b03a22031b2',
  },
];

const hashBytes = (bytes) => createHash('sha256').update(bytes).digest('hex');

const readIfPresent = async (filePath) => {
  try {
    return await readFile(filePath);
  } catch {
    return null;
  }
};

const fetchAsset = async ({ path, sha256 }) => {
  const filePath = fileURLToPath(new URL(`../${path}`, import.meta.url));
  const existing = await readIfPresent(filePath);
  if (existing && hashBytes(existing) === sha256) {
    return;
  }
  // A different file here is someone's own build, which this script must not overwrite.
  if (existing) {
    console.warn(`Keeping the local ${path}, which differs from the release build`);
    return;
  }

  const fileName = path.split('/').at(-1);
  const response = await fetch(`${RELEASE_URL}/${fileName}`);
  if (!response.ok) {
    throw new Error(`Downloading ${fileName} failed with HTTP ${response.status}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (hashBytes(bytes) !== sha256) {
    throw new Error(`${fileName} does not match its pinned sha256`);
  }
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, bytes);
  console.log(`Fetched ${path}`);
};

await Promise.all(ASSETS.map(fetchAsset));
