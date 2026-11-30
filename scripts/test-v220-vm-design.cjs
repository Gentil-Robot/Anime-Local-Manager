'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const {window:w}=new JSDOM(read('public/index.html'),{runScripts:'outside-only',pretendToBeVisual:true,url:'http://127.0.0.1:3123/'}),d=w.document;
try{
 w.ALM_DESIGN={t:k=>k==='cardOptions'?'Options':k};const grid=d.getElementById('animeGrid');
 grid.innerHTML='<article class="card"><img src="/images/a.jpg"><div class="actions"><button type="button" data-action="edit">Edit</button><button type="button">Notebook</button><a href="#mal">MAL</a><button type="button" data-action="recommend">Recommend</button><button type="button" data-action="delete">Delete</button></div></article><article class="card"><div class="actions"><button type="button">Action</button></div></article>';
 let edited=0;const image=grid.querySelector('img'),edit=grid.querySelector('[data-action="edit"]');edit.onclick=()=>edited++;
 w.eval(read('public/v220-card-options.js'));d.dispatchEvent(new w.Event('DOMContentLoaded'));
 const [first,second]=grid.querySelectorAll('.alm-card-options');assert(first&&second);
 first.click();assert.equal(first.getAttribute('aria-expanded'),'true');assert.strictEqual(grid.querySelector('img'),image);assert.strictEqual(grid.querySelector('[data-action="edit"]'),edit);assert(grid.querySelector('a[href="#mal"]').classList.contains('alm-options-wide'),'Odd action spans both columns');assert(!edit.classList.contains('alm-options-wide'),'Paired actions stay equal-width');assert(grid.querySelector('[data-action=delete]').classList.contains('alm-options-wide'));
 second.click();assert.equal(first.getAttribute('aria-expanded'),'false');assert.equal(second.getAttribute('aria-expanded'),'true');
 d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));assert.equal(second.getAttribute('aria-expanded'),'false');assert.equal(d.activeElement,second);
 first.click();edit.click();assert.equal(edited,1);assert.strictEqual(grid.querySelector('img'),image);
 assert(d.getElementById('settingsDialog').contains(d.getElementById('v220SourcesPanel')));assert(!d.getElementById('importDialog').contains(d.getElementById('v220SourcesPanel')));
 assert(!read('public/v220-features.js').includes('window.confirm('));assert(!read('public/v220-sources.js').includes('window.confirm('));
 const note=read('public/notebook.js');assert(note.includes('alm-bulk-selection')&&note.includes('alm-bulk-status-group'));
 w.eval(read('public/design-core.js'));assert.notEqual(w.ALM_DESIGN.icon('season'),w.ALM_DESIGN.icon('calendar'));assert(read('public/beta39.js').includes("nav.innerHTML=D.icon('calendar')"));
 console.log('OK VM design: action nodes preserved, one floating menu, Escape and focus, settings sources, ALM confirmations.');
}finally{w.close();}
