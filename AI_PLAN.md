# Extreme AI: notes and plan

Written 2026-12-03, against commit `9856b77`.

**Update:** the game now plays with a version of the Appendix A prototype (`ai.js`, run by `ai-worker.js`, 2.8 s per move, input from `Board.aiInput`). The old AI described under "Findings" has been removed (`app.js` now holds only move rules), so Appendix A's `honest` mode and Appendix B's `ai` mode only run against commit `9856b77`. There are no committed tests or benchmark scripts yet, and the phases below are still open.

## Prompt for the next session

Copy this into a new Claude Code session:

> Read `AI_PLAN.md` completely, then `README.md`, `app.js`, `board.js`, `main.js` and `data.js`.
> Build the extreme AI described there. Hard requirements:
> 1. NO CHEATING. The AI must never know the order of undrawn cards. It may only use public information: which cards have been revealed this round (so which remain, and how many Underground cards have appeared), its own board, and its own line order. Enforce this in the interface and cover it with a test.
> 2. At most 3 seconds of thinking per move, and the UI must never hang (run the AI in a Web Worker).
> 3. The goal is to maximize the AI's own final score.
> 4. One difficulty only: extreme. Ignore expansions (shared objectives, pencil powers).
>
> Work through the phases in order and benchmark after each one with a script committed to the repo. Report mean score with a 95% confidence interval and the slowest move. For training (phase 3), only plan and prepare it: write the scripts and instructions, check that a very short smoke run works, and do NOT start a long training run. I will run it myself later. Re-verify the findings in the plan before relying on them. Ask me if anything is unclear. Do not commit or push unless I ask.

## Owner's decisions

| Topic | Decision |
|---|---|
| Cheating | Not allowed at all |
| Thinking time | Max 3 s per move, UI must stay responsive |
| Objective | Maximize own score (not win probability) |
| Difficulty | Extreme only, for now |
| Expansions | Ignore for now |
| Training | Plan it now; the owner runs it later |

Not yet answered (ask when relevant):
- Must it perform well on a phone? Until answered, make the search "anytime": it returns its best move whenever the time budget ends.
- How long may a training run take on the owner's Mac (an hour, overnight)?
- Is a committed model file that the page downloads acceptable, and how large may it be?

## Game rules as implemented

- Solo scoring on separate maps: human and computer see the same cards but never interact on the map.
- 4 rounds, one line per color. Start stations (node ids): pink 35, blue 13, purple 22, green 38.
- Color cycle is pink, green, purple, blue. The human starts at a random seat; the computer sits one seat behind (`orderFrom` in `board.js`).
- Deck of 11: square, circle, triangle, pentagon and wild, each once as Underground (pink) and once as street (light blue), plus one Railroad Switch (street). Reshuffled each round.
- A round ends after the turn in which the 5th Underground card appears.
- A move extends either end of the line to a station matching the card (the wild station matches any card). Passing is allowed.
- Railroad Switch: the next card is revealed too, and the move may start from any station on the current line.
- A segment cannot be reused or crossed (across all lines on that board). A line cannot visit a station twice.
- Line score: districts visited × most stations in one district + 2 per Thames crossing.
- Interchanges: a station on 2 / 3 / 4 lines scores 2 / 5 / 9. Start stations count.
- Tourist sites (5 on the map): each time a line reaches one, cross off a circle. Track: 0,1,2,4,6,8,11,14,17,21,25; score is the value at index = number crossed.

These match the base game as understood in the session; the official rulebook was not consulted.

## Map data

- 53 nodes on a 10×10 grid, 13 districts (zones 0-8, plus single-station corner districts 9-12).
- Shapes: 13 each of triangle, square, pentagon, circle, and 1 wild. 5 tourist sites.
- `ALLOWED_PATHS` has 310 directed entries = 155 segments; 46 directed entries cross the river.
- `blocks` lists crossing segments. A geometric check found no missing, extra or direction-asymmetric crossings.
- Blocking must cover both directions of an id (`a-b` and `b-a`); `Board.blockedSet()` does this.

## Findings about the current AI (`app.js`)

