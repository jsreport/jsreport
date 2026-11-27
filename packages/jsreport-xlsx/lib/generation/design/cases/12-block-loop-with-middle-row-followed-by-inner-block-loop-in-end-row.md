```
CASE: "block loop with a middle row followed by an inner block loop that ends in the end row, with out of loop items on the left and right"
A1 "", B1 {{#each groups}}
A2 "", B2 ""
A3 "", B3 {{#each items}}
A4 "", B4 {{/each}}, C4 {{/each}}, D4 ""

DATA TEMPLATE:
loopRegion (groups)
  row 1
    if @loopRegion.first
      A ""
    endif
    evaluate (groups)
    loopContext (groups)
      B ""
    endloopContext
  endrow
  loopContext (groups)
    row 2
      A ""
      B ""
    endrow
  endloopContext
  loopRegion (items)
    loopContext (groups)
      row 3
        A ""
        evaluate (items)
        loopContext (items)
          B ""
        endloopContext
      endrow
    endloopContext
    row 4
      loopContext (groups)
        loopContext (items)
          A ""
          B ""
        endloopContext
        C ""
      endloopContext
      if @loopRegion.last
        D ""
      endif
    endrow
  endloopRegion
endloopRegion
```

Row 2 has its own `loopContext (groups)`. It can not take row 3, because `loopRegion (items)` starts in row 3 and
ends in row 4, and row 4 is not wrapped by the `loopContext` (it has `D ""` out of the loop), so the `loopContext`
would cross the start of `loopRegion (items)` (rule 6). Inside `loopRegion (items)`, `loopContext (groups)` is
repeated for rows 3 and 4, as in case 10.
