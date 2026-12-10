# JavaScript fundamentals

## Language building blocks
`const` prevents rebinding, not object mutation; `let` permits reassignment. A string is text, a number is IEEE-754 double precision, a boolean is true/false, `null` means intentional absence and `undefined` means no value. Arrays are ordered collections and objects associate property names with values.

```js
const drone = { x: -16, y: 0, battery: 100 };
const next = { ...drone, y: 0.48 };
const keys = new Set(['r', 'd', 'r']);
console.log(next.y, keys.size); // 0.48 2
```

`...` spreads properties or iterable elements; `new` constructs an object; `Set` removes duplicates. Destructuring `const { sig, ...body } = message` separates a signature from the original message fields. That matters because the signature itself is not signed again during verification. JSON serialization in the protocol is order-sensitive: do not rearrange signed fields casually.

`===` checks strict equality, `&&` short-circuits on falsy values, `||` short-circuits on truthy values, `??` defaults only on null/undefined, `?.` safely accesses a potentially absent property. `condition ? a : b` is the conditional operator. `Array.isArray`, `Number.isSafeInteger`, `Number.isFinite` validate types and ranges. `map` transforms, `filter` selects, `some` tests any, `every` tests all, `find` returns the first match. `for...of` iterates values.

## Functions and asynchronous work
`function f(x) { return x * 2; }` declares a function; `x => x * 2` is an arrow function. Arguments are supplied values; parameters are declared bindings. Closures retain access to surrounding bindings. The callback inside `net.createServer` can access module state.

```js
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function run() {
    await sleep(100);
    return 'ready';
}
console.log(await run());
```

An async function returns a Promise. `await` suspends that function, not the whole Node process. `try/catch/finally` handles failure and cleanup. A rejected promise must be handled. `throw new Error('message')` interrupts normal control flow.

## Practice
Explain `sender.remote?.x > 0`, `Object.values(keys)`, `++session.tx` and `Buffer.concat([...])`. Predict the result of `const a={x:1}; a.x=2;` (valid). Advanced: explain why an async callback can interleave with another request even though JavaScript executes one callback at a time on the main thread.
