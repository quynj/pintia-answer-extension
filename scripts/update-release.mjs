import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { closeSync, openSync, readSync, writeSync } from 'node:fs';

const repository = 'quynj/pintia-answer-extension';
const latestReleaseUrl = process.env.PINTIA_UPDATE_RELEASE_LATEST_URL ??
  `https://github.com/${repository}/releases/latest`;
const scriptPath = process.argv[1] === '-' ? undefined : resolve(process.argv[1]);
const scriptDirectory = scriptPath ? dirname(scriptPath) : undefined;
const extensionEntries = new Set(['manifest.json', 'LICENSE', 'src']);
const updaterFileName = 'update-release.mjs';
const allowedExtensionEntries = new Set([...extensionEntries, updaterFileName]);

function readTerminalLine(inputFd, outputFd, prompt) {
  writeSync(outputFd, prompt);
  const bytes = [];
  const byte = Buffer.alloc(1);
  while (true) {
    const count = readSync(inputFd, byte, 0, 1, null);
    if (count === 0) throw new Error('Terminal input closed. Update cancelled.');
    if (byte[0] === 10) break;
    if (byte[0] !== 13) bytes.push(byte[0]);
  }
  return Buffer.from(bytes).toString('utf8').trim();
}

async function isExtensionDirectory(directory) {
  try {
    if (!(await lstat(directory)).isDirectory()) return false;
    const entries = await readdir(directory);
    if (entries.some((entry) => !allowedExtensionEntries.has(entry))) return false;

    for (const entry of extensionEntries) {
      const entryInfo = await lstat(join(directory, entry));
      if (entry === 'src' ? !entryInfo.isDirectory() : !entryInfo.isFile()) return false;
    }

    const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
    return typeof manifest.version === 'string' && /^\d+\.\d+\.\d+$/.test(manifest.version);
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return false;
    throw error;
  }
}

