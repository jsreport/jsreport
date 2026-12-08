```
CASE: "block loop with inner block loop that starts and ends in the same rows, with out of loop items on the left and right"
A1 "", B1 {{#each groups}}, C1 {{#each items}}
A2 "", B2 {{/each}}, C2 {{/each}}, D2 ""

DATA TEMPLATE:
loopRegion (groups)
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
  row 2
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
```

The two loops start and end in the same rows, so they share a single `loopRegion` (rule 1), as the row loops in
case 03. `loopContext (items)` queues its iterations in `loopRegion (groups)`, in front of the next groups, so
`@loopRegion.last` is true only after the last item of the last group.
