import { renderToString } from 'react-dom/server';
import { createElement } from 'react';
import { App } from './src/app/App';
import { TanksPanel } from './src/features/propellant';
import { FULL_TANKS, EMPTY_TANKS } from './src/features/propellant/model/tanks';

const shell = renderToString(createElement(App));
const full = renderToString(createElement(TanksPanel, { tanks: FULL_TANKS, locked: false }));
const empty = renderToString(createElement(TanksPanel, { tanks: EMPTY_TANKS, locked: true }));
/** React 会在相邻文本节点间插入注释分隔符，比较前先抹平。 */
const flat = (html: string) => html.replace(/<!-- -->/g, '');
const fullText = flat(full);
const emptyText = flat(empty);

const checks: [string, boolean][] = [
  ['页面标题', shell.includes('远星邮航')],
  ['配料台', flat(full).includes('双推进剂配料台')],
  ['四只罐读数', ['左主料', '左辅料', '右主料', '右辅料'].every(label => fullText.includes(label))
    && (fullText.match(/aria-label="(左|右)(主料|辅料)"/g) ?? []).length === 4],
  ['主辅配比', fullText.includes('主:辅 = 1.5:1')],
  ['重心读数', fullText.includes('偏移 0.00')],
  ['空罐警告样式', empty.includes('tank main low') || empty.includes('tank aux low')],
  ['锁定时只读', emptyText.includes('配料台只读')],
  ['取料方案面板', shell.includes('取料方案')],
  ['订单面板', shell.includes('运输订单')],
];
for (const [label, ok] of checks) console.log((ok ? 'OK   ' : 'MISS ') + label);
if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
console.log('rendered', shell.length, 'bytes');
