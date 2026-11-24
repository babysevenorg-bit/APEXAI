/**
 * File tree for the Apex workbench.
 * Interaction pattern adapted from bolt.diy's MIT-licensed file explorer.
 * See THIRD_PARTY_NOTICES.md for attribution and license boundaries.
 */

"use client";

interface FileTreeProps {
  files: Array<{ path: string }>;
  activePath: string;
  onSelect: (path: string) => void;
}

interface TreeNode {
  name: string;
  path: string;
  children: Map<string, TreeNode>;
  file?: boolean;
}

function buildTree(files: Array<{ path: string }>): TreeNode {
  const root: TreeNode = { name: "", path: "", children: new Map() };
  for (const { path } of files) {
    const parts = path.split("/").filter(Boolean);
    let node = root;
    parts.forEach((part, index) => {
      const isFile = index === parts.length - 1;
      let child = node.children.get(part);
      if (!child) {
        child = { name: part, path: parts.slice(0, index + 1).join("/"), children: new Map(), file: isFile };
        node.children.set(part, child);
      }
      node = child;
    });
  }
  return root;
}

function renderNode(node: TreeNode, depth: number, activePath: string, onSelect: (path: string) => void) {
  const entries = [...node.children.values()].sort((a, b) => {
    if (Boolean(a.file) !== Boolean(b.file)) return a.file ? 1 : -1;
    return a.name.localeCompare(b.name);
  });

  return entries.map((child) => (
    <div key={child.path}>
      {child.file ? (
        <button
          type="button"
          className={activePath === child.path ? "active" : undefined}
          style={{ paddingLeft: 9 + depth * 12 }}
          onClick={() => onSelect(child.path)}
          title={child.path}
        >
          <span style={{ opacity: 0.7 }}>{child.name.includes(".") ? "●" : "◆"}</span>
          {child.name}
        </button>
      ) : (
        <>
          <div className="folder" style={{ paddingLeft: 9 + depth * 12 }}>{child.name}/</div>
          {renderNode(child, depth + 1, activePath, onSelect)}
        </>
      )}
    </div>
  ));
}

export default function FileTree({ files, activePath, onSelect }: FileTreeProps) {
  return (
    <aside className="wb-sidebar">
      <h4>Files</h4>
      <div className="file-tree">{renderNode(buildTree(files), 0, activePath, onSelect)}</div>
    </aside>
  );
}
