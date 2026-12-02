import { readdirSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('CI badge reports main push status instead of pull request results', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    assert.match(readme, /ci\.yml\/badge\.svg\?branch=main&event=push/);
});

test('live ANAF documentation makes HTTPS Compose the default and preserves exact callback guidance', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const development = readFileSync(new URL('../docs/development.md', import.meta.url), 'utf8');
    const liveConnection = readFileSync(new URL('../docs/live-connection.md', import.meta.url), 'utf8');
    const sourceCommand = 'docker compose --env-file .env -f compose.yaml up -d --build';

    assert.ok(readme.includes('docker compose --env-file .env -f compose.release.yaml up -d --wait'));
    assert.ok(readme.includes('docs/development.md#docker-development-build'));
    assert.ok(development.includes(sourceCommand));
    assert.ok(liveConnection.includes(sourceCommand));
    for (const documentation of [readme, development, liveConnection]) {
        assert.ok(documentation.includes('https://localhost:8765/callback'));
        assert.match(documentation, /exact (registered )?(OAuth )?callback/i);
    }
});

test('fresh release and source Docker setup document certificate creation before launch', () => {
    for (const path of ['../README.md', '../docs/development.md']) {
        const content = readFileSync(new URL(path, import.meta.url), 'utf8');
        const start = content.indexOf(path.includes('README')
            ? '## Install a release (non-developers)' : '## Docker development build');
        assert.ok(start >= 0, 'The appropriate installation section must exist');
        const section = content.slice(start);
        const prerequisite = section.indexOf('local-https.md');
        const launch = section.indexOf('docker compose');
        assert.ok(prerequisite >= 0 && prerequisite < launch, 'Certificate setup must precede Docker startup');
    }
});

test('GitHub workflows pin the Ubuntu runner image', () => {
    const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
    const release = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');

    for (const workflow of [ci, release]) {
        assert.doesNotMatch(workflow, /runs-on:\s*ubuntu-latest/);
        assert.match(workflow, /runs-on:\s*ubuntu-24\.04/);
    }

    const configuredNodeSteps = ci.match(/- uses: actions\/checkout@v\d+\s+- uses: actions\/setup-node@v\d+\s+with:\s+node-version: 24\s+cache: npm/g);
    assert.equal(configuredNodeSteps?.length, 2);
});

test('react and react-dom are pinned to the same version and updated together', () => {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const lockfile = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
    const dependabot = readFileSync(new URL('../.github/dependabot.yml', import.meta.url), 'utf8');

    assert.equal(manifest.dependencies['react-dom'], manifest.dependencies.react);
    assert.equal(lockfile.packages['node_modules/react'].version, manifest.dependencies.react);
    assert.equal(lockfile.packages['node_modules/react-dom'].version, manifest.dependencies.react);
    assert.match(dependabot, /groups:\s+react:\s+patterns:\s+- react\s+- react-dom/);
});

test('release publishes the environment template with a downloadable filename', () => {
    const workflow = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const dockerGuide = readFileSync(new URL('../docs/docker-desktop.md', import.meta.url), 'utf8');

    assert.match(workflow, /cp \.env\.example env\.release\.example/);
    assert.match(workflow, /^\s+compose\.yaml\s+\\$/m);
    assert.match(workflow, /^\s+env\.release\.example$/m);
    assert.doesNotMatch(workflow, /^\s+\.env\.release\.example$/m);
    assert.ok(readme.includes('`env.release.example`'));
    assert.ok(dockerGuide.includes('Rename `env.release.example` to `.env`'));
    for (const documentation of [readme, dockerGuide]) {
        assert.match(documentation, /download `compose\.yaml`, `compose\.release\.yaml` and `env\.release\.example`/i);
    }
});

test('release requires curated versioned notes and preserves GitHub generated notes', () => {
    const workflow = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
    const releaseGuide = readFileSync(new URL('../docs/releases/README.md', import.meta.url), 'utf8');
    const currentNotes = readFileSync(new URL('../docs/releases/v1.0.1.md', import.meta.url), 'utf8');

    assert.ok(workflow.includes('notes_file="docs/releases/v$REQUESTED_VERSION.md"'));
    assert.ok(workflow.includes('if [[ ! -s "$notes_file" ]]'));
    assert.ok(workflow.includes('RELEASE_NOTES_FILE: ${{ steps.version.outputs.notes_file }}'));
    assert.match(workflow, /--generate-notes\s+\\\s+--notes "\$\(cat "\$RELEASE_NOTES_FILE"\)"/);
    assert.ok(releaseGuide.includes('npm version X.Y.Z --no-git-tag-version'));
    assert.match(currentNotes, /^## Highlights/m);
    assert.match(currentNotes, /^## Upgrade notes/m);
});

test('README documents the supported release platforms and non-developer installation', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

    assert.match(readme, /## Install a release \(non-developers\)/);
    const prerequisites = readme.indexOf('## Before you start');
    const installation = readme.indexOf('## Install a release');
    const usage = readme.indexOf('## Use the app');
    const development = readme.indexOf('## Development');
    assert.ok(prerequisites >= 0 && prerequisites < installation);
    assert.ok(usage > installation && development > usage);
    assert.doesNotMatch(readme, /Default database credentials and session secret are local development values/);
    assert.ok(readme.includes('`linux/amd64`'));
    assert.ok(readme.includes('`linux/arm64`'));
    assert.ok(readme.includes('Native Windows containers'));
    assert.ok(readme.includes('docker compose --env-file .env -f compose.release.yaml pull'));
    assert.ok(readme.includes('--profile tools run --rm admin-bootstrap'));
    assert.ok(readme.includes('docker compose down -v` permanently deletes'));
    assert.ok(readme.includes('docker compose --env-file .env -f compose.release.yaml up -d'));
});

test('production server code only imports packages installed in the runtime image', () => {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const runtimeImports = new Set<string>();
    for (const directory of ['app', 'src']) {
        const root = new URL(`../${directory}/`, import.meta.url);
        for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
            if (!file.endsWith('.ts') || (directory === 'app' && file.startsWith('mock/'))) continue;
            const source = readFileSync(new URL(file, root), 'utf8');
            const specifiers = [
                ...source.matchAll(/\b(?:import|export)\s+(type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"]+)['"]/g),
            ].filter(match => !match[1]).map(match => match[2])
                .concat([...source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)].map(match => match[1]));
            for (const specifier of specifiers) {
                if (specifier.startsWith('.') || isBuiltin(specifier)) continue;
                runtimeImports.add(specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/'));
            }
        }
    }

    assert.ok(runtimeImports.has('pg'), 'Import scan found no runtime packages');
    for (const name of runtimeImports) {
        assert.ok(manifest.dependencies[name], `${name} is imported by production code but is not a runtime dependency`);
    }
    assert.equal(manifest.dependencies.pdfkit, undefined, 'pdfkit only renders simulator fixtures');
    assert.ok(manifest.devDependencies.pdfkit);
});
