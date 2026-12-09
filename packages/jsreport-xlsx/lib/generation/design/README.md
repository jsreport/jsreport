# Data template design

How the calls of loops and conditions are put in the data template. The design makes cells that are out of a loop
(in the rows of the loop, but not part of it) and conditions that wrap loops easier to handle.

## Spec format

Each case in the [cases](./cases) folder has two parts:

- `CASE`: a short description, then the cells of the template, one row per line, in simple text.
- `DATA TEMPLATE`: how the data template looks for the case. It is a simplified view, not the exact data
  template. Nested parts are indented by two spaces. The parameters of the helper calls are left out on purpose,
  to reduce noise. We may add them later. When a case has several loops, the name of the loop is added in brackets
  (`loopContext (items)`) to tell the calls apart.

Example:

```
CASE: "row loop with out of loop items on the left and right"
A1 "", B1 {{#each}}, C1 "", D1 {{/each}}, E1 ""

DATA TEMPLATE:
loopRegion
  row 1
    A ""
    evaluate ...
    loopContext
      B ""
      C ""
      D ""
    endloopContext
    E ""
  endrow
endloopRegion
```

## Helpers

- `loopRegion`: it wraps the part of the template that a loop repeats and handles the iterations. That part is
  made of rows for row and block loops, and of a cell for vertical loops (one `loopRegion` in each row, see
  case 19) and for the columns of the dynamic loop (case 17), so the name does not say rows:
  - it renders once first, the next renders are decided by its `loopContext` calls (they queue the next
    iterations)
  - it does not change the handlebars context, it passes `this` as it is, so the cells that are out of the loop
    see the data outside of the loop
  - each `loopRegion` call has its own state (the iterations to render), a nested `loopRegion` renders again only
    its own rows. A nested `loopRegion` keeps a link to the `loopRegion` that wraps it (for `@loopRegion.first` and
    `@loopRegion.last`, see rule 9). The parent renders the nested `loopRegion` again in each of its renders, so the nested loops start
    again for each iteration of the parent loop
- `loopContext`: it wraps the cells that are part of a loop in the template. It sets the context of the
  iteration for the cells inside it, and it queues the next iterations of its `loopRegion`. Its `loopRegion` is the
  one that wraps the start row of its loop, not the nearest one: a `loopContext` can be inside a nested
  `loopRegion` (see case 09), and it still reads and queues the iterations in the `loopRegion` of its own loop.
  For the dynamic loop it takes a hash option for the part it renders (`dynamic='rows'` or `dynamic='columns'`) and
  sets extra data variables (see case 17).
- `evaluate`: the helper that evaluates the arguments of a loop (or condition) once.
- `row`, `if`: the calls for rows and conditions.

## Rules

1. `loopRegion` wraps the rows where a loop starts. Loops that start and end in the same rows share a single
   `loopRegion`: the row loops in the same row (case 03) and block loops with the same start and end rows
   (case 14). Loops that start in the same row but end in different rows have their own `loopRegion` (case 13),
   because a `loopRegion` renders all its rows in each iteration.
2. For a block loop, `loopRegion` wraps all the rows from the start of the loop to its end.
3. `evaluate` is put just before the first `loopContext` of its loop.
4. A loop with cells in more than one row (block loop) has one `loopContext` for each part:
   - the cells of the loop in the start row
   - all the rows in the middle (rows that are not the start or end row of the loop), one `loopContext`
     wraps all of them
   - the cells of the loop in the end row

   When the loop has no middle rows (a block loop of two rows) there is no middle `loopContext`. The rows that
   have no definition in the template have no `row` call, so the middle `loopContext` wraps just the rows that
   exist.

   The parts are split only where cells out of the loop need it. A start row with no cells on the left of the
   loop, or an end row with no cells on the right, joins the middle `loopContext` (it wraps the row, as in
   rule 5). A block loop with no cells out of the loop has one `loopContext` that wraps all its rows.
5. `loopContext` wraps a row when the row has no cells out of the loop. Middle rows of a block loop always
   meet this, and so do a start row with no cells on the left, an end row with no cells on the right and a row
   loop with no cells on its left and right. It follows the same rule as conditions, so a block inside the loop
   that wraps rows (like a condition that covers all the cells of a row, or the middle rows of a block loop)
   stays inside `loopContext`. When the row has cells out of the loop, `loopContext` is inside the row, around
   the cells of the loop.
6. A `loopContext` that wraps rows holds a nested `loopRegion` only when it starts in an earlier row and the
   nested `loopRegion` ends inside it. Otherwise the nested `loopRegion` goes outside, and the `loopContext` of
   the parent loop is repeated inside it, for each row of the nested `loopRegion` (around the row or inside it,
   by rule 5). A `loopContext` never crosses the start or end of a `loopRegion`. Case 09 has a `loopContext`
   that holds a nested `loopRegion`, cases 06 and 10 have nested `loopRegion` calls that go outside. In case 11
   a `loopContext` ends with the end of a nested `loopRegion`, and in case 12 a `loopContext` ends before the start
   of a nested `loopRegion`, so they do not cross them.
