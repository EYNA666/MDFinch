import { filesystem } from '@neutralinojs/lib';

declare const NL_CWD: string;

const windowsRoot = /^(?:[a-z]:\/|\/\/[^/]+\/[^/]+(?:\/|$))/i;

export interface MarkdownDocument {
  path: string;
  name: string;
  text: string;
  rawText: string;
  newline: string;
  hasBom: boolean;
}

export interface MarkdownEntry {
  name: string;
  path: string;
  directory: boolean;
}

export function isMarkdownPath(path: string): boolean {
  return /\.(md|markdown)$/i.test(path);
}

export function resolvePath(path: string, base = NL_CWD): string {
  const value = path.replaceAll('\\', '/');
  const workingDirectory = base.replaceAll('\\', '/');
  let absolute = value;

  // The native getAbsolutePath API uses a narrow Windows path and can corrupt Unicode.
  if (!windowsRoot.test(value)) {
    if (/^[a-z]:|^\/\//i.test(value)) throw new Error('请输入完整的 Windows 路径。');
    const root = workingDirectory.match(windowsRoot)?.[0];
    absolute = value.startsWith('/') && root
      ? root.replace(/\/$/, '') + value
      : workingDirectory.replace(/\/$/, '') + '/' + value;
  }

  const root = absolute.match(windowsRoot)?.[0];
  if (!root) throw new Error('请输入完整的 Windows 路径。');

  const parts: string[] = [];
  for (const part of absolute.slice(root.length).split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return root.replace(/\/?$/, '/') + parts.join('/');
}

export function parentPath(path: string): string {
  const root = path.match(windowsRoot)?.[0] ?? '';
  const finalSlash = path.lastIndexOf('/');
  return finalSlash < root.length ? root : path.slice(0, finalSlash);
}

export function displayPath(path: string): string {
  return path.replaceAll('/', '\\');
}

export async function listFolder(path: string): Promise<MarkdownEntry[]> {
  const entries = await filesystem.readDirectory(path);
  return entries
    .filter(({ type, entry }) => type === 'DIRECTORY' || (type === 'FILE' && isMarkdownPath(entry)))
    .map(({ entry, type }) => ({
      name: entry,
      path: resolvePath(entry, path),
      directory: type === 'DIRECTORY',
    }))
    .sort((a, b) => Number(b.directory) - Number(a.directory)
      || a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
}

async function readUtf8(path: string): Promise<string> {
  const bytes = await filesystem.readBinaryFile(path);
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error('请先将这个 Markdown 文件转换为 UTF-8 编码。');
  }
}

export async function loadDocument(path: string): Promise<MarkdownDocument> {
  if (!isMarkdownPath(path)) {
    throw new Error('请选择 .md 或 .markdown 文件。');
  }

  const absolutePath = resolvePath(path);
  const rawText = await readUtf8(absolutePath);
  const hasBom = rawText.startsWith('\uFEFF');
  const text = hasBom ? rawText.slice(1) : rawText;

  return {
    path: absolutePath,
    name: absolutePath.slice(absolutePath.lastIndexOf('/') + 1),
    text: text.replace(/\r\n?/g, '\n'),
    rawText,
    newline: text.match(/\r\n|\r|\n/)?.[0] ?? '\n',
    hasBom,
  };
}

export async function saveDocument(file: MarkdownDocument, text: string): Promise<MarkdownDocument> {
  const rawText = (file.hasBom ? '\uFEFF' : '') + text.replaceAll('\n', () => file.newline);
  const directory = file.path.slice(0, file.path.lastIndexOf('/') + 1);
  const temporaryPath = directory + '.mdfinch-' + crypto.randomUUID() + '.tmp';

  try {
    const bytes = new TextEncoder().encode(rawText);
    await filesystem.writeBinaryFile(temporaryPath, bytes.buffer);
    if ((await readUtf8(file.path)) !== file.rawText) {
      throw new Error('文件已被其他程序修改。请复制你当前的改动，再重新打开文件。');
    }
    await filesystem.move(temporaryPath, file.path);
  } catch (error) {
    await filesystem.remove(temporaryPath).catch(() => undefined);
    throw error;
  }

  return { ...file, text, rawText };
}
