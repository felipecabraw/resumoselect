var e=/^(?:[-*•▪◦–—]|\d{1,3}[.)]|[A-Za-z][.)])\s+/u;function t(e){return e.replace(/\u00ad/g,``).replace(/[\t\u00a0 ]+/g,` `).trim()}function n(n){let r=``;for(let i of n.map(t).filter(Boolean)){if(!r){r=i;continue}if(e.test(i)){r+=`\n${i}`;continue}if(/\p{L}-$/u.test(r)&&/^\p{Ll}/u.test(i)){r=`${r.slice(0,-1)}${i}`;continue}r+=` ${i}`}return r}function r(e){let t=e.replace(/\r\n?/g,`
`).replace(/[ \t]+\n/g,`
`).trim();return t?t.split(/\n\s*\n+/u).map(e=>n(e.split(`
`))).filter(Boolean).join(`

`):``}export{r as t};