7. The first `loopContext` of a loop (in its start row) starts the iteration and queues the next iterations
   in `loopRegion`. The other `loopContext` calls of the loop reuse the context of the iteration. Vertical loops
   are different: each row has its own `loopRegion`, so the `loopContext` of each row starts the iterations and
   queues them in the `loopRegion` of its row (the arguments are still evaluated once, see case 19).
8. Conditions stay where the template puts them, a condition that wraps a loop wraps its `loopContext`.
9. The cells that are out of a loop follow these rules:

| Loop | Not inside another loop | Inside another loop |
|---|---|---|
| row | left and right cells: first iteration only | left and right cells: every iteration, with the data of the parent loop |
| block | left cells (start row): first iteration only. right cells (end row): last iteration only | left and right cells: every iteration, with the data of the parent loop |

   These rules are expressed in the data template with conditions that wrap the call of the cell (as the
   innermost part of the cell, so they do not break the nesting of other blocks that start or end in the cell):
   - first iteration only: `if @loopRegion.first`, `@loopRegion` is a data variable set by `loopRegion`, `first` is
     true in the first render of the `loopRegion` of the cell and of all the `loopRegion` calls that wrap it. A
     left cell in the start row can be inside a nested `loopRegion` (a row loop in the start row wraps the row),
     and it must render only in the first iteration of the outer loop. it is not `@first`, so the cells still
     see the `@first` of a parent loop
   - last iteration only: `if @loopRegion.last`, `last` is true when no more iterations are queued, in the
     `loopRegion` of the cell and in all the `loopRegion` calls that wrap it. A right cell in the end row can be
     inside a nested `loopRegion` (see case 10), and it must render only in the last render of the nested
     `loopRegion`, in the last iteration of each parent loop (`first` and `last` are getters, so they read the
     state of the loop regions at the time the cell is rendered)
   - every iteration: no condition

## Cases

- [01 row loop with out of loop items on the left and right](./cases/01-row-loop-out-of-loop-left-right.md)
- [02 condition with inner row loop, with out of loop items on the left and right](./cases/02-condition-with-inner-row-loop-out-of-loop-left-right.md)
- [03 row loop with inner row loop, with out of loop items on the left and right for both loops](./cases/03-row-loop-with-inner-row-loop-out-of-loop-left-right.md)
- [04 block loop with out of loop items on the left and right](./cases/04-block-loop-out-of-loop-left-right.md)
- [05 block loop with two rows (no middle rows), with out of loop items on the left and right](./cases/05-block-loop-two-rows-out-of-loop-left-right.md)
- [06 block loop with inner row loop in a middle row, with out of loop items on the left and right for both loops](./cases/06-block-loop-with-inner-row-loop-in-middle-row.md)
- [07 block loop with condition in the middle rows, with out of loop items on the left and right](./cases/07-block-loop-with-condition-in-middle-rows.md)
- [08 row loop with a condition inside that covers all the cells of the row](./cases/08-row-loop-with-condition-covering-the-row.md)
- [09 block loop with inner block loop, with a row loop in the end row of the inner loop](./cases/09-block-loop-with-inner-block-loop-and-row-loop-in-end-row.md)
- [10 block loop with inner block loop and a row loop in the end row, with out of loop items on the left and right](./cases/10-block-loop-with-inner-block-loop-and-row-loop-in-end-row-out-of-loop-left-right.md)
- [11 block loop with inner row loop in a middle row followed by another middle row, with out of loop items on the left and right for both loops](./cases/11-block-loop-with-inner-row-loop-in-middle-row-followed-by-middle-row.md)
- [12 block loop with a middle row followed by an inner block loop that ends in the end row, with out of loop items on the left and right](./cases/12-block-loop-with-middle-row-followed-by-inner-block-loop-in-end-row.md)
- [13 block loop with inner block loop that starts in the same row and ends in an earlier row, with out of loop items on the left and right](./cases/13-block-loop-with-inner-block-loop-in-same-start-row.md)
- [14 block loop with inner block loop that starts and ends in the same rows, with out of loop items on the left and right](./cases/14-block-loop-with-inner-block-loop-in-same-rows.md)
- [15 block loop with condition in the middle rows, with an inner block loop that starts in the first row of the condition, with out of loop items on the left and right](./cases/15-block-loop-with-condition-in-middle-rows-and-inner-block-loop.md)
- [16 condition across rows with cells out of the condition and a block loop inside, in the start and end rows of the condition](./cases/16-condition-with-cells-outside-and-inner-block-loop.md)
- [17 dynamic loop](./cases/17-dynamic-loop.md)
- [18 dynamic loop with out of loop items on the left and right](./cases/18-dynamic-loop-out-of-loop-left-right.md)
- [19 vertical loop](./cases/19-vertical-loop.md)
- [20 vertical loop with a vertical condition inside](./cases/20-vertical-loop-with-vertical-condition.md)
- [21 block loop with inner vertical loop in the middle rows](./cases/21-block-loop-with-inner-vertical-loop.md)
