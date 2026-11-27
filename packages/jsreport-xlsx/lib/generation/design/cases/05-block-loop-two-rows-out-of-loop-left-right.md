```
CASE: "block loop with two rows (no middle rows), with out of loop items on the left and right"
A1 "", B1 {{#each}}, C1 ""
A2 "", B2 {{/each}}, C2 ""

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
  row 2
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
