```
CASE: "block loop with inner block loop, the end row of the inner loop has a row loop, and the cell on the right of the inner loop has just the end of the outer loop"
A1 {{#each groups}}
A2 {{#each items}}, B2 ""
A3 {{#each tags}}, B3 {{/each}}, C3 {{/each}}, D3 {{/each}}

DATA TEMPLATE:
loopRegion (groups)
  evaluate (groups)
  loopContext (groups)
    row 1
      A ""
    endrow
    loopRegion (items)
      evaluate (items)
      loopContext (items)
        row 2
          A ""
          B ""
        endrow
      endloopContext
      loopRegion (tags)
        row 3
          loopContext (items)
            evaluate (tags)
            loopContext (tags)
              A ""
              B ""
            endloopContext
            C ""
          endloopContext
          D ""
        endrow
      endloopRegion
    endloopRegion
  endloopContext
endloopRegion
```

`loopContext (items)` in row 3 is inside `loopRegion (tags)`, it reads and queues the iterations in
`loopRegion (items)`, the `loopRegion` of its own loop.
