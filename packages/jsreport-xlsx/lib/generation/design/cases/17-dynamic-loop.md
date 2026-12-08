```
CASE: "dynamic loop"
A1 {{#each cells}}{{/each}}

DATA TEMPLATE:
loopRegion (rows)
  evaluate ...
  loopContext (rows)
    row 1
      loopRegion (columns)
        loopContext (columns)
          A ""
        endloopContext
      endloopRegion
    endrow
  endloopContext
endloopRegion
```

The dynamic loop is handled as two loops: a row loop for the items of the data (one row for each item), where the
start and end cell are the same cell, and a loop inside the cell for the values of the item (one cell for each
value). Both use `loopRegion` and `loopContext`:

- `loopRegion (rows)` and `loopContext (rows)` follow the rules of a row loop. The row has no cells out of the loop,
  so `loopContext (rows)` wraps the row (rule 5).
- `loopRegion (columns)` and `loopContext (columns)` wrap the cell, `loopRegion (columns)` renders the cell again for
  each value of the item. It is inside `loopContext (rows)`, so it starts again in each row. The cells go to the
  next columns because the column of a cell comes from the order the cells are rendered in the row. There is no
  `evaluate` for the columns, the values are the item of the row (`this`).

`loopContext` needs some extras for the dynamic loop (a hash option tells the part: `dynamic='rows'` or
`dynamic='columns'`):

- rows: sets `@rowIndex`
- columns: sets `@columnIndex`, `@firstColumn`, `@lastColumn` (and keeps `@first`, `@last` of the rows), uses the
  `value` property when the value is an object (`{ value: 'x' }`), passes the block params to the value of the cell
- both: an error when the data is not an array
