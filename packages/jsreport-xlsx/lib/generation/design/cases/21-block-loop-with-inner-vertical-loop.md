```
CASE: "block loop with inner vertical loop in the middle rows"
A1 {{#each}}
A2 "", B2 {{#each vertical=true}}
A3 "", B3 {{/each}}
A4 {{/each}}

DATA TEMPLATE:
loopRegion (outer)
  evaluate ...
  loopContext (outer)
    row 1
      A ""
    endrow
    row 2
      A ""
      loopRegion (inner)
        evaluate ...
        loopContext (inner)
          B ""
        endloopContext
      endloopRegion
    endrow
    row 3
      A ""
      loopRegion (inner)
        loopContext (inner)
          B ""
        endloopContext
      endloopRegion
    endrow
    row 4
      A ""
    endrow
  endloopContext
endloopRegion
```

The `loopRegion` calls of the vertical loop are inside the rows, so they never cross a `loopContext` that wraps rows
(rule 6 is about the `loopRegion` calls that wrap rows), and the `loopContext` of the outer loop wraps all its rows
(rule 5). The vertical loop starts again in each iteration of the outer loop, because its `loopRegion` calls are
rendered again for each one.