1. **It cheats.** `main.js` calls `playComputer(card, isBranch, deck.slice(drawn).map(c => c.shape))`, passing the true order of the remaining cards.
2. **Bonuses are ignored in the final decision.** `evaluatePotential` returns `calculateLineScore` (districts and river only) at the leaves. Interchange and tourist values only affect which 3 moves per node get explored (`val`), then are discarded. At depth 0, `takeTurn` also uses `calculateLineScore`.
3. **It plans illegal futures.** `evaluatePotential` passes `allBlocked` unchanged after simulated moves, so planned routes can cross each other.
4. **It does not know when the round ends.** It receives shapes without the Underground flag and plans with cards that may never be played.
5. **It never passes** when a legal move exists, in the real turn or in the search.
6. **It barely plans for later lines.** Only a flat -120 pruning penalty for blocking a future start station.
7. **It can freeze the page.** `computeMove` is synchronous on the main thread (depth 8, beam 3). Measured in Node: average 103 ms per move, worst 4002 ms.

## Benchmarks (Node, owner's Mac, solo games)

| Player | Games | Mean | Line pts | Interchange | Tourist |
|---|---|---|---|---|---|
| Random legal move | 2000 | 94.6 | 75.4 | 13.8 | 5.4 |
| Greedy (best immediate total score, never passes) | 1000 | 125.2 | 97.5 | 19.6 | 8.1 |
| Current AI, remaining order shuffled (no cheating) | 134 | 125.3 ± 2.8 | 102.7 | 16.6 | 6.0 |
| Current AI as shipped (cheating) | 54 | 148.9 | 123.6 | 18.5 | 6.9 |
| Prototype Monte Carlo, honest, 100 ms | 101 | 152.5 ± 2.8 | 115.8 | 23.7 | 13.0 |
| Prototype Monte Carlo, honest, 1000 ms | 11 | 147.1 ± 8.3 | 109.5 | 24.3 | 13.4 |

Reading:
- Without cheating, the current lookahead is no better than greedy.
- A crude honest Monte Carlo player gains about 27 points over the honest current AI.
- 10× more time showed no gain, but the sample is tiny. Hypothesis (untested): the rollout policy limits strength more than the time budget does.
- The prototype's line points are below the cheating AI's, so line building in its rollout policy has room to improve.
- "Honest current AI" means the true remaining cards in a random order, still without the Underground information (finding 4).

## What to build

### Phase 1: clean engine and honest interface
- A pure, DOM-free engine module (state, legal moves, apply, scoring) shared by page, worker, benchmarks and training. Compact state: typed arrays or bitmasks over 155 segments and 53 nodes.
- The AI input contains the **set** of unseen cards (canonically sorted, with Underground flags), never the deck array. Test: shuffling the hidden order must not change the AI's input.
- Tests that engine scoring and legality match `Board` on many random games.
- A seeded benchmark script, using the same decks for the players being compared.

### Phase 2: strong search in a Web Worker
- Web Worker with a time budget of about 2.5 s, so the total stays under 3 s including messaging. Keep the human's controls responsive while it runs; the page is served over HTTP (see README).
- For every legal move **and pass**: sample unseen deck orders, simulate the rest of the current round and all later lines with fresh decks, and score with the real total (lines + interchanges + tourist).
- Compare moves on the same sampled decks (common random numbers). Allocate samples with sequential halving or UCB.
- Improve the rollout policy: district growth, mobility of line ends, segments cut off, future start stations, interchange and tourist potential, passing. Tune its weights offline (for example CEM or CMA-ES).
- Consider expectimax or MCTS with chance nodes near the end of a round, where few cards remain.
- Switch turns have two cards revealed; the AI must use the Underground count after both.

### Phase 3: learned evaluation (plan and prepare only; the owner trains later)
- Learn V(afterstate) = expected final score, by self-play: TD(λ) or fitted Monte Carlo returns, bootstrapping from the phase 2 player.
- Features: drawn segments per line color, blocked segments, current line stations and ends, visit count per station, district counts of the current line, river count, tourist count, line index and color order, unseen cards, Underground count.
- Start with a small MLP. Try a graph network only if it plateaus.
- Choose the stack and justify it: all Node (reuses the engine) or Python/PyTorch (needs a second engine with parity tests).
- Deliver: training script with checkpoint and resume, progress logging, evaluation against the phase 2 player, weight export, JS inference in the worker, and a short how-to with measured speed and estimated run time on the owner's Mac.
- Use it in play as the search's leaf value or rollout policy. Ship the model only if it beats phase 2 within the same time limit. Fall back to phase 2 if no model file exists.

