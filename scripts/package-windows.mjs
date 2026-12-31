import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const { cli: { binaryName } } = JSON.parse(readFileSync(join(root, 'neutralino.config.json'), 'utf8'));
const release = join(root, 'release');
const target = join(release, binaryName + '-' + version + '-windows-x64.zip');
const executableName = binaryName + '.exe';

mkdirSync(release, { recursive: true });
const stage = mkdtempSync(join(release, '.package-'));
const temporary = join(stage, 'portable.zip');
const stagedExecutable = join(stage, executableName);
try {
  copyFileSync(join(root, 'dist', binaryName, binaryName + '-win_x64.exe'), stagedExecutable);
  execFileSync('tar.exe', [
    '-a', '-cf', temporary, '-C', stage, executableName,
    '-C', join(root, 'scripts'), 'register-open-with.ps1',
  ], { stdio: 'inherit' });
  renameSync(temporary, target);
} finally {
  rmSync(temporary, { force: true });
  rmSync(stagedExecutable, { force: true });
  rmdirSync(stage);
}
console.log(target);
