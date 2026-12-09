```
CASE: "block loop with inner row loop in a middle row followed by another middle row, with out of loop items on the left and right for both loops"
A1 "", B1 {{#each}}, C1 ""
A2 "", B2 {{#each}}, C2 {{/each}}, D2 ""
A3 "", B3 ""
A4 "", B4 {{/each}}, C4 ""

DATA TEMPLATE:
loopRegion (outer)
  row 1
    if @loopRegion.first
      A ""
    endif
    evaluate (outer)
    loopContext (outer)
      B ""
      C ""
    endloopContext
  endrow
  loopRegion (inner)
    loopContext (outer)
      row 2
        A ""
        evaluate (inner)
        loopContext (inner)
          B ""
          C ""
        endloopContext
        D ""
      endrow
    endloopContext
  endloopRegion
  loopContext (outer)
    row 3
      A ""
      B ""
    endrow
  endloopContext
  row 4
    loopContext (outer)
      A ""
      B ""
    endloopContext
    if @loopRegion.last
      C ""
    endif
  endrow
endloopRegion
```

Row 3 has its own `loopContext (outer)`. The `loopContext (outer)` of row 2 is inside `loopRegion (inner)`, so it
can not take row 3, it would cross the end of `loopRegion (inner)` (rule 6).
