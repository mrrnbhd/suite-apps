/**
 * Chat's renderer entry.
 *
 * The conversation surface is the next Chat slice. This entry exists so the pack
 * builds and loads, and so the document, contract and runtime modules are the
 * only places with behaviour in this slice. Nothing here reads a document or
 * keeps state in the DOM.
 */
export const entry = "suite.chat";
