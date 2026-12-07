import { PRESETS, type ThemeRole } from "@suite/theme";
import { Fragment } from "react";

import {
  BOARD_COLUMNS,
  type BoardColumn,
  cssVariable,
  inkValue,
  isPainted,
  ROLE_GROUPS,
  tokenValue,
} from "./board";

const PRESET_GROUPS = PRESETS.map((preset) => ({
  preset,
  columns: BOARD_COLUMNS.filter((column) => column.preset.id === preset.id),
}));

/**
 * A cell is painted with the column's own value, never the page's active preset.
 *
 * That is the whole point of a matrix: switching the page's theme must not repaint the
 * evidence. Text uses the preset's paired ink so the label is measured under the same theme as
 * the paint, and a mark or chart role sits on that preset's surface with a chip of its value.
 */
function TokenCell({ column, role }: { column: BoardColumn; role: ThemeRole }) {
  const value = tokenValue(column, role);
  const ink = inkValue(column, role);
  const surface = column.preset[column.mode].surface;
  const hairline = column.preset[column.mode].hairline;
  const label = `${cssVariable(role)}: ${value} (${column.label})`;

  if (isPainted(role)) {
    return (
      <td
        className="border-l border-t border-[var(--hairline)] p-1"
        style={{ background: value, borderColor: hairline }}
      >
        <span
          title={label}
          className="flex h-7 items-center justify-center px-1 font-mono text-[length:var(--text-caption)] tabular-nums"
          style={{ color: ink }}
        >
          {value}
        </span>
      </td>
    );
  }

  return (
    <td
      className="border-l border-t border-[var(--hairline)] p-1"
      style={{ background: surface, borderColor: hairline }}
    >
      <span
        title={label}
        className="flex h-7 items-center gap-1.5 px-0.5 font-mono text-[length:var(--text-caption)] tabular-nums"
        style={{ color: ink }}
      >
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ background: value }}
        />
        {value}
      </span>
    </td>
  );
}

/**
 * The token board: every role in every preset and both modes, as one matrix.
 *
 * The role name is a row header and the preset is a column group, so the table is readable
 * without the colour: a screen reader hears "accent, Suite light, #2f5d50" rather than a wall
 * of swatches. The visible label is the resolved value because the value is what a designer
 * copies while working.
 */
export function TokenBoard() {
  return (
    <div className="max-h-[68vh] overflow-auto rounded-[var(--radius-lg)] border border-[var(--hairline)] bg-[var(--surface)]">
      <table className="w-full min-w-[64rem] border-collapse">
        <caption className="sr-only">
          Colour roles by preset and mode. Each cell is painted with the role's value and labelled
          with its hexadecimal colour.
        </caption>
        <thead>
          <tr>
            <th
              scope="col"
              rowSpan={2}
              className="sticky left-0 top-0 z-30 h-9 w-40 border-b border-[var(--hairline)] bg-[var(--surface)] px-3 py-2 text-left text-[length:var(--text-label)] font-semibold"
            >
              Role
            </th>
            {PRESET_GROUPS.map(({ preset, columns }) => (
              <th
                key={preset.id}
                scope="colgroup"
                colSpan={columns.length}
                className="sticky top-0 z-20 h-9 border-b border-l border-[var(--hairline)] bg-[var(--surface)] px-2 py-2 text-center text-[length:var(--text-label)] font-semibold"
              >
                {preset.name}
              </th>
            ))}
          </tr>
          <tr>
            {BOARD_COLUMNS.map((column) => (
              <th
                key={column.id}
                scope="col"
                className="sticky top-9 z-20 border-b border-l border-[var(--hairline)] bg-[var(--surface)] px-2 py-1.5 text-left text-[length:var(--text-caption)] font-normal text-[var(--ink-muted)]"
              >
                {column.mode}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROLE_GROUPS.map((group) => (
            <Fragment key={group.id}>
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={BOARD_COLUMNS.length + 1}
                  className="border-t border-[var(--hairline)] bg-[var(--surface-sunk)] px-3 py-2 text-left"
                >
                  <span className="text-[length:var(--text-label)] font-semibold">
                    {group.title}
                  </span>
                  <span className="ml-2 text-[length:var(--text-caption)] font-normal text-[var(--ink-muted)]">
                    {group.note}
                  </span>
                </th>
              </tr>
              {group.roles.map((role) => (
                <tr key={role}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-t border-r border-[var(--hairline)] bg-[var(--surface)] px-3 py-1 text-left"
                  >
                    <code className="font-mono text-[length:var(--text-caption)] font-normal text-[var(--ink-muted)]">
                      {cssVariable(role)}
                    </code>
                  </th>
                  {BOARD_COLUMNS.map((column) => (
                    <TokenCell key={column.id} column={column} role={role} />
                  ))}
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
