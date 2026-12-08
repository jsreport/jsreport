```
CASE: "condition across rows with cells out of the condition (left, right) and a block loop inside that starts and ends in the start and end rows of the condition"
A1 "", B1 {{#if}}, C1 {{#each}}
A2 "", B2 "", C2 {{/each}}, D2 {{/if}}, E2 ""

DATA TEMPLATE:
loopRegion
  row 1
    if @loopRegion.first
      A ""
    endif
    evaluate ...
    if
      if @loopRegion.first
        B ""
      endif
      evaluate ...
      loopContext
        C ""
      endloopContext
    endif
  endrow
  row 2
    if
      loopContext
        A ""
        B ""
        C ""
      endloopContext
      if @loopRegion.last
        D ""
      endif
    endif
    if @loopRegion.last
      E ""
    endif
  endrow
endloopRegion
```

The condition has cells out of it in its start and end rows, so it is split in a part for each row, inside the row
(the usual calls for conditions). The `loopRegion` wraps the rows, so it goes outside the condition, and each part
of the condition wraps the `loopContext` of the loop in its row (rule 8). The condition is evaluated once, the parts
in the other rows reuse the value. When the condition is false, the `loopContext` in row 1 is not rendered, so no
items are queued and the `loopRegion` renders once: the cells of the condition are removed and the cells on the
right are moved left, as for any condition with cells out of it.
