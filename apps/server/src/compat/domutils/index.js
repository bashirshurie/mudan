// Cheerio and css-select still expect the domhandler predicates re-exported by domutils 2/3.
// Keep all traversal and serialization in the patched upstream package.
export * from 'domutils';
export { isTag, isCDATA, isText, isComment, isDocument, hasChildren } from 'domhandler';

export function findOneChild(test, nodes) {
    return nodes.find(test);
}
