import { os, type KnownPath } from '@neutralinojs/lib';
import { displayPath, isMarkdownPath, listFolder, parentPath, resolvePath } from './document';

const dialog = document.querySelector<HTMLDialogElement>('#open-dialog')!;
const form = document.querySelector<HTMLFormElement>('#open-form')!;
const input = document.querySelector<HTMLInputElement>('#open-path')!;
const entries = document.querySelector<HTMLElement>('#picker-entries')!;
const status = document.querySelector<HTMLElement>('#picker-status')!;
const up = document.querySelector<HTMLButtonElement>('#folder-up')!;
const cancel = document.querySelector<HTMLButtonElement>('#cancel-open')!;
const locationButtons = dialog.querySelectorAll<HTMLButtonElement>('[data-location]');

let lastFolder: string | undefined;

export function chooseMarkdownFile(startFolder?: string): Promise<string | null> {
  const listeners = new AbortController();
  const { signal } = listeners;
  let selected: string | null = null;
  let folder = startFolder ?? lastFolder;
  let request = 0;

  function showStatus(message: string): void {
    status.textContent = message;
    status.hidden = !message;
  }

  function choose(path: string): void {
    selected = path;
    dialog.close();
  }

  async function showFolder(path: string): Promise<void> {
    const revision = ++request;
    try {
      const resolved = resolvePath(path);
      input.value = displayPath(resolved);
      entries.replaceChildren();
      up.disabled = true;
      showStatus('正在读取文件夹…');
      const found = await listFolder(resolved);
      if (revision !== request || signal.aborted) return;

      folder = lastFolder = resolved;
      up.disabled = parentPath(resolved) === resolved;
      const rows = document.createDocumentFragment();
      for (const entry of found) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = entry.directory ? 'directory-entry' : 'file-entry';
        button.textContent = entry.name;
        button.title = entry.name;
        button.addEventListener('click', () => {
          if (entry.directory) void showFolder(entry.path);
          else choose(entry.path);
        });
        rows.append(button);
      }
      entries.append(rows);
      showStatus(found.length ? '' : '这个文件夹没有 Markdown 文件或子文件夹。');
    } catch {
      if (revision !== request || signal.aborted) return;
      up.disabled = !folder || parentPath(folder) === folder;
      showStatus('无法读取这个文件夹，请检查路径或选择其他位置。');
    }
  }

  async function showLocation(location: 'documents' | 'downloads' | 'desktop' | 'home'): Promise<void> {
    const revision = ++request;
    try {
      // The Windows runtime supports desktop and home, which the client type omits.
      const path = await os.getPath(location as KnownPath);
      if (revision === request && !signal.aborted) await showFolder(path);
    } catch {
      if (revision !== request || signal.aborted) return;
      if (location === 'documents') await showLocation('home');
      else showStatus('这个位置无法打开，可以直接输入完整路径。');
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = input.value.trim().replace(/^"(.*)"$/, '$1');
    if (!value) return;
    try {
      const path = resolvePath(value, folder);
      if (isMarkdownPath(path)) choose(path);
      else void showFolder(path);
    } catch {
      showStatus('请输入完整的 Windows 文件或文件夹路径。');
    }
  }, { signal });
  up.addEventListener('click', () => { if (folder) void showFolder(parentPath(folder)); }, { signal });
  cancel.addEventListener('click', () => dialog.close(), { signal });
  for (const button of locationButtons) {
    button.addEventListener('click', () => {
      const location = button.dataset.location;
      if (location === 'documents' || location === 'downloads' || location === 'desktop') {
        void showLocation(location);
      }
    }, { signal });
  }

  input.value = '';
  entries.replaceChildren();
  up.disabled = true;
  showStatus('');

  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      listeners.abort();
      resolve(selected);
    }, { once: true });
    dialog.showModal();
    if (folder) void showFolder(folder);
    else void showLocation('documents');
  });
}
