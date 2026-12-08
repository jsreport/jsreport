```
CASE: "vertical loop"
A1 {{#each vertical=true}}
A2 ""
A3 {{/each}}

DATA TEMPLATE:
row 1
  loopRegion
    evaluate ...
    loopContext
      A ""
    endloopContext
  endloopRegion
endrow
row 2
  loopRegion
    loopContext
      A ""
    endloopContext
  endloopRegion
endrow
row 3
  loopRegion
    loopContext
      A ""
    endloopContext
  endloopRegion
endrow
```

A vertical loop repeats its cells to the right (one column for each item), not its rows. The rows are rendered in
order, so a `loopRegion` can not wrap all the rows of the loop (it would repeat the rows). Each row has its own
`loopRegion` around the cell of the loop, it renders the cell again for each item (as the columns of the dynamic loop,
case 17). The cells go to the next columns because the column of a cell comes from the order the cells are rendered
in the row.

Each `loopContext` is the first one of the `loopRegion` of its row, so each one reads the items of the loop and queues
the next iterations in the `loopRegion` of its row (rule 7 is about loops that share a `loopRegion`). The arguments are
evaluated once (rule 3), the next rows read the same arguments.

The cells on the left and right of the loop are in the same rows, but the rows are not repeated, so they are rendered
once and need no `@loopRegion` conditions. The cells on the right are moved by the extra columns.
