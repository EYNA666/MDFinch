import { app, events, init, os, window as appWindow } from '@neutralinojs/lib';
import { displayPath, isMarkdownPath, listFolder, loadDocument, parentPath, saveDocument, type MarkdownDocument } from './document';
import { chooseMarkdownFile } from './file-picker';
import { renderMarkdown, type MarkdownLink } from './markdown';
import './style.css';

declare const NL_ARGS: string[];

type View = 'read' | 'split' | 'source';
type Navigation = 'files' | 'outline';

const openButton = document.querySelector<HTMLButtonElement>('#open-file')!;
const emptyOpenButton = document.querySelector<HTMLButtonElement>('#empty-open')!;
const saveButton = document.querySelector<HTMLButtonElement>('#save-file')!;
const sidebarToggle = document.querySelector<HTMLButtonElement>('#sidebar-toggle')!;
const sidebar = document.querySelector<HTMLElement>('#sidebar')!;
const filesTab = document.querySelector<HTMLButtonElement>('#files-tab')!;
const outlineTab = document.querySelector<HTMLButtonElement>('#outline-tab')!;
const filePanel = document.querySelector<HTMLElement>('#file-panel')!;
const outlinePanel = document.querySelector<HTMLElement>('#outline-panel')!;
const folderName = document.querySelector<HTMLElement>('#folder-name')!;
const folderFiles = document.querySelector<HTMLElement>('#folder-files')!;
const outline = document.querySelector<HTMLElement>('#outline')!;
const viewSwitch = document.querySelector<HTMLElement>('#view-switch')!;
const viewButtons = viewSwitch.querySelectorAll<HTMLButtonElement>('button[data-view]');
const workspace = document.querySelector<HTMLElement>('#workspace')!;
const emptyState = document.querySelector<HTMLElement>('#empty-state')!;
const documentPanes = document.querySelector<HTMLElement>('#document-panes')!;
const documentHeading = document.querySelector<HTMLElement>('#document-heading')!;
const fileName = document.querySelector<HTMLElement>('#file-name')!;
const filePath = document.querySelector<HTMLElement>('#file-path')!;
const dirtyMark = document.querySelector<HTMLElement>('#dirty-mark')!;
const editorPanel = document.querySelector<HTMLElement>('#editor-panel')!;
const editor = document.querySelector<HTMLTextAreaElement>('#editor')!;
const previewPanel = document.querySelector<HTMLElement>('#preview-panel')!;
const readingPanel = document.querySelector<HTMLElement>('#reading-panel')!;
const preview = document.querySelector<HTMLElement>('#preview')!;
const status = document.querySelector<HTMLElement>('#status')!;
const documentFormat = document.querySelector<HTMLElement>('#document-format')!;
const discardDialog = document.querySelector<HTMLDialogElement>('#discard-dialog')!;

let currentFile: MarkdownDocument | null = null;
let busy = true;
let view: View = 'read';
let navigation: Navigation = 'files';
let previewTask: number | undefined;
let rendered: { text: string; path: string; dispose: () => void } | undefined;
let folderRequest = 0;

function isDirty(): boolean {
  return currentFile !== null && editor.value !== currentFile.text;
}

function setStatus(message: string, isError = false): void {
  status.textContent = message;
  status.dataset.error = String(isError);
}

function syncControls(): void {
  const dirty = isDirty();
  openButton.disabled = emptyOpenButton.disabled = busy;
  saveButton.disabled = busy || !dirty;
  editor.readOnly = busy;
  dirtyMark.hidden = !dirty;
  for (const button of viewButtons) button.disabled = busy;
}

async function runAction(action: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true;
  syncControls();
  try {
    await action();
  } catch (error) {
    const message = error != null && typeof error === 'object' && 'message' in error
      ? String(error.message)
      : String(error);
    setStatus('操作失败。' + message, true);
  } finally {
    busy = false;
    syncControls();
  }
}

function showPlaceholder(target: HTMLElement, text: string): void {
  const message = document.createElement('p');
  message.className = 'sidebar-empty';
  message.textContent = text;
  target.replaceChildren(message);
}

