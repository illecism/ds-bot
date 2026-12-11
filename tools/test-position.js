const fs=require('node:fs');const s=fs.readFileSync('src/dsbot-v4.js','utf8');const fn=s.slice(s.indexOf('  function panelBounds('),s.indexOf('  const grip='));
const {panelBounds,panelPoint,panelFraction}=new Function(fn+';return {panelBounds,panelPoint,panelFraction}')();
let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}));n++};
const b=panelBounds({x:0,y:0,w:390,h:700},132,54);
eq(panelPoint(null,b),{x:252,y:323});
eq(panelPoint({x:0,y:0},b),{x:6,y:6});
eq(panelPoint({x:1,y:1},b),{x:252,y:640});
eq(panelFraction(-100,999,b,null),{x:0,y:1});
eq(panelFraction(999,-100,b,null),{x:1,y:0});
eq(panelPoint({x:0,y:1},panelBounds({x:10,y:20,w:390,h:700},132,54)),{x:16,y:660});
eq(panelPoint({x:1,y:1},panelBounds({x:0,y:0,w:700,h:390},320,260)),{x:374,y:124});
eq(panelPoint({x:1,y:1},panelBounds({x:0,y:0,w:100,h:50},132,54)),{x:0,y:0});
eq(panelFraction(100,100,{left:0,top:0,spanX:0,spanY:0},{x:.2,y:.3}),{x:.2,y:.3});
eq(panelPoint({x:"bad",y:99},b),{x:252,y:640});

console.log(n+' position scenarios passed');