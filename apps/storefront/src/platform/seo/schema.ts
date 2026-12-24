// Treat catalog and editor text as data, including literal closing script tags.
export function serializeGraph(graph: object[]) {
    return JSON.stringify({'@context': 'https://schema.org', '@graph': graph}).replace(/</g, '\\u003c');
}
