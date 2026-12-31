# Project guidelines

- Keep the application focused on opening, previewing, editing, and saving local Markdown files.
- Use vanilla TypeScript, HTML, and CSS. Use Vite to bundle the frontend and Neutralinojs for the desktop window and native file APIs.
- Use English filenames. Keep changes in the existing source modules and use clear names.
- Preserve the UTF-8 BOM and the original line-ending style when saving. Keep the temporary file beside the source file so it can replace the original after a successful write.
- Keep Markdown HTML disabled. Resolve relative images against the current document, bundle KaTeX assets locally, and allow only the native APIs used by the app.
- Run the TypeScript check and build for code changes. For changes to rendering or file I/O, also verify the feature in the Windows app using a disposable Markdown file.
- Keep dependencies, downloaded binaries, build output, releases, and temporary files out of Git.
