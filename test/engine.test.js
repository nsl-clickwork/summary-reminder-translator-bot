// Run: node --test
const test = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');

let answers = [];
let calls = [];
const load = Module._load;
Module._load = function (name, ...rest) {
    if (name === 'dotenv') return { config() {} };
    if (name === 'openai') {
        return class {
            chat = { completions: { create: async (body) => {
                calls.push(body);
                const next = answers.shift();
                if (next instanceof Error) throw next;
                return { choices: [{ finish_reason: next[0], message: { content: next[1] } }] };
            } } };
        };
    }
    return load.call(this, name, ...rest);
};
const realTimeout = global.setTimeout;
global.setTimeout = (fn, ms, ...a) => realTimeout(fn, 0, ...a);
const { summarizeText, translateText } = require('../shared/ai/engine');

const run = async (fn, list) => { answers = list; calls = []; return fn(); };
const sum = () => summarizeText('User a: hello');

test('empty answer: the next model is asked', async () => {
    assert.equal(await run(sum, [['length', ''], ['stop', 'Full brief']]), 'Full brief');
    assert.equal(calls.length, 2);
});
test('cut answer: the next model is asked', async () => {
    assert.equal(await run(sum, [['length', 'approved message'], ['stop', 'Full brief']]), 'Full brief');
});
test('all cut: the longest answer is used', async () => {
    assert.equal(await run(sum, [['length', 'ab'], ['length', 'abcd'], ['length', ''], new Error('x')]), 'abcd');
});
test('all empty: never an empty brief', async () => {
    assert.ok((await run(sum, [['length', ''], ['stop', null], ['stop', ' '], new Error('x')])).length > 0);
});
test('complete answer: one call, low reasoning for gpt-oss', async () => {
    assert.equal(await run(sum, [['stop', 'Full brief']]), 'Full brief');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].reasoning_effort, 'low');
});
test('translation: empty answers throw', async () => {
    await assert.rejects(run(() => translateText('Hallo', 'English'), [['length', ''], ['length', ''], ['length', ''], ['length', '']]));
});