async function resolveTargetDirectory() {
  if (process.argv[2]) return resolve(process.argv[2]);

  let defaultDirectory = process.cwd();
  if (scriptDirectory) {
    if (await isExtensionDirectory(scriptDirectory)) {
      defaultDirectory = scriptDirectory;
    } else {
      const scriptDirectoryEntries = await readdir(scriptDirectory);
      if (scriptDirectoryEntries.length === 1 && scriptDirectoryEntries[0] === basename(scriptPath)) {
        defaultDirectory = scriptDirectory;
      }
    }
  }
  if (await isExtensionDirectory(defaultDirectory)) return defaultDirectory;

  const children = await readdir(defaultDirectory, { withFileTypes: true });
  const candidates = [];
  for (const child of children) {
    if (child.isDirectory()) {
      const childPath = join(defaultDirectory, child.name);
      if (await isExtensionDirectory(childPath)) candidates.push(childPath);
    }
  }

  const isEmptyDirectory = children.length === 0 ||
    (scriptDirectory === defaultDirectory &&
      children.length === 1 &&
      children[0].isFile() &&
      children[0].name === basename(scriptPath));
  const choices = [];
  if (isEmptyDirectory) choices.push({ label: `Use current directory (${defaultDirectory})`, path: defaultDirectory });
  for (const candidate of candidates) {
    choices.push({ label: `Use detected extension directory (${candidate})`, path: candidate });
  }
  choices.push({ label: 'Create a new subfolder here', action: 'create' });
  choices.push({ label: 'Enter an extension directory path', action: 'path' });
  choices.push({ label: 'Cancel', action: 'cancel' });

  const inputPath = process.platform === 'win32' ? '\\\\.\\CONIN$' : '/dev/tty';
  const outputPath = process.platform === 'win32' ? '\\\\.\\CONOUT$' : '/dev/tty';
  let inputFd;
  let outputFd;
  try {
    inputFd = openSync(inputPath, 'r');
    outputFd = openSync(outputPath, 'w');
  } catch (error) {
    if (inputFd !== undefined) closeSync(inputFd);
    if (['EACCES', 'ENODEV', 'ENOENT', 'ENXIO'].includes(error.code)) {
      throw new Error(
        `No interactive terminal is available. Re-run in the extension directory or pass its path as an argument, ` +
        'for example: node --input-type=module - "/path/to/extension".'
      );
    }
    throw error;
  }

  try {
    writeSync(outputFd, 'No extension directory selected yet. Choose a target:\n');
    choices.forEach((choice, index) => writeSync(outputFd, `  ${index + 1}. ${choice.label}\n`));
    const selection = Number(readTerminalLine(inputFd, outputFd, 'Choice: '));
    if (!Number.isInteger(selection) || selection < 1 || selection > choices.length) {
      throw new Error('Invalid choice. Run the updater again and select a listed option.');
    }

    const choice = choices[selection - 1];
    if (choice.path) return choice.path;
    if (choice.action === 'cancel') return undefined;
    if (choice.action === 'path') {
      const path = readTerminalLine(inputFd, outputFd, 'Extension directory path: ');
      if (!path) return undefined;
      return resolve(defaultDirectory, path);
    }

    const folderName = (
      readTerminalLine(inputFd, outputFd, 'New folder name [pintia-answer-extension]: ')
    ) || 'pintia-answer-extension';
    if (folderName === '.' || folderName === '..' || /[\\/]/.test(folderName)) {
      throw new Error('Enter a single folder name without path separators.');
    }
    const newDirectory = join(defaultDirectory, folderName);
    try {
      const existing = await lstat(newDirectory);
      if (!existing.isDirectory()) {
        throw new Error(`Cannot create extension folder; a file already exists at ${newDirectory}`);
      }
      if (!(await isExtensionDirectory(newDirectory)) && (await readdir(newDirectory)).length > 0) {
        throw new Error(`Cannot use non-empty directory that is not an extension: ${newDirectory}`);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    return newDirectory;
  } finally {
    closeSync(inputFd);
    closeSync(outputFd);
  }
}

const targetDirectory = await resolveTargetDirectory();
if (!targetDirectory) {
  console.log('Update cancelled.');
  process.exit(0);
}
const sameDirectory = scriptDirectory && (
  process.platform === 'win32'
    ? scriptDirectory.toLowerCase() === targetDirectory.toLowerCase()
    : scriptDirectory === targetDirectory
);
const updaterEntry = sameDirectory && scriptPath ? basename(scriptPath) : updaterFileName;

if (targetDirectory === parse(targetDirectory).root) {
  throw new Error(`Refusing unsafe target directory: ${targetDirectory}`);
}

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
const releaseResponse = await fetch(latestReleaseUrl, {
  headers: { 'User-Agent': 'pintia-extension-updater' },
  redirect: 'manual'
});
if (releaseResponse.status < 300 || releaseResponse.status >= 400) {
  throw new Error(`GitHub latest-release check failed: HTTP ${releaseResponse.status}`);
}

const releaseLocation = releaseResponse.headers.get('location');
if (!releaseLocation) {
  throw new Error('GitHub latest-release check did not return a release redirect.');
}
const releaseUrl = new URL(releaseLocation, latestReleaseUrl);
const releaseTagMatch = releaseUrl.pathname.match(/\/releases\/tag\/(v\d+\.\d+\.\d+)\/?$/);
if (releaseUrl.origin !== new URL(latestReleaseUrl).origin || !releaseTagMatch) {
  throw new Error('GitHub returned an invalid latest-release tag.');
}
const releaseTag = releaseTagMatch[1];
const latestVersion = releaseTag.slice(1);
if (installedVersion && compareVersions(installedVersion, latestVersion) >= 0) {
  console.log(
    installedVersion === latestVersion
      ? `Extension is already up to date (v${installedVersion}).`
      : `Installed version v${installedVersion} is newer than latest release v${latestVersion}; leaving it unchanged.`
  );
  process.exit(0);
}

const assetName = `pintia-answer-extension-${releaseTag}.zip`;
const assetUrl = new URL(releaseUrl);
assetUrl.pathname = releaseUrl.pathname.replace(
  /\/releases\/tag\/v\d+\.\d+\.\d+\/?$/,
  `/releases/download/${releaseTag}/${assetName}`
);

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

  const assetResponse = await fetch(assetUrl, {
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
