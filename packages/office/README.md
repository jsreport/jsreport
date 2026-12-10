# @jsreport/office
[![NPM Version](http://img.shields.io/npm/v/@jsreport/office.svg?style=flat-square)](https://npmjs.com/package/@jsreport/office)

Some helpers for officed based jsreport recipes

## Changelog

### 4.4.0
- update deps to fix audit
- add a way to delete element for contentMananger api to support conditionals in xlsx
- add `placement` support for contentMananger api to fix issues with out of order rows in xlsx

### 4.3.1
- update axios to fix audit

### 4.3.0
- update deps to fix npm audit
- update charts to work on handlebars execution
- put common xml handling in shared office api (contentManager)

### 4.2.2
- update deps to fix npm audit
- fix setting maxContentLength, maxBodyLength to unlimited after axios update

### 4.2.1
- update deps to fix npm audit

### 4.2.0
- update minimum nodejs to 22.18
- update axios to fix audit
- throw error when there is duplicated file in `saveXmlsToOfficeFile`

### 4.1.5

- update form-data to fix audit

### 4.1.4

- update axios to fix audit

### 4.1.3

- update axios to fix audit

### 4.1.2

- update deps to fix npm audit

### 4.1.1

- fix res.meta.fileExtension should not start with "."

### 4.1.0

- fix snyk audit
- internal changes to support new `response.output` api

### 4.0.0

- fix asset office preview throwing error on studio
- refactor @jsreport/office to require file path instead of stream
- fix memory being held when timeouts are large

### 3.0.0-beta.1

Adaptations for the v3 APIs