### Done means
- No access to hidden card order, proven by a test.
- No move takes more than 3 s and the UI never hangs.
- Significantly above 152.5 (the crude prototype) over at least a few hundred games. Higher scores are expected from phase 3, but that has not been measured.

## Appendix A: prototype Monte Carlo player

Throwaway code that produced the "prototype" and "no cheating" rows. A starting point, not production code: rollout weights are untuned guesses. Save it outside the app and run from the repo root:

- `node p.js mc <ms-per-move> <total-run-ms>` (prototype)
- `node p.js honest 0 <total-run-ms>` (current AI without cheating)

```js
// prototype: honest Monte Carlo player (no deck peeking), vs current AI honest/peeking
const fs=require('fs'),vm=require('vm');const c={window:{}};vm.createContext(c);
vm.runInContext(['data.js','app.js','board.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n')+';this.N=NODES;this.P=ALLOWED_PATHS',c);
const {N,P}=c,{Board:B,orderFrom,LINES}=c.window.NSL;
B.prototype.build=function(){};B.prototype.redraw=()=>Promise.resolve();B.prototype.renderPad=()=>{};B.prototype.clearHints=()=>{};
const TS=[0,1,2,4,6,8,11,14,17,21,25],HUB=[0,0,2,5,9];
const key=p=>[p.start,p.end].sort((a,b)=>a-b).join('-');const ids=new Map();P.forEach(p=>{if(!ids.has(key(p)))ids.set(key(p),ids.size)});
const E=[...ids.keys()].map(k=>{const all=P.filter(p=>key(p)===k),p=all[0];return{id:p.id,a:p.start,b:p.end,r:p.crossesRiver?2:0,x:[...new Set(all.flatMap(q=>q.blocks).map(s=>ids.get(s.split('-').sort((a,b)=>a-b).join('-'))))]}});
const adj=N.map(()=>[]);E.forEach((e,i)=>{adj[e.a].push([i,e.b]);adj[e.b].push([i,e.a])});
function mk(b){const s={blk:new Uint8Array(E.length),v:new Uint8Array(53),on:new Uint8Array(53),ends:[...new Set(b.cur.edgeNodesIds)],line:[...b.cur.visitedNodesIds],z:new Array(13).fill(0),r:0,t:b.tourist.length,h:0,done:0,idx:b.lineIdx};
for(const p of b.globalPaths){const i=ids.get(p.split('-').sort((a,b)=>a-b).join('-'));s.blk[i]=1;E[i].x.forEach(j=>s.blk[j]=1)}
b.globalVisited.forEach(i=>s.v[i]++);s.v.forEach(n=>s.h+=HUB[n]);s.line.forEach(i=>{s.on[i]=1;s.z[N[i].zone]++});b.cur.pathsTaken.forEach(p=>s.r+=E[ids.get(p.split('-').sort((a,b)=>a-b).join('-'))].r);s.done=b.results.reduce((a,r)=>a+r.score,0);return s}
const copy=s=>({...s,blk:s.blk.slice(),v:s.v.slice(),on:s.on.slice(),ends:s.ends.slice(),line:s.line.slice(),z:s.z.slice()});
function moves(s,card,br){const out=[];for(const f of (br?s.line:s.ends))for(const[i,t]of adj[f])if(!s.blk[i]&&!s.on[t]&&(card==='wild'||N[t].shape==='wild'||N[t].shape===card))out.push([i,f,t]);return out}
function apply(s,[i,f,t],br){s.blk[i]=1;for(const j of E[i].x)s.blk[j]=1;s.on[t]=1;s.line.push(t);s.z[N[t].zone]++;s.r+=E[i].r;s.h+=HUB[s.v[t]+1]-HUB[s.v[t]];s.v[t]++;if(N[t].type==='tourist-site'&&s.t<10)s.t++;
 const k=s.ends.indexOf(f); if(k>=0&&!(f===s.line[0]&&s.line.length===2))s.ends[k]=t;else s.ends.push(t)}
function total(s){let m=0,n=0;for(const z of s.z)if(z){n++;if(z>m)m=z}return s.done+m*n+s.r+s.h+TS[s.t]}
// rollout policy: noisy greedy on real score gain plus potential of the new end
function policy(s,ms,br,W){let best=null,bv=-1e9;let m=0,n=0;for(const z of s.z)if(z){n++;if(z>m)m=z}
 for(const mv of ms){const[i,f,t]=mv,z=N[t].zone,zc=s.z[z]+1;let v=Math.max(m,zc)*(n+(s.z[z]?0:1))-m*n+E[i].r+(HUB[s.v[t]+1]-HUB[s.v[t]]);
 if(N[t].type==='tourist-site'&&s.t<10)v+=TS[s.t+1]-TS[s.t];let free=0;for(const[j,u]of adj[t])if(!s.blk[j]&&!s.on[u])free++;
 let cut=0;for(const j of E[i].x)if(!s.blk[j])cut++;v+=W[0]*free-W[1]*cut+(s.z[z]?0:W[2]*(3-s.idx>=0?1:0))+Math.random()*W[3];if(v>bv){bv=v;best=mv}}return best}
const W=[0.35,0.15,1,2.5];
function startNext(s,order){s.done+=total(s)-s.done-s.h-TS[s.t];s.idx++;const st=LINES[order[s.idx]].start;s.line=[st];s.ends=[st];s.on=new Uint8Array(53);s.on[st]=1;s.z=new Array(13).fill(0);s.z[N[st].zone]=1;s.r=0;s.h+=HUB[s.v[st]+1]-HUB[s.v[st]];s.v[st]++}
function full(){const d=[];for(const s of ['square','circle','triangle','pentagon','wild'])d.push({s,p:1},{s,p:0});d.push({s:'branch',p:0});return d}
function shuf(a){for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a}
function playDeck(s,d,pink,br){let i=0;while(pink<5&&i<d.length){let c=d[i++];pink+=c.p;if(c.s==='branch'){br=true;continue}const ms=moves(s,c.s,br);if(ms.length)apply(s,policy(s,ms,br,W),br);br=false}}
function mc(b,card,br,unseen,pink,budget){const root=mk(b),ms=moves(root,card,br);ms.push(null);if(ms.length===1)return null;
 let cand=ms.map(m=>{const s=copy(root);if(m)apply(s,m,br);return{m,s,sum:0,n:0}});const t0=performance.now();let per=8;
 while(true){const decks=[];for(let k=0;k<per;k++){const f=[shuf(unseen.slice())];for(let l=b.lineIdx+1;l<4;l++)f.push(shuf(full()));decks.push(f)}
  for(const x of cand)for(const f of decks){const s=copy(x.s);playDeck(s,f[0],pink,false);for(let l=1;l<f.length;l++){startNext(s,b.order);playDeck(s,f[l],0,false)}x.sum+=total(s);x.n++}
  cand.sort((a,b)=>b.sum/b.n-a.sum/a.n);if(performance.now()-t0>budget)break;if(cand.length>2)cand=cand.slice(0,Math.ceil(cand.length*.6));per*=2}
 const m=cand[0].m;return m?E[m[0]].id:null}
function game(mode,budget){const b=new B({},{owner:'cpu'});b.reset(orderFrom(Math.random()*4|0));
 for(let r=0;r<4;r++){if(r)b.nextLine();const d=shuf(full());let i=0,pink=0;while(pink<5){let x=d[i++];pink+=x.p;let br=false;if(x.s==='branch'){x=d[i++];pink+=x.p;br=true}
 if(!b.legalMoves(x.s,br).length)continue;let id;
 if(mode==='mc')id=mc(b,x.s,br,d.slice(i),pink,budget);else if(mode==='honest')id=b.computeMove(x.s,shuf(d.slice(i)).map(y=>y.s),br);
 if(id){const p=P.find(p=>p.id===id);if(!b.legalMoves(x.s,br).some(m=>key(m)===key(p)))throw Error('illegal '+id);b.commit(id,br)}}b.finishLine()}return b.scores()}
const [mode,budget,limit]=[process.argv[2],+process.argv[3],+process.argv[4]];const g=[];const t=Date.now();while(Date.now()-t<limit)g.push(game(mode,budget));
const a=f=>(g.reduce((s,x)=>s+f(x),0)/g.length).toFixed(1);const sd=Math.sqrt(g.reduce((s,x)=>s+(x.total-a(y=>y.total))**2,0)/g.length);
console.log(mode,budget,'games',g.length,'mean',a(x=>x.total),'±',(1.96*sd/Math.sqrt(g.length)).toFixed(1),'lines',a(x=>x.linePts),'hubs',a(x=>x.hubPts),'tourist',a(x=>x.tourist))
```

