```
CASE: "row loop with a condition inside that covers all the cells of the row (the row of the item is removed when false)"
A1 {{#each}}{{#if}}, B1 {{/if}}{{/each}}

DATA TEMPLATE:
loopRegion
  evaluate ...
  loopContext
    evaluate ...
    if
      row 1
        A ""
        B ""
      endrow
    endif
  endloopContext
endloopRegion
```
