const { DOMParser } = require('@xmldom/xmldom')

const {
  serializeXmlAsHandlebarsSafeOutput, getDataHelperCall, getDataHelperBlockEndCall,
  recreateNodeWithNewDoc
} = require('../../../utils')

const dataTemplate = require('../../dataTemplate')
const { getConditionCellsOutside } = require('./logicBlocks')

module.exports = function generateDataTemplate (
  dataRanges,
  dynamicParts,
  parsedSheet,
  autofitConfigured
) {
  const templateManager = getTemplateManager()

  for (const [dataRangeIdx, dataRange] of dataRanges.entries()) {
    if (dataRange.type === 'static') {
      templateManager.addPart(`${getDataHelperCall(
        'staticRange',
        { idx: dataRangeIdx },
        {
          content: '{{> __static_row__ }}'
        }
      )}`)
    } else if (dataRange.type === 'dynamic') {
      for (const rowNumber of dataRange.items) {
        const parsedRow = parsedSheet.rows.get(rowNumber)

        const cellTemplateParts = []

        for (const cellRef of parsedRow.cellRefs) {
          const parsedCell = parsedSheet.cells.get(cellRef)

          if (parsedCell.type === 'static') {
            cellTemplateParts.push({
              letter: parsedCell.letter,
              static: true
            })
          } else if (parsedCell.type === 'dynamic') {
            // check if the cell contain either the start or end of logic blocks
            const logicBlocksInCell = parsedCell.logicBlocks?.size > 0 ? Array.from(parsedCell.logicBlocks) : []
            let newTextValue = parsedCell.textDetails.getText()
            const textDetailFragments = [...parsedCell.textDetails]

            if (logicBlocksInCell.length > 0) {
              const textMatches = []

              for (const logicBlockInCell of logicBlocksInCell) {
                if (logicBlockInCell.block.start.cellRef === cellRef) {
                  textMatches.push({
                    startIdx: logicBlockInCell.block.start.helperCallStartIdx,
                    endIdx: logicBlockInCell.block.start.helperCallStartIdx + (logicBlockInCell.block.start.helperCall.length - 1)
                  })
                }

                if (logicBlockInCell.block.end.cellRef === cellRef) {
                  textMatches.push({
                    startIdx: logicBlockInCell.block.end.helperCallStartIdx,
                    endIdx: logicBlockInCell.block.end.helperCallStartIdx + (logicBlockInCell.block.end.helperCall.length - 1)
                  })
                }
              }

              // sort the matches by start index ASC
              textMatches.sort((a, b) => a.startIdx - b.startIdx)

              const updatedTextFragments = removeMatchesInTextFragments(textDetailFragments, textMatches)

              newTextValue = ''

              for (const [fragmentIdx, updatedTextFragment] of updatedTextFragments.entries()) {
                textDetailFragments[fragmentIdx].text = updatedTextFragment.newText
                textDetailFragments[fragmentIdx].tEl.textContent = updatedTextFragment.newText
                newTextValue += updatedTextFragment.newText
              }
            }

            // only try to detect content if the content for cell is expressed in single text cell
            if (textDetailFragments.length === 1) {
              const handlebarsRegexp = /{{{?(#[\w-]+\s+)?([\w-]+[^\n\r}]*)}?}}/g
              const matches = Array.from(newTextValue.matchAll(handlebarsRegexp))
              const isSingleMatch = matches.length === 1 && matches[0][0] === newTextValue && matches[0][1] == null
              let newText

              if (isSingleMatch) {
                const match = matches[0]
                const expressionValue = match[2]
                const value = expressionValue.includes(' ') ? `(${expressionValue})` : expressionValue
                const props = {}

                if (!value.startsWith('(')) {
                  // this is used in case we need to resolve from helper name
                  props.n = value
                }

                newText = getDataHelperCall('cValue', props, { isBlock: false, valuePart: value })
              } else {
                newText = getDataHelperCall('cValue', null, { content: newTextValue })
              }

              textDetailFragments[0].text = newText
              textDetailFragments[0].tEl.textContent = newText
            }

            const contentElements = parsedCell.textDetails.getContentElements()

            const tmpDoc = new DOMParser().parseFromString('<is />')

            for (const contentEl of contentElements) {
              // we recreate the node to avoid getting unwanted xmlns attributes
              // when serializing
              tmpDoc.documentElement.appendChild(
                recreateNodeWithNewDoc(contentEl, tmpDoc)
              )
            }

            cellTemplateParts.push({
              letter: parsedCell.letter,
              content: serializeXmlAsHandlebarsSafeOutput(tmpDoc)
            })
          } else {
            throw new Error(`Parsed Cell of type "${parsedCell.type}" is not supported`)
          }
        }

        templateManager.addRowPart(rowNumber, cellTemplateParts)
      }
    } else {
      throw new Error(`Data range of type "${dataRange.type}" is not supported`)
    }
  }

  // we process the logic blocks in the order they were started, this ensures
  // that the wrapper calls of outer logic blocks are put before the inner ones
  for (const logicBlock of dynamicParts.logicBlocks) {
    if (logicBlock.kind === 'loop') {
      addLoopCalls(templateManager, parsedSheet, logicBlock)
    } else if (logicBlock.kind === 'condition') {
      addConditionCalls(templateManager, parsedSheet, logicBlock)
    } else {
      throw new Error(`Logic block "${logicBlock.kind}" is not supported`)
    }
  }

  const inlinePartials = [`{{#*inline "__static_row__"}}${
    getDataHelperCall('r', null, {
      valuePart: 'rowNumber',
      content: `{{#each cells}}${getDataHelperCall('c', null, { isBlock: false, valuePart: './this' })}{{/each}}`
    })
  }{{/inline}}`]

  const dataTemplateParts = []

  if (autofitConfigured.length > 0) {
    // we are interested in always move the call of the first cell to the
    // body of the sheet, this is needed in order to correctly detect if all
    // cols should have autofit
    const firstCellConf = autofitConfigured.find((conf) => (
      conf.row === 0 && conf.column === 0
    ))

    const tEls = Array.from(firstCellConf.commentEl.getElementsByTagName('t'))
    const tCallEl = tEls.find((tEl) => tEl.textContent.startsWith('{{xlsxColAutofit'))
    const autoFitCallRegExp = /{{xlsxColAutofit( [^}]*)?}}/

    if (tCallEl != null) {
      const autoFitCallMatch = autoFitCallRegExp.exec(tCallEl.textContent)

      // we are interested in always move the call of the first cell to the
      // body of the sheet, this is needed in order to correctly detect if all
      // cols should have autofit
      dataTemplateParts.push(tCallEl.textContent.slice(
        autoFitCallMatch.index,
        autoFitCallMatch.index + autoFitCallMatch[0].length
      ))
    }
  }

  dataTemplateParts.push(...inlinePartials)

  dataTemplateParts.push(templateManager.getParts())

  // insert a call to resolve any possible last processing
  dataTemplateParts.push(
    getDataHelperCall('lastProcessing', null, { isBlock: false })
  )

  // the nodes of the data template, they are rendered with the dataTemplate api
  return dataTemplateParts
}

function getTemplateManager () {
  const parts = []
  const rowToIdxPartMap = new Map()

  return {
    addPart (content) {
      parts.push(content)
    },
    addRowPart (rowNumber, cellParts) {
      const mapEntry = {}

      const contentParts = [
        dataTemplate.start(getDataHelperCall('r', undefined, {
          // we could use the element index as the parameter, however
          // we choose to use the row number to allow easier debugging
          valuePart: rowNumber
        }))
      ]

      for (const cellPart of cellParts) {
        if (mapEntry.cells == null) {
          mapEntry.cells = new Map()
        }

        mapEntry.cells.set(cellPart.letter, contentParts.length)

        const cellHelperCall = {
          props: {},
          options: {
            valuePart: `'${cellPart.letter}'`
          }
        }

        if (cellPart.static === true) {
          cellHelperCall.options.isBlock = false
        } else {
          if (cellPart.content == null) {
            throw new Error('Cell part should have a .content property')
          }

          cellHelperCall.options.content = cellPart.content
        }

        const cellContentParts = [
          getDataHelperCall('c', cellHelperCall.props, cellHelperCall.options)
        ]

        contentParts.push({
          pre: [],
          post: [],
          children: cellContentParts
        })
      }

      contentParts.push(getBlockEndCall())

      mapEntry.idx = parts.length

      rowToIdxPartMap.set(rowNumber, mapEntry)

      parts.push({
        pre: [],
        post: [],
        children: contentParts
      })
    },
    getRowCellPart (rowNumber, columnLetter) {
      const mapEntry = rowToIdxPartMap.get(rowNumber)
      let targetPart

      if (columnLetter == null) {
        targetPart = parts[mapEntry?.idx]

        if (targetPart == null) {
          throw new Error(`No part found for row number ${rowNumber}`)
        }
      } else {
        const cellPartIdx = mapEntry?.cells?.get(columnLetter)

        targetPart = parts[mapEntry?.idx]?.children?.[cellPartIdx]

        if (targetPart == null) {
          throw new Error(`No part found for row number ${rowNumber} and column letter ${columnLetter}`)
        }
      }

      return targetPart
    },
    hasRowPart (rowNumber) {
      return rowToIdxPartMap.has(rowNumber)
    },
    // the parts are nodes of the data template ({ pre, children, post }), the dataTemplate api
    // walks them in order
    getParts () {
      return parts
    }
  }
}

function addLoopCalls (templateManager, parsedSheet, loopItem) {
  const { start, end } = loopItem.block
  const startRowPart = templateManager.getRowCellPart(start.rowNumber)
  const endRowPart = templateManager.getRowCellPart(end.rowNumber)
  const startRowCellRefs = parsedSheet.rows.get(start.rowNumber).cellRefs
  const endRowCellRefs = parsedSheet.rows.get(end.rowNumber).cellRefs
  const leftCellRefs = startRowCellRefs.slice(0, startRowCellRefs.indexOf(start.cellRef))
  const rightCellRefs = endRowCellRefs.slice(endRowCellRefs.indexOf(end.cellRef) + 1)
  const isSingleRow = start.rowNumber === end.rowNumber

  const hasOutOfLoopLeft = leftCellRefs.length > 0
  const hasOutOfLoopRight = rightCellRefs.length > 0
  const isOuterLevel = loopItem.hierarchyId.split('#').length === 1

  const isDynamic = loopItem.type === 'dynamic'

  const getLoopContextCall = () => getLogicBlockCall(loopItem, { props: isDynamic ? { dynamic: 'rows' } : {} })
  const getCellPart = (rowNumber, cellRef) => templateManager.getRowCellPart(rowNumber, parsedSheet.cells.get(cellRef).letter)

  // we apply an optimization to evaluate the data expression just once,
  // it is put before the first loopContext
  let evaluateCall = getEvaluateCall(loopItem)

  const takeEvaluateCall = () => {
    const calls = evaluateCall != null ? [evaluateCall] : []
    evaluateCall = null
    return calls
  }

  if (loopItem.type === 'vertical') {
    // for vertical loops each row has its own loopRegion that renders the cell of the
    // loop again for each item
    for (const rowNumber of loopItem.block.rows) {
      const cellRef = parsedSheet.rows.get(rowNumber).cellRefs.find((cellRef) => (
        parsedSheet.cells.get(cellRef).columnNumber === start.columnNumber
      ))

      const cellPart = getCellPart(rowNumber, cellRef)

      cellPart.pre.push(
        dataTemplate.start(getDataHelperCall('loopRegion', { hierarchyId: loopItem.hierarchyId })),
        ...takeEvaluateCall(),
        getLoopContextCall()
      )

      cellPart.post.unshift(getBlockEndCall(), getBlockEndCall())
    }

    return
  }

  startRowPart.loopRegionEndRows ??= new Set()

  // the loops that start and end in the same rows share a single loopRegion
  if (!startRowPart.loopRegionEndRows.has(end.rowNumber)) {
    const isInsideLoopRegion = (node) => node?.insideLoopRegions?.includes(loopItem.hierarchyId) === true
    const loopRegionStartIdx = startRowPart.pre.findIndex(isInsideLoopRegion)
    const loopRegionCall = dataTemplate.start(getDataHelperCall('loopRegion', { hierarchyId: loopItem.hierarchyId }))

    startRowPart.pre.splice(loopRegionStartIdx === -1 ? startRowPart.pre.length : loopRegionStartIdx, 0, loopRegionCall)
    endRowPart.post.splice(endRowPart.post.findLastIndex(isInsideLoopRegion) + 1, 0, getBlockEndCall())

    startRowPart.loopRegionEndRows.add(end.rowNumber)
  }

  // the start row gets a loopContext inside the row when it has cells out of the loop
  if (hasOutOfLoopLeft || (isSingleRow && hasOutOfLoopRight)) {
    const startCellPart = getCellPart(start.rowNumber, start.cellRef)
    const lastCellPart = getCellPart(start.rowNumber, isSingleRow ? end.cellRef : startRowCellRefs.at(-1))

    startCellPart.pre.push(...takeEvaluateCall(), getLoopContextCall())
    lastCellPart.post.unshift(getBlockEndCall())
  }

  // the rows with no cells out of the loop,
  // the rows with no definition in the template are left out,
  // there is nothing to wrap for them
  const firstRowNumber = hasOutOfLoopLeft ? start.rowNumber + 1 : start.rowNumber
  const lastRowNumber = hasOutOfLoopRight ? end.rowNumber - 1 : end.rowNumber
  const rowNumbers = []

  for (let rowNumber = firstRowNumber; rowNumber <= lastRowNumber; rowNumber++) {
    if (templateManager.hasRowPart(rowNumber)) {
      rowNumbers.push(rowNumber)
    }
  }

  // for the rows with no out of loop content, the loopContext wraps the rows.
  // consecutive rows are wrapped by a single loopContext, and it holds a nested loop region
  // only when the loopContext starts in an earlier row and the nested loop region ends
  // inside the rows. otherwise the nested loop region goes outside, and the rows inside it get their own
  // loopContext calls

  // the nested loop regions that hold each row, from the outer to the inner one.
  const rowsLoopRegions = []

  for (const rowNumber of rowNumbers) {
    const loopRegions = []
    let currentLoopItem = loopItem

    while (currentLoopItem != null) {
      const parentLoopItem = currentLoopItem

      currentLoopItem = parentLoopItem.children.find((child) => (
        (child.type === 'row' || child.type === 'block' || child.type === 'dynamic') &&
        child.block.start.rowNumber <= rowNumber &&
        rowNumber <= child.block.end.rowNumber
      ))

      // a loop that starts and ends in the same rows as its parent shares the loop region of the parent,
      // so it is left out, and the search goes on with the loops nested in it
      const sharesParentLoopRegion = (
        currentLoopItem != null &&
        currentLoopItem.block.start.rowNumber === parentLoopItem.block.start.rowNumber &&
        currentLoopItem.block.end.rowNumber === parentLoopItem.block.end.rowNumber
      )

      if (currentLoopItem != null && !sharesParentLoopRegion) {
        loopRegions.push(currentLoopItem)
      }
    }

    rowsLoopRegions.push(loopRegions)
  }

  // each pass adds one loopContext, it check how many rows that loopContext should wrap
  let idx = 0

  while (idx < rowNumbers.length) {
    // the loopContext goes inside the nested loop regions that hold its first row
    const loopRegions = rowsLoopRegions[idx]
    let endIdx = idx

    // the loopContext takes the next row while it can hold it
    while (endIdx + 1 < rowNumbers.length) {
      // the next row is after the end of the loop region that holds the loopContext
      if (loopRegions.length > 0 && rowNumbers[endIdx + 1] > loopRegions.at(-1).block.end.rowNumber) {
        break
      }

      // the nested loop region that the loopContext should hold to take the next row.
      // it can not hold it when the nested loop region ends after the rows
      const nestedLoopRegion = rowsLoopRegions[endIdx + 1][loopRegions.length]

      if (nestedLoopRegion != null && nestedLoopRegion.block.end.rowNumber > rowNumbers.at(-1)) {
        break
      }

      endIdx++
    }

    const insideLoopRegions = loopRegions.map((loopRegion) => loopRegion.hierarchyId)
    const startCalls = [...takeEvaluateCall(), getLoopContextCall()]
    const endCalls = [getBlockEndCall()]

    startCalls.insideLoopRegions = insideLoopRegions
    endCalls.insideLoopRegions = insideLoopRegions

    templateManager.getRowCellPart(rowNumbers[idx]).pre.push(startCalls)
    templateManager.getRowCellPart(rowNumbers[endIdx]).post.unshift(endCalls)

    idx = endIdx + 1
  }

  // the end row gets a loopContext inside the row when it has cells out of the loop on the right
  if (!isSingleRow && hasOutOfLoopRight) {
    const firstCellPart = getCellPart(end.rowNumber, endRowCellRefs[0])
    const endCellPart = getCellPart(end.rowNumber, end.cellRef)

    firstCellPart.pre.push(...takeEvaluateCall(), getLoopContextCall())
    endCellPart.post.unshift(getBlockEndCall())
  }

  // the dynamic loop renders the cell again for each value of the item,
  // with a loopRegion and loopContext around the cell
  if (isDynamic) {
    const columnsHierarchyId = `${loopItem.hierarchyId}#0`
    const startCellPart = getCellPart(start.rowNumber, start.cellRef)

    startCellPart.pre.push(
      dataTemplate.start(getDataHelperCall('loopRegion', { hierarchyId: columnsHierarchyId })),
      getLogicBlockCall(loopItem, { props: { hierarchyId: columnsHierarchyId, dynamic: 'columns' } })
    )

    startCellPart.post.unshift(getBlockEndCall(), getBlockEndCall())
  }

  // out of loop cells handling only matter for the outer loops,
  // for the inner loops, the cells always rendered in every iteration
  if (!isOuterLevel) {
    return
  }

  // instead of using a single condition and wrapping
  // all the parts at once, we wrap each part alone so it does not
  // break the nesting of other blocks
  for (const [cellRefs, rowNumber, condition] of [
    [leftCellRefs, start.rowNumber, '@loopRegion.first'],
    [rightCellRefs, end.rowNumber, loopItem.type === 'block' ? '@loopRegion.last' : '@loopRegion.first']
  ]) {
    for (const cellRef of cellRefs) {
      const cellPart = getCellPart(rowNumber, cellRef)

      cellPart.children.unshift(dataTemplate.start(`{{#if ${condition}}}`))
      cellPart.children.push(dataTemplate.end('{{/if}}'))
    }
  }
}

function addConditionCalls (templateManager, parsedSheet, conditionItem) {
  // optimization to evaluate the condition expression just once
  let evaluateCall = getEvaluateCall(conditionItem)

  const withEvaluateCall = (call) => {
    if (evaluateCall == null) {
      return call
    }

    const result = [evaluateCall, call]
    evaluateCall = null
    return result
  }

  if (conditionItem.type === 'vertical') {
    const conditionCall = getLogicBlockCall(conditionItem)

    // the condition is evaluated for each row of the block, wrapping just the cell of the column
    for (const rowNumber of conditionItem.block.rows) {
      const cellRef = parsedSheet.rows.get(rowNumber).cellRefs.find((cellRef) => (
        parsedSheet.cells.get(cellRef).columnNumber === conditionItem.block.start.columnNumber
      ))

      // the row does not have a cell in the column, nothing to remove
      if (cellRef == null) {
        continue
      }

      const cellPart = templateManager.getRowCellPart(rowNumber, parsedSheet.cells.get(cellRef).letter)

      cellPart.pre.push(withEvaluateCall(conditionCall))
      cellPart.post.unshift(getBlockEndCall())
    }

    return
  }

  // the cells before the start of the condition (in the start row) and the cells after the end
  // of the condition (in the end row) are not part of it, these cells should not be
  // affected by the condition result, so they should not be wrapped
  const { startRowCellRefs, endRowCellRefs, hasCellsBefore, hasCellsAfter } = getConditionCellsOutside(parsedSheet, conditionItem)

  if (!hasCellsBefore && !hasCellsAfter) {
    const conditionCall = getLogicBlockCall(conditionItem)
    // all the rows of the condition should be wrapped
    const startRowPart = templateManager.getRowCellPart(conditionItem.block.start.rowNumber)
    const endRowPart = templateManager.getRowCellPart(conditionItem.block.end.rowNumber)

    startRowPart.pre.push(withEvaluateCall(conditionCall))
    endRowPart.post.unshift(getBlockEndCall())

    return
  }

  if (conditionItem.type === 'row') {
    const conditionCall = getLogicBlockCall(conditionItem)
    const startCellPart = templateManager.getRowCellPart(conditionItem.block.start.rowNumber, parsedSheet.cells.get(conditionItem.block.start.cellRef).letter)
    const endCellPart = templateManager.getRowCellPart(conditionItem.block.end.rowNumber, parsedSheet.cells.get(conditionItem.block.end.cellRef).letter)

    startCellPart.pre.push(withEvaluateCall(conditionCall))
    endCellPart.post.unshift(getBlockEndCall())

    return
  }

  if (hasCellsBefore) {
    const conditionCall = getLogicBlockCall(conditionItem, {
      type: 'row',
      start: conditionItem.block.start.rowNumber,
      columnStart: conditionItem.block.start.columnNumber,
      columnEnd: parsedSheet.cells.get(startRowCellRefs.at(-1)).columnNumber
    })

    const firstCellPartInStartRow = templateManager.getRowCellPart(conditionItem.block.start.rowNumber, parsedSheet.cells.get(conditionItem.block.start.cellRef).letter)
    const lastCellPartInStartRow = templateManager.getRowCellPart(conditionItem.block.start.rowNumber, parsedSheet.cells.get(startRowCellRefs.at(-1)).letter)

    firstCellPartInStartRow.pre.push(withEvaluateCall(conditionCall))
    lastCellPartInStartRow.post.unshift(getBlockEndCall())
  }

  // the middle rows of the condition (excluding the start and end rows when they are kept),
  // the rows that does not exist in the template (rows with no definition) are also part of it
  const middleStartRow = hasCellsBefore ? conditionItem.block.start.rowNumber + 1 : conditionItem.block.start.rowNumber
  const middleEndRow = hasCellsAfter ? conditionItem.block.end.rowNumber - 1 : conditionItem.block.end.rowNumber

  if (middleStartRow <= middleEndRow) {
    const conditionCall = getLogicBlockCall(conditionItem, {
      type: 'block',
      start: middleStartRow,
      end: middleEndRow
    })

    const startRowPart = templateManager.getRowCellPart(conditionItem.block.start.rowNumber)
    const endRowPart = templateManager.getRowCellPart(conditionItem.block.end.rowNumber)

    // the call is placed relative to the start and end rows, so it is added even when the middle
    // rows does not exist in the template (all of them are rows with no definition), in that case the call
    // does not have content but it is still evaluated to remove the rows with no definition.
    // the call starts after the start row when it is kept, otherwise before it
    if (hasCellsBefore) {
      startRowPart.post.push(withEvaluateCall(conditionCall))
    } else {
      startRowPart.pre.push(withEvaluateCall(conditionCall))
    }

    // the call ends before the end row when it is kept, otherwise after it
    if (hasCellsAfter) {
      endRowPart.pre.unshift(getBlockEndCall())
    } else {
      endRowPart.post.unshift(getBlockEndCall())
    }
  }

  if (hasCellsAfter) {
    const conditionCall = getLogicBlockCall(conditionItem, {
      type: 'row',
      start: conditionItem.block.end.rowNumber,
      columnStart: parsedSheet.cells.get(endRowCellRefs[0]).columnNumber,
      columnEnd: conditionItem.block.end.columnNumber
    })

    const firstCellPartInEndRow = templateManager.getRowCellPart(conditionItem.block.end.rowNumber, parsedSheet.cells.get(endRowCellRefs[0]).letter)
    const lastCellPartInEndRow = templateManager.getRowCellPart(conditionItem.block.end.rowNumber, parsedSheet.cells.get(conditionItem.block.end.cellRef).letter)

    firstCellPartInEndRow.pre.push(withEvaluateCall(conditionCall))
    lastCellPartInEndRow.post.unshift(getBlockEndCall())
  }
}

// the call that evaluates the arguments of the logic block (data and hash options written by the user),
// the arguments are evaluated once and stored in the runtime, the calls of the logic block read them
// from there, so the arguments are not evaluated for each call of the logic block (a logic block can have
// multiple calls) and they are not evaluated at all when the content is rendered empty (keepCells)
function getEvaluateCall (logicBlock) {
  const { argsPart } = parseLogicBlockStartCall(logicBlock)

  return getDataHelperCall('evaluate', { hierarchyId: logicBlock.hierarchyId }, {
    content: getDataHelperCall('args', null, { isBlock: false, valuePart: argsPart })
  })
}

function getLogicBlockCall (logicBlock, customPart = {}) {
  const { asPart } = parseLogicBlockStartCall(logicBlock)
  const dataHelperName = logicBlock.kind === 'loop' ? 'loopContext' : 'condition'

  const props = {
    hierarchyId: logicBlock.hierarchyId,
    start: customPart.start ?? logicBlock.block.start.rowNumber
  }

  const targetType = customPart.type ?? logicBlock.type

  if (targetType === 'block') {
    props.end = customPart.end ?? logicBlock.block.end.rowNumber
  }

  props.columnStart = customPart.columnStart ?? logicBlock.block.start.columnNumber
  props.columnEnd = customPart.columnEnd ?? logicBlock.block.end.columnNumber

  if (logicBlock.type === 'vertical') {
    props.vertical = true
  }

  // the {{#unless}} condition renders its content when the value is falsy
  if (logicBlock.kind === 'condition' && logicBlock.block.name === 'unless') {
    props.unless = true
  }

  Object.assign(props, customPart.props)

  const dataHelperOpts = {}

  if (logicBlock.kind === 'loop') {
    dataHelperOpts.asPart = asPart
  }

  return dataTemplate.start(getDataHelperCall(dataHelperName, props, dataHelperOpts))
}

function getBlockEndCall () {
  return dataTemplate.end(getDataHelperBlockEndCall())
}

function parseLogicBlockStartCall (logicBlock) {
  if (logicBlock.kind !== 'loop' && logicBlock.kind !== 'condition') {
    throw new Error(`Logic block "${logicBlock.kind}" is not supported`)
  }

  const supportsBlockParameters = logicBlock.kind === 'loop'
  const match = logicBlock.block.start.helperCall.match(getBlockStartHelperRegexp(logicBlock.block.name, supportsBlockParameters))

  if (match == null) {
    throw new Error(`Unable to parse the start of the logic block "${logicBlock.block.start.helperCall}"`)
  }

  const asPart = supportsBlockParameters ? match[2] : null

  return {
    argsPart: match[1].trimEnd(),
    asPart: asPart != null && asPart !== '' ? asPart.trim() : ''
  }
}

function getBlockStartHelperRegexp (helperName, blockParameters = false) {
  return new RegExp(`{{#${helperName}\\s+([^{|}]{0,500})${blockParameters ? '(?:\\s*(as\\s+\\|\\w+\\|))?' : ''}\\s*}}`)
}

function removeMatchesInTextFragments (textFragments, targetMatches) {
  const matchedFragments = []
  let fragmentStartIdx = 0

  const targetFragments = textFragments.map((match) => ({ ...match }))

  while (targetFragments.length > 0) {
    const fragment = targetFragments.shift()

    if (fragment.text === '') {
      matchedFragments.push({ ...fragment, newText: '' })
      continue
    }

    const originalText = fragment.text
    let currentStartIdx = fragmentStartIdx
    const currentEndIdx = fragmentStartIdx + originalText.length - 1
    let newText = originalText
    const pendingParts = []

    for (const { startIdx, endIdx } of targetMatches) {
      if (currentStartIdx > endIdx || currentStartIdx > currentEndIdx) {
        continue
      }

      const startHasMatch = startIdx >= currentStartIdx && startIdx <= currentEndIdx
      const middleMatch = endIdx >= currentStartIdx && endIdx > currentEndIdx
      const endHasMatch = endIdx >= currentStartIdx && endIdx <= currentEndIdx

      if (startHasMatch || middleMatch || endHasMatch) {
        const leftPartStart = 0
        let leftPartEnd = startIdx - currentStartIdx

        if (leftPartEnd < 0) {
          leftPartEnd = 0
        }

        let rightPartStart = endIdx - currentStartIdx + 1

        if (rightPartStart < 0) {
          rightPartStart = 0
        }

        let rightPartEnd = rightPartStart + (currentEndIdx - endIdx)

        if (rightPartEnd < 0) {
          rightPartEnd = 0
        }

        const middleRemove = leftPartEnd - leftPartStart !== 0 && rightPartEnd - rightPartStart !== 0

        if (middleRemove) {
          // save the remaining part for later
          pendingParts.push(newText.slice(leftPartStart, leftPartEnd))
          newText = newText.slice(rightPartStart, rightPartEnd)
        } else {
          newText = `${newText.slice(leftPartStart, leftPartEnd)}${newText.slice(rightPartStart, rightPartEnd)}`
        }

        currentStartIdx = currentStartIdx + rightPartStart
      }
    }

    newText = pendingParts.join('') + newText

    matchedFragments.push({ ...fragment, newText })
    fragmentStartIdx = currentEndIdx + 1
  }

  return matchedFragments
}
