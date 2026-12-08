```
CASE: "block loop with out of loop items on the left and right"
A1 "", B1 {{#each}}, C1 ""
A2 "", B2 {{name}}, C2 ""
A3 "", B3 {{/each}}, C3 ""

DATA TEMPLATE:
loopRegion
  row 1
    if @loopRegion.first
      A ""
    endif
    evaluate ...
    loopContext
      B ""
      C ""
    endloopContext
  endrow
  loopContext
    row 2
      A ""
      B ""
      C ""
    endrow
  endloopContext
  row 3
    loopContext
      A ""
      B ""
    endloopContext
    if @loopRegion.last
      C ""
    endif
  endrow
endloopRegion
```
