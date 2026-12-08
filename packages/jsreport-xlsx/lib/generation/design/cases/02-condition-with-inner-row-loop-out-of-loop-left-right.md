```
CASE: "condition with inner row loop, with out of loop items on the left and right"
A1 "", B1 {{#if}}, C1 {{#each}}, D1 {{name}}, E1 {{/each}}, F1 {{/if}}, G1 ""

DATA TEMPLATE:
loopRegion
  row 1
    if @loopRegion.first
      A ""
    endif
    if
      if @loopRegion.first
        B ""
      endif
      evaluate ...
      loopContext
        C ""
        D ""
        E ""
      endloopContext
      if @loopRegion.first
        F ""
      endif
    endif
    if @loopRegion.first
      G ""
    endif
  endrow
endloopRegion
```
