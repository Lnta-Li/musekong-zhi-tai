// Files carried by a paste event (task 119).
//
// A clipboard image is exposed TWICE by the same DataTransfer: once in
// `files` and once as a file-kind item whose getAsFile() returns a
// DIFFERENT File object for the same bytes — so merging both lists and
// deduping by object identity attached every pasted image twice
// (desktop Ctrl+V; the phone WebView shares this one onPaste handler,
// so the same double-attach applied there whenever its clipboard
// populated both lists). The lists are two views of one payload, not
// two payloads: take `files` when it has anything, and fall back to
// the items only when `files` is empty (some screenshot sources
// populate items alone).
export function clipboardFiles(
  data: Pick<DataTransfer, "files" | "items"> | null | undefined,
): File[] {
  const fromFiles = Array.from(data?.files ?? []);
  if (fromFiles.length > 0) return fromFiles;
  const files: File[] = [];
  for (const item of Array.from(data?.items ?? [])) {
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file) files.push(file);
  }
  return files;
}
