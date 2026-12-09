```
CASE: "block loop with inner block loop that starts in the same row and ends in an earlier row, with out of loop items on the left and right"
A1 "", B1 {{#each groups}}, C1 {{#each items}}
A2 "", B2 "", C2 {{/each}}
A3 "", B3 {{/each}}, C3 ""

DATA TEMPLATE:
loopRegion (groups)
  loopRegion (items)
    row 1
      if @loopRegion.first
        A ""
      endif
      evaluate (groups)
      loopContext (groups)
        B ""
        evaluate (items)
        loopContext (items)
          C ""
        endloopContext
      endloopContext
    endrow
    loopContext (groups)
      loopContext (items)
        row 2
          A ""
          B ""
          C ""
        endrow
      endloopContext
    endloopContext
  endloopRegion
  row 3
    loopContext (groups)
      A ""
      B ""
    endloopContext
    if @loopRegion.last
      C ""
    endif
  endrow
endloopRegion
```

The two loops start in the same row but end in different rows, so each one has its own `loopRegion` (rule 1).
`loopRegion (items)` renders rows 1 and 2 for each item, `loopRegion (groups)` renders rows 1 to 3 for each group. A
single `loopRegion` would render row 3 for each item.
