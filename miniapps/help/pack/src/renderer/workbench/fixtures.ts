import type { Node } from "fumadocs-core/page-tree";

/**
 * A page tree in the shape the generated handbook index writes.
 *
 * The workbench cannot read `miniapps/help/.generated/docs`: it is produced by
 * the docs sync and is not committed. These fixtures keep the reader story
 * stable as the repository grows while still mounting the real reader surface
 * with the same node shapes the app passes in.
 */
export const handbookTree: Node[] = [
  {
    type: "folder",
    name: "Start here",
    children: [
      {
        type: "page",
        name: "Install, update and remove apps",
        url: "/handbook/install",
        description: "Install Suite Desk and add a miniapp from the catalogue.",
      },
      {
        type: "page",
        name: "A first document",
        url: "/handbook/first-document",
        description: "Open a workspace, edit it and find the file afterwards.",
      },
    ],
  },
  {
    type: "folder",
    name: "Miniapps",
    children: [
      {
        type: "page",
        name: "Help",
        url: "/handbook/miniapps/help",
        description: "The offline reader for the handbook and the developer documentation.",
      },
    ],
  },
];

export const developerTree: Node[] = [
  {
    type: "folder",
    name: "Reference",
    children: [
      {
        type: "page",
        name: "Repository layout",
        url: "/developer/reference/repository-layout",
        description: "Where an app, a shared package and a script live.",
      },
      {
        type: "page",
        name: "Suite Help",
        url: "/developer/reference/help-reader",
        description: "How the offline reader is generated, built and tested.",
      },
    ],
  },
  {
    type: "folder",
    name: "How-to guides",
    children: [
      {
        type: "page",
        name: "Run the gate",
        url: "/developer/how-to/run-the-gate",
        description: "The headless checks a change runs before review.",
      },
    ],
  },
];
