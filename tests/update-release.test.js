import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const scriptPath = resolve(process.cwd(), 'scripts/update-release.mjs');
const releasePath = '/quynj/pintia-answer-extension/releases';

async function withReleaseServer(archive, run) {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    if (request.url === `${releasePath}/latest`) {
      response.writeHead(302, { Location: `${releasePath}/tag/v1.12.0` });
      response.end();
    } else if (request.url === `${releasePath}/download/v1.12.0/pintia-answer-extension-v1.12.0.zip` && archive) {
      response.writeHead(200, { 'Content-Length': archive.length });
      response.end(archive);
    } else {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  try {
    await run(`http://127.0.0.1:${address.port}${releasePath}/latest`, requests);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

function runUpdater(targetDirectory, latestReleaseUrl) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, targetDirectory], {
      env: { ...process.env, PINTIA_UPDATE_RELEASE_LATEST_URL: latestReleaseUrl }
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, 20_000);
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => {
      clearTimeout(timeout);
      resolve({ status, stdout, stderr, timedOut });
    });
  });
}

test('updater reads latest version from the GitHub release redirect', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'pintia-update-release-test-'));
  try {
    await writeFile(join(directory, 'manifest.json'), JSON.stringify({ version: '1.12.0' }));
    await writeFile(join(directory, 'LICENSE'), 'license');
    await mkdir(join(directory, 'src'));

    await withReleaseServer(undefined, async (latestReleaseUrl, requests) => {
      const result = await runUpdater(directory, latestReleaseUrl);
      assert.equal(result.status, 0, result.stderr || `Timed out: ${result.timedOut}`);
      assert.match(result.stdout, /already up to date \(v1\.12\.0\)/);
      assert.deepEqual(requests, [`${releasePath}/latest`]);
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('updater downloads and installs the release identified by its redirect', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'pintia-update-release-test-'));
  const fixtureDirectory = join(directory, 'fixture');
  const targetDirectory = join(directory, 'extension');
  const archivePath = join(directory, 'release.zip');
  try {
    await mkdir(join(fixtureDirectory, 'src'), { recursive: true });
    await writeFile(join(fixtureDirectory, 'manifest.json'), JSON.stringify({ version: '1.12.0' }));
    await writeFile(join(fixtureDirectory, 'LICENSE'), 'license');
    await writeFile(join(fixtureDirectory, 'src', 'content.js'), 'updated');
    const archiveResult = spawnSync('tar', [
      '-cf', archivePath,
      '-C', fixtureDirectory,
      'manifest.json', 'LICENSE', 'src'
    ], { encoding: 'utf8' });
    if (archiveResult.error) throw archiveResult.error;
    assert.equal(archiveResult.status, 0, archiveResult.stderr);
    const archive = await readFile(archivePath);

    await withReleaseServer(archive, async (latestReleaseUrl, requests) => {
      const result = await runUpdater(targetDirectory, latestReleaseUrl);
      assert.equal(result.status, 0, result.stderr || `Timed out: ${result.timedOut}`);
      assert.match(result.stdout, /Updated extension to v1\.12\.0/);
      assert.deepEqual(requests, [
        `${releasePath}/latest`,
        `${releasePath}/download/v1.12.0/pintia-answer-extension-v1.12.0.zip`
      ]);
      assert.deepEqual(
        JSON.parse(await readFile(join(targetDirectory, 'manifest.json'), 'utf8')),
        { version: '1.12.0' }
      );
      assert.equal(await readFile(join(targetDirectory, 'src', 'content.js'), 'utf8'), 'updated');
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
