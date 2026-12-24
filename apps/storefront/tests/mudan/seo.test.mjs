import assert from 'node:assert/strict';
import test from 'node:test';
import {serializeGraph} from '../../src/platform/seo/schema.ts';

test('JSON-LD keeps catalog text intact without allowing HTML to terminate the script', () => {
    const value = '</script><p>Hodan & Safa</p> "Quruxda"';
    const graph = [{'@type':'Product', name:value, offers:[{sku:'<M>'}]}];
    const text = serializeGraph(graph);
    assert.equal(text.includes('<'), false);
    assert.deepEqual(JSON.parse(text), {'@context':'https://schema.org', '@graph':graph});
});
