```
CASE: "block loop with condition in the middle rows, with an inner block loop that starts in the first row of the condition, with out of loop items on the left and right"
A1 "", B1 {{#each groups}}
A2 {{#if}}, B2 {{#each items}}
A3 "", B3 {{/each}}, C3 {{/if}}
A4 "", B4 {{/each}}, C4 ""

DATA TEMPLATE:
loopRegion (groups)
  row 1
    if @loopRegion.first
      A ""
    endif
    evaluate (groups)
    loopContext (groups)
      B ""
    endloopContext
  endrow
  loopRegion (items)
    loopContext (groups)
      evaluate ...
      if
        row 2
          A ""
          evaluate (items)
          loopContext (items)
            B ""
          endloopContext
        endrow
        row 3
          loopContext (items)
            A ""
            B ""
          endloopContext
          C ""
        endrow
      endif
    endloopContext
  endloopRegion
  row 4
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

`loopRegion (items)` starts in row 2, the first row of the `loopContext (groups)` that wraps the middle rows, so it
goes outside (rule 6), and the condition stays inside `loopContext (groups)` (rule 8). `loopRegion (items)` wraps the
condition: it renders the condition again for each item, the condition is evaluated once for each group (`evaluate`
keeps the value for the iteration of `groups`). When the condition is false, `loopContext (items)` is not rendered,
so no items are queued and `loopRegion (items)` renders once, with no rows.