## Appendix B: baseline benchmark

Produced the random, greedy and "as shipped" rows. Run: `node h.js <repo-dir> <max-ai-games>` (each player is capped at 200 s).

```js
const fs=require('fs'),vm=require('vm');
const dir=process.argv[2];
const ctx={window:{},console,Math,performance:require('perf_hooks').performance};
vm.createContext(ctx);
vm.runInContext(['data.js','app.js','board.js'].map(f=>fs.readFileSync(dir+'/'+f,'utf8')).join('\n;\n')+`
;this.NODES=NODES;this.PATHS=ALLOWED_PATHS;`,ctx);
const {NODES,PATHS}=ctx;const B=ctx.window.NSL.Board;
const cnt=k=>NODES.reduce((m,n)=>(m[n[k]]=(m[n[k]]||0)+1,m),{});
console.log('nodes',NODES.length,'paths',PATHS.length,cnt('zone'),cnt('shape'),cnt('type'),'river',PATHS.filter(p=>p.crossesRiver).length);
B.prototype.build=function(){};B.prototype.redraw=function(){return Promise.resolve()};B.prototype.renderPad=function(){};B.prototype.clearHints=function(){};
function deck(){const c=[];for(const s of ['square','circle','triangle','pentagon','wild'])c.push({s,p:1},{s,p:0});c.push({s:'branch',p:0});for(let i=c.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[c[i],c[j]]=[c[j],c[i]]}return c}
function game(mode){const b=new B({},{owner:'cpu'});b.reset(ctx.window.NSL.orderFrom(Math.random()*4|0));let tm=0,n=0,mx=0;
for(let r=0;r<4;r++){if(r)b.nextLine();const d=deck();let i=0,pink=0;while(pink<5){let c=d[i++];pink+=c.p;let br=false;if(c.s==='branch'){c=d[i++];pink+=c.p;br=true}
const lm=b.legalMoves(c.s,br);if(!lm.length)continue;const t=performance.now();let id;
if(mode==='ai')id=b.computeMove(c.s,d.slice(i).map(x=>x.s),br);
else if(mode==='random')id=lm[Math.random()*lm.length|0].id;
else{let best=-1e9;for(const m of lm){const s=Object.create(B.prototype);Object.assign(s,b,{cur:b.cur,globalPaths:[...b.globalPaths],globalVisited:[...b.globalVisited],drawn:[...b.drawn],tourist:[...b.tourist]});s.commit(m.id,br);const v=s.scores().total;if(v>best){best=v;id=m.id}}}
const dt=performance.now()-t;tm+=dt;n++;mx=Math.max(mx,dt);if(id)b.commit(id,br);}b.finishLine()}
const s=b.scores();return{t:s.total,l:s.linePts,h:s.hubPts,u:s.tourist,avg:tm/n,mx}}
for(const [m,N] of [['random',2000],['greedy',1000],['ai',+process.argv[3]||200]]){const g=[];const t0=Date.now();for(let i=0;i<N&&(Date.now()-t0<200000);i++)g.push(game(m));const a=k=>(g.reduce((x,y)=>x+y[k],0)/g.length).toFixed(1);const t=g.map(x=>x.t).sort((a,b)=>a-b);
console.log(m,'games',g.length,'mean',a('t'),'p10',t[t.length*.1|0],'p90',t[t.length*.9|0],'lines',a('l'),'hubs',a('h'),'tourist',a('u'),'ms/move',a('avg'),'worst',Math.max(...g.map(x=>x.mx)).toFixed(0))}
```
