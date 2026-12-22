// node compare-lock.cjs <base lock> <new lock>: exits 1 unless the new lock only gains packages.
const { readFileSync } = require('fs');
const [base, next] = process.argv.slice(2).map((file) => JSON.parse(readFileSync(file, 'utf8')).packages);
const MAY_CHANGE = ['', 'plugins/terminal'];
const added = Object.keys(next).filter((key) => !(key in base));
const removed = Object.keys(base).filter((key) => !(key in next));
const changed = Object.keys(base).filter(
  (key) => key in next && JSON.stringify(base[key]) !== JSON.stringify(next[key]) && !MAY_CHANGE.includes(key)
);
console.log('added', added.length, '| removed', removed.length, removed.slice(0, 5), '| changed', changed.length, changed.slice(0, 5));
process.exit(removed.length || changed.length ? 1 : 0);
