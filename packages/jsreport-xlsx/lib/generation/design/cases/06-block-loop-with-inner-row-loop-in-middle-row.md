```
CASE: "block loop with inner row loop in a middle row, with out of loop items on the left and right for both loops"
A1 "", B1 {{#each}}, C1 ""
A2 "", B2 {{#each}}, C2 {{/each}}, D2 ""
A3 "", B3 {{/each}}, C3 ""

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
  row 3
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
