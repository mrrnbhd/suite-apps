# Suite Go security

Suite Go is the mobile superapp. It installs a signed miniapp from the catalogue and renders it inside its
own window; it holds no document parser and proxies no document bytes. The reporting channel and
supported state are in the root [security policy](../../SECURITY.md); the surface is the superapp itself:

- A miniapp is verified before it is installed and its files are re-verified on load. A changed file is
  a refusal, not a running module.
- A manifest is data. It declares capabilities, documents and contributions, and the superapp refuses a
  capability it does not implement rather than skipping it.
- A deep link arrives from another app and is untrusted. The parser refuses credentials, a port, a
  fragment, an encoded `..`, control characters and a miniapp it does not know.
- Modules receive a document handle; the container does not know the format and never reads one.

## Reporting a vulnerability

Report privately through the root [security policy](../../SECURITY.md). Do not open a public issue
for a deep link or a changed miniapp file that the superapp runs instead of refusing.
