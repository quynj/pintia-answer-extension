import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';

const repository = 'quynj/pintia-answer-extension';
const apiUrl = `https://api.github.com/repos/${repository}/releases/latest`;
const scriptPath = process.argv[1] === '-' ? undefined : resolve(process.argv[1]);
const defaultTarget = scriptPath ? dirname(scriptPath) : process.cwd();
const targetDirectory = resolve(process.argv[2] || defaultTarget);
const scriptDirectory = scriptPath ? dirname(scriptPath) : undefined;
const sameDirectory = scriptDirectory && (
  process.platform === 'win32'
    ? scriptDirectory.toLowerCase() === targetDirectory.toLowerCase()
    : scriptDirectory === targetDirectory
);
const updaterEntry = sameDirectory && scriptPath ? basename(scriptPath) : undefined;

if (targetDirectory === parse(targetDirectory).root) {
  throw new Error(`Refusing unsafe target directory: ${targetDirectory}`);
}

const extensionEntries = new Set(['manifest.json', 'LICENSE', 'src']);

async function readInstalledVersion() {
  try {
    const targetInfo = await lstat(targetDirectory);
    if (!targetInfo.isDirectory()) {
      throw new Error(`Target is not a directory: ${targetDirectory}`);
    }

    const entries = await readdir(targetDirectory);
    const manifestPath = join(targetDirectory, 'manifest.json');
    try {
      const manifestInfo = await lstat(manifestPath);
      if (!manifestInfo.isFile()) {
        throw new Error(`Target manifest is not a file: ${manifestPath}`);
      }
      if (entries.some((entry) => !extensionEntries.has(entry) && entry !== updaterEntry)) {
        throw new Error(`Target contains files outside the unpacked extension: ${targetDirectory}`);
      }
      for (const entry of extensionEntries) {
        const entryInfo = await lstat(join(targetDirectory, entry));
        if (entry === 'src' ? !entryInfo.isDirectory() : !entryInfo.isFile()) {
          throw new Error(`Target has an invalid extension entry: ${entry}`);
        }
      }
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
        throw new Error(`Invalid extension version in ${manifestPath}`);
      }
      return manifest.version;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }

    const allowedEntries = updaterEntry ? new Set([updaterEntry]) : new Set();
    if (entries.some((entry) => !allowedEntries.has(entry))) {
      throw new Error(`Target is not an unpacked extension or an empty directory: ${targetDirectory}`);
    }
    return undefined;
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

function compareVersions(left, right) {
  const leftParts = left.split('.').map(Number);
  const rightParts = right.split('.').map(Number);
  for (let index = 0; index < leftParts.length; index += 1) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] - rightParts[index];
  }
  return 0;
}

const installedVersion = await readInstalledVersion();
const releaseResponse = await fetch(apiUrl, {
  headers: {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'pintia-extension-updater'
  }
});
if (!releaseResponse.ok) {
  throw new Error(`GitHub latest-release check failed: HTTP ${releaseResponse.status}`);
}

const release = await releaseResponse.json();
if (typeof release.tag_name !== 'string' || !/^v\d+\.\d+\.\d+$/.test(release.tag_name)) {
  throw new Error('GitHub returned an invalid latest-release tag.');
}
const latestVersion = release.tag_name.slice(1);
if (installedVersion && compareVersions(installedVersion, latestVersion) >= 0) {
  console.log(
    installedVersion === latestVersion
      ? `Extension is already up to date (v${installedVersion}).`
      : `Installed version v${installedVersion} is newer than latest release v${latestVersion}; leaving it unchanged.`
  );
  process.exit(0);
}

const assetName = `pintia-answer-extension-${release.tag_name}.zip`;
const asset = Array.isArray(release.assets)
  ? release.assets.find((entry) => entry.name === assetName && typeof entry.browser_download_url === 'string')
  : undefined;
if (!asset) {
  throw new Error(`Release ${release.tag_name} does not contain ${assetName}.`);
}

