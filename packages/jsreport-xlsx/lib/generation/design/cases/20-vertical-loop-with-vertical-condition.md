```
CASE: "vertical loop with a vertical condition inside"
A1 {{#each vertical=true}}
A2 {{#if vertical=true}}
A3 {{/if}}
A4 {{/each}}

DATA TEMPLATE:
row 1
  loopRegion
    evaluate ...
    loopContext
      A ""
    endloopContext
  endloopRegion
endrow
row 2
  loopRegion
    loopContext
      evaluate ...
      if
        A ""
      endif
    endloopContext
  endloopRegion
endrow
row 3
  loopRegion
    loopContext
      if
        A ""
      endif
    endloopContext
  endloopRegion
endrow
row 4
  loopRegion
    loopContext
      A ""
    endloopContext
  endloopRegion
endrow
```

The condition stays where the template puts it, inside the `loopContext` of each row (rule 8). It is evaluated once
for each item (in its first row, row 2), the next rows of the condition (row 3) read the value of the same item. When
the condition is false for an item, its cells in the rows of the condition are removed and the cells of the next
items move left.