async function updateFolder(file: MarkdownDocument): Promise<void> {
  const revision = ++folderRequest;
  const folder = parentPath(file.path);
  folderName.textContent = folder.split('/').filter(Boolean).at(-1) ?? '当前文件夹';
  folderName.title = displayPath(folder);
  showPlaceholder(folderFiles, '正在读取文件夹…');

  try {
    const entries = (await listFolder(folder)).filter((entry) => !entry.directory);
    if (revision !== folderRequest) return;
    if (!entries.length) {
      showPlaceholder(folderFiles, '这个文件夹没有其他 Markdown 文件。');
      return;
    }
    const rows = document.createDocumentFragment();
    for (const entry of entries) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'file-entry';
      button.textContent = entry.name;
      button.title = entry.name;
      if (entry.path.toLowerCase() === file.path.toLowerCase()) button.setAttribute('aria-current', 'page');
      button.addEventListener('click', () => { void runAction(() => openDocument(entry.path)); });
      rows.append(button);
    }
    folderFiles.replaceChildren(rows);
  } catch {
    if (revision === folderRequest) showPlaceholder(folderFiles, '无法读取当前文件夹。');
  }
}

function headingId(text: string): string {
  return 'md-' + text.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M} _-]/gu, '').replaceAll(' ', '-');
}