console.log(
  installedVersion
    ? `Updating extension v${installedVersion} to v${latestVersion}...`
    : `Installing latest extension v${latestVersion}...`
);

const tempDirectory = await mkdtemp(join(tmpdir(), 'pintia-extension-update-'));
try {
  const archivePath = join(tempDirectory, assetName);
  const extractDirectory = join(tempDirectory, 'extension');
  await mkdir(extractDirectory);

  const assetResponse = await fetch(asset.browser_download_url, {
    headers: { 'User-Agent': 'pintia-extension-updater' }
  });
  if (!assetResponse.ok) {
    throw new Error(`Release download failed: HTTP ${assetResponse.status}`);
  }
  const maximumArchiveSize = 50 * 1024 * 1024;
  const advertisedSize = Number(assetResponse.headers.get('content-length'));
  if (Number.isFinite(advertisedSize) && advertisedSize > maximumArchiveSize) {
    throw new Error(`Release archive is too large: ${advertisedSize} bytes.`);
  }
  if (!assetResponse.body) throw new Error('Release download returned an empty response.');
  const chunks = [];
  let archiveSize = 0;
  for await (const chunk of assetResponse.body) {
    archiveSize += chunk.byteLength;
    if (archiveSize > maximumArchiveSize) {
      throw new Error(`Release archive is too large: more than ${maximumArchiveSize} bytes.`);
    }
    chunks.push(Buffer.from(chunk));
  }
  if (archiveSize === 0) throw new Error('Release download returned an empty archive.');
  const archive = Buffer.concat(chunks, archiveSize);
  await writeFile(archivePath, archive);

  const listing = spawnSync('tar', ['-tf', archivePath], { encoding: 'utf8' });
  if (listing.error) throw listing.error;
  if (listing.status !== 0) throw new Error(`Could not inspect release archive: ${listing.stderr}`);
  const archiveEntries = listing.stdout.split(/\r?\n/).filter(Boolean);
  if (archiveEntries.some((entry) => {
    const normalized = entry.replaceAll('\\', '/').replace(/^\.\//, '');
    return normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized) ||
      normalized.split('/').includes('..');
  })) {
    throw new Error('Release archive contains an unsafe file path.');
  }

  const extraction = spawnSync('tar', ['-xf', archivePath, '-C', extractDirectory], {
    encoding: 'utf8'
  });
  if (extraction.error) throw extraction.error;
  if (extraction.status !== 0) {
    throw new Error(`Could not extract release archive: ${extraction.stderr}`);
  }

  const extractedManifestPath = join(extractDirectory, 'manifest.json');
  const extractedManifest = JSON.parse(await readFile(extractedManifestPath, 'utf8'));
  if (extractedManifest.version !== latestVersion) {
    throw new Error(
      `Release manifest version ${String(extractedManifest.version)} does not match tag v${latestVersion}.`
    );
  }
  for (const entry of await readdir(extractDirectory)) {
    if (!extensionEntries.has(entry)) {
      throw new Error(`Release archive contains an unexpected root entry: ${entry}`);
    }
  }
  for (const entry of extensionEntries) {
    const entryPath = join(extractDirectory, entry);
    const entryInfo = await lstat(entryPath);
    if (entry === 'src' ? !entryInfo.isDirectory() : !entryInfo.isFile()) {
      throw new Error(`Release archive has an invalid extension entry: ${entry}`);
    }
  }

  await mkdir(dirname(targetDirectory), { recursive: true });
  await mkdir(targetDirectory, { recursive: true });
  for (const entry of await readdir(targetDirectory)) {
    await rm(join(targetDirectory, entry), { recursive: true, force: true });
  }
  await cp(extractDirectory, targetDirectory, { recursive: true, force: true });
  console.log(`Updated extension to v${latestVersion} at ${targetDirectory}`);
} finally {
  await rm(tempDirectory, { recursive: true, force: true });
}
