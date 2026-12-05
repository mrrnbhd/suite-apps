---
audience: developer
---

# Developer documentation

This is the developer reference. It assumes the checkout is installed and that you can read the
code. The handbook is for a person using the product; the specification is the normative contract.

| Section | Use it for |
| --- | --- |
| [Tutorials](./tutorials/README.md) | A guided first miniapp or a first change |
| [How-to guides](./how-to/README.md) | A task: run the gate, release, sign, run the relay |
| [Reference](./reference/README.md) | A fact: a format, a token, a layout, a decision |
| [Explanation](./explanation/README.md) | Why the system has this shape |
| [Specification](../spec/README.md) | The normative superapp and miniapp contract |

Start with [the superapp and miniapp specification](../spec/README.md) before changing a boundary,
and with [`AGENTS.md`](../../AGENTS.md) before changing this repository. The design contract is
[`DESIGN.md`](../../DESIGN.md).

Run the gate before review:

```sh
mise exec -- node scripts/gate.mjs
```
