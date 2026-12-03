/**
 * The UI workbench imports Help's explorer tree directly.
 *
 * Help resolves its own renderer imports through a `@/*` path alias declared in
 * `packs/help/pack/tsconfig.json`; this package's TypeScript project does not
 * inherit that alias. The tree only uses the alias for these four node types, so
 * declaring them here is enough for the story to typecheck without teaching the
 * shared workbench Help's build configuration.
 */
declare module "@/lib/explorer-types" {
  export type SymbolSummary = {
    id: string;
    name: string;
    kind: string;
    visibility: string;
  };

  export type FileTreeNode = {
    type: "file";
    name: string;
    id: string;
    path: string;
    moduleId: string;
    symbols: SymbolSummary[];
  };

  export type FolderNode = {
    type: "folder";
    name: string;
    path: string;
    children: TreeNode[];
    moduleId?: string;
    moduleTitle?: string;
    virtual?: boolean;
  };

  export type TreeNode = FolderNode | FileTreeNode;
}
