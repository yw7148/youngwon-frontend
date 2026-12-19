// Keep the public keyword rules aligned with DevHub's validSerendipityKeyword.
const keywordPattern = /^[가-힣A-Za-z0-9]+(?:[ -][가-힣A-Za-z0-9]+)*$/
const addressText = /\blocalhost\b|\b(?:\d{1,3}\.){3}\d{1,3}\b/i
const domainText = /\b(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*\b/i
const secretText = /\b(?:bearer|(?:api|secret)[ -]key)\s+[a-z\d-]{12,}\b|\b(?:sk|ghp|xoxb)-[a-z\d-]{12,}\b/i
const identifierText = /(?<![a-z\d])(?:01[016789](?:[ .()-]|_+)?\d{3,4}(?:[ .()-]|_+)?\d{4}|\d{6}[ ._-]?[1-8]\d{6})(?![a-z\d])/i
const emailText = /[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}/i

export function safeFeedText(text) {
  return ![addressText, secretText, identifierText, emailText].some(pattern => pattern.test(text))
}

export function validKeyword(value) {
  return typeof value === 'string' && value.length <= 28
    && keywordPattern.test(value) && !domainText.test(value) && safeFeedText(value)
}
