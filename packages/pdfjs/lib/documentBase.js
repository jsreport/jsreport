// page attributes which can be specified just on the parent Pages node and inherited by the page
const inheritableAttributes = ['Resources', 'MediaBox', 'CropBox', 'Rotate']

module.exports = class DocumentBase {
  get pages () {
    function collectPages (pagesObj, pages, parentAttributes = {}) {
      const attributes = { ...parentAttributes }
      for (const name of inheritableAttributes) {
        if (pagesObj.properties.has(name)) {
          attributes[name] = pagesObj.properties.get(name)
        }
      }

      for (const page of pagesObj.properties.get('Kids').map(k => k.object)) {
        if (page.properties.get('Type').name === 'Pages') {
          collectPages(page, pages, attributes)
        } else {
          // the page can be moved to another document, so it needs to have the inherited attributes on its own
          for (const name in attributes) {
            if (!page.properties.has(name)) {
              page.properties.set(name, attributes[name])
            }
          }
          pages.push(page)
        }
      }
    }
    const pages = []
    collectPages(this.catalog.properties.get('Pages').object, pages)
    return pages
  }
}
