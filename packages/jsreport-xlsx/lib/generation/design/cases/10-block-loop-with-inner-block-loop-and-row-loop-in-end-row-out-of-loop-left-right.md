```
CASE: "block loop with inner block loop and a row loop in the end row, with out of loop items on the left and right"
A1 "foo", B1 {{#each groups}}
A2 "bar", B2 {{#each items}}, C2 ""
A3 "baz", B3 {{#each tags}}, C3 {{/each}}, D3 {{/each}}, E3 {{/each}}, F3 "zoo"

DATA TEMPLATE:
loopRegion (groups)
  row 1
    if @loopRegion.first
      A "foo"
    endif
    evaluate (groups)
    loopContext (groups)
      B ""
    endloopContext
  endrow
  loopRegion (items)
    loopContext (groups)
      row 2
        A "bar"
        evaluate (items)
        loopContext (items)
          B ""
          C ""
        endloopContext
      endrow
    endloopContext
    loopRegion (tags)
      row 3
        loopContext (groups)
          loopContext (items)
            A "baz"
            evaluate (tags)
            loopContext (tags)
              B ""
              C ""
            endloopContext
            D ""
          endloopContext
          E ""
        endloopContext
        if @loopRegion.last
          F "zoo"
        endif
      endrow
    endloopRegion
  endloopRegion
endloopRegion
```

`loopContext (groups)` and `loopContext (items)` in row 3 are inside `loopRegion (tags)`, they read the
iterations in the `loopRegion` of their own loop. `F "zoo"` is inside `loopRegion (tags)` too, so `@loopRegion.last`
is true only when no more iterations are queued in `loopRegion (tags)`, `loopRegion (items)` and
`loopRegion (groups)`.