function updateOutline(): void {
  const headings = Array.from(preview.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'));
  if (!headings.length) {
    showPlaceholder(outline, '这篇文档还没有标题。');
    return;
  }

  const topLevel = Math.min(...headings.map((heading) => Number(heading.tagName[1])));
  const rows = document.createDocumentFragment();
  const used = new Map<string, number>();
  headings.forEach((heading) => {
    const text = heading.textContent?.trim() || '未命名标题';
    const base = headingId(text);
    let id = base;
    let suffix = used.get(base) ?? 0;
    while (used.has(id)) id = base + '-' + ++suffix;
    used.set(base, suffix);
    used.set(id, 0);
    heading.id = id;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = button.title = text;
    button.style.setProperty('--depth', String(Number(heading.tagName[1]) - topLevel));
    button.addEventListener('click', () => {
      if (view === 'source') setView('split');
      document.getElementById(id)?.scrollIntoView({ block: 'start' });
    });
    rows.append(button);
  });
  outline.replaceChildren(rows);
}

function refreshPreview(): void {
  window.clearTimeout(previewTask);
  if (!currentFile) return;
  const { path } = currentFile;
  const text = editor.value;
  if (rendered?.path === path && rendered.text === text) return;
  const scrollTop = rendered?.path === path ? readingPanel.scrollTop : 0;
  rendered?.dispose();
  rendered = { path, text, dispose: renderMarkdown(preview, text, path, followLink) };
  readingPanel.scrollTop = scrollTop;
  updateOutline();
}

function setView(next: View, focus?: FocusOptions): void {
  view = next;
  workspace.dataset.view = next;
  editorPanel.hidden = next === 'read';
  previewPanel.hidden = next === 'source';
  for (const button of viewButtons) button.setAttribute('aria-pressed', String(button.dataset.view === next));
  if (view !== 'source' || (!sidebar.hidden && navigation === 'outline')) refreshPreview();
  if (focus) (next === 'read' ? readingPanel : editor).focus(focus);
}

function setSidebar(visible: boolean): void {
  sidebar.hidden = !visible;
  sidebarToggle.setAttribute('aria-expanded', String(visible));
}

function setNavigation(next: Navigation): void {
  navigation = next;
  filePanel.hidden = next === 'outline';
  outlinePanel.hidden = next === 'files';
  filesTab.setAttribute('aria-pressed', String(next === 'files'));
  outlineTab.setAttribute('aria-pressed', String(next === 'outline'));
  if (next === 'outline') refreshPreview();
}

async function canDiscardChanges(): Promise<boolean> {
  if (!isDirty()) return true;
  discardDialog.returnValue = '';
  discardDialog.showModal();
  return new Promise((resolve) => {
    discardDialog.addEventListener('close', () => resolve(discardDialog.returnValue === 'discard'), { once: true });
  });
}

function jumpToHeading(fragment: string): void {
  if (!fragment) {
    readingPanel.scrollTop = 0;
    return;
  }
  const heading = document.getElementById(headingId(fragment));
  if (!heading) {
    setStatus('找不到标题「' + fragment + '」', true);
    return;
  }
  heading.scrollIntoView({ block: 'start' });
  setStatus(isDirty() ? '未保存' : '已跳转到「' + heading.textContent + '」');
}

function followLink(link: MarkdownLink): void {
  void runAction(async () => {
    if ('url' in link) {
      await os.open(link.url);
    } else if (link.path.toLowerCase() === currentFile?.path.toLowerCase()) {
      refreshPreview();
      jumpToHeading(link.fragment);
    } else {
      await openDocument(link.path, {}, link.fragment);
    }
  });
}

async function openDocument(path: string, focus: FocusOptions = {}, fragment = ''): Promise<void> {
  if (!(await canDiscardChanges())) return;
  const file = await loadDocument(path);
  currentFile = file;
  editor.value = file.text;
  fileName.textContent = fileName.title = file.name;
  filePath.textContent = filePath.title = displayPath(file.path);
  document.title = file.name + ' · MDFinch';
  emptyState.hidden = true;
  documentPanes.hidden = false;
  documentHeading.hidden = documentFormat.hidden = viewSwitch.hidden = false;
  if (rendered?.path !== file.path) showPlaceholder(outline, '正在读取文档大纲…');
  setView(view, focus);
  setStatus('已打开');
  if (fragment) jumpToHeading(fragment);
  void updateFolder(file);
}

function chooseFile(): void {
  void runAction(async () => {
    const path = await chooseMarkdownFile(currentFile ? parentPath(currentFile.path) : undefined);
    if (path) await openDocument(path);
  });
}

function saveFile(): void {
  void runAction(async () => {
    if (!currentFile || !isDirty()) return;
    currentFile = await saveDocument(currentFile, editor.value);
    setStatus('已保存');
  });
}

openButton.addEventListener('click', chooseFile);
emptyOpenButton.addEventListener('click', chooseFile);
saveButton.addEventListener('click', saveFile);
sidebarToggle.addEventListener('click', () => {
  setSidebar(Boolean(sidebar.hidden));
  if (!sidebar.hidden && navigation === 'outline') refreshPreview();
});
filesTab.addEventListener('click', () => setNavigation('files'));
outlineTab.addEventListener('click', () => setNavigation('outline'));
for (const button of viewButtons) {
  button.addEventListener('click', () => {
    const next = button.dataset.view;
    if (next === 'read' || next === 'split' || next === 'source') setView(next, {});
  });
}
editor.addEventListener('input', () => {
  syncControls();
  setStatus(isDirty() ? '未保存' : '已恢复为已保存内容');
  window.clearTimeout(previewTask);
  if (view !== 'source' || (!sidebar.hidden && navigation === 'outline')) {
    previewTask = window.setTimeout(refreshPreview, 150);
  }
});

document.addEventListener('keydown', (event) => {
  if (!event.ctrlKey || event.altKey || event.shiftKey || event.repeat || document.querySelector('dialog[open]')) return;
  switch (event.key.toLowerCase()) {
    case 'o':
      event.preventDefault();
      chooseFile();
      break;
    case 's':
      event.preventDefault();
      saveFile();
      break;
    case 'j':
      event.preventDefault();
      sidebarToggle.click();
      break;
    case 'k':
      event.preventDefault();
      setSidebar(true);
      setNavigation('outline');
      break;
  }
});

void events.on('windowClose', () => {
  void runAction(async () => {
    if (await canDiscardChanges()) await app.exit();
  });
});

async function positionStartupWindow(): Promise<void> {
  const size = await appWindow.getSize();
  const { availWidth, availHeight, availLeft = 0, availTop = 0 } =
    window.screen as Screen & { availLeft?: number; availTop?: number };
  if (!size.width || !size.height || !availWidth || !availHeight) return;

  const width = Math.min(size.width, availWidth - 32);
  const height = Math.min(size.height, availHeight - 32);
  if (width !== size.width || height !== size.height) await appWindow.setSize({ width, height });

  // Neutralino 6.11 scales window sizes, but move() still takes physical pixels.
  await appWindow.move(
    Math.round((availLeft + (availWidth - width) / 2) * window.devicePixelRatio),
    Math.round((availTop + (availHeight - height) / 2) * window.devicePixelRatio),
  );
}

function waitForStartupFrame(): Promise<void> {
  // Give WebView2 a paint opportunity after layout. Hidden views can pause frame callbacks.
  return new Promise((resolve) => {
    const timeout = window.setTimeout(resolve, 100);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.clearTimeout(timeout);
        resolve();
      });
    });
  });
}

void events.on('ready', async () => {
  await positionStartupWindow().catch((error) => console.warn('Could not position window', error));
  busy = false;
  syncControls();
  setStatus('就绪');
  const path = NL_ARGS.slice(1)
    .map((argument) => argument.replace(/^"(.*)"$/, '$1'))
    .find((argument) => !argument.startsWith('-') && isMarkdownPath(argument));
  if (path) await runAction(() => openDocument(path, { focusVisible: false }));

  await waitForStartupFrame();
  await appWindow.show();
});

init();
