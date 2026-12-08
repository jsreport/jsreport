```
CASE: "row loop with out of loop items on the left and right"
A1 "", B1 {{#each}}, C1 "", D1 {{/each}}, E1 ""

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
      D ""
    endloopContext
    if @loopRegion.first
      E ""
    endif
  endrow
endloopRegion
```
