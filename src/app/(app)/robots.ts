/* eslint-disable no-restricted-exports */
/** TaskBan is private: nothing on this site is for search engines. */
export default function robots() {
  return { rules: [{ disallow: '/', userAgent: '*' }] }
}
