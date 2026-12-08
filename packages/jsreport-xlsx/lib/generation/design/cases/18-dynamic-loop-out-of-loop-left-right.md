```
CASE: "dynamic loop with out of loop items on the left and right"
A1 "", B1 "", C1 {{#each cells}}{{/each}}, D1 "", E1 ""

DATA TEMPLATE:
loopRegion (rows)
  row 1
    if @loopRegion.first
      A ""
    endif
    if @loopRegion.first
      B ""
    endif
    evaluate ...
    loopContext (rows)
      loopRegion (columns)
        loopContext (columns)
          C ""
        endloopContext
      endloopRegion
    endloopContext
    if @loopRegion.first
      D ""
    endif
    if @loopRegion.first
      E ""
    endif
  endrow
endloopRegion
```

Same as a row loop with cells out of the loop (case 01), with the loop of the columns inside the cell (case 17):
the row has cells out of the loop, so `loopContext (rows)` is inside the row, around the cell of the loop (rule 5),
and the cells on the left and right are rendered just in the first row (rule 9, as a row loop). The cells on the
right are not inside `loopRegion (columns)`, so `@loopRegion` is the one of the rows. They are moved to the right by
the extra columns that `loopRegion (columns)` renders, because the column of a cell comes from the order the cells
are rendered in the row.
