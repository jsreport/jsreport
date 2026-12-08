
// excel splits strings like {{#each people}} into multiple xml nodes
// here we concat values from these splitted node and put it to one node
// so handlebars can correctly run
module.exports = ({ files }) => {
  for (const f of files.filter(f => f.path.endsWith('.xml'))) {
    const doc = f.doc
    // convert the node list (which is a live list) to a normal array to
    // keep the logic running fast, we editing the document here, and when we do that
    // with a live list it continue to scan the whole document when we read the .length,
    // we avoid that using plain arrays
    const generalTextElements = Array.from(doc.getElementsByTagName('t'))
    const drawingTextElements = Array.from(doc.getElementsByTagName('a:t'))
    concatTextNodes(doc, generalTextElements)
    concatTextNodes(doc, drawingTextElements)
  }
}

function concatTextNodes (doc, elements) {
  const toRemove = []
  const lastIndex = elements.length - 1
  let startIndex = -1
  let shouldPreserveSpace = false
  let tag = ''

  for (let i = 0; i < elements.length; i++) {
    const value = elements[i].textContent
    let concatenating = startIndex !== -1
    let toEvaluate = value
    let validSiblings = false

    if (concatenating) {
      if (elements[i].parentNode.previousSibling?.localName === 'r') {
        validSiblings = elements[i].parentNode.previousSibling === elements[i - 1].parentNode
      } else {
        // ignore w:proofErr, w:bookmarkStart and other similar self-closed siblings tags
        const currentNode = elements[i].parentNode
        const previousNode = elements[i - 1].parentNode

        validSiblings = (
          previousNode !== currentNode &&
          previousNode.localName === 'r' &&
          previousNode.parentNode === currentNode.parentNode
        )
      }
    }

    // checking that nodes are valid siblings for the concat to be valid, if they are not siblings stop
    // concatenation at current index, this prevents concatenating text with bad syntax with lists
    if (concatenating && !validSiblings) {
      elements[startIndex].textContent = tag
      concatenating = false
      tag = ''
      shouldPreserveSpace = false
      startIndex = -1
    }

    if (concatenating) {
      const hasPreserveSpace = elements[i].getAttribute('xml:space') === 'preserve'
      toEvaluate = tag + value

      if (hasPreserveSpace) {
        // if one of the nodes we are about to concat has the xml:space="preserve" then
        // enable this flag to later evaluate if the text node should include the xml:space="preserve" or not
        shouldPreserveSpace = true
      }

      // if the node is empty but contain the preserve attribute then it is considered to be a space
      // so we need to add an space to the evaluated text for handlebars to recognize correctly the space
      if (!value && hasPreserveSpace) {
        toEvaluate += ' '
      }
    }

    const openTags = matchRegExp(toEvaluate, '{', 'g')
    const closingTags = matchRegExp(toEvaluate, '}', 'g')

    if (
      (openTags.length > 0 && openTags.length === closingTags.length) ||
      // if it is incomplete and we are already on last node
      (concatenating && i === lastIndex)
    ) {
      tag = ''

      let tNodeToEvaluate

      if (concatenating) {
        const affectedTextNode = elements[startIndex]
        tNodeToEvaluate = affectedTextNode
        affectedTextNode.textContent = toEvaluate

        if (
          shouldPreserveSpace &&
          (
            affectedTextNode.textContent.startsWith(' ') ||
            affectedTextNode.textContent.endsWith(' ')
          )
        ) {
          // if the nodes inside the concat had the preserve attribute we check here
          // if the text content starts or ends with space, if yes we add the preserve attribute
          // because it is important to have this attribute for MS Word to render starting/ending space
          // in text node
          affectedTextNode.setAttribute('xml:space', 'preserve')
        } else if (
          affectedTextNode.getAttribute('xml:space') === 'preserve' &&
          !affectedTextNode.textContent.startsWith(' ') &&
          !affectedTextNode.textContent.endsWith(' ')
        ) {
          // the text node no longer needs the preserve attribute
          affectedTextNode.removeAttribute('xml:space')
        }

        startIndex = -1
        toRemove.push(i)
      } else {
        tNodeToEvaluate = elements[i]
      }

      let remainingText = tNodeToEvaluate.textContent

      // detect if the text node only contain a block helper call
      // if yes then we mark this node to later remove it if its parent paragraph turns
      // to be empty
      if (tNodeToEvaluate.textContent.startsWith('{{#')) {
        remainingText = remainingText.replace(/^{{#[^{}]{0,500}}}/, '')
      } else if (tNodeToEvaluate.textContent.startsWith('{{else')) {
        remainingText = remainingText.replace(/^{{else ?[^{}]{0,500}}}/, '')
      } else if (tNodeToEvaluate.textContent.startsWith('{{/')) {
        remainingText = remainingText.replace(/^{{\/[^{}]{0,500}}}/, '')
      }

      /* if (remainingText === '') {
        tNodeToEvaluate.setAttribute('__block_helper__', true)
        tNodeToEvaluate.parentNode.parentNode.setAttribute('__block_helper_container__', true)
        const commentNode = doc.createComment('__block_helper_container__')
        tNodeToEvaluate.parentNode.parentNode.appendChild(commentNode)
      } */

      shouldPreserveSpace = false
    } else if (openTags.length > 0 && openTags.length !== closingTags.length) {
      tag = toEvaluate

      if (concatenating) {
        toRemove.push(i)
      } else {
        startIndex = i
      }
    }
  }

  for (const r of toRemove) {
    elements[r].parentNode.parentNode.removeChild(elements[r].parentNode)
  }
}

function matchRegExp (str, pattern, flags) {
  const f = flags || ''
  const r = new RegExp(pattern, 'g' + f.replace(/g/g, ''))
  const a = []
  let m

  // eslint-disable-next-line no-cond-assign
  while (m = r.exec(str)) {
    a.push({
      index: m.index,
      offset: r.lastIndex
    })
  }

  return a
}
