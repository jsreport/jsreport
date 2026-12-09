```
CASE: "block loop with condition in the middle rows, with out of loop items on the left and right"
A1 "", B1 {{#each}}, C1 ""
A2 {{#if}}, B2 "", C2 ""
A3 "", B3 "", C3 {{/if}}
A4 "", B4 {{/each}}, C4 ""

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
    evaluate ...
    if
      row 2
        A ""
        B ""
        C ""
      endrow
      row 3
        A ""
        B ""
        C ""
      endrow
    endif
  endloopContext
  row 4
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
